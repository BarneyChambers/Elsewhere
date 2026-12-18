const { launchReview } = require('../tools/check.cjs');
// Run after node tools/build.mjs with Playwright and Chrome available.
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

const cameras = [
  ['Survey-df32731b', -129926.55, 267042.79, 17.55, 'pois', /man_madecrane/, /man_madepier/],
  ['Halcyon', -29.249, -200.41, 18.37, 'pois', /amenitycafe/, /buildingretail/],
  ['Survey-e2aaec5f', 6396382.29, 3563740.7, 13.62, 'roads', /railwayrail/],
  ['Survey-d0d10597', -1380901.05, 3218973.3, 11.6, 'waterways', /waterwayriver/],
  ['Halcyon', 11.62, -450.32, 16.13, 'waterways', /waterwayriver/]
];

(async () => {
  const file = pathToFileURL(path.resolve(__dirname, '../Elsewhere.html')).href;
  const browser = await launchReview(chromium, { channel: process.env.BROWSER_CHANNEL || 'chrome' });
  try {
    const page = await browser.newPage({ viewport: { width: 1250, height: 835 }, offline: true });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const map = page.locator('#map[aria-busy="false"]');
    const button = name => page.getByRole('button', { name, exact: true });
    const close = () => page.keyboard.press('Escape');
    const paint = () =>
      page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
    async function centre() {
      // The same point must be redrawn as well as removed from hit testing.
      await paint();
      const pixels = await map.evaluate(canvas => {
        const d = canvas.getContext('2d').getImageData(canvas.width / 2 - 12, canvas.height / 2 - 12, 24, 24);
        return Array.from(d.data);
      });
      const b = await map.boundingBox();
      await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
      await paint();
      const tags = (await page.locator('#inspect').isVisible()) ? await page.locator('#tags').textContent() : '';
      await close();
      return { pixels, tags };
    }
    for (const [seed, x, y, z, layer, visible, underlying] of cameras) {
      await page.goto('about:blank');
      await page.goto(file + '#seed=' + seed + '&x=' + x + '&y=' + y + '&z=' + z);
      await map.waitFor();
      const first = await centre();
      assert.match(first.tags, visible);
      await button('Layers').click();
      const toggle = page.locator('input[name=' + layer + ']');
      await toggle.uncheck();
      await close();
      const hidden = await centre();
      assert.doesNotMatch(hidden.tags, visible);
      if (underlying) assert.match(hidden.tags, underlying);
      assert.ok(
        first.pixels.some((v, i) => v !== hidden.pixels[i]),
        'No repaint in ' + seed + ' at ' + z
      );
      await button('Layers').click();
      await button('Show all layers').click();
      assert.ok(await toggle.isChecked());
      await close();
      assert.match((await centre()).tags, visible);
      console.log('Hide, inspect and restore', seed, z, layer);
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
