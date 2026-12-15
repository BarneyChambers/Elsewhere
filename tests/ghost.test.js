import assert from 'node:assert/strict';
import test from 'node:test';
import { World, route, roadGraph, pathfind, extract, toGeoJSON, toOSM, structureAt } from '../src/index.js';
import { add, normal, lerp, dist, segDist2, centerBox, overlaps, contains, intersection } from '../src/math.js';
import { contextAt } from '../src/landscape.js';
import { floorFinish } from '../src/grade.js';
import { ghostAt, ghostGround, ghostTownsIn } from '../src/ghost.js';

test('partial terrain providers without settlement data retain their own ground', () => {
  const terrain = { s: 13 };
  assert.equal(ghostAt(terrain, 3, 8), null);
  assert.equal(ghostGround(terrain, 3, 8, 29), 29);
  assert.deepEqual(ghostTownsIn(terrain, [0, 0, 1800, 1800]), []);
});

const world = new World('Halcyon'),
  s = world.ghostTown();
const close = (a, b, r = 0.001) => assert.ok(Math.abs(a - b) < r, a + ' differs from ' + b);

test('a former industry follows the local resource and the settlement has a coherent history', () => {
  const materials = new Set();
  for (const w of [world, new World('Arden'), new World('Salt-1XQQGTC')]) {
    const t = w.ghostTown();
    const point = contextAt(w, ...t.c);
    materials.add(t.product);
    assert.equal(t.rock, point.rock);
    assert.ok(t.clay ? point.resources.clay >= 0.35 : point.resources.stone >= 0.235);
    assert.equal(t.product, t.clay ? 'brick' : point.rock);
    assert.equal(t.site.tags.population, '0');
    assert.ok(t.opened < t.closed && t.closed < t.empty);
    assert.equal(+t.mill.tags.end_date, t.closed);
    assert.equal(+t.school.tags.end_date, t.empty);
    assert.ok(t.survivors.length >= 3 && t.ruins.length >= 3);
    assert.deepEqual(new Set(t.cottages.map(f => f.ghost.condition)), new Set(['shell', 'foundation', 'roofed']));
    assert.equal(t.ruins.length + t.survivors.length, t.buildings.length);
    for (const [i, f] of t.buildings.entries()) {
      assert.ok(f.ghost.year >= t.opened && f.ghost.year <= t.closed);
      assert.equal(f.tags.abandoned, 'yes');
      assert.ok(!f.tags.shop && !f.tags.amenity);
      assert.equal(f.tags.building === 'ruins', f.ghost.condition !== 'roofed');
      for (const p of f.p) assert.ok(!w.terrainAt(...p).water);
      for (const b of t.buildings.slice(i + 1)) assert.ok(!overlaps(f.p, b.p));
      const g = w.elevationProfile(f);
      close(g.ground, t.floor);
      close(g.structure, t.floor + floorFinish);
      close(g.height, +f.tags.height);
    }
  }
  assert.equal(materials.size, 3);
  assert.equal(world.nearby(s.c, 'ghost town')[0].id, s.site.id);
  assert.equal(world.nearby(s.c, 'old quarry')[0].id, s.pit.id);
  assert.ok(!world.nearby(s.c, 'shop').some(f => f.id.startsWith(s.id + '/')));
});

test('the public road reaches the entrance, and the derelict lanes serve every threshold only on foot', () => {
  const area = world.query(s.box, 19);
  const road = area.filter(f => f.id.startsWith(s.road) && f.tags.highway);
  assert.ok(road.length);
  const p = road.flatMap(f => f.p).sort((a, b) => dist(a, s.junction) - dist(b, s.junction))[0];
  const stop = s.entry.p[0];
  const drive = route(world, p, stop, { mode: 'drive', maxSnap: 0.04 });
  assert.ok(drive.ways.includes(s.approach.id));
  assert.ok(!route(world, p, s.store.ghost.door, { mode: 'drive', maxSnap: 0.05 }));
  const graph = roadGraph(area, { mode: 'walk' });
  for (const f of s.buildings) {
    const trip = pathfind(graph, p, f.ghost.door, { maxSnap: 0.04 });
    assert.ok(trip && trip.ways.includes(s.approach.id), f.id);
    assert.ok(!trip.ways.includes(s.tramway.id));
  }
  const toPit = route(world, p, s.workFace.p[0], { mode: 'walk', maxSnap: 0.02 });
  assert.ok(toPit.ways.includes(s.descent.id));
  const roadPoint = lerp(...s.descent.p.slice(1, 3), 0.25);
  const leg = route(world, roadPoint, s.descent.p[2], { mode: 'walk', maxSnap: 0.03 });
  close(leg.metres, 0.75 * Math.hypot(68, s.depth / 3));
});

