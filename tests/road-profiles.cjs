const { launchReview } = require('../tools/check.cjs');
// Check that the featured camera selects a real switchback in the same
// offline seed, and that following its elevation trace moves the cursor.
const assert = require('node:assert/strict');
const fs = require('node:fs'),
  path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
(async () => {
  const file = pathToFileURL(path.resolve(__dirname, '../Elsewhere.html')).href;
  const dir = path.resolve(process.argv[2] || 'qa/passes');
  fs.mkdirSync(dir, { recursive: true });
  const browser = await launchReview(chromium, { channel: process.env.BROWSER_CHANNEL || 'chrome' });
  try {
    for (const [seed, width, height] of [
      ['barney', 1440, 900],
      ['Halcyon', 390, 760],
      ['London', 320, 618]
    ]) {
      const page = await browser.newPage({ offline: true, viewport: { width, height } });
      const issues = [];
      page.on('pageerror', e => issues.push(e.message));
      page.on('console', m => {
        if (m.type() === 'error') issues.push(m.text().slice(0, 180));
      });
      page.on('request', q => {
        if (/^https?:/.test(q.url())) issues.push(q.url());
      });
      page.setDefaultTimeout(23000);
      await page.goto(file + '#seed=' + seed + '&x=0&y=-165&z=12.6');
      const loaded = () => page.locator('#map[aria-busy="false"]').waitFor();
      await loaded();
      await page.getByRole('button', { name: 'Places', exact: true }).click();
      const target = page.locator('#mountain-tour');
      await target.waitFor();
      await page.evaluate(() =>
        Promise.all(
          document
            .getAnimations()
            .filter(a => a.effect.getTiming().iterations !== Infinity)
            .map(a => a.finished)
        )
      );
      const clipped = await page
        .locator('.tours button')
        .evaluateAll(buttons =>
          buttons
            .filter(el => el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)
            .map(el => el.textContent)
        );
      await page.screenshot({ path: path.join(dir, seed + '-menu.png') });
      console.log(seed, 'menu clipping', clipped);
      await target.click();
      const road = page
        .locator('#places button.place')
        .filter({ hasText: /hairpin/ })
        .first();
      await road.waitFor();
      const name = await road.locator('strong').textContent();
      await page.screenshot({ path: path.join(dir, seed + '-list.png') });
      await road.click();
      await page.waitForFunction(
        () => !document.getElementById('places').matches(':not([hidden])') && location.hash.includes('z=14.')
      );
      await loaded();
      await page.waitForFunction(() => document.fonts.status === 'loaded');
      const box = await page.locator('#map').boundingBox();
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      const inspect = page.locator('#inspect');
      await inspect.waitFor();
      await page.evaluate(() =>
        Promise.all(
          document
            .getAnimations()
            .filter(a => a.effect.getTiming().iterations !== Infinity)
            .map(a => a.finished)
        )
      );
      const chosen = await page.locator('#picked').textContent();
      console.log(seed, name, chosen, (await inspect.textContent()).replace(/\s+/g, ' ').slice(0, 135));
      await page.screenshot({ path: path.join(dir, seed + '-chart.png') });
      const slider = page.getByRole('slider', { name: 'Distance along this road' });
      await slider.waitFor();
      assert.ok(name.includes(chosen) || chosen.includes(name.split(' · ').at(-1)), name + ' vs ' + chosen);
      const before = await slider.getAttribute('aria-valuetext');
      assert.match(before, /ground slope/);
      await slider.press('Home');
      await slider.press('ArrowRight');
      const after = await slider.getAttribute('aria-valuetext');
      assert.notEqual(before, after);
      assert.ok(await inspect.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
      assert.deepEqual(clipped, []);
      assert.deepEqual(issues, []);
      await page.close();
    }
  } finally {
    await browser.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
