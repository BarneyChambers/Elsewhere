import assert from 'node:assert/strict';
import { join } from 'node:path';
import { checkOffline, chrome, evidence, localView, offlinePage } from './browser-review.mjs';
import { denseCamera, hardware, instrument, latencySummary } from './browser-timing.mjs';

const cameras = [
  denseCamera,
  { name: 'Street', seed: 'Halcyon', x: 0, y: -165, z: 17.25 },
  { name: 'Mountain valley', seed: 'Jacaranda', x: -6819903, y: -949452, z: 11.88 },
  { name: 'Regional', seed: 'Halcyon', x: 318015, y: 70964, z: 8.12 },
  { name: 'World', seed: 'Survey-7db42ee9', x: 944033, y: 574509, z: 4.16 },
];
const viewport = { width: 1440, height: 900 };
const passes = process.argv.includes('--sample') ? 1 : 3;
const { out, record } = await evidence('latency');

async function trial(browser, camera, pass) {
  const driver = await offlinePage(browser, viewport);
  const { page } = driver;
  const { name, ...position } = camera;
  const completed = n => page.waitForFunction(n => window.atlasReview.views.length > n,
    n, { timeout: 120000 });
  try {
    await page.addInitScript(instrument);
    await page.goto(localView(position), { timeout: 120000 });
    await completed(0);
    for (let i = 1; i <= 5; i++) {
      // Both inputs move the same distance across new ground. No reversals.
      if (i % 2) {
        await page.mouse.move(720, 450);
        await page.mouse.down();
        await page.mouse.move(605, 450);
        await page.mouse.up();
      } else await page.keyboard.press('ArrowRight');
      await completed(i);
    }
    const trace = await page.evaluate(() => window.atlasReview);
    assert.equal(trace.views.length, 6);
    for (const [i, view] of trace.views.entries()) {
      const expected = position.x + i * 115 * (100000 / 2 ** position.z);
      assert.equal(view.seed, position.seed);
      assert.ok(Math.abs(view.x - expected) < 0.01);
      assert.ok(Math.abs(view.y - position.y) < 0.01);
      assert.equal(view.z, position.z);
      if (i) {
        assert.equal(view.input, i % 2 ? 'drag' : 'key');
        assert.ok(view.panMs > 0 && view.inputAt <= view.sentAt);
      }
      assert.ok(view.receivedAt <= view.drewAt && view.drewAt <= view.readyAt);
      assert.ok(view.features > 0 || view.houses > 0);
    }
    if (pass === 0) await page.screenshot({ path: join(out, name.replaceAll(' ', '-') + '.png') });
    checkOffline(driver);
    return { name, pass: pass + 1, ...trace };
  } finally {
    await page.close();
  }
}

await chrome(async browser => {
  const trials = [];
  for (let pass = 0; pass < passes; pass++) {
    for (let i = 0; i < cameras.length; i++) {
      const camera = cameras[(i + 2 * pass) % cameras.length];
      const result = await trial(browser, camera, pass);
      trials.push(result);
      console.log(camera.name, latencySummary([result]));
    }
  }
  const byCamera = cameras.map(camera => ({
    ...camera, ...latencySummary(trials.filter(row => row.name === camera.name)),
  }));
  const summary = { chrome: browser.version(), viewport, ...hardware(),
    overall: latencySummary(trials), byCamera };
  await record({ ...summary, trials }, summary);
  if (process.argv.includes('--check') && !summary.overall.meetsTarget) process.exitCode = 1;
});