test('three measured benches descend to the quarry bed and join the old working surface', () => {
  const f = s.descent;
  for (const q of world.elevationProfile(f).samples) {
    close(q.structure, q.ground);
    close(q.structure, structureAt(f.structure, q.p));
    assert.ok(q.structure >= s.floor - s.depth - 1e-6);
  }
  close(world.groundAt(...s.workFace.p[0]), s.floor - s.depth);
  close(world.groundAt(...s.entry.p[0]), s.floor);
  assert.ok(world.grade.baseHeight(...s.workFace.p[0]) > world.groundAt(...s.workFace.p[0]) + 5);
  for (let i = 1; i <= 5; i += 2) {
    const a = f.p[i],
      b = f.p[i + 1];
    const mid = lerp(a, b, 0.5);
    for (const d of [-2, 0, 2]) close(world.groundAt(...add(mid, s.v, d)), s.floor - (s.depth * i) / 6);
    assert.ok(s.depth / (3 * dist(a, b)) <= 0.0751);
  }
  const stops = world.heritageDestinations().filter(r => r.feature.ghost);
  assert.equal(stops.length, 9);
  for (const { feature, p } of stops) {
    assert.equal(world.ghostTown(p).id, s.id);
    assert.ok(
      s.links.some(f => f.p.some((q, i) => i && segDist2(p, f.p[i - 1], q) < 0.00001)),
      feature.id
    );
  }
});

test('history, elevations, abandoned use and building condition survive a cold crop and both exports', () => {
  const w = new World('Halcyon'),
    f = s.ruins.find(g => g.ghost.condition === 'foundation');
  const near = add(f.ghost.door, normal(f.ghost.u), 0.15);
  const crop = () => w.query(centerBox(near, 0.5), 19, { elevations: true }).filter(g => g.ghost);
  const sample = crop();
  const result = sample.find(g => g.id === f.id);
  assert.equal(result.ghost.condition, 'foundation');
  close(result.elevation.height, 0.7);
  close(sample.find(g => g.entranceFor === f.id).elevation.structure, f.structure.start);
  w.clear();
  assert.deepEqual(crop(), sample);
  const data = extract(w, s.box),
    xml = toOSM(data);
  assert.match(xml, /k="abandoned:shop" v="general"/);
  assert.match(xml, /k="railway" v="abandoned"/);
  assert.match(xml, /k="historic" v="abandoned_settlement"/);
  const features = toGeoJSON(data).features;
  assert.ok(features.some(f => f.properties.name === s.mill.tags.name && f.properties.ruins === 'yes'));
});

test('agricultural tracks cannot enter through the closing edge of the reserved town', () => {
  const w = new World('Company 32'),
    a = w.ghostTown(),
    ring = a.claim.p;
  const crop = centerBox(add(a.c, a.u, 10), 27);
  for (const fs of [
    w.query(a.box, 19),
    w.query(crop, 19),
    w.query(crop, 13, { roadsOnly: true, walkAccess: true, accessPoints: [a.c, a.store.ghost.door] })
  ]) {
    assert.ok(fs.some(f => f.id === a.crossing.id));
    for (const f of fs)
      if (!f.ghost && f.tags.access === 'agricultural') {
        assert.ok(f.p.every(p => !contains(p, ring)));
        for (let i = 1; i < f.p.length; i++)
          for (let j = 0; j < ring.length; j++)
            assert.ok(!intersection(f.p[i - 1], f.p[i], ring[j], ring[(j + 1) % ring.length]), f.id);
      }
  }
});
