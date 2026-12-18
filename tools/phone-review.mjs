import assert from 'node:assert/strict';
import { join } from 'node:path';
import { checkOffline, chrome, evidence, localView, offlinePage } from './browser-review.mjs';
import { denseCamera, hardware, instrument, median } from './browser-timing.mjs';

const { out, record } = await evidence('phone');
const viewport = { width: 390, height: 844 };
const passes = process.argv.includes('--sample') ? 1 : 3;
const rates = [1, 4];
const cameras = [
  { name: 'Home', seed: 'Halcyon', x: 0, y: -165, z: 15.65 },
  denseCamera,
];

async function trial(browser, { name, ...camera }, rate, index) {
  const driver = await offlinePage(browser, viewport, { isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  const { page } = driver;
  const client = await page.context().newCDPSession(page);
  const prefix = name.replaceAll(' ', '-') + '-' + rate + 'x-' + index;
  try {
    await client.send('Emulation.setCPUThrottlingRate', { rate });
    await page.addInitScript(instrument);
    await page.goto(localView(camera), { timeout: 90000 });
    await page.waitForFunction(() => window.atlasReview.views.length || window.atlasReview.previews.length,
      null, { timeout: 60000 });
    const first = await page.evaluate(() => {
      const map = document.querySelector('#map');
      const colours = new Set();
      const data = map.getContext('2d').getImageData(0, 0, map.width, map.height).data;
      for (let i = 0; i < data.length; i += 4 * 313)
        colours.add((data[i] << 16) + (data[i + 1] << 8) + data[i + 2]);
      const frame = [window.atlasReview.views[0], window.atlasReview.previews[0]]
        .filter(Boolean).sort((a, b) => a.readyAt - b.readyAt)[0];
      return { frame, paintedColours: colours.size, width: innerWidth, height: innerHeight,
        dpr: devicePixelRatio, touch: navigator.maxTouchPoints, threads: navigator.hardwareConcurrency,
        busy: map.getAttribute('aria-busy') === 'true' };
    });
    assert.ok(first.paintedColours > 10);
    assert.equal(first.frame.kind, 'outline');
    assert.equal(first.frame.seed, camera.seed);
    assert.equal(first.frame.x, camera.x);
    assert.equal(first.frame.y, camera.y);
    assert.equal(first.frame.z, camera.z);
    assert.ok(first.width === 390 && first.height === 844 && first.dpr === 2 && first.touch > 0);
    if (index === 0) await page.screenshot({ path: join(out, prefix + '-first.png') });
    const old = first.frame.hash;
    const ready = previous => page.waitForFunction(previous => location.hash !== previous &&
      document.querySelector('#map').getAttribute('aria-busy') === 'false' &&
      document.querySelector('#map-job').hidden &&
      window.atlasReview.views.some(view => view.hash === location.hash), previous, { timeout: 90000 });
    await page.tap('#plus');
    await ready(old);
    const zoom = await page.evaluate(() => location.hash);
    assert.equal(Number(new URLSearchParams(zoom.slice(1)).get('z')), Math.floor(camera.z) + 1);
    const result = { name, rate, index, first, zoom };
    if (index === 0 && rate > 1) {
      // Hold one future message in this test context. The retry must replace
      // the worker and paint the requested zoom, keeping the same camera.
      await page.evaluate(() => {
        const post = window.Worker.prototype.postMessage;
        window.Worker.prototype.postMessage = function (q, ...rest) {
          if (q.cmd === 'map') {
            window.Worker.prototype.postMessage = post;
            return;
          }
          return post.call(this, q, ...rest);
        };
      });
      await page.tap('#plus');
      await page.tap('#stop-map');
      await page.locator('#retry-map').waitFor();
      const interrupted = await page.evaluate(() => location.hash);
      assert.notEqual(interrupted, zoom);
      await page.screenshot({ path: join(out, prefix + '-stopped.png') });
      await page.tap('#retry-map');
      await ready(zoom);
      assert.equal(await page.evaluate(() => location.hash), interrupted);
      result.recovered = interrupted;
      await page.screenshot({ path: join(out, prefix + '-recovered.png') });
    }
    checkOffline(driver);
    return result;
  } finally {
    await client.detach();
    await page.close();
  }
}

await chrome(async browser => {
  const trials = [];
  for (let index = 0; index < passes; index++) {
    for (const rate of rates) for (const camera of cameras) {
      const data = await trial(browser, camera, rate, index);
      trials.push(data);
      console.log(camera.name, rate + 'x', data.first.frame.kind, Math.round(data.first.frame.readyAt), 'ms');
    }
  }
  const previews = rates.flatMap(rate => cameras.map(({ name }) => {
    const times = trials.filter(row => row.rate === rate && row.name === name).map(row => row.first.frame.readyAt);
    return { name, rate, medianMs: Math.round(median(times)), worstMs: Math.round(Math.max(...times)),
      underThreeSeconds: times.filter(x => x < 3000).length, samples: times.length };
  }));
  const summary = { chrome: browser.version(), hardware: hardware(),
    emulation: { viewport, dpr: 2, touch: true, cpuRates: rates }, previews };
  await record({ ...summary, trials }, summary);
  if (process.argv.includes('--check') && previews.some(group => group.underThreeSeconds < group.samples))
    process.exitCode = 1;
});
