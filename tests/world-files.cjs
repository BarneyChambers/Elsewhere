const { launchReview } = require('../tools/check.cjs');
// Optional Playwright acceptance test. Builds two clean copies in a fresh
// test directory, then changes one world rule in one copy only.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const { chromium } = require('playwright');
const root = path.resolve(__dirname, '..');
const base = path.resolve(process.argv[2] || 'qa');
fs.mkdirSync(base, { recursive: true });
const dest = fs.mkdtempSync(path.join(base, 'saved-worlds-'));
const digest = b => createHash('sha256').update(b).digest('hex');
function build(folder, copy) {
  const source = path.join(dest, folder);
  if (copy)
    for (const name of ['app', 'tools', 'src', 'vendor', 'package.json']) {
      fs.cpSync(path.join(root, name), path.join(source, name), { recursive: true });
    }
  execFileSync(process.execPath, ['tools/build.mjs'], { cwd: source });
  const id = execFileSync(process.execPath, ['tools/identity.mjs', '--check'], {
    cwd: source,
    encoding: 'utf8'
  }).trim();
  const file = path.join(source, 'Elsewhere.html');
  return { file, id, bundle: digest(fs.readFileSync(file)) };
}
(async () => {
  const a = build('first', true);
  const b = build('second', true);
  assert.equal(a.id, b.id);
  assert.equal(a.bundle, b.bundle);
  const source = path.resolve(dest, 'second/src/world.js');
  const before = fs.readFileSync(source, 'utf8');
  const next = before.replace('this.s = hash(this.seed);', "this.s = hash('changed-rule/' + this.seed);");
  assert.notEqual(next, before);
  fs.writeFileSync(source, next);
  const update = build('second', false);
  assert.notEqual(a.id, update.id);
  assert.notEqual(a.bundle, update.bundle);
  const browser = await launchReview(chromium, { channel: process.env.BROWSER_CHANNEL || 'chrome' });
  const errors = [],
    network = [];
  async function open(file, width = 1200, height = 800) {
    const page = await browser.newPage({
      viewport: { width, height },
      reducedMotion: 'reduce',
      offline: true,
      acceptDownloads: true
    });
    page.setDefaultTimeout(18000);
    page.on('pageerror', e => errors.push(e.message));
    page.on('request', r => {
      if (/^https?:/i.test(r.url())) network.push(r.url());
    });
    await page.goto(pathToFileURL(file).href);
    await drawn(page);
    return page;
  }
  const drawn = p => p.locator('#map[aria-busy="false"]').waitFor();
  const options = p => p.getByRole('button', { name: 'Export', exact: true }).click();
  const camera = { x: -329.001459, y: 164.438997, z: 16.8978 };
  const seed = 'Valle ⛰ </script> <script>window.broke=1</script> 橋 & Córdoba';
  const progress = { items: ['<script>window.broke=2</script>', '缆车', 'صباح'], score: 91.248 };
  const layers = {
    labels: false,
    terrain: true,
    pois: false,
    roads: true,
    land: true,
    languages: false,
    boundaries: true,
    buildings: true,
    waterways: true
  };
  const state = { seed, options: { camera, progress, layers } };
  const check = async (p, expected) => {
    assert.equal(await p.locator('#seed').inputValue(), seed);
    const values = await p.evaluate(() => ({
      url: location.hash,
      failed: !!window.broke,
      id: Elsewhere.GENERATOR_ID,
      layers: Object.fromEntries(Array.from(document.querySelectorAll('#toggles input'), i => [i.name, i.checked]))
    }));
    assert.equal(values.failed, false);
    assert.equal(values.id, expected);
    assert.deepEqual(values.layers, layers);
    for (const [k, v] of Object.entries(camera))
      assert.equal(new URLSearchParams(values.url.slice(1)).get(k), String(v));
  };
  const load = async (p, data) => {
    const chosen = p.waitForEvent('filechooser');
    await p.locator('#open-json').press('Enter');
    await (await chosen).setFiles({ name: 'game.json', mimeType: 'application/json', buffer: Buffer.from(data) });
  };
  async function download(p, button, filename) {
    const [download] = await Promise.all([p.waitForEvent('download'), p.locator('#' + button).click()]);
    const file = path.join(dest, filename);
    await download.saveAs(file);
    return file;
  }
  async function snapshot(p) {
    return digest(
      await p.evaluate(seed => {
        const w = Elsewhere.createWorld(seed);
        return JSON.stringify(w.query([-450, 40, -210, 275], 18).map(f => [f.id, f.p, f.tags]));
      }, seed)
    );
  }
  try {
    const p = await open(a.file);
    const json = await p.evaluate(
      ({ seed, options }) => Elsewhere.saveWorld(new Elsewhere.World(seed), options),
      state
    );
    await options(p);
    await load(p, json);
    await p.locator('#export').waitFor({ state: 'hidden' });
    await drawn(p);
    await check(p, a.id);
    const geometry = await snapshot(p);
    await options(p);
    const save = await download(p, 'save-json', 'one.json');
    const file = await download(p, 'save-html', 'original.html');
    const fromDisk = fs.readFileSync(save, 'utf8');
    assert.deepEqual(JSON.parse(fromDisk).world, JSON.parse(json).world);
    assert.ok(!fs.readFileSync(file, 'utf8').includes(seed));
    await p.close();
    const changed = await open(update.file);
    assert.notEqual(await snapshot(changed), geometry);
    await options(changed);
    const initial = await changed.evaluate(() => [
      location.hash,
      document.title,
      document.querySelector('#seed').value,
      Array.from(document.querySelectorAll('#toggles input'), i => i.checked)
    ]);
    for (const [input, match] of [
      ['{', /complete/],
      [fromDisk.replace('91.248', '19.2'), /damaged/],
      [fromDisk, /matching portable HTML/]
    ]) {
      await load(changed, input);
      await changed.waitForFunction(
        text => new RegExp(text).test(document.querySelector('#world-error').textContent),
        match.source
      );
      assert.deepEqual(
        await changed.evaluate(() => [
          location.hash,
          document.title,
          document.querySelector('#seed').value,
          Array.from(document.querySelectorAll('#toggles input'), i => i.checked)
        ]),
        initial
      );
      await changed.locator('#world-error').waitFor({ state: 'visible' });
    }
    await changed.waitForTimeout(220);
    await changed.screenshot({ path: path.join(dest, 'mismatch.png') });
    await changed.close();
    const old = await open(file, 320, 589);
    await check(old, a.id);
    assert.equal(await snapshot(old), geometry);
    await options(old);
    await old.waitForTimeout(220);
    await old.screenshot({ path: path.join(dest, 'portable.png') });
    const file2 = await download(old, 'save-html', 'resaved.html');
    assert.equal(
      fs.readFileSync(file, 'utf8'),
      fs.readFileSync(file2, 'utf8'),
      'A resave must not nest HTML documents'
    );
    const json2 = await download(old, 'save-json', 'two.json');
    assert.equal(fs.readFileSync(json2, 'utf8'), fromDisk);
    await old.close();
    const last = await open(file2);
    await check(last, a.id);
    await options(last);
    await load(last, 'truncated');
    await last.locator('#world-error').waitFor({ state: 'visible' });
    await check(last, a.id);
    await load(last, fromDisk);
    await last.locator('#export').waitFor({ state: 'hidden' });
    await drawn(last);
    await check(last, a.id);
    assert.equal(await snapshot(last), geometry);
    // A portable copy must boot with the imported terrain, even if it
    // replaces a world of the same seed and the user saves again.
    for (const lakeStage of ['high', 'low']) {
      const alternate = await last.evaluate(
        ({ seed, options, lakeStage }) => Elsewhere.saveWorld(new Elsewhere.World(seed, { lakeStage }), options),
        { ...state, lakeStage }
      );
      await options(last);
      await load(last, alternate);
      await last.locator('#export').waitFor({ state: 'hidden' });
      await drawn(last);
      await options(last);
      const portable = await download(last, 'save-html', lakeStage + '.html');
      await last.keyboard.press('Escape');
      const restored = await open(portable);
      await check(restored, a.id);
      await options(restored);
      const resaved = await download(restored, 'save-json', lakeStage + '.json');
      assert.deepEqual(JSON.parse(fs.readFileSync(resaved, 'utf8')).world, JSON.parse(alternate).world);
      await restored.close();
    }
    await last.close();
    assert.deepEqual(errors, []);
    assert.deepEqual(network, []);
    const result = {
      generator: a.id,
      changed: update.id,
      bundle: a.bundle,
      geometry,
      jsonBytes: fs.statSync(save).size,
      portableBytes: fs.statSync(file2).size
    };
    fs.writeFileSync(path.join(dest, 'check.json'), JSON.stringify(result, null, 2));
    console.log(result);
    console.log(dest);
  } finally {
    await browser.close();
  }
})().catch(e => {
  console.error(e.stack?.slice(0, 1500));
  process.exitCode = 1;
});
