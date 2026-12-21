// Compare the same town at regional, neighbourhood and street scales.
// Review the screenshots for collisions and script quality as well as
// checking the actual strings painted on the final canvas.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { chrome, evidence, localView, offlinePage, checkOffline } from './browser-review.mjs';
import { World } from '../src/index.js';
import checkText from '../tests/map-text.cjs';

const { out, record } = await evidence('labels');
const world = new World('Halcyon');
const towns = world.languageDestinations();
const rows = [];
await chrome(async browser => {
  const session = await offlinePage(browser, { width: 780, height: 540 }, { reducedMotion: 'reduce' });
  const { page } = session;
  await page.addInitScript(checkText);
  await page.addInitScript(() => {
    const original = CanvasRenderingContext2D.prototype.fillText;
    window.painted = [];
    CanvasRenderingContext2D.prototype.fillText = function(value, x, y, ...args) {
      const p = this.getTransform().transformPoint({ x, y });
      window.painted.push([String(value), Math.round(p.x), Math.round(p.y)]);
      return original.call(this, value, x, y, ...args);
    };
    window.Worker = class extends window.Worker {
      constructor(...args) {
        super(...args);
        this.addEventListener('message', ({ data }) => {
          if (data.cmd !== 'map') return;
          window.painted = [];
          window.mapDone = data.seed;
        });
      }
    };
  });
  for (const code of ['en', 'ar', 'fr', 'de', 'hi', 'it', 'ja', 'zh', 'ru', 'es']) {
    const town = towns.find(t => t.language.code === code);
    const [x,y] = town.p;
    for (const z of [10.5, 14.5, 17.5]) {
      await page.goto('about:blank');
      await page.goto(localView({ seed: world.seed, x, y, z }));
      await page.waitForFunction(() => window.mapDone && document.querySelector('#map').getAttribute('aria-busy') === 'false');
      await page.evaluate(() => document.fonts.ready);
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const state = await page.evaluate(() => ({ hash: location.hash, seed: window.mapDone, labels: window.painted }));
      assert.equal(state.seed, world.seed);
      assert.ok(state.labels.length);
      const name = code + '-' + z;
      await page.screenshot({ path: join(out, name + '.png') });
      rows.push({ name, ...state });
      console.log(name, state.labels.length);
      if (code === 'en' && z === 17.5)
        assert.equal(state.labels.filter(([text]) => text === 'Northwick').length, 1, 'Duplicate station name');
    }
  }
  checkOffline(session);
  await page.close();
});
await record(rows, { cameras: rows.length });
