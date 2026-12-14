import test from 'node:test';
import assert from 'node:assert/strict';
import { World, route } from '../src/index.js';
import { centerBox, dist, intersection, pad, segDist2 } from '../src/math.js';
import { site } from '../src/network.js';

test('side streets and occupied plots maintain clearance along a passing mainline', () => {
  for (const [seed, p, count] of [
    ['Audit-5f9bda27', [-117481, -41085], 126],
    ['Audit-1c0399fa', [-102297, 100136], 65]
  ]) {
    const w = new World(seed);
    const b = centerBox(p, 150),
      fs = w.query(b, 19);
    const rail = fs.filter(f => f.tags.railway === 'rail' && !f.tags.tunnel && !f.tags.bridge);
    const ways = fs.filter(f => f.tags.highway && /\/(s|access)$/.test(f.id));
    assert.ok(rail.length && ways.length > 36);
    for (const f of ways)
      for (const g of rail) {
        for (let j = 1; j < f.p.length; j++)
          for (let k = 1; k < g.p.length; k++) {
            const a = f.p[j - 1],
              b = f.p[j],
              c = g.p[k - 1],
              d = g.p[k];
            assert.ok(!intersection(a, b, c, d), f.id);
            const gap = Math.min(segDist2(a, c, d), segDist2(b, c, d), segDist2(c, a, b), segDist2(d, a, b));
            assert.ok(gap >= 4.6 ** 2, f.id);
          }
      }
    const plots = w.parcelsIn(b);
    assert.ok(plots.length >= count);
    assert.ok(plots.every(f => f.streetId && f.accessId));
    const wide = new Map(new World(seed).parcelsIn(pad(b, 122)).map(f => [f.id, f]));
    for (const f of plots) assert.deepEqual(wide.get(f.id), f);
  }
});

test('a platform beside a mountain rail yard favours a connected approach from town', () => {
  const w = new World('Survey-69b9c19b'),
    t = site(w, 0, 198, -168);
  const fs = w.query(centerBox(t.stop, 250), 16);
  const platform = fs.find(f => f.id === t.id + '/station/platform');
  const path = fs.find(f => f.id === t.id + '/station/access');
  assert.deepEqual(path.p.at(-1), platform.p[0]);
  const walk = route(w, t.p, platform.p[0], { mode: 'walk', buffer: 300, maxSnap: 0.1 });
  assert.ok(walk?.ways.includes(path.id) && walk.metres < 2 * dist(t.p, t.stop));
  assert.ok(dist(platform.p[0], t.stop) < 6);
});
