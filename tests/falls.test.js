import test from 'node:test';
import assert from 'node:assert/strict';
import { World, extract, toOSM, toGeoJSON } from '../src/index.js';
import { fallNames, fallSection } from '../src/falls.js';
import { centerBox, dist, lerp, sub, unit, normal, add } from '../src/math.js';

const w = new World('Halcyon');
const near = (a, b, e = 0.00001) => assert.ok(Math.abs(a - b) < e, a + ' vs ' + b);

test('the landforms tour samples the drainage graph in stable order across cache sizes', () => {
  const rows = w.waterfallDestinations();
  assert.deepEqual(
    rows.map(a => a.feature.fall.type),
    Object.keys(fallNames)
  );
  assert.deepEqual(new World('Halcyon', { cacheScale: 0.04 }).waterfallDestinations(), rows);
  assert.equal(new World('Jacaranda').waterfallDestinations().length, 6);
  assert.ok(rows.every(row => w.landformDestinations().includes(row)));
  assert.equal(new Set(rows.map(r => r.feature.id)).size, 6);
});

test('every ledge belongs to the actual downhill reach, both surfaces and the coarsest trace', () => {
  for (const { feature: f } of w.waterfallDestinations()) {
    const { lip, foot, head, tail, type, width, steps } = f.fall;
    const course = w.riverProfile(f.channel);
    const start = course.points.findIndex(q => q.waterfall === f.id);
    const trace = w.traceRiver(f.id, { spacing: 50000 });
    assert.deepEqual(
      trace.points.filter(q => q.waterfall === f.id).map(q => q.p),
      [lip, foot]
    );
    assert.equal(f.tags['waterfall:type'], type);
    near(head - tail, Number(f.tags.height));
    near(steps.at(-1)[0], dist(lip, foot));
    assert.ok(course.points.slice(1).every((p, i) => p.elevation < course.points[i].elevation));
    for (const [i, [metres, level, span]] of steps.entries()) {
      const station = course.points[start + i],
        p = station.p;
      near(station.elevation, level);
      near(station.width, span);
      near(dist(lip, p), metres);
      near(w.groundAt(...p), level);
      near(w.watercourseAt(...p).elevation, level);
      assert.equal(w.terrainAt(...p).elevation, Math.round(level));
      const section = fallSection(f.fall, ...p);
      near(section.width, span);
      near(section.level, level);
      near(section.lateral, 0);
    }
    if (type === 'curtain') assert.ok(width > 9);
    if (type === 'cascade') assert.ok(steps.length >= 8);
    if (type === 'tiered') assert.equal(steps.length, 4);
    if (type === 'horsetail') assert.ok(steps.at(-1)[2] > width * 2);
    if (type === 'plunge') assert.ok(steps.at(-1)[2] < width);
    if (type === 'drop') assert.ok(head - tail > dist(lip, foot) * 4);
  }
});

test('a crop on the far bank finds the lip and pool without adding a second river', () => {
  for (const { feature: f } of w.waterfallDestinations()) {
    const { lip, foot, pool, radius, tail } = f.fall;
    const side = normal(unit(sub(foot, lip)));
    const bank = add(pool, side, radius - 0.4);
    const crop = w.query(centerBox(bank, 0.12), 19);
    assert.ok(crop.some(g => g.id === f.id));
    const patch = crop.find(g => g.id === f.id + '/pool');
    assert.equal(patch.tags.water, 'plunge_pool');
    assert.equal(patch.level, tail);
    assert.equal(patch.channel, f.channel);
    assert.ok(w.watercourseAt(...add(pool, side, radius + 0.5)).bankDistance > 0);
    for (const p of [pool, bank, lerp(pool, foot, 0.5)]) {
      const q = w.watercourseAt(...p);
      assert.equal(q.id, f.channel);
      assert.ok(q.bankDistance < 0);
      near(q.elevation, tail);
      near(w.groundAt(...p), tail);
      assert.equal(w.terrainAt(...p).water, 'stream');
    }
    assert.equal(fallSection(f.fall, ...add(pool, side, 40)), null);
  }
});

test('the dry margin of a plunge pool cannot erase the wet toe beside it', () => {
  const world = new World('Jacaranda');
  const p = [-6819806, -948924];
  const q = world.watercourseAt(...p);
  assert.equal(q.id, 'brook/-236/326/4824');
  assert.ok(q.bankDistance < 0);
  assert.equal(world.terrainAt(...p).water, 'stream');
});

test('a mapped curtain exports with the plunge pool and its width', () => {
  const { feature: f } = w.waterfallDestinations().find(r => r.feature.fall.type === 'curtain');
  const bundle = extract(w, centerBox(f.p[0], 90));
  const osm = toOSM(bundle);
  assert.match(osm, /k="waterfall:type" v="curtain"/);
  assert.match(osm, /k="water" v="plunge_pool"/);
  const features = toGeoJSON(bundle).features;
  assert.equal(features.find(g => g.id === f.id).properties.width, f.tags.width);
  assert.equal(features.find(g => g.id === f.id + '/pool').geometry.type, 'Polygon');
});
