// Open the release file through real Chrome keyboard and touch input. The
// optional width argument isolates one viewport while fixing a regression.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { readWorldSave } from '../src/saves.js';
import { checkOffline, chrome, evidence, localView, offlinePage } from './browser-review.mjs';

const sizes = [[320, 568], [390, 844], [568, 320], [620, 720], [768, 1024], [1024, 768], [1440, 900]];
const wanted = Number(process.argv[2]);
const cases = sizes.filter(([width]) => !process.argv[2] || width === wanted);
assert.ok(cases.length, 'Select a listed viewport width or omit the argument');
const { out, record } = await evidence('navigation');

async function review(browser, width, height, touch) {
  const input = touch ? 'touch' : 'keyboard';
  const name = width + '-' + input;
  const driver = await offlinePage(browser, { width, height }, { hasTouch: touch, isMobile: touch && width <= 768 });
  const { page } = driver;
  page.setDefaultTimeout(30000);
  const press = key => page.keyboard.press(key);
  let tabs = 0;
  async function focus() {
    const result = await page.evaluate(() => {
      const element = document.activeElement;
      const r = element.getBoundingClientRect();
      const front = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      return {
        name: element.id || element.className || element.tagName,
        visible: r.width > 0 && r.height > 0 && r.x >= -1 && r.right <= innerWidth + 1 &&
          r.y >= -1 && r.bottom <= innerHeight + 1 &&
          (element.id === 'map' || element.contains(front)),
      };
    });
    assert.ok(result.visible, name + ' focus hidden or obscured on ' + result.name);
  }
  async function expectFocus(selector) {
    await page.waitForFunction(s => document.activeElement?.matches(s), selector, { timeout: 8000 });
    await focus();
  }
  async function tabTo(selector) {
    for (let i = 0; i < 48; i++) {
      if (await page.evaluate(s => document.activeElement.matches(s), selector)) {
        await focus();
        return;
      }
      await press('Tab');
      tabs++;
      await focus();
    }
    throw Error(name + ' could not reach ' + selector + ' by Tab');
  }
  const activate = async selector => {
    if (touch) await page.tap(selector);
    else {
      await tabTo(selector);
      await press('Enter');
    }
  };
  const ready = async (previous = '') => {
    await page.waitForFunction(old => location.hash !== old &&
      document.querySelector('#map').getAttribute('aria-busy') === 'false' &&
      document.querySelector('#map-job').hidden, previous, { timeout: 60000 });
    return page.evaluate(() => location.hash);
  };
  const view = async step => {
    const problems = await page.evaluate(async () => {
      await Promise.all(document.getAnimations().filter(a => a.effect?.target?.matches('.panel'))
        .map(a => a.finished.catch(() => {})));
      const issues = [];
      const selectors = 'header, header button, #tools, #directions, #location, #scale, ' +
        '.panel:not([hidden]), #place-modes, #categories, #route-modes, #route-status, ' +
        '#route-actions, #route-modes button, #route-actions button, #journey-options, ' +
        '#floor-options, #floor-start, #floor-end';
      for (const el of document.querySelectorAll(selectors)) {
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height) continue;
        const id = el.id || el.getAttribute('aria-label') || el.innerText.slice(0, 30);
        if (r.x < -1 || r.right > innerWidth + 1) issues.push(id + ' outside the screen');
        if (!el.closest('.panel') && (r.y < -1 || r.bottom > innerHeight + 1))
          issues.push(id + ' vertically clipped');
        if (el.scrollWidth > el.clientWidth + 1) issues.push(id + ' horizontal overflow');
      }
      if (!document.querySelector('#directions').hidden) {
        const route = document.querySelector('#directions').getBoundingClientRect();
        const tools = document.querySelector('#tools').getBoundingClientRect();
        if (route.x < tools.right && route.y < tools.bottom) issues.push('Route overlaps tools');
      }
      return issues;
    });
    assert.deepEqual(problems, [], name + ' ' + step + ' ' + problems.join(', '));
    await page.screenshot({ path: join(out, name + '-' + step + '.png') });
  };

  try {
    await page.goto(localView());
    const original = await ready();
    if (touch) {
      const gesture = await page.context().newCDPSession(page);
      const drag = async (type, dx = 0) => gesture.send('Input.dispatchTouchEvent', {
        type, touchPoints: type === 'touchEnd' ? [] : [{ x: width / 2 + dx, y: height / 2 }],
      });
      await drag('touchStart', 65);
      // Pace a deliberate drag. A zero-duration swipe becomes a browser fling
      // and the next tap is consumed to stop momentum.
      for (const offset of [30, 0, -30, -65]) {
        await page.waitForTimeout(75);
        await drag('touchMove', offset);
      }
      await page.waitForTimeout(180);
      await drag('touchEnd');
      await gesture.detach();
      await page.waitForFunction(() => Number(new URLSearchParams(location.hash.slice(1)).get('x')) > 250);
      const dragged = await ready(original);
      await page.waitForTimeout(650);
      await page.tap('#plus');
      const zoomed = await ready(dragged);
      await page.tap('#home');
      assert.equal(await ready(zoomed), original);
    } else {
      await activate('[data-panel=places]');
      await expectFocus('#search');
      await press('Escape');
      await expectFocus('[data-panel=places]');
      await tabTo('#map');
      await press('ArrowRight');
      const moved = await ready(original);
      const x = Math.round(Number(new URLSearchParams(moved.slice(1)).get('x')));
      await page.waitForFunction(x => document.querySelector('#map-readout').textContent.includes('X ' + x), x);
      await press('Home');
      assert.equal(await ready(moved), original);
      await expectFocus('#map');
    }
    await view('explore');
    const bounds = await page.locator('#map').boundingBox();
    const tapCentre = (dx = 0) => page.touchscreen.tap(
      bounds.x + bounds.width / 2 + dx, bounds.y + bounds.height / 2
    );
    if (touch) await tapCentre();
    else await press('Enter');
    await page.locator('#inspect').waitFor();
    if (!touch) await expectFocus('#picked');
    const feature = await page.innerText('#picked');
    assert.ok(feature);
    if (touch) await page.tap('#inspect .close');
    else {
      await press('Escape');
      await expectFocus('#map');
    }

    if (touch) await page.tap('[data-panel=places]');
    else {
      await press('p');
      await expectFocus('#search');
    }
    await activate('[data-mode=nearby]');
    await activate('[data-category=cafe]');
    const entry = '.nearby-entry';
    await page.locator(entry).first().waitFor();
    if (touch) await page.locator(entry).first().scrollIntoViewIfNeeded();
    const selected = await page.locator(entry).first().innerText();
    if (!touch) await tabTo(entry);
    await view('nearby');
    await activate(entry);
    await page.locator('#return-results').waitFor();
    if (!touch) await expectFocus('#picked');
    const venue = await page.innerText('#picked');
    await ready(original);
    await view('inspect');
    await activate('#return-results');
    await page.locator(entry).first().waitFor();
    assert.equal(await page.locator(entry).first().innerText(), selected);
    if (touch) await page.tap('#places .close');
    else {
      await expectFocus('.nearby-entry');
      await press('Escape');
      await expectFocus('#map');
    }
    assert.equal(await ready(), original);

    if (touch) await page.tap('#route');
    else await press('d');
    await activate('[data-travel=walk]');
    if (touch) await tapCentre();
    else {
      await expectFocus('#map');
      await press('Enter');
    }
    await page.locator('#route-status').filter({ hasText: 'destination' }).waitFor();
    if (touch) await tapCentre(115);
    else {
      await press('ArrowRight');
      await ready(original);
      await press('Enter');
    }
    await page.locator('#route-status').filter({ hasText: 'on foot' }).waitFor();
    const route = await page.innerText('#route-status');
    await view('directions');
    await activate('#floor-toggle');
    const options = page.locator('#floor-options');
    const level = page.locator('#floor-end');
    await options.waitFor();
    await view('floors');
    // Choose a different floor while two pins are already present.
    // The original walking route must be reproducible on returning to G.
    if (touch) await level.selectOption('1');
    else {
      await tabTo('#floor-start');
      await press('Tab');
      await expectFocus('#floor-end');
      // macOS Chrome opens the native picker on arrow keys. Type the
      // first character of the option instead, still using only the keyboard.
      await press(process.platform === 'darwin' ? '+' : 'ArrowDown');
    }
    assert.equal(await level.inputValue(), '1');
    assert.equal(await page.innerText('#floor-toggle'), 'G→+1');
    await view('floor-changed');
    if (touch) await level.selectOption('0');
    else if (process.platform === 'darwin') {
      await page.waitForTimeout(1100); // Let native select type-ahead reset.
      await press('g');
    } else await press('ArrowUp');
    assert.equal(await level.inputValue(), '0');
    await page.locator('#route-status').filter({ hasText: 'on foot' }).waitFor();
    assert.equal(await page.innerText('#route-status'), route);
    if (touch) await page.tap('#cancel-route');
    else {
      await press('Escape');
      await expectFocus('#map');
    }
    assert.equal(await options.isVisible(), false);
    assert.equal(await page.getAttribute('#floor-toggle', 'aria-expanded'), 'false');
    if (touch) {
      await page.tap('[data-panel=export]');
      await page.locator('#save-json').scrollIntoViewIfNeeded();
    } else {
      await press('e');
      await expectFocus('#export h2');
      await tabTo('#save-json');
    }
    await view('export');
    const [download] = await Promise.all([page.waitForEvent('download'), activate('#save-json')]);
    const file = join(out, name + '-world.json');
    await download.saveAs(file);
    const save = await readWorldSave(await readFile(file, 'utf8'));
    assert.equal(save.seed, 'Halcyon');
    const camera = new URLSearchParams((await ready()).slice(1));
    for (const key of ['x', 'y', 'z'])
      assert.ok(Math.abs(save.camera[key] - Number(camera.get(key))) < 0.01);
    if (touch) await page.tap('#export .close');
    else {
      await press('Escape');
      await expectFocus('#map');
    }
    checkOffline(driver);
    return { width, height, input, tabs, feature, venue, route, camera: save.camera };
  } catch (error) {
    await page.screenshot({ path: join(out, name + '-failure.png') });
    console.error(out, name, await page.evaluate(() => ({
      focus: document.activeElement.id || document.activeElement.outerHTML.slice(0, 110),
      route: document.querySelector('#route-status').textContent, hash: location.hash,
    })), driver.errors);
    throw error;
  } finally {
    await page.close();
  }
}

await chrome(async browser => {
  const casesRun = [];
  for (const [width, height] of cases) for (const touch of [false, true]) {
    const result = await review(browser, width, height, touch);
    casesRun.push(result);
    console.log(width, result.input, result.venue, result.route);
  }
  for (const [width] of cases) {
    const [keys, touch] = casesRun.filter(row => row.width === width);
    assert.equal(keys.venue, touch.venue);
    assert.equal(keys.route, touch.route);
  }
  await record({ chrome: browser.version(), cases: casesRun });
});
