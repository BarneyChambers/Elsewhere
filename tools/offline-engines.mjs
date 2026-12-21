// Run after node tools/build.mjs. Both engines open the exact release file.
import { createRequire } from 'node:module';
import { launchReview } from './check.cjs';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { readWorldSave } from '../src/saves.js';
import { GENERATOR_ID } from '../src/revision.js';
import { checkOffline, chrome, evidence, localView, offlinePage, until } from './browser-review.mjs';
import { firefox } from './firefox-review.mjs';

const { out, record } = await evidence('engines');
const url = localView();
const viewport = { width: 900, height: 680 };

async function frame() {
  const map = document.querySelector('#map');
  if (map?.getAttribute('aria-busy') !== 'false') return '';
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  if (map.getAttribute('aria-busy') !== 'false') return '';
  const data = map.getContext('2d').getImageData(0, 0, map.width, map.height).data;
  const colours = new Set();
  for (let i = 0; i < data.length; i += 4 * 239)
    colours.add((data[i] << 16) + (data[i + 1] << 8) + data[i + 2]);
  return JSON.stringify({ hash: location.hash, colours: colours.size });
}

async function check(name, driver) {
  const { evaluate, download, screenshot, version, requests, errors } = driver;
  assert.equal(await evaluate(() => location.protocol), 'file:');
  assert.equal(await evaluate(() => navigator.onLine), false);
  async function waitAt(zoom) {
    const info = await until(async () => {
      const data = await evaluate(frame);
      if (!data) return;
      const result = JSON.parse(data);
      const query = new URLSearchParams(result.hash.slice(1));
      if (Number(query.get('z')) !== zoom) return;
      assert.equal(query.get('seed'), 'Halcyon');
      assert.equal(query.get('x'), '0');
      assert.equal(query.get('y'), '-165');
      assert.ok(result.colours >= 8, 'Expected painted map pixels');
      return result;
    }, name + ' complete map at zoom ' + zoom);
    await screenshot(join(out, name + '-' + zoom + '.png'));
    return info;
  }
  const first = await waitAt(15.65);
  await evaluate(() => document.querySelector('#plus').click());
  const next = await waitAt(16);
  await evaluate(() => document.querySelector('[data-panel=export]').click());
  const text = await download(() => document.querySelector('#save-json').click());
  const save = await readWorldSave(text);
  assert.equal(JSON.parse(text).world.generator, GENERATOR_ID);
  assert.equal(save.seed, 'Halcyon');
  assert.deepEqual(save.camera, { x: 0, y: -165, z: 16 });
  checkOffline(driver);
  return { version, first, next, downloadBytes: Buffer.byteLength(text), requests, errors };
}

// Save the previously zoomed map, then navigate, save and reopen its new
// copy too. The script must survive both trips through the HTML serializer.
async function portableWorld(page) {
  const code = () => page.evaluate(async () => {
    const source = document.scripts[document.scripts.length - 1].textContent;
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(source));
    return Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, '0')).join('');
  });
  const script = await code();
  const saved = [];
  for (let step = 1; step <= 2; step++) {
    const hash = await page.evaluate(() => location.hash);
    const path = join(out, 'world-' + step + '.html');
    const [download] = await Promise.all([page.waitForEvent('download'), page.click('#save-html')]);
    await download.saveAs(path);
    const copy = pathToFileURL(path);
    copy.searchParams.set('capture', 'off');
    await page.goto(copy.href);
    const pasted = await until(async () => {
      const data = await page.evaluate(frame);
      if (data) return JSON.parse(data);
    }, 'restored offline world');
    assert.equal(pasted.hash, hash);
    assert.ok(pasted.colours >= 8);
    assert.equal(await code(), script);
    const state = await readWorldSave(await page.locator('#world-state').textContent());
    assert.equal(state.seed, 'Halcyon');
    assert.equal(state.camera.z, 15 + step);
    saved.push({ ...pasted, bytes: (await readFile(path)).byteLength });
    if (step === 1) {
      await page.click('#plus');
      await page.waitForFunction(before => location.hash !== before &&
        document.querySelector('#map').getAttribute('aria-busy') === 'false', hash);
      await page.click('[data-panel=export]');
    }
  }
  return { script, saved };
}

async function playwrightCheck(browser, engine) {
  const { page, requests, errors } = await offlinePage(browser, viewport);
  await page.goto(url);
  const result = await check(engine, {
    version: browser.version(), requests, errors,
    evaluate: fn => page.evaluate(fn),
    screenshot: path => page.screenshot({ path }),
    download: async fn => {
      const [file] = await Promise.all([page.waitForEvent('download'), page.evaluate(fn)]);
      const path = join(out, engine + '-world.json');
      await file.saveAs(path);
      return readFile(path, 'utf8');
    },
  });
  if (engine === 'chromium') result.portable = await portableWorld(page);
  checkOffline({ requests, errors });
  return result;
}
const chromium = await chrome(browser => playwrightCheck(browser, 'chromium'));
if (process.argv.includes('--webkit')) {
  const { webkit } = createRequire(import.meta.url)('playwright');
  const browser = await launchReview(webkit, { headless: true });
  try {
    await record({ viewport, chromium, webkit: await playwrightCheck(browser, 'webkit') });
  } finally {
    await browser.close();
  }
} else {
  const gecko = await firefox(out, url, viewport, driver => check('firefox', driver));
  await record({ viewport, chromium, gecko });
}
