// One offline browser, one page and its dedicated map workers. Only the review
// process receives diagnostic hooks. The release file is left intact.
import assert from 'node:assert/strict';
import { hardware } from './browser-timing.mjs';
import { chrome, checkOffline, evidence, localView, offlinePage } from './browser-review.mjs';

const { record } = await evidence('memory');
const viewport = { width: 900, height: 680 };
// At integer zoom the metre offsets are exactly representable even after
// many reversals. This keeps a revisit comparable pixel for pixel.
const origin = { x: 0, y: -165, z: 16 };
const patterns = ['Shift+ArrowRight', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'ArrowDown',
  'ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowUp', 'ArrowLeft'];
const seeds = ['Halcyon', 'Cedar', 'Halcyon', 'Cedar', 'Halcyon'];
const interval = process.argv.includes('--sample') ? 12 : 50;

function countRequests() {
  window.moves = { requests: 0, responses: 0, started: 0, stopped: 0 };
  window.Worker = class extends Worker {
    constructor(url, options) {
      super(url, options);
      window.moves.started++;
      if (options?.name) return;
      this.addEventListener('message', ({ data }) => {
        if (data.cmd === 'map' && !data.error) window.moves.responses++;
      });
    }
    terminate() {
      window.moves.stopped++;
      super.terminate();
    }
    postMessage(request, ...rest) {
      if (request.cmd === 'map') {
        if (window.holdMap) {
          window.holdMap = false;
          window.releaseLate = () => this.dispatchEvent(new MessageEvent('message', {
            data: { ...request, error: 'Obsolete worker replied' },
          }));
          return;
        }
        window.moves.requests++;
      }
      return super.postMessage(request, ...rest);
    }
  };
}

async function pixels() {
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const canvas = document.querySelector('#map');
  const buffer = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
  let digest = 2166136261;
  for (let i = 0; i < buffer.length; i += 4 * 31) {
    for (let j = i; j < i + 3; j++) digest = Math.imul(digest ^ buffer[j], 16777619);
  }
  return { hash: location.hash, digest: digest >>> 0, ...window.moves };
}

// Runs in the actual worker between completed queries. Keep at most one prior
// key per cache so the check itself does not retain discarded world records.
function inspectWorld(clear) {
  const world = workerWorld;
  if (!world) throw Error('Expected a generated world');
  const prior = globalThis.priorKeys ||= new WeakMap();
  if (clear) world.clear();
  let entries = 0, capacity = 0, count = 0;
  const evictions = [];
  for (const [name, cache] of Object.entries(world)) {
    if (!(cache instanceof LRU)) continue;
    count++;
    const n = cache.map.size;
    if (n > cache.cap) throw Error(name + ' exceeded its limit');
    if (prior.has(cache) && n === cache.cap && !cache.map.has(prior.get(cache))) evictions.push(name);
    if (n) prior.set(cache, cache.map.keys().next().value);
    else prior.delete(cache);
    entries += n;
    capacity += cache.cap;
  }
  const { bytes, max, dictionary, slots, map } = world.displayBlocks;
  if (bytes > max && map.size > 1) throw Error('Display cache exceeded budget');
  if (clear && (entries || bytes || dictionary.size || slots.length > 1))
    throw Error('World.clear left cached records');
  return { seed: world.seed, entries, capacity, count, evictions, bytes, max };
}

// Short street moves rarely exhaust a regional cache. After the camera run,
// fill one in the actual worker with genuine language boundaries. Refresh the
// eldest entry and check that the second entry is evicted and can be rebuilt.
function exerciseEviction() {
  const world = workerWorld;
  const { map, cap } = world.cultures;
  const sample = n => languageShape(world, n + 200, -600);
  const first = sample(0), second = sample(1);
  for (let n = 2; n < cap; n++) sample(n);
  if (map.size !== cap || sample(0) !== first) throw Error('Expected a warm regional cache');
  sample(cap);
  if (map.size !== cap || !map.has('200/-600') || map.has('201/-600'))
    throw Error('Wrong language boundary evicted');
  const rebuilt = sample(1);
  if (second === rebuilt || JSON.stringify(second) !== JSON.stringify(rebuilt))
    throw Error('Regenerated language boundary changed');
  return { cache: 'cultures', cap, size: map.size, promoted: '200/-600', rebuilt: '201/-600' };
}

