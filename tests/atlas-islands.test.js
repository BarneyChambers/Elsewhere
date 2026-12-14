import test from 'node:test';
import assert from 'node:assert/strict';
import { World, renderMap, metersPerPixel } from '../src/index.js';
import { centerBox, inside, contains, key } from '../src/math.js';
import { sheets, land, contour, contourAreas } from '../src/terrain.js';
import { site } from '../src/network.js';
import { displayQuery } from '../src/display.js';
const wet = (fs, p) =>
  fs.some(f => f.surface === 'sea' && inside(p, f.box) && contains(p, f.p) && !f.holes?.some(h => contains(p, h)));

test('inhabited islands remain dry at original, selectable city positions through z4–7', () => {
  const w = new World('Survey-37c131d3');
  for (const [i, j] of [
    [-466, -339],
    [-463, -364],
    [-481, -349]
  ]) {
    const city = site(w, 0, i, j),
      p = city.p,
      b = centerBox(p, 200);
    assert.ok(land(w, ...p) > 0);
    assert.ok(wet(sheets(w, b, 4, 'sea'), p));
    for (const z of [4, 7, 5, 6, 4]) {
      const fs = displayQuery(w, b, z).fs;
      assert.ok(!wet(fs, p), city.id + ' at ' + z);
      assert.deepEqual(fs.find(f => f.id === city.id)?.p[0], p);
      const placeLabels = [];
      const ctx = new Proxy(
        { measureText: t => ({ width: t.length * 6 }) },
        { get: (o, k) => o[k] ?? (() => {}) }
      );
      renderMap(ctx, fs, { x: p[0], y: p[1], z, w: 512, h: 320 }, { placeLabels });
      assert.ok(placeLabels.some(item => item.feature.id === city.id && inside([256, 160], item.box)));
    }
    assert.ok(wet(sheets(w, b, 4, 'sea'), p), 'unoccupied cached sheet must stay immutable');
  }
});
test('mixed sheets retain their existing island holes, unoccupied coasts and unchanged tile rims', () => {
  const p = [8.14, 7.13];
  const value = (x, y) =>
    Math.min((x - 3) ** 2 + (y - 3) ** 2 - 2.1, (x - p[0]) ** 2 + (y - p[1]) ** 2 - 0.01, 9.5 - x);
  const baseline = contour(0, 0, 10, 1, value);
  const occupied = contour(0, 0, 10, 1, value, null, [{ p }]);
  const water = rings => contourAreas(rings, 'water', 0, {}, 'sea');
  assert.ok(wet(water(baseline), p));
  assert.ok(!wet(water(occupied), p));
  assert.ok(!wet(water(occupied), [3, 3]));
  assert.ok(wet(water(occupied), [7.8, 7]));
  const rim = rings =>
    rings
      .flat()
      .filter(([x, y]) => x === 0 || x === 10 || y === 0 || y === 10)
      .map(p => key(p))
      .sort();
  assert.deepEqual(rim(baseline), rim(occupied));
  assert.deepEqual(contour(0, 0, 10, 1, value, null, []), baseline);
});
test('atlas retains broad scene capitals while avoiding extra contours over empty ocean', () => {
  const w = new World('Survey-37c131d3'),
    m = metersPerPixel(4.42),
    b = centerBox([-22749144, -18732364], 640 * m, 377.5 * m);
  const fs = w.query(b, 4.42, { display: true }),
    cities = fs.filter(f => f.tags.place === 'city');
  assert.ok(cities.length >= 49);
  assert.ok(cities.every(f => !wet(fs, f.p[0])));
  const ocean = centerBox(w.earth.ocean.p, 25000),
    plain = sheets(w, ocean, 4, 'sea');
  assert.ok(plain.length && wet(plain, w.earth.ocean.p));
  const marked = sheets(w, ocean, 4, 'display', { sites: [], hidden: new Set() });
  assert.ok(marked.every((f, i) => f === plain[i]));
});
