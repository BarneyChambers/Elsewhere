const { launchReview } = require('../tools/check.cjs');
// Hold worker requests at known points to exercise race conditions that
// rarely show up when a test sleeps for a fixed number of milliseconds.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
(async () => {
  const browser = await launchReview(chromium, { channel: process.env.BROWSER_CHANNEL || 'chrome', headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1520, height: 900 }, acceptDownloads: true });
    page.setDefaultTimeout(24000);
    const errors = [],
      downloads = [];
    page.on('pageerror', e => errors.push(String(e)));
    page.on('console', m => {
      if (m.type() === 'error') errors.push(m.text());
    });
    page.on('download', d => downloads.push(d.suggestedFilename()));
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'deviceMemory', { value: 8 });
      const status = (window.framesTest = { previews: 0, issued: 0, finished: [], paused: true, homes: [] });
      window.Worker = class extends Worker {
        constructor(...args) {
          super(...args);
          this.addEventListener('message', ({ data: q }) => {
            if (q.cmd === 'preview') status.previews++;
            if (q.cmd !== 'map' || q.error) return;
            const { houses } = q.payload;
            if (houses) {
              const { data: d, strings, props } = houses,
                cam = this.issued.cam,
                m = 100000 / 2 ** cam.z;
              const rect = document.querySelector('#map').getBoundingClientRect();
              status.homes = [];
              for (let i = 0, k = 0; i < d.length && status.homes.length < 60; i += d[i], k += props.length / houses.count) {
                if (d[i] !== 13 || !props[k + 7]) continue;
                const x = (0.5 * (d[i + 5] + d[i + 9]) - cam.x) / m + rect.x + rect.width / 2;
                const y = (0.5 * (d[i + 6] + d[i + 10]) - cam.y) / m + rect.y + rect.height / 2;
                if (x > 160 && x < rect.width - 500 && y > 180 && y < rect.height - 100)
                  status.homes.push({ x, y, street: strings[props[k + 7]], number: strings[props[k + 8]] });
              }
            }
            const sent = this.issued;
            requestAnimationFrame(() => requestAnimationFrame(() => status.finished.push(sent.cam)));
          });
        }
        postMessage(...args) {
          if (args[0].cmd === 'map') {
            status.issued++;
            this.issued = structuredClone(args[0]);
            if (status.paused) {
              status.ready = () => {
                status.paused = false;
                delete status.ready;
                super.postMessage(...args);
              };
              return;
            }
          }
          return super.postMessage(...args);
        }
      };
    });
    const file = pathToFileURL(path.resolve(__dirname, '../Elsewhere.html')).href;
    await page.goto(file + '#seed=Halcyon&x=-188466&y=293757&z=14.25');
    const waitForFrame = n => page.waitForFunction(count => framesTest.finished.length >= count, n);
    const resume = () => page.evaluate(() => framesTest.ready());
    const paused = () => page.waitForFunction(() => !!framesTest.ready);
    const button = name => page.getByRole('button', { name, exact: true }).click();
    const key = name => page.keyboard.press(name);
    const frames = () =>
      page.evaluate(() => new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(() => ok(true)))));
    const colourCount = () =>
      page.evaluate(() => {
        const c = document.querySelector('#map'),
          d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
        let n = 0;
        for (let k = 0; k < d.length; k += 4) if (d[k] === 207 && d[k + 1] === 196 && d[k + 2] === 187) n++;
        return n;
      });
    await paused();
    await frames();
    assert.equal(await page.evaluate(() => framesTest.previews), 1);
    const preview = await colourCount();
    await button('Export');
    await page.locator('#format').selectOption('png');
    await button('Download');
    assert.match(await page.locator('#notice').innerText(), /finish drawing/);
    assert.equal(downloads.length, 0);
    await key('Escape');
    await resume();
    await waitForFrame(1);
    const cold = await colourCount();
    assert.ok(cold > preview + 1500, [cold, preview].join(','));
    await key('ArrowRight');
    await waitForFrame(2);
    const pan = await colourCount();
    assert.ok(pan > 1500);
    const secondURL = page.url();
    await key('ArrowLeft');
    await page.waitForFunction(() => location.hash.includes('&x=-188466.00&'));
    await frames();
    assert.equal(await colourCount(), cold);
    await key('ArrowRight');
    await page.waitForFunction(url => location.href === url, secondURL);
    await frames();
    assert.equal(await colourCount(), pan);
    assert.equal(await page.evaluate(() => framesTest.issued), 2, 'Both reversals restored the original frames');
    await button('Layers');
    const box = page.locator('input[name=buildings]');
    await box.uncheck();
    await frames();
    assert.ok((await colourCount()) < pan * 0.3);
    await box.check();
    await frames();
    assert.ok((await colourCount()) > pan * 0.9);
    await key('Escape');
    const homes = await page.evaluate(() => framesTest.homes);
    let selected = null;
    for (const f of homes.slice(0, 12)) {
      await page.mouse.click(f.x, f.y);
      if (
        (await page.locator('#inspect').isVisible()) &&
        (await page.locator('#tags').textContent()).includes(f.street)
      ) {
        selected = f;
        break;
      }
      await key('Escape');
    }
    assert.ok(selected, 'Clickable address in packed frame');
    const labels = await page.locator('#tags').textContent();
    assert.match(labels, /addr:housenumber/);
    assert.ok(labels.includes(selected.number));
    await key('Escape');
    await button('Export');
    await page.locator('#format').selectOption('png');
    const saving = page.waitForEvent('download');
    await button('Download');
    const png = await saving;
    assert.match(png.suggestedFilename(), /\.png$/);
    assert.equal(downloads.length, 1);
    await key('Escape');
    // Supersede a pending pan with a distant jump at a different zoom.
    await page.evaluate(() => {
      framesTest.paused = true;
    });
    await key('ArrowRight');
    await paused();
    await button('Starting city');
    await page.waitForFunction(() => location.hash.includes('&x=0.00&'));
    await resume();
    await waitForFrame(4);
    assert.equal(await page.evaluate(() => framesTest.finished.at(-1).x), 0);
    assert.equal(await page.locator('#district').textContent(), 'Northwick');
    assert.equal(await page.evaluate(() => framesTest.previews), 1);
    assert.deepEqual(errors, []);
    console.log(
      'Preview guard, cached reversals, layers, house selection, PNG and camera jump passed.'
    );
  } finally {
    await browser.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
