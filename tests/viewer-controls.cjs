const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const { launchReview } = require('../tools/check.cjs');

// Replay the same controls used by the standalone viewer and the smaller
// frame in the game. No network, clipboard permission or saved game needed.
(async () => {
  const browser = await launchReview(chromium, { channel: process.env.BROWSER_CHANNEL || 'chrome' });
  const file = pathToFileURL(path.resolve(__dirname, '../Elsewhere.html')).href;
  const page = await browser.newPage({
    offline: true,
    reducedMotion: 'reduce',
    viewport: { width: 1366, height: 768 }
  });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const loc = selector => page.locator(selector);
  const key = k => page.keyboard.press(k);
  const click = name => page.getByRole('button', { name, exact: true }).click();
  const ready = () => loc('#map[aria-busy="false"]').waitFor();
  try {
    await page.goto(file);
    await ready();
    await key('l');
    for (const language of [true, false]) {
      await loc('#toggles input').evaluateAll((inputs, language) => {
        for (const box of inputs) {
          const on = box.name === 'languages' && language;
          if (box.checked !== on) box.click();
        }
      }, language);
      await click('Show all layers');
      assert.equal(await loc('#toggles input:checked').count(), 9);
    }
    await key('Escape');
    await key('e');
    await loc('#trail-editor summary').click();
    for (let i = 0; i < 3; i++) await click('Add centre');
    await loc('#trail-stops li').first().getByRole('button', { name: 'Remove' }).click();
    await click('Add centre');
    const names = () => loc('#trail-stops li button:first-child').allTextContents();
    const stops = await names();
    assert.equal(new Set(stops).size, 3);
    await loc('#trail-stop').fill('Unfinished name');
    await click('Close export');
    await key('r');
    assert.notEqual(await loc('#seed').inputValue(), 'Halcyon');
    await loc('#seed').fill('Halcyon');
    await loc('#seed').press('Enter');
    await click('Export');
    assert.deepEqual(await names(), stops);
    assert.equal(await loc('#trail-stop').inputValue(), 'Unfinished name');
    await key('Escape');
    await ready();
    for (const height of [390, 326]) {
      await page.setViewportSize({ width: 844, height });
      await click('Copy view link');
      const dialog = await loc('#share-view').boundingBox();
      for (const name of ['Cancel', 'Copy link']) {
        const button = await page.getByRole('button', { name, exact: true }).boundingBox();
        assert(button.y >= dialog.y && button.y + button.height <= dialog.y + dialog.height, name);
      }
      await click('Cancel');
    }
    await page.setViewportSize({ width: 1366, height: 768 });
    await click('Live streets');
    for (const preset of ['Night', 'Morning', 'Rush hour']) {
      await click(preset);
      await click('Visit Briar at rush hour');
      assert.equal(await loc('#seed').inputValue(), 'Briar-AFCQWT');
      assert.equal(await loc('#flow-clock').textContent(), '17:30');
      assert.equal(await loc('#flow-presets [aria-pressed=true]').textContent(), 'Rush hour');
    }
    assert.deepEqual(errors, []);
    console.log('Offline viewer controls verified.');
  } finally {
    await page.close();
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
