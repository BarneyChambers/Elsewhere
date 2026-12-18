// Exercise the built UI. Synthetic failures target only this fresh offline page.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { GENERATOR_ID } from '../src/revision.js';
import { checkOffline, chrome, evidence, localView, offlinePage } from './browser-review.mjs';

const { out, record } = await evidence('recovery');

await chrome(async browser => {
  const driver = await offlinePage(browser, { width: 900, height: 680 });
  const { page } = driver;
  await page.addInitScript(() => {
    window.fault = 'constructor';
    window.stopped = [];
    const toBlob = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function (callback, ...args) {
      if (window.fault === 'hold-png') {
        window.fault = '';
        window.finishLate = () => callback(new Blob(['late']));
      } else if (window.fault === 'null-png') {
        window.fault = '';
        callback(null);
      } else toBlob.call(this, callback, ...args);
    };
    window.Worker = class extends Worker {
      constructor(url, options) {
        if (!options?.name && window.fault === 'constructor') {
          window.fault = '';
          throw Error('Worker unavailable');
        }
        super(url, options);
        this.label = options?.name || 'map';
      }
      terminate() {
        window.stopped.push(this.label);
        super.terminate();
      }
      postMessage(q, ...args) {
        const fault = window.fault;
        if (q.cmd === 'export' && fault === 'hold-export' ||
            q.cmd === 'map' && fault === 'hold-map') {
          window.fault = '';
          return;
        }
        if (q.cmd === 'map' && ['worker', 'reply', 'messageerror'].includes(fault) ||
            q.cmd === 'export' && fault === 'export') {
          window.fault = '';
          setTimeout(() => {
            if (fault === 'reply')
              this.dispatchEvent(new MessageEvent('message', { data: { ...q, error: 'Failed' } }));
            else if (fault === 'messageerror')
              this.dispatchEvent(new MessageEvent('messageerror', { cancelable: true }));
            else this.dispatchEvent(new ErrorEvent('error', { cancelable: true }));
          }, 10);
          return;
        }
        return super.postMessage(q, ...args);
      }
    };
  });
  const force = name => page.evaluate(name => { window.fault = name; }, name);
  const visible = selector => page.locator(selector).waitFor({ state: 'visible', timeout: 15000 });
  const capture = name => page.screenshot({ path: join(out, name + '.png') });
  const hash = () => page.evaluate(() => location.hash);
  const ready = async () => {
    await page.waitForFunction(() => document.querySelector('#map').getAttribute('aria-busy') === 'false'
      && document.querySelector('#map-job').hidden && !window.fault, null, { timeout: 60000 });
    return hash();
  };
  const retry = async () => {
    await visible('#retry-map');
    assert.match(await page.textContent('#job-status'), /world|view/i);
    await page.click('#retry-map');
    return ready();
  };

  await page.goto(localView());
  await visible('#retry-map');
  await capture('blocked-worker');
  const initial = await retry();
  assert.match(initial, /Halcyon.*15\.65/);
  const retries = [];
  for (const fault of ['worker', 'reply', 'messageerror', 'hold-map']) {
    const before = await hash();
    await force(fault);
    await page.click('#plus');
    if (fault === 'hold-map') await page.click('#stop-map');
    await visible('#retry-map');
    const target = await hash();
    assert.notEqual(target, before);
    assert.match(target, /Halcyon/);
    assert.equal(await retry(), target);
    retries.push({ fault, target });
  }
  const original = await hash();
  await page.click('[data-panel=export]');
  await page.selectOption('#format', 'geojson');
  await page.selectOption('#extent', '1000');
  let downloads = 0;
  page.on('download', () => { downloads++; });
  await force('hold-export');
  await page.click('#save');
  await page.click('#cancel-export');
  assert.match(await page.textContent('#export-status'), /cancelled/i);
  assert.equal(await hash(), original);
  await force('export');
  await page.click('#save');
  await page.waitForFunction(() => /retry/i.test(document.querySelector('#export-status').textContent));
  assert.equal(downloads, 0);
  assert.equal(await hash(), original);
  await capture('interrupted-export');
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#save')]);
  const path = join(out, 'retry.geojson');
  await download.saveAs(path);
  const data = JSON.parse(await readFile(path, 'utf8'));
  assert.equal(data.type, 'FeatureCollection');
  assert.equal(data.generatorId, GENERATOR_ID);
  assert.ok(data.features.length > 0);
  assert.equal(downloads, 1);
  assert.equal(await hash(), original);
  await page.selectOption('#format', 'png');
  await force('hold-png');
  await page.click('#save');
  await page.click('#cancel-export');
  await force('null-png');
  await page.click('#save');
  assert.match(await page.textContent('#export-status'), /retry/i);
  await page.evaluate(() => window.finishLate());
  const [png] = await Promise.all([page.waitForEvent('download'), page.click('#save')]);
  const image = join(out, 'retry.png');
  await png.saveAs(image);
  assert.equal((await readFile(image)).readUInt32BE(0), 0x89504e47);
  assert.equal(downloads, 2);
  assert.equal(await hash(), original);
  const file = page.locator('#world-file');
  await file.setInputFiles({ name: 'broken.json', mimeType: 'application/json', buffer: Buffer.from('{') });
  await visible('#world-error');
  assert.match(await page.textContent('#world-error'), /complete Elsewhere save/);
  assert.equal(await hash(), original);
  await capture('invalid-save');
  const [save] = await Promise.all([page.waitForEvent('download'), page.click('#save-json')]);
  const world = join(out, 'recovered-world.json');
  await save.saveAs(world);
  await file.setInputFiles(world);
  await page.waitForFunction(() => document.querySelector('#export').hidden);
  assert.equal(await ready(), original);
  assert.equal(downloads, 3);
  const stopped = await page.evaluate(() => window.stopped);
  assert.ok(stopped.filter(name => name === 'Elsewhere export').length >= 3);
  await capture('restored');
  checkOffline(driver);
  await record({ chrome: browser.version(), initial, retries, restored: original,
    features: data.features.length, downloads, stopped, errors: driver.errors, requests: driver.requests });
});
