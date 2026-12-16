import assert from 'node:assert/strict';
import test from 'node:test';
import { World, roadBatter, earthworkSampler } from '../src/index.js';
import { centerBox, add, normal, unit, sub, segDist2 } from '../src/math.js';
import { structureAt } from '../src/grade.js';
import { roadWidth } from '../src/traffic-rules.js';

test('the earthwork fans out with cutting depth, leaving a ditch and a graded daylight line', () => {
  for (const delta of [-16, -8, -2, 3, 8, 17]) {
    let max = 0,
      last = null,
      end = 0;
    const profile = [];
    for (let k = 0; k <= 64 * 4; k++) {
      const d = k / 4;
      const q = roadBatter(8, 120 + d, -188, d, 6, 140, 140 + delta);
      assert.ok(Number.isFinite(q.height) && q.exposure >= 0 && q.exposure <= 1);
      if (d < 5) assert.ok(Math.abs(q.height - 140) < 0.09);
      if (last != null) max = Math.max(max, Math.abs(q.height - last) * 4);
      if (Math.abs(q.height - 140 - delta) > 0.04) end = d;
      last = q.height;
      profile.push(q);
    }
    assert.equal(last, 140 + delta);
    assert.ok(end <= 43 && end >= 8);
    if (Math.abs(delta) >= 8) assert.ok(end > 18);
    if (delta > 0) assert.ok(profile[30].height < profile[24].height - 0.055);
    assert.ok(max < 0.98, delta + ' m, transverse gradient ' + max);
    assert.ok(profile.some(q => q.part === (delta > 0 ? 'cut slope' : 'fill slope')));
  }
});
test('a driver can inspect the same graded surface after clipping and from a neighbouring tile', () => {
  const w = new World('Halcyon'),
    p = [-34638.46818796125, -41544.71925768951];
  const roads = r => w.query(centerBox(p, r), 17, { roadsOnly: true });
  const large = roads(625),
    small = roads(72);
  const sample = earthworkSampler(w.s, large, centerBox(p, 400));
  const crop = earthworkSampler(w.s, small, centerBox(p, 66));
  const f = small.find(f => f.pass && f.p.some((q, i) => i && segDist2(p, q, f.p[i - 1]) < 0.01));
  const edge = Math.min(9, roadWidth(f.tags) * 0.5) + 0.73;
  const k = f.p.findIndex((q, i) => i && segDist2(p, q, f.p[i - 1]) < 0.01);
  const v = normal(unit(sub(f.p[k], f.p[k - 1])));
  const h = structureAt(f.structure, p);
  for (let i = -45; i <= 45; i++) {
    const [x, y] = add(p, v, i);
    const base = w.groundAt(x, y);
    const a = sample(x, y, base);
    assert.deepEqual(crop(x, y, base), a);
    if (!a) continue;
    assert.ok(Math.abs(a.distance - Math.abs(i)) < 0.05);
    assert.ok(Math.abs(a.centre - h) < 0.01);
    assert.equal(a.edge, edge);
    if (Math.abs(i) < edge - 0.7) assert.ok(Math.abs(a.height - h) < 0.12);
    if (i === 9 || !i) assert.deepEqual(w.earthworkAt(x, y), a);
  }
  assert.throws(() => w.earthworkAt(1, NaN), TypeError);
  assert.equal(earthworkSampler(w.s, [], centerBox(p, 20)), null);
});
