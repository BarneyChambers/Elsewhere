const { launchReview } = require('../tools/check.cjs');
// Offline integration test for the parallel feature and relief workers.
const { chromium } = require('playwright');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
const assert = require('node:assert/strict');

(async () => {
  const file = pathToFileURL(path.resolve(__dirname, '../Elsewhere.html')).href;
  const camera = '#seed=Survey-7db42ee9&x=944033&y=574509&z=4.16';
  const browser = await launchReview(chromium, { channel: process.env.BROWSER_CHANNEL || 'chrome' });
  try {
    let expected;
    for (const mode of ['single', 'parallel', 'blocked', 'unavailable', 'wrongSeed', 'restart']) {
      const page = await browser.newPage({ viewport: { width: 1060, height: 754 }, offline: true });
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      page.setDefaultTimeout(9500);
      await page.addInitScript(mode => {
        const status = (window.terrainTest = { maps: [], jobs: 0, starts: 0, ended: 0 });
        Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => (mode === 'single' ? 2 : 8) });
        window.Worker = class extends Worker {
          constructor(url, opts) {
            const helper = opts?.name === 'Elsewhere terrain';
            if (helper) {
              status.starts++;
              if (mode === 'blocked') throw Error('Simulated worker creation limit');
            }
            super(url, opts);
            this.helper = helper;
            this.addEventListener('message', ({ data: q }) => {
              if (q.cmd !== 'map') return;
              if (q.error) throw Error(q.error);
              const { fs, relief } = q.payload;
              let sum = 2166136261;
              for (let i = 0; i < relief.data.length; i++) sum = Math.imul(sum ^ relief.data[i], 16777619);
              status.maps.push({ seed: q.seed, count: fs.length, raster: sum });
            });
          }
          terminate() {
            if (this.helper) status.ended++;
            super.terminate();
          }
          postMessage(q, ports) {
            if (q.cmd === 'terrain') {
              status.jobs++;
              if (mode === 'unavailable') {
                queueMicrotask(() => this.dispatchEvent(new ErrorEvent('error', { cancelable: true })));
                return;
              }
              if (mode === 'wrongSeed') {
                ports[0].postMessage({
                  id: q.id,
                  seed: 'wrong',
                  payload: { relief: { data: new Uint8Array(4) } }
                });
                ports[0].close();
                return;
              }
              if (mode === 'restart' && status.jobs === 1) return;
            }
            super.postMessage(q, ports);
          }
        };
      }, mode);
      await page.goto(file + camera);
      if (mode === 'restart') {
        await page.waitForFunction(() => terrainTest.jobs === 1);
        await page.evaluate(() => (location.hash = '#seed=NewSeed&x=12000&y=25000&z=5.1'));
      }
      await page.waitForFunction(
        () => terrainTest.maps.length && document.querySelector('#map').getAttribute('aria-busy') === 'false'
      );
      const stats = await page.evaluate(() => terrainTest);
      assert.equal(stats.maps.length, 1);
      assert.equal(stats.starts, mode === 'single' ? 0 : mode === 'restart' ? 2 : 1);
      assert.equal(stats.jobs, mode === 'single' || mode === 'blocked' ? 0 : mode === 'restart' ? 2 : 1);
      if (mode === 'restart') {
        assert.equal(stats.ended, 1);
        assert.equal(stats.maps[0].seed, 'NewSeed');
      } else {
        expected ??= stats.maps[0];
        assert.deepEqual(stats.maps[0], expected, mode);
      }
      assert.deepEqual(errors, []);
      console.log(mode, stats.maps[0]);
      await page.close();
    }
  } finally {
    await browser.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
