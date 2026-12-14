import test from 'node:test';
import assert from 'node:assert/strict';
import { World, extract } from '../src/index.js';
import { centerBox, contains, dist, hits, intersection, segDist2 } from '../src/math.js';
import { metroLayout } from '../src/metro.js';
import { coastalPlaces } from '../src/coast.js';
import { land } from '../src/terrain.js';

const bays = [
  [
    'barney',
    [
      ['e~bb', 'transit2.1/stop6', 48198.718, 294104.085],
      ['e~bb', 'transit3.0/stop2', 47758.364, 294665.498],
      ['6i', 'transit3.0/stop10', 47675.514, 290859.055],
      ['e~bb', 'transit7.0/stop2', 45665.34, 296450.091]
    ]
  ],
  ['Survey-8dfade37', [['5b', 'transit6.0/stop38', -25626.601, 320965.232]]]
];

for (const [seed, stations] of bays)
  test('large rail and coastal wards have dry streets and accessible stations in ' + seed, () => {
    const w = new World(seed);
    const bay = coastalPlaces(w).find(f => f.metro);
    const layout = metroLayout(w, bay);
    const rails = layout.network.filter(f => f.tags.railway === 'rail');
    const checked = new Set();
    for (const [branch, suffix, x, y] of stations) {
      const station = layout.stops.find(f => f.id === 'bay/metro/' + suffix);
      const p = station.p[0],
        b = centerBox(p, 185),
        id = 'bay/ward/' + branch;
      assert.ok(dist(p, [x, y]) < 0.002);
      const streets = w.query(b, 13).filter(f => f.kind === 'line' && f.tags.highway && f.id.startsWith(id));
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
      assert.ok(
        streets.some(
          f =>
            !f.tags.bridge &&
            !f.tags.tunnel &&
            f.tags.access !== 'private' &&
            f.p.slice(1).some((a, i) => segDist2(q, a, f.p[i]) < 49)
        )
      );
      assert.deepEqual(w.query(centerBox(q, 0.05), 18).find(f => f.id === door.id)?.p, door.p);
      assert.deepEqual(extract(w, centerBox(p, 95)).features.find(f => f.id === door.id)?.p, door.p);
      if (checked.has(id)) continue;
      checked.add(id);
      const ward = w.wards.map.get(id.split('~')[0]);
      const prefix = id + (id.includes('~') ? '' : '~');
      const blocks = ward.blocks.filter(f => f.id.startsWith(prefix));
      assert.ok(blocks.length > 50);
      assert.ok(blocks.every(f => f.A < 195000));
      for (const f of ward.plan) {
        if (!f.id.startsWith(prefix) && !f.id.startsWith(id + '/')) continue;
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
  });
