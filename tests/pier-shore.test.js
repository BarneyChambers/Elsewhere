import test from 'node:test';
import assert from 'node:assert/strict';
import { World, extract, route } from '../src/index.js';
import { centerBox, dist, contains, lerp, key } from '../src/math.js';
import { land, sheets } from '../src/terrain.js';

for (const [seed, p, id, baseline, extended] of [
  ['Survey-3e84e718', [-10363978, 1490941], 'p0/-194/28', [215.04, 124.75, 51.1, 284.89, 399.39], [0, 1]],
  ['Survey-2e9b09eb', [232640, -219542], 'cape/2', [131.09, 96.51, 55.64, 102.29, 143.66], [0, 1, 2]]
]) {
  test('pier decks meet dry public landings at ' + id, () => {
    const w = new World(seed),
      b = centerBox(p, 530),
      fs = w.query(b, 18),
      sea = sheets(w, b, 14, 'sea');
    const prefix = id + '/waterfront/';
    const ferry = fs.find(f => f.id === prefix + 'ferry');
    const ex = extract(w, b, { zoom: 18 }).features;
    const narrow = new World(seed);
    for (let i = -2; i <= 2; i++) {
      const foot = fs.find(f => f.id === prefix + 'landing' + i),
        deck = fs.find(f => f.id === prefix + 'pier' + i);
      const [a, q] = foot.p;
      assert.equal(deck.tags.man_made, 'pier');
      assert.deepEqual(deck.p[0], q);
      assert.equal(deck.p.length, (i === 0 ? 3 : 2) + Number(extended.includes(i)));
      if (extended.includes(i)) assert.ok(dist(q, deck.p[1]) < 3.1);
      for (let j = 0; j <= 500; j++) {
        const t = lerp(a, q, j / 500);
        assert.ok(land(w, ...t) > 0, foot.id);
        assert.ok(!sea.some(f => contains(t, f.p) && !f.holes?.some(h => contains(t, h))), foot.id);
      }
      const leg = route(w, a, ferry.p[0], { mode: 'walk', maxSnap: 0.05, buffer: 500 });
      assert.ok(Math.abs(leg.metres - baseline[i + 2]) < 0.02, foot.id);
      for (const way of [foot, deck]) {
        const exported = ex.find(f => f.id === way.id);
        assert.ok(exported.p.some(pt => key(pt) === key(q)));
        assert.deepEqual(narrow.query(centerBox(q, 0.1), 15).find(f => f.id === way.id)?.p, way.p);
      }
    }
  });
}
