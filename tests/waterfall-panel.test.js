import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { dist2 } from '../src/math.js';
import { fallNames, plungeBasin } from '../src/falls.js';
import { World, metersPerPixel } from '../src/world.js';
import { renderMap } from '../src/render.js';

const world = new World('Halcyon');
const examples = world.waterfallDestinations().map(row => row.feature);

function recordingContext() {
  return new Proxy(
    {
      paths: [],
      text: [],
      fills: 0,
      beginPath() {
        this.paths.push([]);
      },
      lineTo(x, y) {
        this.paths.at(-1).push([x, y]);
      },
      fill() {
        if (this.paths.at(-1)?.length) this.fills++;
      },
      fillText(label) {
        this.text.push(label);
      },
      measureText(s) {
        return { width: s.length * 6 };
      },
      createLinearGradient() {
        return { addColorStop() {} };
      }
    },
    { get: (o, k) => o[k] ?? (() => {}) }
  );
}

test('waterfall sections retain every ledge and both buttons drive the channel survey', () => {
  const code = ['waterfall-panel', 'river']
    .map(name => readFileSync(new URL('../app/' + name + '.js', import.meta.url), 'utf8'))
    .join('\n');
  const element = (tag, cls, textContent) => ({
    textContent,
    children: [],
    append(...items) {
      this.children.push(...items);
    },
    replaceChildren() {
      this.children = [];
    },
    setAttribute(key, value) {
      this[key] = value;
    },
    get valueAsNumber() {
      return Number(this.value);
    }
  });
  assert.equal(examples.length, 6);
  for (const f of examples) {
    const nodes = {},
      $ = key => (nodes[key] ??= element()),
      ctx = recordingContext(),
      river = world.riverProfile(f.channel),
      a = f.fall;
    $('elevation').getContext = () => ctx;
    let marker,
      centre,
      changes = 0;
    $('profile-range').onchange = () => changes++;
    const ui = {
      $,
      el: element,
      word: s => s,
      measure: String,
      dist2,
      fallNames,
      metersPerPixel,
      map: { clientWidth: 390, clientHeight: 760 },
      focusMap: (...p) => (centre = p)
    };
    runInNewContext(code, ui);
    ui.showHeightProfile(river, f.p[0], p => (marker = p));
    ui.inspectWaterfall(f, river);
    assert.ok($('kind').textContent.includes(fallNames[a.type]));
    assert.ok($('elevation')['aria-label'].includes(f.tags.name));
    assert.deepEqual(
      $('architectural-facts').children.map(item => item.children[1].textContent),
      [a.width.toFixed(1) + ' m', a.rock, a.radius.toFixed(1) + ' m']
    );
    const path = ctx.paths[0];
    const [x, y] = path[0],
      scale = (path[a.steps.length - 1][1] - y) / (a.head - a.tail);
    assert.ok(scale > 0);
    for (const [i, [d, h]] of a.steps.entries()) {
      assert.ok(Math.abs(path[i][0] - x - d * scale) < 1e-6);
      assert.ok(Math.abs(path[i][1] - y - (a.head - h) * scale) < 1e-6);
    }
    for (const [i, p] of [
      [1, a.foot],
      [0, a.lip]
    ]) {
      $('station-stops').children[i].onclick();
      assert.deepEqual(marker, p);
      assert.equal(centre[0], p[0]);
      assert.ok(centre[1] > p[1], 'selection stays above the mobile inspector');
    }
    assert.equal(changes, 2);
  }
});

test('the chute and pool follow the water layer, independently of the lip label', () => {
  for (const f of examples) {
    const camera = { x: f.p[0][0], y: f.p[0][1], w: 640, h: 480 };
    const paint = (z, layers) => {
      const ctx = recordingContext();
      renderMap(ctx, [plungeBasin(f), f], { ...camera, z }, { layers });
      return ctx;
    };
    const close = paint(19, {});
    assert.ok(close.text.includes(f.tags.name));
    assert.ok(close.text.some(s => s.includes(fallNames[f.fall.type])));
    const overview = paint(13, {});
    assert.deepEqual(overview.text, [f.tags.name, f.tags.height + ' m']);
    const unlabelled = paint(19, { labels: false });
    assert.deepEqual(unlabelled.text, []);
    assert.equal(unlabelled.fills, 2);
    const dry = paint(19, { waterways: false });
    assert.equal(dry.fills, 0);
    assert.deepEqual(dry.text, []);
  }
});