// Playwright exposes CDP sessions for pages. Attach only to this page's
// dedicated workers, collect garbage, sample their heaps and detach at once.
async function workerHeap(browserSession, targetId) {
  const { sessionId } = await browserSession.send('Target.attachToTarget', { targetId });
  let sequence = 0;
  function command(method) {
    return new Promise((resolve, reject) => {
      const id = ++sequence;
      const timeout = setTimeout(() => finish(null, Error('Worker CDP timeout ' + method)), 15000);
      const finish = (value, error) => {
        clearTimeout(timeout);
        browserSession.off('Target.receivedMessageFromTarget', receive);
        if (error) reject(error);
        else resolve(value);
      };
      function receive(event) {
        if (sessionId !== event.sessionId) return;
        const message = JSON.parse(event.message);
        if (message.id === id)
          finish(message.result, message.error ? Error(message.error.message) : null);
      }
      browserSession.on('Target.receivedMessageFromTarget', receive);
      browserSession.send('Target.sendMessageToTarget', {
        sessionId, message: JSON.stringify({ id, method }),
      }).catch(error => finish(null, error));
    });
  }
  try {
    await command('HeapProfiler.collectGarbage');
    return await command('Runtime.getHeapUsage');
  } finally {
    await browserSession.send('Target.detachFromTarget', { sessionId });
  }
}

async function retained(browser, page) {
  const host = await browser.newBrowserCDPSession();
  const main = await page.context().newCDPSession(page);
  try {
    const { targetInfo } = await main.send('Target.getTargetInfo');
    const { targetInfos } = await host.send('Target.getTargets');
    const targets = targetInfos.filter(target =>
      target.type === 'worker' && target.browserContextId === targetInfo.browserContextId);
    assert.equal(targets.length, page.workers().length);
    assert.ok(targets.length >= 1);
    await main.send('HeapProfiler.collectGarbage');
    const renderer = await main.send('Runtime.getHeapUsage');
    const workers = [];
    for (const target of targets) workers.push(await workerHeap(host, target.targetId));
    const all = [renderer, ...workers];
    return { renderer, workers, jsBytes: all.reduce((sum, x) => sum + x.usedSize, 0),
      backingBytes: all.reduce((sum, x) => sum + (x.backingStorageSize || 0), 0) };
  } finally {
    await main.detach();
    await host.detach();
  }
}

