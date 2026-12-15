import assert from 'node:assert/strict';
import test from 'node:test';
import { World, extract, toOSM, toGeoJSON, roadGraph, pathfind, route, structureAt } from '../src/index.js';
import { basinField, continentalField } from '../src/geography.js';
import { floorFinish } from '../src/grade.js';
import {
  centroid,
  inside,
  contains,
  hits,
  overlaps,
  nearest,
  dist,
  length,
  centerBox,
  lerp
} from '../src/math.js';

const w = new World('Halcyon');
const s = w.lowlands(),
  fs = w.query(s.box, 19, { elevations: true });
const close = (x, y) => assert.ok(Math.abs(x - y) < 0.001, x + ' differs from ' + y);

test('the same reclaimed land is dry below sea level in the coast survey, sea sheets, grades and exports', () => {
  for (const world of [w, new World('Nettle'), new World('Arden')]) {
    const site = world.lowlands(),
      features = world.query(site.box, 19);
    const sea = features.filter(f => f.tags.water === 'sea');
    assert.ok(sea.length);
    const flooded = p =>
      sea.some(f => inside(p, f.box) && contains(p, f.p) && !f.holes?.some(h => contains(p, h)));
    assert.ok(site.field < 0 && site.sump < site.field);
    for (const f of site.plots) {
      const p = centroid(f.p);
      assert.ok(basinField(world, ...p) < 0);
      assert.ok(continentalField(world, ...p) > 0);
      assert.ok(!flooded(p));
      const t = world.terrainAt(...p);
      assert.ok(!t.ocean && !t.water);
      close(t.elevation, site.field);
      close(world.groundAt(...p), site.field);
      const trace = world.drainageRoute(f.id);
      const [ditch, drain, pipe, canal] = trace.sections;
      assert.equal(ditch.id, f.polder.drain);
      assert.equal(drain.id, site.reach.id);
      assert.equal(pipe.id, site.pumpPipe.id);
      assert.equal(canal.id, site.sea.id);
      close(trace.lift, -site.sump);
      for (const [a, b] of [
        [ditch, drain],
        [drain, pipe],
        [pipe, canal]
      ])
        close(dist(a.p.at(-1), b.p[0]), 0);
      assert.equal(trace.receiver, 'ocean');
      const mid = lerp(...ditch.p, 0.5);
      close(world.groundAt(...mid), site.sump);
      assert.equal(world.watercourseAt(...mid).id, ditch.id);
    }
    assert.ok(flooded(site.sea.p.at(-1)));
    for (const f of site.links)
      if (!f.tags.bridge) {
        for (const q of world.elevationProfile(f).samples) {
          assert.ok(!flooded(q.p), f.id);
          close(q.ground, q.structure);
        }
      }
    for (const f of features.filter(f => !f.polder && f.tags.building))
      assert.ok(!f.p.some(p => contains(p, site.claim.p)), f.id);
  }
});

test('canal walls stop at each mouth, boat ramp and slip, with dry graded entries from the towpath', () => {
  for (const site of [s, new World('Arden').lowlands()]) {
    assert.ok(site.quays.length > 20);
    for (const f of site.quays) {
      close(f.structure.start, site.quay);
      for (const p of f.p)
        for (const c of site.canals)
          assert.ok(dist(p, nearest(p, ...c.p)) >= c.width / 2 - 0.0001, f.id + ' runs into ' + c.id);
    }
    for (const { access } of site.stops)
      for (let i = 0; i <= 20; i++) {
        const p = lerp(access.p[0], access.p[1], i / 20);
        assert.ok(!site.quays.some(q => contains(p, q.p)));
        if (site === s) assert.ok(w.groundAt(...p) <= structureAt(access.structure, p) + 1e-6);
      }
  }
});

