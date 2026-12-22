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
    // Read the labels at their painted positions. The map is a canvas, so
    // the DOM positions of the list entries do not tell us what is visible.
    await page.addInitScript(() => {
      const draw = CanvasRenderingContext2D.prototype.fillText;
      window.pinLabels = {};
      CanvasRenderingContext2D.prototype.fillText = function(text, x, y, ...rest) {
        if (this.canvas.id === 'map' && this.fillStyle === '#ffffff' && /^(?:[AB]|[0-9]{1,2})$/.test(text)) {
          const box = this.canvas.getBoundingClientRect();
          window.pinLabels[text] = [box.left + x, box.top + y];
        }
        return draw.call(this, text, x, y, ...rest);
      };
    });
    await page.goto(file);
    await ready();
    await key('p');
    await click('Nearby');
    await page.waitForFunction(() => window.pinLabels[12]);
    const pins = await page.evaluate(() => Array.from({ length: 12 }, (_, i) => window.pinLabels[i + 1]));
    for (const [i, a] of pins.entries()) {
      assert(a, 'Missing pin ' + (i + 1));
      for (const b of pins.slice(0, i)) assert(Math.hypot(a[0] - b[0], a[1] - b[1]) >= 30);
    }
    const wanted = await loc('.nearby-entry strong').nth(1).textContent();
    await page.mouse.click(...pins[1]);
    await loc('#inspect').waitFor();
    assert.equal(await loc('#picked').textContent(), wanted);
    await key('Escape');
    await click('Starting city');
    await ready();
    const status = loc('#route-status');
    const routed = () => status.filter({ hasText: /by road|on foot/ }).waitFor();
    await key('d');
    await page.mouse.click(396, 325);
    await page.mouse.click(931, 469);
    await routed();
    await loc('#journey-toggle').click();
    const guide = await loc('#directions').innerText();
    for (const restore of ['m', 'Escape']) {
      await key('m');
      assert(await loc('#directions').isHidden());
      await key('Enter');
      await key(restore);
      assert.equal(await loc('#directions').innerText(), guide);
      assert.equal(await loc('[data-travel=drive]').getAttribute('aria-pressed'), 'true');
    }
    await key('Escape');
    for (const mode of ['Drive', 'Walk']) {
      await click('Starting city');
      await key('d');
      await click(mode);
      await loc('#map').focus();
      await key('Enter');
      await key('Enter');
      assert.match(await status.textContent(), /different destination/);
      assert.match(await loc('#aim-label').textContent(), /Set destination/);
      await key('ArrowRight');
      await key('Enter');
      await routed();
      await key('Escape');
    }
    await click('Starting city');
    await page.setViewportSize({ width: 844, height: 390 });
    await ready();
    await key('d');
    await click('Drive');
    await page.evaluate(() => { window.pinLabels = {}; });
    await page.mouse.click(300, 310);
    await page.mouse.click(700, 305);
    await routed();
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const card = await loc('#directions').boundingBox();
    const tools = await loc('#tools').boundingBox();
    for (const [, y] of await page.evaluate(() => [window.pinLabels.A, window.pinLabels.B]))
      assert(y - 15 > tools.y + tools.height && y + 15 < card.y);
    await key('Escape');
    await page.setViewportSize({ width: 1366, height: 768 });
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
