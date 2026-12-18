const { launchReview } = require('../tools/check.cjs');
// Offline integration check for the seed, camera, place lookup and Back button.
const { chromium } = require('playwright');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const assert = require('node:assert/strict');

(async () => {
  const browser = await launchReview(chromium, { channel: process.env.BROWSER_CHANNEL || 'chrome' });
  const base = pathToFileURL(path.resolve(__dirname, '../Elsewhere.html')).href;
  const camera = base + '#seed=Halcyon&x=4180.36&y=136240.56&z=12.6';
  const delta = camera + '&tour=landforms&feature=delta%2F-7%2F-1';
  const station =
    base + '#seed=Halcyon&x=-1919.38&y=1156.97&z=18&tour=levels&feature=p0/0/0/metro/suspended/stop/0';
  const params = page => new URLSearchParams(new URL(page.url()).hash.slice(1));
  try {
    for (const [width, height] of [
      [1340, 850],
      [390, 844]
    ]) {
      const page = await browser.newPage({ viewport: { width, height }, hasTouch: width < 600, offline: true });
      const errors = [];
      page.setDefaultTimeout(30000);
      page.on('pageerror', e => errors.push(e.message));
      const loc = s => page.locator(s);
      const open = async title => {
        await loc('#inspect').filter({ hasText: title }).waitFor();
        await loc('#map[aria-busy="false"]').waitFor();
        assert.equal(await loc('#picked').textContent(), title);
        assert.equal(await loc('#illustration').isVisible(), true);
      };
      await page.goto(delta);
      await open('Brierwood Delta');
      assert.equal(params(page).get('feature'), 'delta/-7/-1');
      await loc('#station-stops button').filter({ hasText: 'Branch A' }).click();
      await open('Brierwood · A');
      assert.equal(params(page).get('feature'), 'delta/-7/-1/A');
      await page.reload();
      await open('Brierwood · A');
      await loc('#return-results').click();
      assert.equal(params(page).has('tour'), false);
      await loc('#search').fill('Brookfield Pinnacle');
      await loc('#place-list button.place').first().click();
      await open('Brookfield Pinnacle');
      assert.equal(params(page).get('tour'), 'landforms');
      assert.equal(params(page).get('feature'), 'karst/7/-7/tower0');
      const shared = page.url();
      await loc('#return-results').click();
      assert.equal(await loc('#search').inputValue(), 'Brookfield Pinnacle');
      await page.goto(shared);
      await open('Brookfield Pinnacle');
      await loc('#station-stops button').filter({ hasText: 'Head spring' }).click();
      assert.match(params(page).get('feature'), /\/source$/);
      await page.reload();
      await loc('#station-stops [aria-current="location"]').filter({ hasText: 'Head spring' }).waitFor();
      await page.goto(station);
      await open('Wickhaven');
      assert.equal(params(page).get('tour'), 'levels');
      assert.equal(+params(page).get('y') > 1157, width <= 710);
      await loc('#station-stops button').filter({ hasText: 'Clevemere' }).click();
      await open('Clevemere');
      await page.reload();
      await open('Clevemere');
      await loc('#inspect .close').click();
      assert.equal(params(page).has('feature'), false);
      await page.goto(camera + '&tour=infrastructure&feature=bay%2Ffreight');
      await open('Millham Container Port');
      assert.equal(await loc('#station-stops button').count(), 10);
      assert.ok(await loc('#station-stops').evaluate(list => list.scrollWidth <= list.clientWidth));
      await loc('#station-stops button').filter({ hasText: 'Millham Trader' }).click();
      await open('Millham Trader');
      assert.match(params(page).get('feature'), /\/ship$/);
      await page.reload();
      await open('Millham Trader');
      await loc('#return-results').click();
      await loc('#search').fill('Millham Freight Link');
      await loc('#place-list button.place').first().click();
      await open('Millham Freight Link');
      await loc('#return-results').click();
      await loc('#search').fill('Northwick University');
      await loc('#place-list button.place').first().click();
      await open('Northwick University');
      await loc('#station-stops button').filter({ hasText: 'University Library' }).click();
      await open('University Library');
      assert.match(await loc('#architectural-facts').innerText(), /188 m/);
      await loc('.campus-origin select').selectOption('sports');
      assert.match(await loc('#architectural-facts').innerText(), /441 m/);
      assert.equal(params(page).get('gate'), 'sports');
      await page.reload();
      await open('University Library');
      assert.equal(await loc('.campus-origin select').inputValue(), 'sports');
      assert.match(await loc('#architectural-facts').innerText(), /441 m/);
      await loc('#station-stops button').filter({ hasText: 'University Circuit' }).click();
      await open('University Circuit');
      assert.equal(params(page).has('gate'), false);
      await page.goto(camera + '&tour=infrastructure&feature=hydro%2F5%2F3');
      await open('Yorkhead Dam');
      assert.match(await loc('#architectural-facts').innerText(), /14.2 m/);
      assert.equal(await loc('#station-stops button').count(), 7);
      await loc('#station-stops button').filter({ hasText: 'Yorkhead Reservoir' }).click();
      await open('Yorkhead Reservoir');
      assert.match(await loc('#architectural-facts').innerText(), /34.6 ha/);
      await loc('#station-stops button').filter({ hasText: 'Yorkhead Turbine Hall' }).click();
      await open('Yorkhead Turbine Hall');
      await page.reload();
      await open('Yorkhead Turbine Hall');
      assert.ok(await loc('#station-stops').evaluate(list => list.scrollWidth <= list.clientWidth));
      await page.goto(camera + '&tour=infrastructure&feature=polder%2F-7%2F-1%2Ffields');
      await open('Brierwood Polder');
      assert.equal(await loc('#station-stops button').count(), 14);
      await loc('#station-stops button').filter({ hasText: 'Brierwood Pump House' }).click();
      await open('Brierwood Pump House');
      assert.match(await loc('#architectural-facts').innerText(), /-6.04 m/);
      await loc('#station-stops button').filter({ hasText: 'West Gate' }).click();
      await open('West Gate');
      assert.match(await loc('#architectural-facts').innerText(), /376 m/);
      await page.reload();
      await open('West Gate');
      assert.match(await loc('#architectural-facts').innerText(), /Fish Market/);
      await loc('#station-stops button').filter({ hasText: 'Harbour Bridge' }).click();
      await open('Harbour Bridge');
      assert.match(await loc('#architectural-facts').innerText(), /5.20 m/);
      // A missing ID keeps the original camera and allows ordinary map use.
      await page.goto(delta + '-unknown');
      await page.waitForFunction(() => !location.hash.includes('feature='));
      assert.equal(await loc('#inspect').isVisible(), false);
      assert.equal(+params(page).get('x'), 4180.36);
      // A queued survey must never take over a new map or another list.
      await page.goto(station);
      await page.goto(camera + '&tour=export&feature=lake');
      await loc('#map[aria-busy="false"]').waitFor();
      assert.equal(await loc('#inspect').isVisible(), false);
      assert.equal(params(page).has('tour'), false);
      assert.deepEqual(errors, []);
      await page.close();
      console.log('Place links verified at ' + width + ' pixels.');
    }
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