test('every doorway and landing can be reached from the pump without routing vehicles over footbridges', () => {
  const graph = roadGraph(fs, { mode: 'walk' }),
    car = roadGraph(fs);
  const door = s.pump.polder.door;
  const gardens = s.parts.filter(f => f.tags.garden_type === 'residential');
  assert.ok(gardens.length >= s.islands.length * 2);
  for (const garden of gardens) {
    assert.ok(pathfind(graph, door, garden.polder.centre, { maxSnap: 0.04 }));
    assert.ok(!s.buildings.some(f => hits(garden.box, f.box) && overlaps(garden.p, f.p)));
  }
  for (const [i, f] of s.buildings.entries()) {
    close(w.groundAt(...f.polder.door) + floorFinish, f.structure.start);
    for (const g of s.buildings.slice(i + 1))
      if (hits(f.box, g.box)) assert.ok(!overlaps(f.p, g.p), f.id + ' overlaps ' + g.id);
    assert.ok(pathfind(graph, door, f.polder.door, { maxSnap: 0.04 }), f.id);
    assert.equal(fs.find(g => g.id === f.id + '/door').elevation.structure, f.structure.start);
  }
  for (const q of s.stops) {
    assert.ok(pathfind(graph, door, q.stop.p[0], { maxSnap: 0.04 }));
    assert.equal(pathfind(car, s.lane.p[2], q.stop.p[0], { maxSnap: 0.1 }), null);
  }
  assert.ok(pathfind(car, s.lane.p[2], s.breakwater.p[0], { maxSnap: 0.05 }));
  const t = route(w, door, s.market.polder.door, { mode: 'walk', buffer: 1000, maxSnap: 0.04 });
  assert.ok(t.metres > dist(door, s.market.polder.door));
  close(t.metres, pathfind(graph, door, s.market.polder.door, { maxSnap: 0.04 }).metres);
  assert.ok(t.snap.every(d => d < 0.001));
});

test('the waterbus makes a closed circuit in navigable water and all crossings clear the route', () => {
  const f = s.waterbus;
  assert.deepEqual(f.p[0], f.p.at(-1));
  assert.equal(f.polder.metres, length(f.p));
  assert.equal(s.stops.length, 4);
  assert.equal(s.bridges.length, 13);
  for (const [i, stop] of s.stops.entries()) {
    const j = f.p.indexOf(stop.berth);
    assert.ok(j >= 0);
    close(length(f.p.slice(0, j + 1)), stop.metres);
    assert.ok(!i || s.stops[i - 1].metres < stop.metres);
  }
  for (let i = 1; i < f.p.length; i++) {
    const a = f.p[i - 1],
      b = f.p[i],
      n = Math.ceil(dist(a, b) / 2);
    for (let k = 0; k <= n; k++) {
      const p = lerp(a, b, k / n),
        water = w.watercourseAt(...p);
      assert.ok(water.tidal && water.bankDistance < -5.8);
      close(w.groundAt(...p), 0);
      for (const g of s.bridges) {
        const q = nearest(p, g.p[0], g.p.at(-1));
        if (dist(q, p) > 5) continue;
        assert.ok(structureAt(g.structure, p) - 0.63 > 4.8, g.id);
      }
    }
  }
  for (const bridge of s.bridges) {
    close(w.groundAt(...bridge.polder.centre), 0);
    close(structureAt(bridge.structure, bridge.polder.centre), bridge.polder.clearance + 0.63);
  }
});

test('a small crop, a cold lookup and an exported feature refer to one drainage network', () => {
  const cold = new World(w.seed, { cacheScale: 0.02 });
  const doors = s.buildings.map(f => f.polder.door);
  for (const p of [doors[0], s.c, doors.at(-1), s.stops[3].stop.p[0]]) {
    const b = centerBox(p, 15);
    assert.deepEqual(
      cold.query(b, 19).filter(f => f.polder),
      w.query(b, 19).filter(f => f.polder)
    );
  }
  const destinations = w.infrastructureDestinations().filter(f => f.feature.polder);
  assert.equal(destinations.length, 14);
  assert.equal(w.nearby(s.c, 'polders')[0].id, s.region.id);
  assert.equal(w.nearby(s.c, 'pump houses')[0].id, s.pump.id);
  assert.equal(w.nearby(s.c, 'canal city')[0].id, s.town.id);
  assert.equal(w.nearby(s.c, 'waterbus')[0].id, s.waterbus.id);
  const data = extract(w, s.box);
  const geo = toGeoJSON(data);
  assert.ok(geo.features.some(f => f.properties.polder === 'yes'));
  const xml = toOSM(data);
  for (const value of ['pumping_station', 'dyke', 'ditch', 'ferry_terminal', 'canal', 'windmill'])
    assert.ok(xml.includes('v="' + value + '"'), value);
  assert.ok(data.features.find(f => f.id === s.market.id).p.some(p => dist(p, s.market.polder.door) < 0.002));
});
