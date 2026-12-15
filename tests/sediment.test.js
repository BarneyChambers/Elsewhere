import test from 'node:test';
import assert from 'node:assert/strict';
import { World, extract, toGeoJSON, toOSM } from '../src/index.js';
import { centerBox, add, contains, inside, length } from '../src/math.js';
import { sedimentCoast, depositAt } from '../src/sediment.js';
import { basinField, continentalField } from '../src/geography.js';
import { sheets } from '../src/terrain.js';

const world = new World('Halcyon');
const shelf = sedimentCoast(world);

test('coastal planning reads every branch width without fitting quays to an open channel', () => {
  const w = new World('London');
  const s = sedimentCoast(w);
  const area = centerBox(s.deposits[0].land.focus, 850);
  const streets = w.query(area, 19);
  const arms = streets.filter(f => f.delta?.kind === 'branch');
  assert.ok(arms.length);
  for (const f of arms) {
    assert.equal(f.widths.length, f.p.length);
    assert.ok(f.widths.every(width => width === f.width));
  }
  assert.ok(!streets.some(f => f.bank || f.tags.building));
});

test('a real river supplies the fan and every selected distributary has a continuous upstream trace', () => {
  for (const w of [world, new World('Terra'), new World('Ember-Field'), new World('Ocean')]) {
    const s = sedimentCoast(w),
      source = w.riverProfile(s.source);
    assert.ok(s.arms.length >= 4 && s.arms.length <= 6);
    assert.equal(
      s.arms.reduce((a, f) => a + f.delta.percent, 0),
      100
    );
    assert.ok(Math.abs(s.arms.reduce((a, f) => a + f.runoff, 0) - s.runoff) < 1e-8);
    assert.deepEqual(
      source.distributaries,
      s.arms.map(f => f.id)
    );
    assert.equal(source.drainsTo, s.main.id);
    const full = w.traceRiver(s.source);
    assert.equal(full.sections.at(-1).id, s.main.id);
    assert.ok(full.sections.length >= 3);
    assert.ok(s.arms.every(f => f.runoff <= s.main.runoff));
    for (const f of s.arms) {
      const profile = w.riverProfile(f.id),
        trace = w.traceRiver(f.id, { spacing: 140 });
      assert.ok(profile.tidal && !profile.intermittent);
      assert.equal(profile.metres, length(f.p));
      assert.equal(profile.fall, 0);
      assert.equal(trace.receiver, 'ocean');
      assert.equal(trace.basinId, s.source);
      assert.ok(trace.complete);
      assert.equal(trace.source, full.source);
      const parent = trace.sections.at(-2),
        branch = trace.sections.at(-1);
      assert.equal(parent.id, s.source);
      assert.equal(parent.drainsTo, f.id);
      assert.deepEqual(parent.to, branch.from);
      assert.equal(parent.endLevel, branch.startLevel);
      assert.equal(branch.id, f.id);
      assert.equal(branch.drainsTo, null);
      assert.equal(w.contextAt(...branch.to).water, 'ocean');
      assert.ok(
        trace.points.every((p, i, ps) => !i || (p.metres > ps[i - 1].metres && p.elevation <= ps[i - 1].elevation))
      );
      const p = f.p[f.p.length >> 1],
        context = w.contextAt(...p);
      assert.equal(context.basin.id, s.source);
      assert.equal(context.channel.id, f.id);
      assert.equal(context.resources.freshWater, 0);
      assert.equal(w.habitatAt(...p).water, 'river');
      assert.ok(w.terrainAt(...p).tidal);
      assert.equal(w.groundAt(...p), 0);
    }
  }
  assert.equal(world.traceRiver(shelf.id + '/no-such-branch'), null);
});

test('the same shore cuts the sea sheets and exposes the surveyed marsh and dune crests', () => {
  for (const w of [world, new World('Ocean'), new World('Carts')]) {
    const s = sedimentCoast(w),
      sea = sheets(w, s.box, 14, 'sea');
    const wet = p => sea.some(f => inside(p, f.box) && contains(p, f.p) && !f.holes?.some(h => contains(p, h)));
    assert.equal(s.deposits.filter(d => d.barrier).length, 3);
    assert.equal(s.deposits.length, s.arms.length + 2);
    for (const d of s.deposits) {
      const p = d.land.focus,
        ground = w.terrainAt(...p),
        context = w.contextAt(...p);
      assert.ok(d.rows.slice(1, -1).every(r => r[2] > 0));
      assert.ok(basinField(w, ...p) < 0 && continentalField(w, ...p) > 0);
      assert.equal(ground.landform, d.barrier ? 'barrier island' : 'delta');
      assert.equal(w.habitatAt(...p).natural, ground.cover);
      assert.equal(context.soil, d.barrier ? 'sandy' : 'alluvial');
      assert.equal(context.resources.crops, 0);
      assert.equal(context.irrigable, 0);
      assert.ok(!ground.water && !ground.ocean && !wet(p));
      assert.ok(w.groundAt(...p) >= 1);
      const features = w.query(centerBox(p, 80), 18);
      assert.ok(features.some(f => f.id === d.land.id));
      assert.ok(!features.some(f => f.tags.building));
      assert.ok(!features.some(f => f.surface === 'field'));
      assert.ok(
        !features.some(f => f.surface === 'cover' && contains(p, f.p) && !f.holes?.some(h => contains(p, h)))
      );
      assert.equal(w.habitatAt(...p).biome, ground.biome);
    }
    for (const f of s.arms)
      for (const p of f.p.slice(1, -1)) {
        assert.ok(!depositAt(w, ...p));
        assert.equal(w.terrainAt(...p).water, 'river');
        assert.ok(wet(p));
      }
    assert.ok(wet(s.lagoon.p[0]) && w.terrainAt(...s.lagoon.p[0]).ocean);
    const bars = s.deposits.filter(d => d.barrier);
    for (const [i, bar] of bars.entries()) {
      if (!i) continue;
      const gap = (bars[i - 1].rows.at(-1)[0] + bar.rows[0][0]) / 2;
      for (let j = 1.05; j <= 1.55; j += 0.02) assert.ok(wet(add(add(s.p, s.u, s.span * j), s.v, gap)));
    }
  }
});

test('the atlas exposes named channels, islands and lagoon through tours, crops and exports', () => {
  const rows = world.coastalDestinations();
  assert.deepEqual(
    rows.map(r => r.feature.delta.kind),
    ['delta', 'branch', 'marsh', 'lagoon', 'barrier']
  );
  assert.ok(rows.every(r => world.landformDestinations().includes(r)));
  const p = rows[1].p,
    bbox = centerBox(p, 90);
  const channel = world.riversIn(bbox, 14).find(f => f.id === shelf.main.id);
  assert.deepEqual(channel, shelf.main);
  assert.ok(!world.query(bbox, 19, { roadsOnly: true }).some(f => f.delta));
  const bundle = extract(world, bbox);
  const river = toGeoJSON(bundle).features.find(f => f.properties.distributary === 'yes');
  assert.equal(river.properties.waterway, 'river');
  assert.equal(river.properties.tidal, 'yes');
  assert.match(toOSM(bundle), /k="distributary" v="yes"/);
  const small = new World(world.seed, { cacheScale: 0.04 });
  for (const row of rows) {
    small.clear();
    const found = small.query(centerBox(row.p, 42), 18).find(f => f.id === row.feature.id);
    assert.deepEqual(found.delta, row.feature.delta);
    assert.deepEqual(found.p, row.feature.p);
  }
});
