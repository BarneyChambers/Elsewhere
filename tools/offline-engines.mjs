// Run after node tools/build.mjs. Both engines open the exact release file.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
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
      assert.equal(query.get('x'), '0.00');
      assert.equal(query.get('y'), '-165.00');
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

const chromium = await chrome(async browser => {
  const { page, requests, errors } = await offlinePage(browser, viewport);
  await page.goto(url);
  return check('chromium', {
    version: browser.version(), requests, errors,
    evaluate: fn => page.evaluate(fn),
    screenshot: path => page.screenshot({ path }),
    download: async fn => {
      const [file] = await Promise.all([page.waitForEvent('download'), page.evaluate(fn)]);
      const path = join(out, 'chromium-world.json');
      await file.saveAs(path);
      return readFile(path, 'utf8');
    },
  });
});
const gecko = await firefox(out, url, viewport, driver => check('firefox', driver));
await record({ viewport, chromium, gecko });
