import assert from 'node:assert/strict';
import test from 'node:test';
import { World, roadGraph, pathfind, route, structureAt, extract, toOSM, toGeoJSON } from '../src/index.js';
import { add, normal, dist, lerp, centerBox, hits, overlaps } from '../src/math.js';
import { floorFinish } from '../src/grade.js';
import { karstAt } from '../src/karst.js';

const w = new World('Halcyon');
const s = w.monastery();
const close = (a, b, tolerance = 0.001) => assert.ok(Math.abs(a - b) < tolerance, a + ' differs from ' + b);

test('an abbey occupies a satellite stack above the valley, with separate court, lodge and hermitage floors', () => {
  for (const world of [w, new World('Cork'), new World('Briar')]) {
    const site = world.monastery(),
      valley = karstAt(world, ...site.c);
    assert.equal(site.province, valley.id);
    assert.ok(site.rock > 0 && valley.shapes[site.rock].rise > 0);
    assert.equal(site.c, valley.shapes[site.rock].p);
    assert.equal(world.terrainAt(...site.c).karst, 'tower');
    assert.ok(site.foot < site.ledge && site.ledge < site.summit && site.rise > 80);
    const middle = lerp(...site.crossing.p, 0.31);
    assert.ok(world.groundAt(...middle) < site.ledge - 4);
    close(structureAt(site.crossing.structure, middle), site.ledge);
    for (const [i, f] of site.buildings.entries()) {
      for (const p of [...f.p, f.abbey.door]) {
        close(world.groundAt(...p) + floorFinish, f.structure.start);
        assert.ok(!world.terrainAt(...p).water);
      }
      for (const other of site.buildings.slice(i + 1))
        if (hits(f.box, other.box)) assert.ok(!overlaps(f.p, other.p));
    }
    const sites = world.heritageDestinations(site.c).filter(r => r.feature.abbey);
    assert.equal(sites.length, 8);
    assert.equal(new Set(sites.map(r => r.feature.id)).size, 8);
    assert.equal(world.nearby(site.c, 'cliff monastery')[0].id, site.close.id);
  }
});

test('a regional trip and a street-scale walk use every stair and retain their measured slope at partial edges', () => {
  const fs = w.query(s.box, 19, { elevations: true });
  const graph = roadGraph(fs, { mode: 'walk' });
  const drive = roadGraph(fs);
  assert.equal(fs.filter(f => f.abbey).length, s.parts.length);
  const start = s.entry.p[0];
  for (const f of s.buildings) {
    const p = f.abbey.door;
    const walk = pathfind(graph, start, p, { maxSnap: 0.03 });
    assert.ok(walk, f.id);
    assert.equal(pathfind(drive, start, p, { maxSnap: 8 }), null);
    const trip = route(w, start, p, { mode: 'walk', buffer: 290, maxSnap: 0.04 });
    assert.ok(trip, f.id);
    close(trip.metres, walk.metres);
    assert.ok(trip.snap.every(d => d < 0.001));
    if (f !== s.gatehouse) for (const stair of s.flightsDown) assert.ok(trip.ways.includes(stair.id));
  }
  const gate = route(w, start, s.turn.p[0], { mode: 'walk', maxSnap: 0.03 });
  close(gate.metres, s.distance);
  let steps = 0;
  for (const f of s.flights) {
    const [a, b] = f.p,
      drop = f.structure.heights[0] - f.structure.heights[1];
    const split = pathfind(graph, lerp(a, b, 0.18), lerp(a, b, 0.71), { maxSnap: 0.01 });
    close(split.metres, 0.53 * Math.hypot(dist(a, b), drop));
    assert.ok(drop / f.abbey.steps < 0.177 && dist(a, b) / f.abbey.steps > 0.29);
    if (f !== s.toShelf) steps += Number(f.tags.step_count);
    for (const q of w.elevationProfile(f).samples) assert.ok(q.ground <= q.structure + 0.001);
  }
  assert.equal(steps, s.steps);
  for (const landing of s.landings) {
    const i = landing.abbey.index;
    assert.equal(landing.p.length, 4);
    close(dist(landing.p[2], landing.p[3]), 1.7);
    if (i) close(dist(landing.p[0], landing.p[1]), 1.7);
    close(landing.structure.start, s.flightsDown[i].structure.heights[0]);
    if (i) close(landing.structure.start, s.flightsDown[i - 1].structure.heights[1]);
  }
});

test('a cropped survey retains stable stair geometry, tags and entrance identities', () => {
  const a = s.flightsDown[2],
    p = lerp(...a.p, 0.65),
    focus = centerBox(p, 0.6);
  const cold = new World('Halcyon');
  const steps = world => world.query(focus, 19).find(f => f.id === a.id);
  assert.deepEqual(steps(cold), steps(w));
  assert.equal(cold.monastery(p).id, s.id);
  const plate = extract(cold, s.box);
  const xml = toOSM(plate);
  assert.match(xml, /k="step_count"/);
  assert.match(xml, /k="amenity" v="monastery"/);
  const data = toGeoJSON(plate);
  assert.ok(data.features.some(f => f.properties.name === s.cell.tags.name));
  for (const f of s.buildings) {
    const origin = f.abbey.door;
    const near = add(origin, normal(f.abbey.u), 0.2);
    const entry = cold.query(centerBox(near, 1.2), 19, { elevations: true }).find(g => g.entranceFor === f.id);
    close(entry.elevation.structure, f.structure.start);
  }
});
