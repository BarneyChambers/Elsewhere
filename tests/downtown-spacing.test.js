import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/index.js';
import { districtPlan, parcelate } from '../src/city.js';
import { area, centerBox, dist, key, line, rectangle, segDist2 } from '../src/math.js';
import { clipFeatures } from '../src/export.js';

test('later downtown blocks are larger while the original market, arterial cuts and aligned grids are retained', () => {
  const t = new World('Caldera').home;
  const regular = { ...t, k: 5 };
  const district = districtPlan(t, t.p, null, 0.1);
  const grid = districtPlan(regular, t.p, null, 0.1);
  function divideBlock(style, renewal, x) {
    const ps = rectangle([x, 0], [1, 0], 370, 325);
    const roads = ps.map((p, i) => line('arterial' + i, [p, ps[(i + 1) % 4]], { highway: 'primary' }));
    const plan = [],
      blocks = [];
    parcelate(
      { ...t, ...style, renewal, intensity: () => 0.13, blockScale: style.scale },
      { ps, roads },
      plan,
      blocks,
      'city-centre'
    );
    let sum = 0;
    for (const b of blocks) {
      sum += area(b.ps);
      assert.equal(b.roads.length, b.ps.length);
      for (const [i, r] of b.roads.entries())
        for (const p of [b.ps[i], b.ps[(i + 1) % b.ps.length]])
          assert.ok(r.p.slice(1).some((q, j) => segDist2(p, r.p[j], q) < 1e-8));
    }
    assert.ok(Math.abs(sum - area(ps)) < 0.01);
    assert.ok(plan.length);
    return { n: blocks.length, lines: plan.map(f => f.p.map(p => key(p))) };
  }
  const old = divideBlock(district, 0, 810),
    newer = divideBlock(district, 1, 810);
  assert.ok(newer.n < old.n);
  assert.deepEqual(divideBlock(district, 0, 0), divideBlock(district, 1, 0));
  assert.deepEqual(divideBlock(grid, 0, 810), divideBlock(grid, 1, 810));
});

test('a planned grid and an older fine centre both survive the downtown spacing pass', () => {
  const b = centerBox([0, -165], 800);
  const classes = new Set([
    'motorway',
    'trunk',
    'primary',
    'secondary',
    'tertiary',
    'unclassified',
    'residential',
    'living_street',
    'motorway_link',
    'trunk_link',
    'primary_link',
    'secondary_link',
    'tertiary_link'
  ]);
  function density(seed) {
    const streets = new World(seed)
      .query(b, 14, { roadsOnly: true })
      .filter(f => f.kind === 'line' && classes.has(f.tags.highway));
    const clipped = clipFeatures(streets, b);
    return clipped.reduce((n, f) => n + f.p.slice(1).reduce((m, p, i) => m + dist(p, f.p[i]), 0), 0) / 2560;
  }
  const old = density('Alpine'),
    regular = density('Wintersea'),
    rebuilt = density('Solace');
  assert.ok(old > 16.5 && old < 18);
  assert.ok(regular > 11.5 && regular < 13.5);
  assert.ok(rebuilt > regular && rebuilt < old - 2);
});
