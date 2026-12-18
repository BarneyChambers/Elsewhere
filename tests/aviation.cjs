const { launchReview } = require('../tools/check.cjs');
// Exercise airport discovery, the geometry shown in the inspector and public access. No server or live map.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

const cases = [
  ['north', 'Halcyon', -16608, 17681, 'passenger_terminal', /Radial · 9 gates/, /Public access/],
  ['hub', 'Survey-fc3c2768', -8814, 21265, 'international_airport', /Midfield finger · 12 gates/, /Public access/],
  ['cargo', 'Halcyon', 20700, -1242, 'cargo_airport', /warehouses/, /Restricted access/],
  ['farm', 'Survey-fc3c2768', 2471, -25032, 'airstrip', /Grass/, /Private access/],
  ['closed', 'ApronControl-4', -21629, 7110, 'disused_aerodrome', /Disused airfield/, /Disused/],
  ['medical', 'ApronControl-4', 25161, 1712, 'heliport', /Helipads\s*3/, /Emergency access/],
  ['water', 'Halcyon', 338071, 40481, 'seaplane', /Water/, /Public access/],
  ['tundra', 'Halcyon', 10347083, -4259984, 'remote_airstrip', /Snow/, /Seasonal/],
  ['steppe', 'Halcyon', 4467150, 1749893, 'airstrip', /Compacted/, /Public access/],
  ['crossed', 'Aviation-609525ea34', 247706, -156068, 'airstrip', /intersecting/, /access/],
  ['club', 'Aviation-2e486893be', -6964, -22659, 'flying_club', /open V/, /access/]
];

