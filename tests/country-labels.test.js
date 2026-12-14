import test from 'node:test';
import assert from 'node:assert/strict';
import { World, renderMap, metersPerPixel } from '../src/index.js';
import { centerBox, inside, contains, hits } from '../src/math.js';
import { displayQuery } from '../src/display.js';
function labels(w, p, z, layers = {}) {
  const scale = metersPerPixel(z);
  const b = centerBox(p, 727 * scale, 464.5 * scale);
  const { fs } = displayQuery(w, b, z),
    water = fs.filter(f => f.surface === 'sea');
  const placeLabels = [],
    text = [];
  const ctx = new Proxy(
    {
      measureText: t => ({ width: t.length * 8 }),
      fillText(name, x, y) {
        text.push({ name, x, y });
      }
    },
    { get: (o, k) => o[k] ?? (() => {}) }
  );
  w.terrainRaster = () => null;
  renderMap(ctx, fs, { x: p[0], y: p[1], w: 1454, h: 929, z }, { world: w, placeLabels, layers });
  const countries = placeLabels.filter(f => f.feature.tags.place === 'country');
  const cities = placeLabels.filter(f => f.feature.tags.capital === 'yes' && f.box[2] - f.box[0] === 14);
  for (const { feature: f, box } of countries) {
    const x = (box[0] + box[2]) / 2,
      y = (box[1] + box[3]) / 2;
    assert.ok(
      text.some(t => t.name === f.tags.name && Math.abs(t.x - x) < 0.001 && Math.abs(t.y - y) < 0.001),
      f.id
    );
    const shown = [p[0] + (x - 727) * scale, p[1] + (y - 464.5) * scale];
    assert.equal(w.countryAt(...shown)?.id, f.id, f.tags.name);
    assert.ok(
      !water.some(g => inside(shown, g.box) && contains(shown, g.p) && !g.holes?.some(h => contains(shown, h)))
    );
    assert.ok(!cities.some(c => hits(c.box, box)));
  }
  return { countries, cities, fs };
}
test('country labels clear capitals without crossing national borders or visible water', () => {
  for (const [seed, p, z, target, min] of [
    ['Survey-37c131d3', [-22749144, -18732364], 4.42, 'country/7/30/1', 39],
    ['Survey-7db42ee9', [944033, 574509], 4.16, 'country/-1/0/2', 30]
  ]) {
    const w = new World(seed),
      { countries, cities } = labels(w, p, z);
    assert.ok(countries.length >= min);
    const f = countries.find(l => l.feature.id === target).feature;
    assert.ok(cities.some(c => c.feature.id === f.capital.id));
    assert.deepEqual(f.p[0], w.countryAt(...f.p[0]).p);
    assert.equal(labels(w, p, z, { boundaries: false }).countries.length, 0);
  }
});
test('an island without space for both labels keeps its capital until the next scale', () => {
  const w = new World('Survey-7db42ee9'),
    { fs, countries, cities } = labels(w, [944033, 574509], 4.16);
  const island = fs.find(f => f.id === 'country/2/0/1');
  assert.ok(island && !countries.some(c => c.feature.id === island.id));
  assert.ok(cities.some(c => c.feature.id === island.capital.id));
  for (const z of [5.5, 6.3]) {
    const close = labels(w, island.p[0], z);
    assert.ok(close.countries.some(c => c.feature.id === island.id));
    assert.ok(close.cities.some(c => c.feature.id === island.capital.id));
  }
});
