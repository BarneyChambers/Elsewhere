import { launchReview } from './check.cjs';
// Print ten deterministic map views, or render them locally into a new folder.
// Archived reviews use the recorded coordinates even if the world changes.
import { readFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import checkMapText from '../tests/map-text.cjs';
import { surveyPlan } from './continuity-audit.mjs';
import { drawCamera } from './survey-locations.mjs';

const args = process.argv.slice(2);
const replay = args.at(-1) === '--replay';
if (replay) args.pop();
const round = Number(args[0]);
if (!Number.isSafeInteger(round) || round < 1 || args.length > 2) {
  throw Error('Usage: node tools/review.mjs ROUND [NEW_DIRECTORY] [--replay]');
}
const root = fileURLToPath(new URL('../', import.meta.url));
const manifest = join(root, 'docs', 'reviews', String(round).padStart(2, '0'), 'locations.json');
const recorded = existsSync(manifest);
const picks = recorded
  ? JSON.parse(readFileSync(manifest, 'utf8')).picks
  : Array.from({ length: 10 }, (_, i) => drawCamera(round, i));
if (picks.length !== 10) throw Error('Expected ten cameras');
if (replay) {
  if (!recorded) throw Error('Choose an archived round to replay earlier fixes');
  for (const item of surveyPlan(round, 0, true)) {
    if (item.source !== 'replay') continue;
    const { seed, x, y, z } = item;
    const slug = 'replay-' + (item.issue ? item.issue + '-' + item.file : item.label.replace('/', '-'));
    const camera = '#seed=' + encodeURIComponent(seed) + '&x=' + x + '&y=' + y + '&z=' + z;
    picks.push({ ...item, slug, camera });
  }
}
if (new Set(picks.map(p => p.slug)).size !== picks.length) throw Error('Repeated camera filename');
for (const pick of picks) {
  if (!/^(?:\d\d|replay)-[a-z0-9-]+$/.test(pick.slug) || !pick.camera.startsWith('#seed='))
    throw Error('Invalid view');
  console.log(pick.slug, pick.name, pick.camera);
}
if (args[1]) {
  const dir = resolve(args[1]),
    atlas = join(root, 'Elsewhere.html');
  if (existsSync(dir)) throw Error('Select a new directory to preserve previous renders.');
  if (!existsSync(atlas)) throw Error('Build Elsewhere.html first with node tools/build.mjs');
  const { chromium } = createRequire(import.meta.url)('playwright');
  const browser = await launchReview(chromium, { channel: process.env.BROWSER_CHANNEL || 'chrome' });
  const digest = b => createHash('sha256').update(b).digest('hex');
  const bundle = digest(readFileSync(atlas));
  const records = [];
  try {
    mkdirSync(dir, { recursive: true });
    const page = await browser.newPage({
      viewport: { width: 1280, height: 820 },
      deviceScaleFactor: 1,
      offline: true
    });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => {
      if (m.type() === 'error') errors.push(m.text());
    });
    await page.addInitScript(checkMapText);
    // A preview can arrive first. Wait for the full map and two paint frames.
    await page.addInitScript(() => {
      window.Worker = class extends window.Worker {
        constructor(...args) {
          super(...args);
          this.addEventListener('message', ({ data }) => {
            if (data.cmd === 'map') window.lastMap = { seed: data.seed, error: data.error };
          });
        }
      };
    });
    for (const pick of picks) {
      await page.goto('about:blank');
      await page.goto(pathToFileURL(atlas).href + pick.camera);
      await page.waitForFunction(() => window.lastMap && document.querySelector('#progress').hidden, null, {
        timeout: 90000
      });
      await page.evaluate(() => document.fonts.ready);
      const state = await page.evaluate(
        () =>
          new Promise(done =>
            requestAnimationFrame(() =>
              requestAnimationFrame(() => {
                done({ ...window.lastMap, hash: location.hash });
              })
            )
          )
      );
      const check = new URLSearchParams(state.hash.slice(1));
      if (
        state.seed !== pick.seed ||
        state.error ||
        errors.length ||
        ['x', 'y', 'z'].some(k => !check.has(k) || Number(check.get(k)) !== pick[k])
      ) {
        throw Error('Camera mismatch for ' + pick.slug + ': ' + JSON.stringify({ state, errors }));
      }
      const png = await page.screenshot({ path: join(dir, pick.slug + '.png') });
      records.push({ ...pick, pngSHA256: digest(png) });
      console.log('Rendered ' + pick.slug);
    }
    if (digest(readFileSync(atlas)) !== bundle) throw Error('Viewer changed during capture');
    writeFileSync(
      join(dir, 'cameras.json'),
      JSON.stringify(
        { round, recorded, replay, bundleSHA256: bundle, captured: new Date().toISOString(), picks: records },
        null,
        2
      ) + '\n'
    );
  } finally {
    await browser.close();
  }
}
