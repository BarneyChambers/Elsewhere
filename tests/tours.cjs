// Optional offline viewer check for filtered and unfiltered lists.
const { chromium } = require('playwright');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const assert = require('node:assert/strict');

(async () => {
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome' });
  try {
    for (const [width, height] of [
      [1280, 820],
      [390, 844]
    ]) {
      const page = await browser.newPage({ viewport: { width, height }, hasTouch: width < 600, offline: true });
      const loc = s => page.locator(s),
        errors = [];
      page.setDefaultTimeout(15000);
      page.on('pageerror', e => errors.push(e.message));
      const url = pathToFileURL(path.resolve(__dirname, '../Elsewhere.html')).href;
      await page.goto(url + '#seed=Survey-85ebdbf6&x=0&y=0&z=15');
      await loc('[data-panel=places]').click();
      await loc('#landmark-tour').click();
      const input = loc('#search'),
        rows = loc('.landmark-entry');
      await rows.first().waitFor();
      assert.ok((await rows.count()) >= 6);
      await input.fill('Palace');
      assert.equal(await rows.count(), 1);
      assert.ok(await loc('#nearby-options').isHidden());
      await input.fill("Palais d'Aumy");
      assert.equal(await rows.locator('strong').textContent(), 'Palais d’Aumy');
      await input.press('Enter');
      await loc('#inspect').waitFor();
      assert.equal(await loc('#picked').textContent(), 'Palais d’Aumy');
      await loc('#return-results').click();
      assert.equal(await input.inputValue(), "Palais d'Aumy");
      assert.equal(await rows.count(), 1);
      await input.fill('Impossible result 721');
      assert.equal(await rows.count(), 0);
      await input.press('Enter');
      assert.ok((await loc('#place-list').innerText()).includes('No matching landmarks'));
      await page.getByRole('button', { name: 'Back to all places' }).click();
      assert.equal(await input.inputValue(), '');
      await loc('#district-tour').click();
      await loc('#place-list .place').first().waitFor();
      const title = await loc('#place-list .place strong').first().textContent();
      await input.fill(title);
      assert.ok((await loc('#place-list .place strong').allTextContents()).includes(title));
      await loc('[data-mode=explore]').click();
      await input.fill('cafes');
      await loc('.nearby-entry').first().waitFor();
      assert.deepEqual(errors, []);
      console.log(width, 'px · tour search, selection, return, districts, nearby');
      await page.close();
    }
  } finally {
    await browser.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
