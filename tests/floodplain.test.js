import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/world.js';
import { centerBox, contains, dist, intersection, overlaps } from '../src/math.js';
import { naturalProfile, rivers } from '../src/drainage.js';
import { floodplainAt, floodplainIn, floodplainSample, primaryFloodplain } from '../src/floodplain.js';

const world = new World('Halcyon');
const site = primaryFloodplain(world);
const byPart = part => site.features.filter(f => f.waterscape.part === part);
const sample = p => floodplainSample(site, ...p, site.level);

test('four side channels split and rejoin at surveyed downstream vertices, enclosing dry gravel bars', () => {
  const profile = naturalProfile(world, site.channel);
  const threads = byPart('thread'),
    bars = byPart('bar'),
    banks = byPart('bank');
  const river = rivers(world, site.box, 15).find(f => f.id === site.channel + '/banks');
  assert.equal(threads.length, 4);
  assert.equal(bars.length, threads.length);
  for (const [i, f] of threads.entries()) {
    const k = profile.points.findIndex(q => dist(q.p, f.p[0]) < 1e-7);
    assert.ok(k >= 0);
    assert.deepEqual(f.p.at(-1), profile.points[k + f.p.length - 1].p);
    assert.equal(f.drainsTo, site.channel);
    assert.equal(f.widths.length, f.p.length);
    for (const [j, p] of f.p.entries()) {
      const a = sample(p);
      assert.equal(a.water, 'river');
      assert.ok(a.depth > 0);
      assert.equal(a.channel, site.channel);
      assert.ok(Math.abs(a.height - f.elevations[j]) < 1e-6);
    }
    assert.ok(contains(f.waterscape.centre, banks[i].p));
    const bar = bars[i];
    for (const g of [river, ...banks]) assert.ok(!overlaps(g.p, bar.p));
    const centre = sample(bar.waterscape.centre);
    assert.equal(centre.cover, 'gravel');
    assert.equal(centre.water, null);
    assert.ok(centre.height > centre.bankLevel);
  }
});

test('the oxbow has one lake level, a dry neck and no connection to the living river', () => {
  const [lake] = byPart('oxbow');
  const banks = rivers(world, site.box, 15).find(f => f.id === site.channel + '/banks');
  for (const f of [banks, ...byPart('bank')]) assert.ok(!overlaps(lake.p, f.p));
  // The two end sections coincide with the shoreline.
  for (let i = 1; i < lake.p.length / 2 - 1; i++) {
    const p = lake.p[i].map((x, j) => (x + lake.p.at(-1 - i)[j]) / 2);
    const a = sample(p);
    assert.equal(a.water, 'lake');
    assert.equal(a.height, lake.level);
    assert.equal(a.channel, lake.id);
  }
  const neck = lake.p[0].map((x, j) => (x + lake.p[lake.p.length / 2 - 1][j]) / 2);
  assert.equal(sample(neck).water, null);
});

test('inundation reaches the backswamp before the meadows and spares levees and tour stops', () => {
  const [swamp] = byPart('backswamp');
  const flood = sample(swamp.waterscape.centre);
  assert.equal(flood.cover, 'wetland');
  assert.equal(flood.inundation, swamp.waterscape.inundation);
  for (const f of byPart('meadow')) {
    const a = sample(f.waterscape.centre);
    assert.equal(a.inundation, f.waterscape.inundation);
    assert.ok(flood.inundation < a.inundation && a.inundation <= 1);
  }
  for (const f of byPart('levee')) {
    const a = sample(f.waterscape.centre);
    assert.ok(a.height > flood.height + 1.5);
    assert.ok(!a.water && !a.inundation);
  }
  for (const stop of site.stops) {
    const a = sample(stop.p);
    assert.ok(!a.water && !a.inundation);
    assert.ok(stop.feature.waterscape.facts.length >= 3);
    assert.equal(floodplainAt(world, ...stop.p), site);
    assert.equal(floodplainIn(world, centerBox(stop.p, 10))[0], site);
  }
});

test('survey rings are simple, seed-specific and repeatable regardless of query order', () => {
  const w = new World('Halcyon');
  const repeat = floodplainAt(w, ...site.p);
  assert.deepEqual(repeat.features, site.features);
  const other = primaryFloodplain(new World('Juniper'));
  assert.notDeepEqual(site.p, other.p);
  for (const reach of [site, other])
    for (const f of reach.features) {
      if (f.kind !== 'area') continue;
      const ps = f.p,
        n = ps.length;
      assert.ok(contains(f.waterscape.centre, ps), f.id);
      for (let i = 0; i < n; i++)
        for (let j = i + 2; j < n; j++) {
          if (!i && j === n - 1) continue;
          assert.ok(!intersection(ps[i], ps[(i + 1) % n], ps[j], ps[(j + 1) % n]), f.id);
        }
    }
});
