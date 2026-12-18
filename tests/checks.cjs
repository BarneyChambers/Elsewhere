const { launchReview } = require('../tools/check.cjs');
// Offline checks for the survey evidence and camera links.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs'),
  path = require('node:path');
const { pathToFileURL } = require('node:url');
(async () => {
  const shots = process.argv[2];
  if (shots) fs.mkdirSync(shots, { recursive: true });
  const browser = await launchReview(chromium, { channel: process.env.BROWSER_CHANNEL || 'chrome' });
  const url = pathToFileURL(path.resolve(__dirname, '../docs/reviews/checks.html')).href;
  try {
    for (const width of [1440, 830, 390, 320]) {
      const page = await browser.newPage({
        offline: true,
        viewport: { width, height: 970 },
        hasTouch: width < 600
      });
      page.setDefaultTimeout(9000);
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      page.on('requestfailed', r => errors.push(r.url()));
      await page.goto(url);
      await page.locator('.metric').first().waitFor();
      assert.equal(await page.locator('.metric').count(), 7);
      const check = async () =>
        page.evaluate(async () => {
          const original = document.querySelector('#proof');
          const image = original.querySelector('img');
          await image.decode();
          const href = document.querySelector('#inspect').getAttribute('href') || '';
          const menu = document.querySelector('#witness');
          const active = document.querySelectorAll('.metric[aria-pressed=true]');
          const ok = !!(
            document.documentElement.scrollWidth <= innerWidth &&
            image.naturalWidth === 1280 &&
            active.length === 1 &&
            original.hash.endsWith('/' + document.querySelector('#issue').textContent.match(/\d+/)[0]) &&
            (document.querySelector('#witnesses').hidden ||
              (menu.options.length && href.includes(menu.selectedOptions[0].text.split(' · ')[1])))
          );
          return ok ? null : [location.hash, document.documentElement.scrollWidth, innerWidth, href];
        });
      assert.equal(await check(), null);
      if (shots) await page.screenshot({ path: path.join(shots, 'checks-' + width + '.png'), fullPage: true });
      for (const group of ['fixed', 'rotating']) {
        await page.locator('#' + group).click();
        for (const metric of await page.locator('.metric').all()) {
          await metric.click();
          const options = await page.locator('#witness option').count();
          if (options > 1 && (await page.locator('#witness').isVisible()))
            await page.locator('#witness').selectOption({ index: options - 1 });
          assert.equal(await check(), null);
        }
      }
      await page.goto(url + '#07/rotating/marina');
      await page.waitForFunction(
        () => document.querySelector('[data-key=marina]')?.getAttribute('aria-pressed') === 'true'
      );
      assert.equal(await check(), null);
      if (shots && width === 1440) await page.screenshot({ path: path.join(shots, 'fresh.png'), fullPage: true });
      await page.reload();
      assert.equal(await check(), null);
      await page.locator('#proof').click();
      assert.ok(page.url().endsWith('#07/06-coast/90'));
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      await page.locator('.checks-link').click();
      await page.locator('#picture').waitFor();
      assert.deepEqual(errors, []);
      console.log(width, 'OK');
      await page.close();
    }
  } finally {
    await browser.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
