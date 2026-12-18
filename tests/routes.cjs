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
  const browser = await chromium.launch({ headless:true, channel: process.env.BROWSER_CHANNEL || 'chrome' });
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
        for (const el of [btn('Walk'), btn('Drive'), btn('Cycle'), btn('Step-free'),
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
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