(async () => {
  const { World, categoryOf, route } = await import('../src/index.js');
  const dir = path.resolve(process.argv[2] || 'qa/airports');
  fs.mkdirSync(dir, { recursive: true });
  const browser = await launchReview(chromium, { channel: process.env.BROWSER_CHANNEL || 'chrome' });
  const file = pathToFileURL(path.resolve(__dirname, '../Elsewhere.html')).href;
  const errors = [];
  try {
    const page = await browser.newPage({ offline: true });
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => {
      if (m.type() === 'error') errors.push(m.text().slice(0, 250));
    });
    const sel = s => page.locator(s);
    const ready = async () => {
      await sel('#map[aria-busy="false"]').waitFor();
      await page.evaluate(() => document.fonts.ready);
    };
    const photo = async slug => {
      await ready();
      await page.screenshot({ path: path.join(dir, slug + '.png') });
    };
    const checkPoint = async point => {
      // The URL changes at the next paint. Cached tiles can be idle already.
      await page.waitForURL(url => {
        const cam = new URLSearchParams(url.hash.slice(1));
        return (
          +cam.get('z') === 18.65 &&
          Math.abs(point[0] - +cam.get('x')) < 41 &&
          Math.abs(point[1] - +cam.get('y')) < 57
        );
      });
      await ready();
      const cam = new URLSearchParams(new URL(page.url()).hash.slice(1));
      const scale = 100000 / 2 ** +cam.get('z');
      assert.equal(+cam.get('z'), 18.65);
      const frame = await sel('#map').boundingBox(),
        card = await sel('#inspect').boundingBox();
      const px = frame.x + frame.width / 2 + (point[0] - +cam.get('x')) / scale;
      const py = frame.y + frame.height / 2 + (point[1] - +cam.get('y')) / scale;
      assert.ok(
        px > frame.x + 32 &&
          px < frame.x + frame.width - 24 &&
          py > frame.y + 24 &&
          py < frame.y + frame.height - 24,
        'Point outside map'
      );
      assert.ok(px < card.x - 10 || py < card.y - 10, 'Inspector covers the point');
    };
    const places = async () => {
      await sel('[data-panel=places]').click();
      await sel('[data-mode=nearby]').click();
      await sel('[data-category=aerodrome]').click();
      await sel('#air-kind').waitFor();
    };
    const run = async ([slug, seed, x, y, category, layout, permission], width) => {
      const label = slug + (width < 720 ? '-mobile' : '');
      const site = new World(seed).airportsIn([x - 8, y - 8, x + 8, y + 8], { status: 'all' })[0];
      assert.ok(site, 'No airport at ' + label);
      const a = site.aviation;
      await page.setViewportSize({ width, height: width < 720 ? 785 : 936 });
      await page.goto('about:blank');
      await page.goto(file + '#seed=' + seed + '&x=' + x + '&y=' + y + '&z=13.8');
      await ready();
      await places();
      const choices = await sel('#air-kind option').evaluateAll(ns => ns.map(n => [n.value, n.textContent]));
      for (const [key, text] of choices)
        assert.equal(categoryOf(key === 'aerodrome' ? 'Airports' : text), key, text);
      await sel('#air-kind').selectOption(category);
      const row = sel('#place-list .nearby-entry').filter({ hasText: a.code });
      await row.waitFor();
      if (slug === 'north') await photo(label + '-results');
      await row.click();
      const panel = sel('#airfield');
      await panel.locator('canvas').waitFor();
      await photo(label);
      assert.match(await panel.innerText(), layout);
      assert.match(await panel.innerText(), permission);
      assert.equal(await panel.locator('b').first().textContent(), a.code);
      assert.ok(await sel('#inspect').evaluate(c => c.scrollWidth <= c.clientWidth + 1));
      assert.equal(await sel('#tag-group').evaluate(t => t.open), false);
      const accessible = a.access === 'public' && !!a.arrival.walk;
      const routable = accessible && !!a.arrival.drive && a.terminal !== 'none';
      assert.equal(await sel('#air-visit').count(), +accessible);
      assert.equal(await sel('#air-route').count(), +routable);
      assert.equal(await panel.locator('.air-platform').count(), a.arrival.platforms.length);
      for (const [i, stop] of a.arrival.platforms.entries()) {
        await panel.locator('.air-platform').nth(i).click();
        await checkPoint(stop.p);
      }
      if (accessible) {
        await sel('#air-visit').click();
        await checkPoint(a.arrival.walk);
        await photo(label + '-entry');
        await sel('#centre').click();
        await page.waitForURL(url => +new URLSearchParams(url.hash.slice(1)).get('z') < 18);
        await ready();
        const view = new URLSearchParams(new URL(page.url()).hash.slice(1));
        assert.ok(+view.get('z') < 18, 'Whole site could not be restored');
        await sel('#inspect').evaluate(c => (c.scrollTop = 0));
        if (slug === 'north') await photo(label + '-site');
      }
      if (routable) {
        await sel('#air-route').click();
        for (const [mode, pattern] of [
          ['walk', /on foot/],
          ['drive', /by road/]
        ]) {
          await sel('[data-travel=' + mode + ']').click();
          await sel('#route-status').filter({ hasText: pattern }).waitFor();
          await photo(label + '-' + mode);
        }
      } else {
        await sel('#return-results').click();
        await row.waitFor();
        assert.equal(await sel('#air-kind').inputValue(), category);
        await sel('#search').fill(a.code);
        await sel('#air-filter').waitFor({ state: 'hidden' });
        await row.waitFor();
        assert.equal(await sel('.nearby-entry').count(), 1);
        await sel('#search').fill('Cafés');
        assert.equal(await sel('#air-filter').isVisible(), false);
      }
      assert.deepEqual(errors, []);
      console.log('OK', label, a.code);
    };
    const transfer = async (seed, width, start) => {
      const w = new World(seed),
        site = w.startingFacilities().find(f => f.terminal),
        a = site.aviation;
      const [x, y] = site.p,
        halls = a.terminals;
      assert.equal(halls.length, 2);
      const label = 'transfer-' + seed.slice(-4) + '-' + width + '-T' + (start + 1);
      await page.setViewportSize({ width, height: width < 720 ? 825 : 960 });
      await page.goto('about:blank');
      await page.goto(file + '#seed=' + seed + '&x=' + x + '&y=' + y + '&z=13.8');
      await ready();
      await places();
      await sel('#air-kind').selectOption('passenger_terminal');
      const rows = sel('#place-list .nearby-entry').filter({ hasText: a.code });
      await rows.nth(1).waitFor();
      assert.equal(await rows.count(), 2);
      const row = i => rows.filter({ hasText: halls[i].name });
      const inspect = async i => {
        const selected = sel('.air-terminals [aria-pressed="true"]');
        await selected.filter({ hasText: 'T' + (i + 1) + ' · ' + halls[i].gates + ' gates' }).waitFor();
        assert.equal(await sel('#air-transfer').textContent(), 'Route from T' + (i + 1) + ' to T' + (2 - i));
        assert.equal(await sel('#air-visit').textContent(), 'Visit T' + (i + 1) + ' entrance');
        assert.ok(await sel('#inspect').evaluate(c => c.scrollWidth <= c.clientWidth + 1));
      };
      await row(1 - start).click();
      await inspect(1 - start);
      await sel('.air-terminals button').nth(start).click();
      await inspect(start);
      await photo(label + '-plan');
      await sel('#return-results').click();
      await row(start).click();
      await inspect(start);
      await sel('.air-platform').first().click();
      await checkPoint(halls[start].arrival.platforms[0].p);
      await sel('#air-visit').click();
      await checkPoint(halls[start].arrival.walk);
      await photo(label + '-door');
      await sel('#air-transfer').click();
      for (const mode of ['walk', 'drive', 'walk']) {
        const trip = route(w, halls[start].arrival[mode], halls[1 - start].arrival[mode], { mode, maxSnap: 0.25 });
        assert.ok(trip);
        const m = trip.metres;
        const expected =
          (m >= 1000 ? Number((m / 1000).toFixed(2)).toLocaleString('en-GB') + ' km' : Math.round(m) + ' m') +
          (mode === 'walk' ? ' on foot' : ' by road');
        await sel('[data-travel=' + mode + ']').click();
        await sel('#route-status').filter({ hasText: expected }).waitFor();
        await photo(label + '-' + mode);
      }
      assert.deepEqual(errors, []);
      console.log('OK', label, a.code);
    };
    try {
      await transfer('Aviation-c1cfcef3ed', 1440, 0);
      await transfer('Aviation-624b35ab87', 390, 1);
      await transfer('Aviation-2b3123d8fa', 1440, 1);
      for (const fixture of cases) await run(fixture, 1420);
      for (const i of [1, 5, 6]) await run(cases[i], 320);
    } catch (err) {
      await page.screenshot({ path: path.join(dir, 'error.png') });
      console.error('At', page.url(), errors);
      throw err;
    }
  } finally {
    await browser.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
