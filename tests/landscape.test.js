import test from 'node:test';
import assert from 'node:assert/strict';
import { World, contextAt, traceRiver } from '../src/index.js';
import { add, centerBox, normal, sub, unit } from '../src/math.js';

const river = 'river/0/0';
test('trace follows mapped tributaries from headwaters to the receiving water', () => {
  for (const [seed, id, receiver] of [
    ['barney', river, 'ocean'],
    ['Halcyon', river, 'ocean'],
    ['Survey-5be1e0a0', 'river/-34/-31', 'lake'],
    ['Survey-d0d10597', 'river/178/-103', 'lake']
  ]) {
    const world = new World(seed);
    const r = traceRiver(world, id + '/banks', { spacing: 175 });
    assert.ok(r.complete && r.headwater && r.metres > 100000 && r.fall > 0);
    assert.equal(r.receiver, receiver);
    assert.equal(r.selected, id);
    assert.equal(r.sections[0].id, r.source);
    assert.equal(r.sections.length, new Set(r.sections.map(s => s.id)).size);
    assert.ok(r.sections.some(s => s.id === id));
    assert.equal(r.points[0].metres, 0);
    assert.equal(r.points.at(-1).metres, r.metres);
    assert.equal(world.contextAt(...r.points.at(-1).p).water, receiver);
    for (const [k, s] of r.sections.entries()) {
      const profile = world.riverProfile(s.id);
      assert.ok(s.runoff >= 0 && s.startLevel >= s.endLevel);
      assert.equal(profile.intermittent, s.intermittent);
      assert.equal(profile.drainsTo, s.drainsTo);
      assert.deepEqual(r.points.find(p => p.metres === s.offset)?.p, s.from);
      assert.deepEqual(profile.points.at(-1).p, s.to);
      assert.equal(profile.metres, s.metres);
      if (k) {
        const prev = r.sections[k - 1];
        assert.equal(prev.drainsTo, s.id);
        assert.deepEqual(prev.to, s.from);
        assert.equal(prev.endLevel, s.startLevel);
        assert.equal(prev.metres + prev.offset, s.offset);
        assert.ok(!s.tributaries.includes(prev.id));
      }
      for (const other of s.tributaries) {
        const tributary = world.riverProfile(other);
        assert.equal(tributary.drainsTo, s.id);
        assert.deepEqual(tributary.points.at(-1).p, s.from);
      }
      const mid = profile.points[profile.points.length >> 1].p;
      const observed = world.contextAt(...mid);
      assert.equal(observed.basin.id, r.basinId);
      assert.equal(observed.channel.intermittent, s.intermittent);
      assert.equal(observed.water, s.water);
    }
    for (let i = 1; i < r.points.length; i++) {
      const q = r.points[i],
        last = r.points[i - 1];
      assert.ok(q.metres > last.metres && q.elevation <= last.elevation && q.width > 0);
      assert.ok(q.section >= last.section);
    }
  }
});

test('partial waterways never invent mouths and invalid inputs are bounded', () => {
  const w = new World('barney');
  const s = w.traceRiver(river, { limit: 1 });
  assert.equal(s.complete, false);
  assert.equal(s.basinId, null);
  assert.equal(s.receiver, null);
  assert.equal(s.outlet, 'limit');
  assert.equal(s.sections.length, 1);
  assert.equal(s.sections[0].id, river);
  assert.ok(!('points' in s));
  for (const id of [null, {}, 'river/1/2/nope', 'river/0/999999999', 'basin/1/2'])
    assert.equal(w.traceRiver(id), null);
  for (const limit of [0, 1.5, 257, Infinity]) assert.throws(() => w.traceRiver(river, { limit }), RangeError);
  for (const spacing of [1, -5, NaN, Infinity, 50001])
    assert.throws(() => w.traceRiver(river, { spacing }), RangeError);
  for (const x of [NaN, Infinity, '4', 2 ** 40 + 1]) assert.throws(() => w.contextAt(x, 1), RangeError);
});

test('resources, drainage and slope reflect actual conditions on a transect', () => {
  const w = new World('barney');
  const p = w.riverProfile(river).points;
  const u = normal(unit(sub(p[141].p, p[139].p)));
  const [stream, bank, slope, field] = [0, 79, 220, 3000].map(d => contextAt(w, ...add(p[140].p, u, d)));
  assert.equal(stream.cover, 'water');
  assert.equal(stream.access, 0);
  assert.equal(bank.landform, 'floodplain');
  assert.equal(bank.soil, 'alluvial');
  assert.ok(bank.floodRisk > 0.7 && bank.irrigable > 0.7);
  assert.equal(bank.channel.id, stream.channel.id);
  assert.ok(slope.channel.bankDistance > bank.channel.bankDistance && slope.floodRisk < bank.floodRisk);
  assert.equal(slope.irrigable, 0);
  assert.equal(slope.rock, bank.rock);
  assert.ok(slope.slope > field.slope && slope.access < field.access);
  assert.equal(field.channel, null);
  assert.equal(w.watercourseAt(...slope.p), null);
  const arid = new World('Survey-5be1e0a0').contextAt(-261269, 684849);
  assert.equal(arid.biome, 'desert');
  assert.equal(arid.irrigable, 0);
  assert.ok(arid.resources.crops < 0.12 && arid.resources.crops < field.resources.crops);
  const shore = w.contextAt(...w.earth.bay.p),
    open = w.contextAt(...w.earth.ocean.p);
  assert.ok(shore.coast.metres > 0 && shore.coast.exposure > 0 && shore.resources.marine > 0);
  assert.equal(open.water, 'ocean');
  assert.equal(open.resources.marine, 1);
  assert.equal(open.resources.freshWater, 0);
  assert.equal(open.resources.crops, 0);
  assert.equal(open.basin, null);
  assert.equal(w.towns.map.size, 0);
});

test('reading across a region, queries and mutation of returned records cannot change a site or a trace', () => {
  const w = new World('Avocado Coast', { cacheScale: 0.04 });
  const itinerary = w.traceRiver(river, { spacing: 100 });
  const copy = structuredClone(itinerary);
  itinerary.points[0].p[0] += 32;
  itinerary.sections[0].from[0] += 25;
  itinerary.sections[0].tributaries.push('invalid');
  assert.deepEqual(w.traceRiver(river, { spacing: 100 }), copy);
  const observe = i => w.contextAt(43177 * i - 800000, -12212 * i - 19000);
  const sites = Array.from({ length: 48 }, (_, i) => observe(i));
  for (const s of sites) {
    for (const n of [
      s.moisture,
      s.temperature,
      s.floodRisk,
      s.irrigable,
      s.access,
      s.drainage,
      ...Object.values(s.resources)
    ])
      assert.ok(n >= 0 && n <= 1);
    assert.ok(s.slope >= 0 && (s.aspect === null || (s.aspect >= 0 && s.aspect < 360)));
    assert.equal(s.elevation, w.terrainAt(...s.p).elevation);
  }
  w.clear();
  w.riversIn(centerBox([0, 0], 83000), 9);
  for (let i = sites.length - 1; i >= 0; i--) assert.deepEqual(observe(i), sites[i]);
  assert.deepEqual(w.traceRiver(river, { spacing: 100 }), copy);
});
