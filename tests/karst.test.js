import test from 'node:test';
import assert from 'node:assert/strict';
import { World, extract, toGeoJSON, toOSM, structureAt } from '../src/index.js';
import { centerBox, add, segDist2 } from '../src/math.js';
import { karstIn, karstContours } from '../src/karst.js';
import { parentMaterial } from '../src/material.js';

const world = new World('Halcyon');
const tour = world.karstDestinations();
const [site] = karstIn(world, centerBox(tour[0].p, 5));

test('wet limestone hosts coherent tower fields and negatively carved dry dolines', () => {
  for (const w of [world, new World('barney'), new World('Ember-Field')]) {
    const rows = w.karstDestinations();
    assert.deepEqual(
      rows.map(a => a.feature.karst.kind),
      ['tower', 'swallow', 'conduit', 'spring', 'doline']
    );
    const [k] = karstIn(w, centerBox(rows[0].p, 2));
    assert.equal(parentMaterial(w, ...k.p, k.level), 'limestone');
    const main = k.features.find(f => f.karst.kind === 'tower-rim');
    assert.ok(main.holes?.length);
    assert.equal(w.habitatAt(...karstContours(main)[1][4]).natural, 'bare_rock');
    assert.ok(k.shapes.filter(f => f.rise > 0).length >= 6);
    const fs = w.query(centerBox(k.p, 1050), 19);
    // Only the six surveyed abbey buildings are allowed on an occupied
    // satellite. The main tower and the stream remain free of development.
    assert.deepEqual(
      fs
        .filter(f => f.tags.building)
        .map(f => f.id)
        .sort(),
      (k.abbey?.buildings || []).map(f => f.id).sort()
    );
    for (const f of fs) {
      if (f.kind === 'line' && (f.tags.railway || f.tags.highway)) {
        if (f.abbey) {
          assert.equal(f.abbey.id, k.abbey.id);
          assert.ok(['steps', 'footway'].includes(f.tags.highway));
          assert.ok(f.p.every(p => !w.terrainAt(...p).water));
          continue;
        }
        assert.ok(f.p.every((p, i) => !i || segDist2(k.p, f.p[i - 1], p) > 1050 ** 2));
      }
      if (f.karst?.kind.endsWith('-rim')) {
        const { centre, rise } = f.karst,
          origin = w.terrainAt(...centre);
        assert.equal(origin.karst, rise > 0 ? 'tower' : 'doline');
        assert.equal(w.contextAt(...centre).rock, 'limestone');
        assert.ok(!origin.water);
        const edge = f.p.reduce((sum, p) => sum + w.terrainAt(...p).elevation, 0) / f.p.length;
        assert.ok((origin.elevation - edge) / rise > 0.65);
        for (const ring of karstContours(f)) assert.equal(ring.length, f.p.length);
      }
    }
    for (const row of rows) assert.ok(fs.find(f => f.id === row.feature.id));
  }
});

test('water disappears into limestone, descends to a resurgence, then drains into a second sink', () => {
  const [head, cave, tail] = site.channels;
  for (const f of site.channels) {
    const profile = world.riverProfile(f.id),
      trace = world.traceRiver(f.id, { spacing: 30 });
    assert.ok(profile.fall > 0);
    assert.ok(trace.complete);
    assert.equal(trace.outlet, 'sinkhole');
    assert.equal(trace.receiver, 'aquifer');
    assert.deepEqual(
      trace.sections.map(s => s.id),
      [head.id, cave.id, tail.id]
    );
    assert.ok(trace.sections[1].underground);
    assert.ok(
      trace.points.every((q, i, ps) => !i || (q.elevation < ps[i - 1].elevation && q.metres > ps[i - 1].metres))
    );
    for (const [i, s] of trace.sections.entries()) {
      if (!i) continue;
      assert.deepEqual(trace.sections[i - 1].to, s.from);
      assert.equal(trace.sections[i - 1].endLevel, s.startLevel);
    }
    for (const [i, q] of profile.points.entries()) {
      const sample = world.terrainAt(...q.p),
        y = world.groundAt(...q.p);
      assert.ok(Math.abs(structureAt(f.structure, q.p) - q.elevation) < 0.00001);
      if (f === cave && i && i < profile.points.length - 1) {
        assert.ok(!sample.water);
        assert.ok(y > q.elevation);
      } else {
        assert.equal(sample.water, 'stream');
        assert.ok(Math.abs(y - q.elevation) < 0.0001);
        assert.ok(world.watercourseAt(...q.p).bankDistance < 0);
      }
    }
  }
  const under = cave.p[cave.p.length >> 1];
  assert.ok(world.groundAt(...under) - structureAt(cave.structure, under) > 150);
  assert.equal(world.watercourseAt(...under), null);
  assert.equal(world.contextAt(...head.p[0]).basin.outlet, 'sinkhole');
  assert.equal(world.riverProfile(site.id + '/missing'), null);
  assert.equal(world.traceRiver(site.id + '/sink'), null);
  assert.equal(world.traceRiver(cave.id, { limit: 1 }).outlet, 'limit');
});

test('one cave survey survives small queries, raster tiles, exports and cache eviction', () => {
  const cave = site.channels[1],
    p = cave.p[15],
    crop = centerBox(p, 48),
    other = centerBox(add(p, [1, 0], 17), 64);
  const a = world.terrainRaster(crop, 18);
  const local = world.query(crop, 19, { elevations: true }).find(f => f.id === cave.id);
  assert.deepEqual(local.structure, cave.structure);
  assert.ok(local.elevation.samples.some(s => s.ground - s.structure > 145));
  assert.ok(!world.query(crop, 19, { roadsOnly: true }).some(f => f.karst));
  const bundle = extract(world, crop);
  const line = toGeoJSON(bundle).features.find(f => f.properties.location === 'underground');
  assert.equal(line.properties.waterway, 'stream');
  assert.equal(line.properties.tunnel, 'yes');
  assert.match(toOSM(bundle), /k="location" v="underground"/);
  const w = new World(world.seed, { cacheScale: 0.04 });
  for (const attempt of [1, 2]) {
    if (attempt === 2) w.clear();
    const b = w.terrainRaster(other, 18);
    assert.equal(a.step, b.step);
    for (let i = 1; i < a.width - 1; i++)
      for (let j = 1; j < a.height - 1; j++) {
        const x = Math.round((a.x - b.x) / a.step) + i,
          y = Math.round((a.y - b.y) / a.step) + j;
        if (x < 0 || x >= b.width || y < 0 || y >= b.height) continue;
        assert.equal(a.data[4 * (i + j * a.width)], b.data[4 * (x + y * b.width)]);
      }
    assert.deepEqual(
      w.riversIn(crop, 15).find(f => f.id === cave.id),
      cave
    );
    assert.deepEqual(
      w.query(crop, 19).find(f => f.id === cave.id),
      cave
    );
  }
});

test('the height envelope rejoins the existing hills at its perimeter', () => {
  for (let i = 0; i < 24; i++) {
    const a = (i * Math.PI) / 12,
      axis = [Math.cos(a), Math.sin(a)];
    const p = add(site.p, axis, 1249),
      q = add(site.p, axis, 1251);
    assert.ok(Math.abs(world.groundAt(...p) - world.groundAt(...q)) < 1.5);
  }
});
