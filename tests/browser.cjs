const { launchReview } = require('../tools/check.cjs');
// Optional local smoke test. Requires Playwright and a Chrome installation.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const path = require('node:path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');
(async () => {
  const dest = path.resolve(process.argv[2] || 'qa');
  fs.mkdirSync(dest, { recursive: true });
  const browser = await launchReview(chromium, { channel: process.env.BROWSER_CHANNEL || 'chrome', headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const errors = [],
    requests = [];
  page.on('pageerror', e => errors.push(String(e.stack)));
  page.on('console', m => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 500));
  });
  page.on('request', req => {
    if (req.url().startsWith('http')) requests.push(req.url());
  });
  page.setDefaultTimeout(12000);
  try {
    const file = pathToFileURL(path.resolve(__dirname, '../Elsewhere.html')).href;
    const go = label => page.getByRole('button', { name: label, exact: true }).click();
    const wait = ms => page.waitForTimeout(ms);
    const click = (x, y) => page.mouse.click(x, y);
    const snap = name => page.screenshot({ path: path.join(dest, name + '.png') });
    const text = id => page.locator('#' + id).innerText();
    const key = k => page.keyboard.press(k);
    const loaded = () =>
      page.waitForFunction(() => {
        const c = document.querySelector('#map'),
          ctx = c.getContext('2d'),
          d = ctx.getImageData(0, 0, c.width, c.height).data;
        let n = 0;
        for (let i = 0; i < d.length; i += 3716) if (d[i] !== 242 && d[i] !== 0) n++;
        return n > 25 && document.querySelector('#progress').hidden;
      });
    await page.goto(file);
    await loaded();
    await wait(240);
    await snap('welcome');
    const homepage = page.url();
    assert.equal(await text('district'), 'Northwick');
    console.log('Initial map', await page.title());
    await click(720, 568);
    await page.locator('#inspect').waitFor();
    console.log('Picked', await text('picked'));
    await key('Escape');
    await go('Places');
    await wait(180);
    await snap('places');
    assert.ok((await page.locator('.place').count()) >= 6);
    const search = value => page.locator('#search').fill(value);
    const tour = async () => {
      await go('Explore city neighbourhoods');
      await page.locator('#place-list .place').first().waitFor();
      await wait(120);
      assert.equal(await page.locator('#place-list .place').count(), 5);
    };
    await go('Landmarks');
    await page.locator('.landmark-entry').first().waitFor();
    assert.ok((await page.locator('.landmark-entry').count()) >= 6);
    await page.locator('[data-kind=palace]').first().click();
    await wait(460);
    await loaded();
    assert.match(await text('picked'), /Palace/);
    assert.match(await text('architectural-facts'), /Footprint/);
    assert.equal(await page.locator('#elevation').isVisible(), true);
    await snap('palace');
    await page.locator('#tag-group summary').click();
    assert.match(await text('tags'), /castle_type/);
    await go('Back to results');
    await page.locator('[data-kind=observation_tower]').first().click();
    await wait(660);
    await loaded();
    assert.match(await text('kind'), /Observation tower/);
    await snap('tower');
    await go('Back to results');
    await go('Back to all places');
    await tour();
    await snap('tour');
    await page.getByText('Garden suburb', { exact: true }).click();
    await wait(550);
    await loaded();
    await snap('garden');
    assert.equal(await text('zoom'), 'Z 16.0');
    await go('Starting city');
    await wait(530);
    await loaded();
    await go('Places');
    await go('Languages');
    assert.equal(await page.locator('.place').count(), 16);
    await go('Biomes');
    assert.ok((await page.locator('.place').count()) >= 13);
    await go('Explore');
    for (const term of [
      'cafes',
      'restaurants',
      'pharmacy',
      'airports',
      'military areas',
      'landmarks',
      'palace',
      'bakery'
    ]) {
      await search(term);
      await page.locator('.nearby-entry').first().waitFor();
      const scope = await page.locator('#radius').getAttribute('data-scope');
      assert.equal(
        scope,
        ['airports', 'military areas', 'landmarks', 'palace'].includes(term) ? 'regional' : 'local'
      );
    }
    await page.locator('.nearby-entry').first().click();
    assert.match(await text('tags'), /bakery/);
    await page.locator('#return-results').click();
    await page.locator('.nearby-entry').first().waitFor();
    assert.equal(await page.locator('#search').inputValue(), 'bakery');
    await go('Explore');
    console.log('Checked neighbourhoods, biomes, languages and nearby search');
    await page.locator('#search').fill('Central uplands');
    await page.locator('.place').first().click();
    await wait(740);
    await loaded();
    const town = await text('district');
    assert.notEqual(town, 'Northwick');
    await snap('region');
    console.log('Jumped to', town);
    await go('Starting city');
    await wait(580);
    await loaded();
    await go('Layers');
    await page.locator('input[name=buildings]').uncheck();
    await wait(160);
    await snap('layers');
    await go('Show all layers');
    await key('Escape');
    await go('Zoom in');
    await wait(650);
    assert.equal(await text('zoom'), 'Z 16.0');
    await page.mouse.move(800, 350);
    await page.mouse.down();
    await page.mouse.move(204, 705, { steps: 15 });
    await page.mouse.up();
    await wait(760);
    await loaded();
    assert.notEqual(Number(new URLSearchParams(new URL(page.url()).hash.slice(1)).get('x')), 0);
    await page.mouse.wheel(0, -470);
    await wait(750);
    await loaded();
    await snap('high-detail');
    console.log('Scrolled and zoomed', await text('zoom'));
    await go('Starting city');
    await wait(650);
    await go('Plan a route');
    await click(410, 529);
    await click(1050, 370);
    await wait(750);
    await page
      .locator('#directions')
      .getByText(/by road/)
      .first()
      .waitFor();
    console.log('Routing', await text('directions'));
    await snap('route');
    assert.match(await text('directions'), /by road/);
    await key('Escape');
    await go('Export');
    await wait(180);
    await snap('export');
    const generatorId = await page.evaluate(() => Elsewhere.GENERATOR_ID);
    assert.match(generatorId, /^[0-9a-f]{64}$/);
    for (const fmt of ['osm', 'geojson', 'game', 'streets', 'png']) {
      await page.locator('#format').selectOption(fmt);
      if (fmt !== 'png') await page.locator('#extent').selectOption('1000');
      const download = page.waitForEvent('download');
      await go('Download');
      const item = await download,
        file = path.join(dest, item.suggestedFilename());
      await item.saveAs(file);
      const size = fs.statSync(file).size;
      assert(size > 10000);
      console.log(fmt, size, 'bytes');
      if (fmt === 'osm') {
        const xml = fs.readFileSync(file, 'utf8');
        assert.match(xml, /upload="never"/);
        assert.ok(xml.includes('build ' + generatorId + ' '));
      }
      if (['game', 'geojson', 'streets'].includes(fmt))
        assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).generatorId, generatorId);
    }
    await key('Escape');
    await go('Random seed');
    await wait(680);
    await loaded();
    assert.notEqual(await page.locator('#seed').inputValue(), 'Halcyon');
    await page.locator('#seed').fill('Vela');
    await key('Enter');
    await wait(700);
    await loaded();
    assert((await page.title()).includes('Saarbach'));
    await go('Hide controls');
    await wait(430);
    assert(!(await page.locator('#toolbar').isVisible()));
    await snap('clean');
    await key('Escape');
    await page.setViewportSize({ width: 390, height: 844 });
    await wait(600);
    await snap('phone');
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await go('Places');
    await go('Explore city neighbourhoods');
    await page.locator('.place').first().waitFor();
    await snap('mobile-tour');
    assert(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <= innerWidth &&
          document.querySelector('#places').scrollWidth <= document.querySelector('#places').clientWidth
      )
    );
    await go('Back to all places');
    await page.locator('#east').fill('-800000');
    await page.locator('#south').fill('32000');
    await go('Go');
    await wait(880);
    assert(page.url().includes('x=-800000&'));
    await snap('distant');
    await page.goto(homepage);
    await wait(640);
    await page.setViewportSize({ width: 1440, height: 900 });
    await wait(720);
    await loaded();
    assert.equal(await page.locator('#seed').inputValue(), 'Halcyon');
    // An opaque canvas can be the blank ground before the worker's first reply.
    await page.goto('about:blank');
    await page.goto(file + '#seed=Survey-d0d10597&x=-1380901.05&y=3218973.30&z=11.60');
    await page.locator('#map[aria-busy="false"]').waitFor();
    const mapBox = await page.locator('#map').boundingBox();
    await click(mapBox.width / 2, mapBox.y + mapBox.height / 2);
    const slider = page.getByRole('slider', { name: 'Distance downstream along this section' });
    await slider.waitFor();
    assert.equal(await text('fall'), '3.2 m fall');
    assert.equal(await text('river-distance'), '10.85 km');
    await wait(210);
    await snap('river');
    await slider.press('Home');
    assert.equal(await text('river-level'), '2,622.5 m');
    await slider.press('ArrowRight');
    assert.equal(await slider.inputValue(), '1');
    await slider.press('End');
    assert.equal(await text('river-level'), '2,619.3 m');
    assert.equal(await text('river-distance'), '21.75 km');
    assert.match(page.url(), /x=-1380901\.05/);
    await go('Visit selected point');
    await page.waitForFunction(() => {
      const view = new URLSearchParams(location.hash.slice(1));
      return Number(view.get('x')).toFixed(2) === '-1373940.16' && Number(view.get('y')).toFixed(2) === '3210933.54';
    });
    assert.equal(await page.locator('#inspect').isVisible(), false);
    console.log('No external network requests', !requests.length);
    assert.deepEqual(requests, []);
    assert.deepEqual(errors, []);
    console.log('All browser checks passed');
  } catch (e) {
    console.error(errors);
    await page.screenshot({ path: path.join(dest, 'failure.png') });
    throw e;
  } finally {
    await browser.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