await chrome(async browser => {
  const driver = await offlinePage(browser, viewport);
  const { page } = driver;
  await page.addInitScript(countRequests);
  await page.goto(localView(origin));
  const waitForView = async old => {
    await page.waitForFunction(previous => location.hash !== previous &&
      document.querySelector('#map').getAttribute('aria-busy') === 'false' &&
      document.querySelector('#map-job').hidden, old, { timeout: 60000 });
    return page.evaluate(pixels);
  };
  const worldStats = clear => Promise.all(page.workers().map(w => w.evaluate(inspectWorld, clear)));
  const swap = seed => page.evaluate(camera => {
    location.hash = new URLSearchParams(camera).toString();
  }, { seed, ...origin });
  const rows = [], snapshots = [], seen = new Map(), evictions = new Set();
  let revisits = 0, cached = 0, evictedFrames = 0, recent = [];
  const inWorld = new Set();
  let current = await waitForView('');
  const original = current;
  seen.set(current.hash, current.digest);
  inWorld.add(current.hash);
  snapshots.push({ step: 0, ...await retained(browser, page) });
  for (let step = 1; step <= interval * 4; step++) {
    const seed = seeds[Math.floor(step / interval)];
    const key = step % interval ? patterns[((step - 1) % interval) % patterns.length] : 'seed';
    if (key === 'seed') await swap(seed);
    else await page.keyboard.press(key);
    const previous = current;
    current = await waitForView(previous.hash);
    const workers = await worldStats(false);
    assert.ok(workers.length > 0);
    for (const w of workers) {
      assert.ok(w.count > 0 && w.entries <= w.capacity);
      assert.equal(w.seed, seed);
      for (const name of w.evictions) evictions.add(name);
    }
    assert.equal(new URLSearchParams(current.hash.slice(1)).get('seed'), seed);
    assert.equal(current.requests, current.responses);
    assert.equal(current.started - current.stopped, workers.length);
    if (key === 'seed') {
      assert.ok(current.requests > previous.requests);
      inWorld.clear();
      recent = [];
    } else {
      if (current.requests === previous.requests)
        assert.ok(recent.includes(current.hash), 'Restored a view beyond the three-frame limit');
      if (inWorld.has(current.hash) && !recent.includes(current.hash)) {
        assert.ok(current.requests > previous.requests);
        evictedFrames++;
      }
      recent = [previous.hash, ...recent.filter(h => h !== current.hash)].slice(0, 3);
    }
    inWorld.add(current.hash);
    const revisited = seen.has(current.hash);
    if (revisited) {
      revisits++;
      assert.equal(current.digest, seen.get(current.hash), 'Changed pixels at ' + current.hash);
      if (current.requests === previous.requests) cached++;
    } else seen.set(current.hash, current.digest);
    rows.push({ step, key, ...current, revisited, workers });
    if (step % (interval / 2) === 0) {
      const usage = await retained(browser, page);
      snapshots.push({ step, ...usage });
      console.log(step, 'retained JS MiB', Math.round(usage.jsBytes / 2 ** 20), 'cached', cached);
    }
  }
  assert.equal(current.hash, original.hash);
  assert.equal(current.digest, original.digest);
  assert.ok(cached > 0 && evictedFrames > 0);
  assert.equal(rows.filter(row => row.key === 'seed').length, seeds.length - 1);

  // Rebuild the first image from an empty world cache and empty recent views.
  await page.keyboard.press('ArrowRight');
  const adjacent = await waitForView(current.hash);
  const exercised = await page.workers()[0].evaluate(exerciseEviction);
  const cleared = await worldStats(true);
  await page.keyboard.press('l');
  for (let i = 0; i < 2; i++) await page.click('#toggles input[name=labels]');
  await page.keyboard.press('Escape');
  await page.keyboard.press('ArrowLeft');
  const restored = await waitForView(adjacent.hash);
  assert.equal(restored.hash, original.hash);
  assert.equal(restored.digest, original.digest);
  assert.ok(restored.requests > adjacent.requests, 'Expected a new worker query');
  assert.ok((await worldStats(false)).some(world => world.entries > 0));

  // Return an obsolete message only after its worker was replaced and a new
  // world painted. The current view, retry UI and pixels must stay unchanged.
  await page.evaluate(() => { window.holdMap = true; });
  await page.keyboard.press('ArrowUp');
  await page.waitForFunction(() => typeof window.releaseLate === 'function');
  await swap('Cedar');
  const changed = await waitForView(restored.hash);
  await page.evaluate(() => window.releaseLate());
  const afterLate = await page.evaluate(pixels);
  assert.equal(new URLSearchParams(changed.hash.slice(1)).get('seed'), 'Cedar');
  assert.equal(changed.hash, afterLate.hash);
  assert.equal(changed.digest, afterLate.digest);
  assert.ok(await page.locator('#map-job').isHidden());
  checkOffline(driver);
  const summary = {
    chrome: browser.version(), viewport, ...hardware(), softwareCanvas: true, origin, seeds,
    changes: rows.length, revisits, cached, evictedFrames, observedEvictions: [...evictions], exercised,
    retained: snapshots.map(({ step, jsBytes, backingBytes }) => ({ step, jsBytes, backingBytes })),
    recovered: restored.digest === original.digest, staleIgnored: afterLate.digest === changed.digest,
  };
  await record({ ...summary, cleared, original, restored, changed, afterLate, snapshots, rows }, summary);
}, { softwareCanvas: true });
