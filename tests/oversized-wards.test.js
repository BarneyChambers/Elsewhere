import test from 'node:test';
import assert from 'node:assert/strict';
import { World, extract, roadGraph, pathfind, route } from '../src/index.js';
import { centerBox, contains, dist, hits, intersection, segDist2, pad, inside } from '../src/math.js';
import { metroLayout } from '../src/metro.js';
import { coastalPlaces } from '../src/coast.js';
import { land } from '../src/terrain.js';

const bays = [
  [
    'barney',
    [
      ['transit2.1/stop6', 48198.718, 294104.085],
      ['transit3.0/stop2', 47758.364, 294665.498],
      ['transit3.0/stop10', 47675.514, 290859.055],
      ['transit7.0/stop2', 45665.34, 296450.091]
    ]
  ],
  ['Survey-8dfade37', [['transit6.0/stop38', -25626.601, 320965.232]]]
];

for (const [seed, stations] of bays)
  test('large rail and coastal wards have dry streets and accessible stations in ' + seed, () => {
    const w = new World(seed);
    const bay = coastalPlaces(w).find(f => f.metro);
    const layout = metroLayout(w, bay);
    const rails = layout.network.filter(f => f.tags.railway === 'rail');
    const checked = new Set();
    function checkArea(streets, blocks) {
      assert.ok(blocks.length > 50);
      assert.ok(blocks.every(f => f.A < 195000));
      for (const f of streets) {
        assert.ok(
          f.p.every(a => land(w, ...a) >= 0),
          f.id
        );
        for (const g of rails)
          if (hits(g.box, f.box)) {
            for (let i = 1; i < f.p.length; i++)
              for (let j = 1; j < g.p.length; j++) {
                assert.ok(!intersection(f.p[i - 1], f.p[i], g.p[j - 1], g.p[j]), f.id + ' crosses ' + g.id);
              }
          }
      }
    }
    // The new coast road splits the old e~bb district across several wards.
    // Check the original 7 by 6.5 km extent plus 250 m on all sides, including
    // every intersecting subdivision, even those without a station.
    const shore = seed === 'barney' && pad([45175, 291220, 52221, 297719], 250);
    if (shore) {
      w.query(shore, 13, { roadsOnly: true });
      const wards = [...w.wards.map.values()];
      const streets = wards.flatMap(v => v.plan.filter(f => hits(f.box, shore)));
      const blocks = wards.flatMap(v => v.blocks.filter(f => hits(f.box, shore)));
      assert.ok(streets.length > 1000 && blocks.length > 1000);
      checkArea(streets, blocks);
    }
    for (const [suffix, x, y] of stations) {
      const station = layout.stops.find(f => f.id === 'bay/metro/' + suffix);
      const p = station.p[0],
        b = centerBox(p, 185);
      assert.ok(dist(p, [x, y]) < 0.002);
      // Resolve the current polygon of each original station.
      const roads = w.query(b, 13).filter(f => f.kind === 'line' && f.tags.highway);
      const id = w.subdivisions.map.get(bay.id).parcels.find(d => contains(p, d.face.ps)).id;
      const streets = roads.filter(f => f.id.startsWith(id + '~') || f.id.startsWith(id + '/'));
      assert.ok(streets.length > 4, id);
      const fs = w.query(b, 17);
      const ids = new Map(fs.map(f => [f.id, f]));
      for (const f of streets) assert.deepEqual(ids.get(f.id)?.p, f.p);
      assert.ok(fs.filter(f => f.tags.building).length > 20);
      const doors = fs.filter(f => f.stationId === station.id);
      assert.equal(doors.length, 1);
      const door = doors[0],
        q = door.p[0];
      assert.ok(dist(p, q) < 170 && land(w, ...q) > 0);
      assert.ok(!fs.some(f => f.tags.building && contains(q, f.p)));
      // The stair is set back from the street. Follow its paving all the
      // way to the verge and check the connection to the original district.
      const approach = ids.get(station.id + '/approach');
      assert.deepEqual(approach.p[0], q);
      const kerb = approach.p.at(-1);
      assert.ok(
        streets.some(
          f =>
            !f.tags.bridge &&
            !f.tags.tunnel &&
            f.tags.access !== 'private' &&
            f.p.slice(1).some((a, i) => segDist2(kerb, a, f.p[i]) < 49 &&
              segDist2(approach.roadAnchor, a, f.p[i]) < 1e-8)
        )
      );
      // Require a real walk from the first tread without snapping across
      // the forecourt, both on the local streets and on a regional route.
      const graph = roadGraph([...roads, approach], { mode: 'walk' });
      const end = streets.flatMap(f => [f.p[0], f.p.at(-1)]).find(a => {
        if (dist(q, a) < 75 || dist(q, a) > 155) return false;
        const walk = pathfind(graph, q, a, { maxSnap: 0.05 });
        return walk && walk.ways[0] === approach.id && walk.metres < 350 &&
          walk.ways.some(way => streets.some(g => g.id === way));
      });
      assert.ok(end, door.id);
      const trip = route(w, q, end, { mode: 'walk', buffer: 320, maxSnap: 0.05 });
      assert.equal(trip?.ways[0], approach.id);
      assert.ok(trip.metres < 350);
      assert.deepEqual(w.query(centerBox(q, 0.05), 18).find(f => f.id === door.id)?.p, door.p);
      assert.deepEqual(extract(w, centerBox(p, 95)).features.find(f => f.id === door.id)?.p, door.p);
      if ((shore && inside(p, shore)) || checked.has(id)) continue;
      checked.add(id);
      const ward = w.wards.map.get(id);
      checkArea(ward.plan, ward.blocks);
    }
  });
