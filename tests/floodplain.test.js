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

test('a selected braid follows the upstream trunk once and rejoins it below the bar, even from a cold cache', () => {
  const w = new World('Delta-2');
  for (let i = 0; i < 4; i++) {
    const id = 'floodplain/-3/3/thread' + i;
    const side = w.riverProfile(id + '/banks');
    assert.equal(side.id, id);
    const trunk = w.riverProfile(side.drainsTo);
    const { splitIndex, joinIndex, points } = side;
    assert.ok(splitIndex > 0 && joinIndex > splitIndex && joinIndex < trunk.points.length - 1);
    for (const [point, k] of [[points[0], splitIndex], [points.at(-1), joinIndex]]) {
      assert.deepEqual(point.p, trunk.points[k].p);
      assert.equal(point.elevation, trunk.points[k].elevation);
    }
    const main = w.traceRiver(trunk.id);
    const trace = w.traceRiver(id, { spacing: 50000 });
    const k = trace.sections.findIndex(s => s.id === id);
    assert.ok(k > 0);
    assert.equal(trace.sections[k - 1].id, trunk.id);
    assert.equal(trace.sections[k - 1].endIndex, splitIndex);
    assert.equal(trace.sections[k + 1].id, trunk.id);
    assert.equal(trace.sections[k + 1].startIndex, joinIndex);
    const bypass = trunk.points[joinIndex].metres - trunk.points[splitIndex].metres;
    assert.ok(Math.abs(trace.metres - (main.metres - bypass + side.metres)) < 1e-6);
    assert.equal(trace.basinId, main.basinId);
    assert.equal(trace.fall, main.fall);
    assert.equal(trace.source, main.source);
    for (const end of [points[0], points.at(-1)])
      assert.equal(trace.points.filter(q => dist(q.p, end.p) < 1e-7).length, 1);
    trace.points.forEach((q, j, all) => {
      if (j) assert.ok(q.metres > all[j - 1].metres && q.elevation <= all[j - 1].elevation);
    });
    assert.deepEqual(w.traceRiver(id, { limit: 1 }).sections.map(s => s.id), [id]);
    points[0].p[0] = Infinity;
    assert.deepEqual(w.riverProfile(id).points[0].p, trunk.points[splitIndex].p);
    w.clear();
  }
  for (const id of ['floodplain/-3/3/thread4', 'floodplain/-3/3/thread1/bar', 'floodplain/0/0/thread0'])
    assert.equal(w.riverProfile(id), null);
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
