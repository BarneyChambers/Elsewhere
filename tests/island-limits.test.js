import test from 'node:test';
import assert from 'node:assert/strict';
import { World, metersPerPixel } from '../src/index.js';
import { centerBox, contains, dist, inside, hits } from '../src/math.js';
import { land } from '../src/terrain.js';

test('closed offshore limits surround actual dry islands even within water polygon holes', () => {
  for (const [seed, p, z] of [
    ['Survey-8efbdceb', [-17991476, -708203], 4.32],
    ['Survey-8efbdceb', [-17366230, -1802618], 4.92],
    ['r12-ocean-2', [551110, 0], 4.55]
  ]) {
    const w = new World(seed),
      s = metersPerPixel(z),
      b = centerBox(p, 640 * s, 377.5 * s);
    const fs = w.query(b, z, { display: true }),
      sea = fs.filter(f => f.surface === 'sea');
    const loops = fs.filter(f => f.tags.maritime && dist(f.p[0], f.p.at(-1)) < 1 && inside(f.p[0], b));
    assert.ok(loops.length >= 2);
    for (const f of loops) {
      const [left, top, right, bottom] = f.box;
      let anchor = false;
      for (let x = Math.ceil(left / 20000) * 20000; x <= right; x += 20000)
        for (let y = Math.ceil(top / 20000) * 20000; y <= bottom; y += 20000) {
          const a = [x, y];
          if (land(w, x, y) < 0 || !contains(a, f.p)) continue;
          if (sea.some(g => inside(a, g.box) && g.holes?.some(h => contains(a, h)))) anchor = true;
        }
      assert.ok(anchor, f.id);
    }
    if (z === 4.32) {
      for (const q of [
        [-20523810, -2156190],
        [-18540000, -1990000],
        [-16070000, -1900000],
        [-16060000, -1580000]
      ])
        assert.ok(!loops.some(f => contains(q, f.p)));
    }
  }
});

test('atlas rim intersections agree across a z7 pan in either cache order', () => {
  const w = new World('r12-ocean-2'),
    a = centerBox([2420000, 678857], 170000),
    b = centerBox([2540000, 626000], 180000);
  const limit = (w, box) =>
    w.query(box, 7, { display: true }).filter(f => f.tags.maritime && hits(f.box, a) && hits(f.box, b));
  const first = limit(w, a);
  assert.ok(first.length);
  assert.deepEqual(limit(w, b), first);
  assert.deepEqual(limit(new World(w.seed), b), first);
});
