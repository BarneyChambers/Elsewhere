import test from 'node:test';
import assert from 'node:assert/strict';
import { World, renderMap, metersPerPixel, extract, toOSM } from '../src/index.js';
import { centerBox, contains, inside, area, lerp, pad } from '../src/math.js';
import { land } from '../src/terrain.js';
import { displayQuery } from '../src/display.js';
import { climatePoint } from '../src/relief.js';

const seed = 'Survey-d0d10597',
  p = [-1360934, 3180816],
  z = 9.11,
  m = metersPerPixel(z),
  view = centerBox(p, 640 * m, 377.5 * m);
const parks = fs => fs.filter(f => f.tags.boundary === 'protected_area');

test('sparse highland parks follow dry, undeveloped terrain, with local names and a stable extent', () => {
  const w = new World(seed),
    fs = displayQuery(w, view, z).fs,
    sites = parks(fs);
  assert.ok(sites.length >= 2 && sites.length <= 6);
  assert.equal(new Set(sites.map(f => f.tags.name)).size, sites.length);
  for (const f of sites) {
    assert.ok(f.p.length <= 96 && area(f.p) > 20e6);
    assert.equal(f.tags.protect_class, '2');
    assert.equal(f.tags.name, f.tags['name:bn']);
    assert.match(f.tags.name, /জাতীয় উদ্যান/);
    assert.ok(contains(f.focus, f.p));
    assert.ok(climatePoint(w, ...f.focus, {}).height > 1540);
    for (const q of f.p) for (let j = 1; j <= 8; j++) assert.ok(land(w, ...lerp(f.focus, q, j / 8)) > 0);
    assert.ok(!w.placesIn(pad(f.box, 500), 1).some(t => contains(t.p, f.p)));
    const edge = f.p[2];
    for (const zoom of [8, 11, 15]) {
      const crop = new World(seed).query(centerBox(edge, 4), zoom, { display: true });
      assert.deepEqual(
        parks(crop).find(g => f.id === g.id),
        f
      );
    }
  }
  const coast = w.earth.ocean.p;
  assert.equal(parks(w.query(centerBox(coast, 12000), 9, { display: true })).length, 0);
});

test('forest reserves keep their shape and protection tags through clipped exports', () => {
  const w = new World('barney'),
    focus = [238255, -209854],
    f = parks(w.query(centerBox(focus, 220), 10))[0];
  assert.ok(f && contains(focus, f.p) && climatePoint(w, ...focus, {}).forest >= 0.72);
  const edge = f.p[3],
    crop = centerBox(edge, 250),
    ex = extract(w, crop, { zoom: 14 });
  const clipped = ex.features.find(g => g.id === f.id);
  assert.ok(clipped && clipped.p.every(q => inside(q, pad(crop, 0.01))));
  assert.ok(area(clipped.p) > 0 && area(clipped.p) < area(f.p));
  assert.match(toOSM(ex), /k="boundary" v="protected_area"[^\n]*k="protect_class" v="2"/);
  assert.equal(parks(w.query(centerBox(w.home.p, 7000), 10, { display: true })).length, 0);
  const game = new World(seed);
  for (const opts of [{ roadsOnly: true }, { poisOnly: true }]) {
    game.query(centerBox([-1420152, 3185010], 250), 14, opts);
    assert.equal(game.reserves.map.size, 0);
  }
});
test('landscape labels share the pick and collision layers, with an outline visible at atlas scale', () => {
  const w = new World(seed),
    fs = displayQuery(w, view, z).fs;
  const scene = fs.filter(f => f.surface === 'reserve' || f.tags.place || f.tags.natural === 'peak');
  const render = (zoom, layers = {}) => {
    const placeLabels = [],
      strokes = [],
      names = [];
    const ctx = new Proxy(
      {
        measureText: t => ({ width: t.length * 7 }),
        stroke() {
          strokes.push(this.strokeStyle);
        },
        fillText(t) {
          names.push(t);
        }
      },
      { get: (o, k) => o[k] ?? (() => {}) }
    );
    renderMap(ctx, scene, { x: p[0], y: p[1], z: zoom, w: 1280, h: 755 }, { layers, placeLabels });
    return {
      labels: placeLabels.filter(l => l.feature.surface === 'reserve'),
      outline: strokes.includes('#408657bf'),
      names
    };
  };
  const shown = render(z);
  assert.ok(shown.outline && shown.labels.length > 0);
  for (const { feature, box } of shown.labels) {
    assert.ok(shown.names.includes(feature.tags.name));
    assert.ok(
      contains([p[0] + ((box[0] + box[2]) / 2 - 640) * m, p[1] + ((box[1] + box[3]) / 2 - 377.5) * m], feature.p)
    );
  }
  const atlas = render(8);
  assert.ok(atlas.outline && !atlas.labels.length);
  for (const controls of [{ land: false }, { boundaries: false }, { languages: true }]) {
    const hidden = render(z, controls);
    assert.ok(!hidden.outline && !hidden.labels.length);
  }
  const off = render(z, { labels: false });
  assert.ok(off.outline && !off.labels.length);
});
