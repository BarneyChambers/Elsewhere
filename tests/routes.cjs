const { launchReview } = require('../tools/check.cjs');
// Exercise the offline planner, including a pedestrian-only field connection.
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

(async () => {
  const target = path.resolve(process.argv[2] || 'qa');
  fs.mkdirSync(target, { recursive: true });
  const file = pathToFileURL(path.resolve(__dirname, '../Elsewhere.html')).href + '?capture=off';
  const browser = await launchReview(chromium, { headless:true, channel: process.env.BROWSER_CHANNEL || 'chrome' });
  const errors = [];
  try {
    const page = await browser.newPage({ offline: true });
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => {
      if (m.type() === 'error') errors.push(m.text().slice(0, 160));
    });
    const map = page.locator('#map'),
      status = page.locator('#route-status');
    const btn = name => page.getByRole('button', { name, exact: true });
    const waitFor = pattern => status.filter({ hasText: pattern }).waitFor({ timeout: 12000 });
    const check = async (width, height) => {
      await page.setViewportSize({ width, height });
      const x = -15557180,
        y = -15295000,
        z = width > 900 ? 15.73 : width > 500 ? 13.95 : 13.7;
      await page.goto('about:blank');
      await page.goto(file + '#seed=Survey-b88cdd26&x=' + x + '&y=' + y + '&z=' + z);
      await page.locator('#map[aria-busy="false"]').waitFor();
      const box = await map.boundingBox(),
        resolution = 100000 / 2 ** z;
      const click = async ([a, b]) =>
        page.mouse.click(
          box.x + box.width / 2 + (a - x) / resolution,
          box.y + box.height / 2 + (b - y) / resolution
        );
      await page.keyboard.press('d');
      await waitFor(/starting road/);
      assert.equal(await btn('Drive').getAttribute('aria-pressed'), 'true');
      await btn('Walk').focus();
      await page.keyboard.press('Enter');
      await waitFor(/starting path/);
      const settle = () =>
        page.evaluate(() =>
          Promise.all(
            document
              .getAnimations()
              .filter(a => a.effect?.target?.closest('#directions'))
              .map(a => a.finished.catch(() => {}))
          )
        );
      await click([-15556339.80365, -15295426.41275]);
      await waitFor(/destination/);
      await click([-15557448.86958, -15294601.07038]);
      await waitFor(/on foot/);
      const initial = await status.innerText();
      assert.match(initial, /1\.6[5-9] km on foot|1\.7[0-2] km on foot/);
      assert.match(initial, /21 min/);
      await settle();
      await page.screenshot({ path: path.join(target, 'walk-' + width + '.png') });
      const inside = async () => {
        const card = await page.locator('#directions').boundingBox();
        const tools = await page.locator('#tools').boundingBox();
        assert.ok(
          card.x >= tools.x + tools.width || card.y >= tools.y + tools.height,
          'Route panel overlaps map controls'
        );
        assert.ok(
          card.x >= 0 && card.y >= box.y && card.x + card.width <= width && card.y + card.height <= height
        );
        for (const el of [btn('Walk'), btn('Drive'), btn('Cycle'), btn('Step-free'), btn('Transit'),
          btn('Start a new route'), btn('Exit route mode'), status]) {
          const rect = await el.boundingBox();
          assert.ok(rect.x >= card.x && rect.x + rect.width <= card.x + card.width + 1);
        }
      };
      await inside();
      await btn('Cycle').click();
      await waitFor(/by bicycle/);
      assert.match(await status.innerText(), /~11 min/);
      await inside();
      await btn('Step-free').click();
      await waitFor(/No step-free route/);
      await inside();
      await btn('Drive').click();
      await waitFor(/No driving route/);
      await inside();
      await settle();
      await page.screenshot({ path: path.join(target, 'no-road-' + width + '.png') });
      await btn('Walk').click();
      await btn('Drive').click();
      await btn('Walk').click();
      await waitFor(/on foot/);
      assert.equal(await status.innerText(), initial);
      await btn('Start a new route').click();
      await waitFor(/starting path/);
      assert.ok(await btn('Start a new route').isHidden());
      await page.keyboard.press('Escape');
      assert.ok(await page.locator('#directions').isHidden());
      assert.equal(await btn('Plan a route').getAttribute('aria-pressed'), 'false');
      console.log(width, initial);
    };
    for (const [width, height] of [
      [740, 370],
      [1280, 820],
      [390, 844],
      [320, 680]
    ])
      await check(width, height);
    // The hilly farm track above is a legal ride but not a level path.
    // Select a gentler city street and retain it while comparing modes.
    await page.setViewportSize({width:1040,height:740});
    await page.goto('about:blank');
    await page.goto(file + '#seed=Survey-8412b356&x=-147182&y=279436&z=17');
    await page.locator('#map[aria-busy="false"]').waitFor();
    const area = await map.boundingBox(), scale = 2**17 / 100000;
    await page.keyboard.press('d');
    await btn('Step-free').click();
    await waitFor(/starting pavement/);
    for (const [x,y] of [[-147112.03,279422.89],[-147252.39,279449.98]])
      await page.mouse.click(area.x+area.width/2+(x+147182)*scale,area.y+area.height/2+(y-279436)*scale);
    await waitFor(/m step-free/);
    assert.match(await status.innerText(), /~2 min/);
    await page.screenshot({path:path.join(target,'step-free.png')});
    await btn('Cycle').click();
    await waitFor(/by bicycle/);
    assert.match(await status.innerText(), /~1 min/);
    console.log('City', await status.innerText());
    await page.goto('about:blank');
    await page.goto(file + '#seed=Halcyon&x=1270&y=-140&z=13');
    await page.locator('#map[aria-busy="false"]').waitFor();
    const city = await map.boundingBox(), unit = 2 ** 13 / 100000;
    await page.keyboard.press('d');
    await btn('Transit').click();
    await waitFor(/start walking/);
    for (const [x,y] of [[2806.36,-1359.33],[-266.09,1082.74]])
      await page.mouse.click(city.x+city.width/2+(x-1270)*unit,city.y+city.height/2+(y+140)*unit);
    await status.filter({hasText:/by transit/}).waitFor({timeout:30000});
    const change = btn('M1 → M5 · 1 change');
    await change.focus();
    await page.keyboard.press('Enter');
    const list = page.locator('#journey-legs');
    await list.waitFor();
    const stops = list.getByRole('button');
    assert.equal(await stops.count(),5);
    assert.match(await stops.nth(1).innerText(),/M1 towards Coalview[\s\S]*platform 2[\s\S]*every 12 min/);
    assert.match(await stops.nth(2).innerText(),/Change · Walk 1.75 km/);
    assert.match(await stops.nth(3).innerText(),/M5 towards Southwall/);
    assert.match(await list.innerText(),/12 min estimated wait included/);
    await page.screenshot({path:path.join(target,'transit.png')});
    await page.getByRole('checkbox',{name:'Cycle to a stand'}).check();
    await status.filter({hasText:/by transit/}).waitFor({timeout:30000});
    await change.click();
    assert.equal(await stops.count(),6);
    assert.match(await stops.first().innerText(),/Cycle .*park at Blackmill Avenue/);
    assert.match(await stops.nth(1).innerText(),/Walk .* to Henheath/);
    assert.match(await list.innerText(),/12 min estimated wait and 30 s to park included/);
    await page.setViewportSize({width:320,height:680});
    await page.locator('#map[aria-busy="false"]').waitFor();
    assert.ok(await list.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    const card = await page.locator('#directions').boundingBox();
    assert.ok(card.x>=0&&card.x+card.width<=320&&card.y+card.height<=680);
    await page.screenshot({path:path.join(target,'transit-mobile.png')});
    await stops.nth(2).click();
    assert.ok(await list.isHidden());
    assert.equal(await change.getAttribute('aria-expanded'),'false');
    await btn('Start a new route').click();
    await waitFor(/start cycling/);
    await page.getByRole('checkbox',{name:'Cycle to a stand'}).uncheck();
    await page.getByRole('checkbox',{name:'Step-free paths'}).check();
    await waitFor(/start walking/);
    await btn('Walk').click();
    assert.ok(await page.locator('#journey-options').isHidden());
    console.log('Transfer and platform controls checked.');
    await page.setViewportSize({width:1040,height:740});
    await page.goto('about:blank');
    await page.goto(file + '#seed=Survey-db9ebe01&x=298917&y=-27541&z=15.5');
    await page.locator('#map[aria-busy="false"]').waitFor();
    const district = await map.boundingBox(), metres = 100000 / 2**15.5;
    await page.keyboard.press('d');
    await btn('Cycle').click();
    await page.getByRole('checkbox',{name:'Park and walk'}).check();
    assert.ok(await page.locator('#journey-level').isHidden());
    for (const [x,y] of [[299556.08,-27560.83],[298268.72,-27592.02]])
      await page.mouse.click(district.x+district.width/2+(x-298917)/metres,district.y+district.height/2+(y+27541)/metres);
    await waitFor(/cycling and walking/);
    const parking = page.getByRole('button',{name:/Rue de Châteaille · 1[34]\d m walk/});
    await parking.click();
    assert.equal(await stops.count(),2);
    assert.match(await stops.first().innerText(),/Cycle 1.59 km and park at Rue de Châteaille/);
    assert.match(await list.innerText(),/30 s to park included/);
    await page.screenshot({path:path.join(target,'cycle-parking.png')});
    await stops.first().click();
    assert.ok(await list.isHidden());
    await page.getByRole('checkbox',{name:'Park and walk'}).uncheck();
    await waitFor(/by bicycle/);
    console.log('Cycle to a public stand and continue on foot.');
    await page.goto('about:blank');
    await page.goto(file + '#seed=Halcyon&x=-1911&y=1150&z=19');
    await page.locator('#map[aria-busy="false"]').waitFor();
    await page.keyboard.press('d');
    await btn('Step-free').click();
    await btn('Public floors').click();
    await page.getByLabel('Destination floor').selectOption('1');
    const station = await map.boundingBox(), stationScale = 100000 / 2**19;
    for (const [x,y] of [[-1917.969,1144.548],[-1904.445,1156.294]]) {
      await page.mouse.click(station.x+station.width/2+(x+1911)/stationScale,station.y+station.height/2+(y-1150)/stationScale);
    }
    await waitFor(/step-free/);
    const lifts = page.getByRole('button',{name:/Lift D → Lift A/});
    await lifts.click();
    assert.equal(await stops.count(),5);
    assert.match(await stops.nth(1).innerText(),/Lift D ↓ −1 · Arcade/);
    assert.match(await stops.nth(2).innerText(),/Step-free 8 m to Lift A/);
    assert.match(await stops.nth(3).innerText(),/Lift A ↑ \+1 · Platform/);
    await page.screenshot({path:path.join(target,'station-floors.png')});
    await page.setViewportSize({width:320,height:680});
    const panel = page.locator('#directions');
    assert.ok(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    assert.ok(await list.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    await page.screenshot({path:path.join(target,'station-mobile.png')});
    await page.getByLabel('Starting floor').selectOption('-1');
    await waitFor(/step-free/);
    await page.locator('#journey-toggle').click();
    assert.equal(await stops.count(),3);
    assert.match(await stops.nth(1).innerText(),/Lift A ↑ \+1 · Platform/);
    await btn('Cycle').click();
    assert.ok(await page.locator('#floor-options').isHidden());
    console.log('Step-free lifts, independent start and destination floors checked.');
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
