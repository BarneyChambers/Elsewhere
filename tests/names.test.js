import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/index.js';
import { metroLayout } from '../src/metro.js';
import { site } from '../src/network.js';
import { centerBox, dist2 } from '../src/math.js';

test('metro centres and distinct stations have unique names, including in different scripts', () => {
  for (const seed of ['barney', 'Halcyon', 'Orion']) {
    const w = new World(seed);
    for (const a of w.destinations().slice(0, 2)) {
      const t = w.placesIn(centerBox(a.p, 100), 0).find(d => d.metro);
      const m = metroLayout(w, t),
        names = new Map();
      for (const h of m.hubs) {
        assert.ok(!names.has(h.name), h.name);
        names.set(h.name, h.p);
      }
      assert.equal(new Set(m.stops.map(q => q.tags.name)).size, m.stops.length);
      for (const st of m.stops) {
        const p = names.get(st.tags.name);
        if (p) assert.equal(dist2(p, st.p[0]), 0);
      }
    }
  }
});

test('a lower tier respects a renamed city independent of cache order', () => {
  const w = new World('barney'),
    town = site(w, 1, 171, 227),
    city = site(w, 0, 50, 66);
  assert.notEqual(town.name, city.name);
  w.clear();
  assert.equal(city.name, site(w, 0, 50, 66).name);
  assert.equal(town.name, site(w, 1, 171, 227).name);
  assert.equal(site(w, 0, 111, 141).name, 'Castilar');
  assert.equal(town.tags['name:ar'], town.name);
});
