const { launchReview } = require('../tools/check.cjs');
// Optional offline viewer test. Requires Playwright and a Chrome installation.
const { chromium } = require('playwright');
const path = require('node:path'),
  fs = require('node:fs');
const { pathToFileURL } = require('node:url');
const assert = require('node:assert/strict');

(async () => {
  const root = path.resolve(process.argv[2] || 'qa');
  fs.mkdirSync(root, { recursive: true });
  const url = pathToFileURL(path.resolve(__dirname, '../Elsewhere.html')).href;
  const browser = await launchReview(chromium, { channel: process.env.BROWSER_CHANNEL || 'chrome' });
  try {
    for (const [width, height] of [
      [1440, 900],
      [390, 844]
    ]) {
      const page = await browser.newPage({ viewport: { width, height }, hasTouch: width < 600, offline: true });
      const errors = [];
      page.on('pageerror', e => {
        errors.push(e.stack);
        console.log(e.stack);
      });
      const loc = s => page.locator(s),
        click = s => loc(s).click(),
        snap = s =>
          page.screenshot({ animations: 'disabled', path: path.join(root, 'atlas-' + width + '-' + s + '.png') });
      const ready = async () => {
        await loc('#map[aria-busy="false"]').waitFor();
        await page.evaluate(
          () => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done())))
        );
        assert.ok(
          await page.evaluate(() => {
            const c = document.getElementById('map'),
              bytes = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
            const colours = new Set();
            for (let i = 0; i < bytes.length; i += 7588) colours.add(bytes[i]);
            return colours.size > 15;
          }),
          'Expected a populated map'
        );
      };
      page.setDefaultTimeout(15000);
      await page.goto(url + '#seed=Survey-7db42ee9&x=944033&y=574509&z=4.16');

      await ready();
      await snap('opening');
      if (width > 750) {
        async function pick(x, y, expected) {
          await page.mouse.click(x, y);
          await loc('#inspect').waitFor();
          assert.equal(await loc('#picked').textContent(), expected);
          await page.keyboard.press('Escape');
        }
        // At continental scale only the island capital fits. The old label
        // position is now open water. Castaine still has a displaced label.
        await pick(785, 438, 'Water');
        await pick(765, 469, 'Güzelova');
        await pick(459, 290, 'Castaine');
        // Replay a pending pan just after the URL changes and before
        // hashchange. This order can otherwise depend on the browser.
        await page.evaluate(() => {
          const timer = window.setTimeout;
          let queued;
          try {
            window.setTimeout = fn => {
              queued = fn;
              return 0;
            };
            window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
          } finally {
            window.setTimeout = timer;
          }
          location.hash = 'seed=Survey-7db42ee9&x=1196642.73&y=501930.49&z=5.5';
          queued();
          if (!location.hash.includes('1196642.73')) throw new Error('A pan replaced the pending island link');
        });
        await page.waitForFunction(() => document.querySelector('#district').textContent === 'Ayhisar');
        await ready();
        await pick(712, 508, 'Ayhisar');
        await pick(720, 482, 'Güzelova');
        // The next zoom should advance from the linked view, not z4.16.
        await click('#plus');
        await page.waitForFunction(() => new URLSearchParams(location.hash.slice(1)).get('z') === '6.00');
        await ready();
      }
      await click('[data-panel=layers]');
      await loc('input[name=boundaries]').uncheck();
      await loc('input[name=languages]').check();
      await click('[data-panel=places]');
      await click('#country-tour');
      const first = loc('.country-entry').first();
      await first.waitFor();
      assert.ok((await loc('.country-entry').count()) >= 3);
      const name = await first.locator('strong').textContent(),
        capital = (await first.locator('small').textContent()).split(' · ')[0];
      await snap('list');
      await loc('#search').fill('Unmatched4321');
      await loc('.country-entry').first().waitFor({ state: 'hidden' });
      await loc('#search').fill(capital);
      await first.waitFor();
      assert.equal(await first.locator('strong').textContent(), name);
      await first.click();
      await loc('#inspect').waitFor();
      await page.waitForFunction(() => location.hash.includes('z=5.8') || location.hash.includes('z=4.8'));
      await ready();
      assert.ok(await loc('input[name=boundaries]').isChecked());
      assert.ok(!(await loc('input[name=languages]').isChecked()));
      assert.equal(await loc('#picked').textContent(), name);
      assert.equal(await loc('#centre').textContent(), 'Visit ' + capital);
      assert.equal(await loc('#district').textContent(), name);
      await snap('country');
      await click('#centre');
      await page.waitForFunction(() => location.hash.includes('z=11.7') || location.hash.includes('z=13.4'));
      await ready();
      assert.equal(await loc('#district').textContent(), capital);
      await snap('capital');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      assert.deepEqual(errors, []);
      console.log({ width, name, capital, camera: page.url().split('#')[1] });
      await page.close();
    }
  } finally {
    await browser.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
