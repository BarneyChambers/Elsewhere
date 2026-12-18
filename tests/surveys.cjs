const { launchReview } = require('../tools/check.cjs');
// Confirm that survey controls, position and overlays use the game model.
const assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
(async () => {
  const dir = path.resolve(process.argv[2] || 'qa/survey');
  fs.mkdirSync(dir, { recursive: true });
  const file = pathToFileURL(path.resolve(__dirname, '../Elsewhere.html')).href;
  const browser = await launchReview(chromium, { channel: process.env.BROWSER_CHANNEL || 'chrome' });
  try {
    for (const [seed, width, height, x, y, z] of [
      ['Survey-d0d10597', 1440, 900, -1380901.05, 3218973.3, 11.6],
      ['Jacaranda', 1440, 900, -6819810.56, -948928.52, 15.45],
      ['Jacaranda', 390, 760, -6819810.56, -948928.52, 15.45],
      ['barney', 390, 760, null, null, 13.3],
      ['Halcyon', 320, 618, null, null, 13.3]
    ]) {
      const page = await browser.newPage({ offline: true, viewport: { width, height }, reducedMotion: 'reduce' });
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      page.on('request', req => {
        if (/^https?:/.test(req.url())) errors.push(req.url());
      });
      page.setDefaultTimeout(25000);
      const { World } = await import('../src/index.js');
      const w = new World(seed),
        reach =
          seed === 'Jacaranda'
            ? 'brook/-236/326/4824/fall'
            : seed.startsWith('Survey')
              ? 'river/178/-103'
              : 'river/0/0';
      const r = w.riverProfile(reach),
        [cx, cy] = x === null ? r.points[120].p : [x, y];
      const fragment = '#seed=' + seed + '&x=' + cx.toFixed(2) + '&y=' + cy.toFixed(2) + '&z=' + z;
      await page.goto(file + fragment);
      const loc = id => page.locator('#' + id);
      const wait = () => page.locator('#map[aria-busy="false"]').waitFor();
      const snap = async id => {
        await wait();
        await page.evaluate(() => document.fonts.ready);
        await page.screenshot({
          path: path.join(dir, seed + (seed === 'Jacaranda' ? '-' + width : '') + '-' + id + '.png')
        });
      };
      await wait();
      const rect = await loc('map').boundingBox();
      const centre = [rect.x + rect.width / 2, rect.y + rect.height / 2];
      await page.mouse.click(...centre);
      await snap('original');
      await loc('trace-river').waitFor({ timeout: 4000 });
      const itinerary = w.traceRiver(reach);
      if (seed === 'Jacaranda') {
        assert.match(await loc('kind').innerText(), /Waterfall · 17 m drop/);
        assert.ok(itinerary.sections.some(s => s.startIndex > 0));
      }
      const startCamera = page.url().split('#')[1];
      const before = await loc('river-distance').textContent();
      await loc('trace-river').click();
      await page.waitForFunction(s => location.hash.slice(1) !== s, startCamera);
      await snap('course');
      const summary = await loc('kind').innerText();
      const target = itinerary.receiver === 'ocean' ? 'Coast' : 'Lake';
      assert.ok(summary.toLowerCase().includes(target.toLowerCase()), summary + ' / ' + target);
      const expected = Number((itinerary.metres / 1000).toFixed(2)).toLocaleString('en-GB') + ' km';
      assert.ok(summary.includes(expected));
      assert.ok(await loc('tag-group').isHidden());
      const jumps = [
        ['source', itinerary.sections[0].from],
        ['outlet', itinerary.sections.at(-1).to]
      ];
      for (const [name, position] of jumps) {
        await loc('trace-' + name).click();
        await page.waitForFunction(([x, y]) => {
          const params = new URLSearchParams(location.hash.slice(1));
          return Math.hypot(Number(params.get('x')) - x, Number(params.get('y')) - y) < 0.01;
        }, position);
        await wait();
        assert.equal(await loc('river-distance').textContent(), name === 'source' ? '0 m' : expected);
        assert.ok(await loc('inspect').isVisible());
      }
      await loc('trace-fit').click();
      await loc('trace-river').click();
      await wait();
      assert.equal(before, await loc('river-distance').textContent());
      assert.ok(await loc('trace-nodes').isHidden());
      await page.keyboard.press('Escape');
      await page.keyboard.press('s');
      await loc('ground-data').waitFor();
      assert.match(await loc('ground-data').innerText(), /Fresh water/);
      await page.keyboard.press('Escape');
      await page.goto(file + '#seed=Survey-5be1e0a0&x=-261269&y=684849&z=15.11');
      await page.waitForFunction(() => document.getElementById('seed').value === 'Survey-5be1e0a0');
      await wait();
      await page.getByRole('button', { name: 'Places', exact: true }).click();
      await page.getByRole('button', { name: 'Biomes', exact: true }).click();
      await loc('survey-centre').click();
      await snap('desert');
      assert.match(await loc('ground-data').innerText(), /Sandy/);
      assert.ok(await loc('ground').evaluate(el => el.open));
      assert.equal(await loc('inspect').evaluate(el => el.scrollWidth > el.clientWidth + 1), false);
      await page.keyboard.press('Escape');
      await page.keyboard.down('Shift');
      await page.mouse.click(...centre);
      await page.keyboard.up('Shift');
      assert.match(await loc('ground-data').innerText(), /Crop potential/);
      assert.ok(await loc('ground').isVisible());
      assert.deepEqual(errors, []);
      console.log(width, seed, summary, 'profiles, terrain, shortcuts, offline OK');
      await page.close();
    }
  } finally {
    await browser.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
