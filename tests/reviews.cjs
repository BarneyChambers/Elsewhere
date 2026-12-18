const { launchReview } = require('../tools/check.cjs');
// Optional Playwright checks for the standalone file:// review gallery.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { resolve, join } = require('node:path');
const { pathToFileURL } = require('node:url');
const fs = require('node:fs');

(async () => {
  const browser = await launchReview(chromium, { channel: process.env.BROWSER_CHANNEL || 'chrome' });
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
      // The index contains each finding once even when several scenes show it.
      const expected = await page.evaluate(() => {
        const all = window.elsewhereReviews;
        return {
          count: all.reduce((sum, r) => sum + Object.keys(r.notes).length, 0),
          pending: all.reduce((sum, r) => sum + Object.keys(r.notes).filter(n => !r.results[n]).length, 0)
        };
      });
      const rows = page.locator('#matches button');
      await el('find-open').click();
      assert.equal(await rows.count(), expected.count);
      if (shots) await page.screenshot({ path: join(shots, 'finder-' + width + '.png') });
      await el('awaiting').check();
      assert.equal(await rows.count(), expected.pending);
      await el('awaiting').uncheck();
      await el('term').fill('nonexistent map topic');
      assert.equal(await rows.count(), 0);
      await el('term').fill('Clamaumont');
      assert.ok((await rows.count()) >= 2);
      await el('term').fill('#19');
      assert.equal(await rows.count(), 1);
      await el('term').press('ArrowDown');
      await page.keyboard.press('Enter');
      assert.ok(page.url().endsWith('#02/06-coast/19'));
      assert.match(await page.locator('#issues article p').innerText(), /775/);
      await el('back').click();
      assert.ok(page.url().endsWith('#02/06-coast'));
      assert.equal(await page.locator('#issues article').count(), 2);
      await page.keyboard.press('/');
      await el('term').fill('enclosed water');
      assert.ok((await rows.count()) >= 1);
      await el('term').fill('46');
      await el('term').press('Enter');
      assert.ok(page.url().endsWith('#03/06-coast/46'));
      await page.reload();
      assert.equal(await el('name').innerText(), 'Enclosed water');
      assert.match(await el('launch').getAttribute('href'), /x=-21448752.93&y=4039858.89/);
      assert.match(await el('ticket').getAttribute('href'), /issues\/46$/);
      await el('before').evaluate(im => im.decode());
      if (shots) await page.screenshot({ path: join(shots, 'closeup-' + width + '.png') });
      await el('back').click();
      await page.getByRole('button', { name: 'Show close-up for issue 44' }).click();
      assert.equal(await el('name').innerText(), 'School boundary');
      await el('next').click();
      assert.ok(page.url().endsWith('#03/07-airport'));
      assert.equal(await el('return').isVisible(), false);
      const detailFailures = await page.evaluate(async () => {
        const problems = [];
        for (const r of window.elsewhereReviews) {
          for (const [id, d] of Object.entries(r.closeups)) {
            const scene = r.scenes.find(s => s.issues.includes(+id));
            history.replaceState(null, '', '#' + r.id + '/' + scene.slug + '/' + id);
            window.dispatchEvent(new Event('hashchange'));
            const images = [...document.querySelectorAll('#map img')];
            await Promise.all(images.map(im => im.decode()));
            if (
              images.some(im => im.naturalWidth !== 1280 || im.naturalHeight !== 820) ||
              document.documentElement.scrollWidth > innerWidth ||
              document.querySelector('#launch').hash !== d.camera ||
              document.querySelector('#match').href !== d.url ||
              document.querySelector('#split').hidden === !!d.revision ||
              document.querySelectorAll('#issues a').length !== 1
            )
              problems.push([r.id, id]);
          }
        }
        return problems;
      });
      assert.deepEqual(detailFailures, []);
      assert.deepEqual(errors, []);
      await page.close();
      console.log('Offline gallery, all cameras, close-ups, search, slider and links OK at ' + width + ' px');
    }
  } finally {
    await browser.close();
  }
})().catch(err => {
  console.error(err);
  process.exitCode = 1;
});
