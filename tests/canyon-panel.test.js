import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import * as math from '../src/math.js';
import { canyonAt } from '../src/canyons.js';
import { World } from '../src/world.js';
import { renderMap } from '../src/render.js';

const world = new World('Halcyon');
const scripts = ['canyon-panel', 'river', 'survey']
  .map(name => readFileSync(new URL('../app/' + name + '.js', import.meta.url), 'utf8'))
  .join('\n');

function recorder() {
  return new Proxy(
    {
      labels: [],
      bands: [],
      strokes: [],
      beginPath() {
        this.points = [];
      },
      lineTo(x, y) {
        this.points.push([x, y]);
      },
      fill() {
        if (this.points?.length) this.bands.push(this.points);
      },
      stroke() {
        if (this.points?.length) this.strokes.push(this.points);
      },
      fillText(s) {
        this.labels.push(s);
      },
      measureText(s) {
        return { width: s.length * 6 };
      },
      createLinearGradient() {
        return { addColorStop() {} };
      }
    },
    { get: (target, key) => target[key] ?? (() => {}) }
  );
}

function element(tag, cls, textContent) {
  return {
    textContent,
    children: [],
    classList: {
      toggle() {},
      remove() {},
      contains() {
        return false;
      }
    },
    setAttribute(key, value) {
      this[key] = value;
    },
    append(...items) {
      this.children.push(...items);
    },
    replaceChildren() {
      this.children = [];
    },
    get valueAsNumber() {
      return Number(this.value);
    },
    getBoundingClientRect() {
      return { width: 330, height: 310 };
    }
  };
}

test('the A–B slider uses signed offsets, including between unevenly spaced survey points', () => {
  const scope = { ...math };
  runInNewContext(scripts, scope);
  const a = {
    sectionOrigin: [50, 60],
    sectionAxis: [0, -1],
    section: [
      [-20, 100],
      [-3, 32],
      [0, 30],
      [12, 90]
    ]
  };
  const result = scope.canyonSectionAt(a, -7);
  assert.deepEqual(result.p, [50, 67]);
  assert.equal(result.height, 48);
  assert.equal(scope.canyonSectionAt(a, 30).height, 90);
});

test('all six canyon stops link back to the correct section, including after tracing a river', () => {
  const rows = world.canyonDestinations();
  assert.equal(rows.length, 6);
  for (const { feature: f } of rows) {
    const a = f.canyon,
      ctx = recorder(),
      nodes = {},
      $ = key => (nodes[key] ??= element());
    $('elevation').getContext = () => ctx;
    let visited;
    const scope = {
      ...math,
      canyonAt,
      lookupWorld: world,
      $,
      el: element,
      measure: n => Math.round(n) + ' m',
      word: String,
      canyonCursor: null,
      riverPoint: null,
      riverLine: null,
      requestPaint() {},
      focusMap() {},
      screen: () => [130, 120],
      map: { clientWidth: 390, clientHeight: 740 },
      state: { x: 0, y: 0, z: 14 },
      visitRelatedPlace: id => (visited = id)
    };
    runInNewContext(scripts, scope);
    scope.showSurvey(a.channel ? world.riverProfile(a.channel) : null, a.sectionOrigin, f);
    scope.inspectCanyon(f, null);
    assert.equal($('profile').hidden, a.kind === 'slot');
    assert.equal($('picked').textContent, a.name);
    assert.ok($('elevation')['aria-label'].includes(a.name));
    const [range, fit, ...buttons] = $('station-stops').children;
    assert.equal(buttons.length, 3);
    const current = buttons.find(button => button['aria-current'] === 'location');
    current.onclick();
    assert.equal(visited, f.id);
    const slider = range.children[1];
    for (const [offset, h] of [a.section[0], a.section[7], a.section.at(-1)]) {
      slider.value = offset;
      slider.oninput();
      slider.onchange();
      assert.deepEqual(scope.canyonCursor, math.add(a.sectionOrigin, a.sectionAxis, offset));
      assert.ok(slider['aria-valuetext'].includes(h.toLocaleString('en-GB', { maximumFractionDigits: 1 }) + ' m'));
    }
    fit.onclick();
    if (!a.channel) continue;
    const selected = scope.canyonCursor;
    $('trace-river').onclick();
    assert.ok(scope.riverLine);
    assert.equal(scope.canyonCursor, null);
    $('trace-river').onclick();
    assert.equal(scope.riverLine, null);
    assert.deepEqual(scope.canyonCursor, selected);
  }
});

test('cliff faces, seasonal wash and trail respect independent map layers', () => {
  for (const kind of ['slot', 'gorge']) {
    const site = world.canyon(kind),
      [x, y] = site.p;
    const paint = layers => {
      const ctx = recorder();
      renderMap(
        ctx,
        site.features,
        { x, y, w: 900, h: 640, z: kind === 'slot' ? 17 : 14 },
        { layers: { pois: false, labels: false, ...layers } }
      );
      return ctx;
    };
    const walls = paint({ waterways: false, roads: false });
    assert.ok(walls.bands.length >= 2);
    assert.ok(walls.bands.every(points => points.every(p => p.every(Number.isFinite))));
    const hidden = paint({ terrain: false, roads: false, waterways: false });
    assert.equal(hidden.bands.length, 0);
    assert.equal(hidden.strokes.length, 0);
    if (kind === 'slot') {
      assert.ok(paint({ terrain: false, roads: false }).strokes.length);
      assert.ok(paint({ terrain: false, waterways: false }).strokes.length);
    }
  }
});
