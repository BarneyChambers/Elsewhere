import test from 'node:test';
import assert from 'node:assert/strict';
import { World, extract, route, roadGraph, pathfind, toOSM } from '../src/index.js';
import { facilitiesIn } from '../src/facilities.js';
import { centerBox, contains, intersection, lerp, segDist2 } from '../src/math.js';

for (const regional of [false, true])
  test((regional ? 'small' : 'large') + ' terminal lots connect customers to the public forecourt', () => {
    const w = new World(regional ? 'Survey-fc3c2768' : 'Survey-4a26e6c3');
    const sites = regional ? facilitiesIn(w, [246000, -5500, 264000, 6000]) : w.startingFacilities();
    const site = sites.find(s => s.terminal);
    const lots = site.features.filter(f => f.tags.amenity === 'parking');
    const rows = site.roads.filter(f => f.tags.service === 'parking_aisle');
    const barriers = [
      ...site.features.filter(f => f.kind === 'line' && f.tags.aeroway),
      ...site.roads.filter(f => f.tags.access === 'private')
    ];
    const door = site.features.find(f => f.tags.entrance === 'main').p[0];
    const graph = roadGraph(site.roads),
      opts = { maxSnap: 0.1 };
    assert.equal(lots.length, 2);
    assert.equal(rows.length, regional ? 2 : 20);
    for (const row of rows) {
      assert.ok(pathfind(graph, site.gate, row.p.at(-1), opts)?.ways.includes(row.id));
      if (row.id.includes('/row')) assert.ok(lots.some(lot => row.p.every(p => contains(p, lot.p))));
    }
    for (const lot of lots) {
      const walk = site.roads.find(f => f.id === lot.id + '/walk'),
        p = walk.p.at(-1),
        [a, b, c, d] = lot.p;
      assert.ok(contains(p, lot.p));
      const trip = route(w, p, door, { ...opts, mode: 'walk', buffer: 180 });
      assert.ok(trip?.ways.includes(walk.id));
      assert.ok(trip.ways.every(id => site.roads.some(f => f.id === id && f.tags.access !== 'private')));
      const pedestrian = roadGraph(
        site.roads.filter(f => f.tags.highway === 'footway'),
        { mode: 'walk' }
      );
      assert.ok(pathfind(pedestrian, p, door, opts)?.ways.includes(walk.id));
      assert.equal(route(w, p, door, { ...opts, buffer: 180 }), null);
      assert.deepEqual(w.query(centerBox(p, 0.5), 16).find(f => f.id === walk.id)?.p, walk.p);
      if (!regional) {
        for (let i = 0; i < 100; i++)
          for (let j = 0; j < 100; j++) {
            const t = (i + 0.5) / 100;
            const q = lerp(lerp(a, b, t), lerp(d, c, t), (j + 0.5) / 100);
            assert.ok(rows.some(f => f.p.some((r, k) => k && segDist2(q, f.p[k - 1], r) < 25 ** 2)));
          }
      }
      const xml = toOSM(extract(w, centerBox(p, 10), { zoom: 16 })).split('\n');
      const refs = tag =>
        new Set(xml.filter(s => s.includes(tag)).flatMap(s => [...s.matchAll(/<nd ref="(\d+)"/g)].map(m => m[1])));
      const lane = refs('v="parking_aisle"');
      assert.ok([...refs('v="footway"')].some(id => lane.has(id)));
    }
    for (const way of [...rows, ...site.roads.filter(f => f.id.includes('/parking'))])
      for (const f of barriers)
        for (let i = 1; i < way.p.length; i++)
          for (let j = 1; j < f.p.length; j++)
            assert.ok(!intersection(way.p[i - 1], way.p[i], f.p[j - 1], f.p[j]), f.id);
  });
