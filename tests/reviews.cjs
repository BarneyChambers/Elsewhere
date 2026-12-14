// Optional Playwright checks for the standalone file:// review gallery.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { resolve, join } = require('node:path');
const { pathToFileURL } = require('node:url');
const fs = require('node:fs');

(async () => {
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome' });
  const dir = resolve(__dirname, '../docs/reviews');
  const base = pathToFileURL(join(dir, 'index.html')).href;
  const shots = process.argv[2];
  if (shots) fs.mkdirSync(shots, { recursive: true });
  try {
    for (const [width, height] of [
      [1440, 960],
      [390, 844],
      [320, 640]
    ]) {
      const page = await browser.newPage({ viewport: { width, height }, offline: true, hasTouch: width < 600 });
      const errors = [];
      page.setDefaultTimeout(6000);
      page.on('pageerror', e => errors.push(e.message));
      page.on('requestfailed', req => errors.push(req.url()));
      page.on('request', req => {
        if (/^https?:/.test(req.url())) errors.push(req.url());
      });
      const el = id => page.locator('#' + id);
      await page.goto(base + '#02/06-coast');
      await el('map').waitFor();
      assert.equal(await el('name').innerText(), 'Clamaumont');
      assert.ok((await el('match').getAttribute('href')).startsWith('https://openmaptiles.org/'));
      assert.ok((await el('launch').getAttribute('href')).startsWith('../../Elsewhere.html#seed=Survey-'));
      assert.equal(await page.locator('#issues a').count(), 2);
      assert.equal(await el('round').inputValue(), '02');
      assert.equal(await page.locator('#list button').count(), 10);
      if (shots) await page.screenshot({ path: join(shots, 'gallery-' + width + '.png') });
      await el('split').focus();
      await page.keyboard.press('ArrowRight');
      assert.equal(await el('split').inputValue(), '50.5');
      await page.locator('[data-size="0"]').click();
      assert.equal(await el('split').inputValue(), '0');
      assert.match(await el('full').getAttribute('href'), /06-coast-after\.webp$/);
      await page.locator('[data-size="100"]').click();
      assert.equal(await el('split').inputValue(), '100');
      const bounds = await el('split').boundingBox();
      const x = bounds.x + bounds.width / 3,
        y = bounds.y + bounds.height / 2;
      if (width < 600) await page.touchscreen.tap(x, y);
      else await page.mouse.click(x, y);
      assert.ok(Math.abs(Number(await el('split').inputValue()) - 33) < 3);
      await el('filter').check();
      assert.equal(await page.locator('#list button').count(), 7);
      await el('next').click();
      assert.ok(page.url().endsWith('#02/07-station'));
      await el('prev').click();
      await el('filter').uncheck();
      await el('round').selectOption('01');
      assert.ok(page.url().endsWith('#01/06-coast'));
      await page.locator('#list button').first().click();
      await el('prev').click();
      assert.ok(page.url().endsWith('#01/10-street'));
      const results = await page.evaluate(async () => {
        const failures = [];
        for (let r of window.elsewhereReviews) {
          const picker = document.querySelector('#round');
          picker.value = r.id;
          picker.dispatchEvent(new Event('change'));
          const list = [...document.querySelectorAll('#list button')];
          for (let i = 0; i < list.length; i++) {
            list[i].click();
            const p = r.scenes[i];
            const imgs = [...document.querySelectorAll('#map img')];
            await Promise.all(imgs.map(img => img.decode()));
            if (
              imgs.some(img => img.naturalWidth !== 1280 || img.naturalHeight !== 820) ||
              document.documentElement.scrollWidth > innerWidth ||
              document.querySelector('#launch').hash !== p.camera ||
              document.querySelector('#match').href !== p.url ||
              document.querySelectorAll('#issues a').length !== p.issues.length
            )
              failures.push([r.id, p.slug, document.documentElement.scrollWidth, innerWidth]);
          }
        }
        return failures;
      });
      assert.deepEqual(results, []);
      assert.deepEqual(errors, []);
      await page.close();
      console.log('Offline gallery, all cameras, slider, filters and links OK at ' + width + ' px');
    }
  } finally {
    await browser.close();
  }
})().catch(err => {
  console.error(err);
  process.exitCode = 1;
});
