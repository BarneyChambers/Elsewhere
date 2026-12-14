import test from 'node:test';
import assert from 'node:assert/strict';
import { World, route, roadGraph, pathfind } from '../src/index.js';
import { centerBox, contains, dist, hits, intersection, pad, segDist2 } from '../src/math.js';

test('customer lots keep a clear aisle to a surviving public road', () => {
  for (const [seed, x, y, rx, ry] of [
    ['Survey-fe0e1d55', -54632, -99242, 1642, 969],
    ['Survey-22e0779f', 2688, 7062, 667, 393],
    ['Survey-10d7022a', 797, 192, 772, 455]
  ]) {
    const w = new World(seed),
      box = centerBox([x, y], rx, ry);
    const features = w.query(pad(box, 180), 17);
    const lots = features.filter(
      f => f.tags.amenity === 'parking' && f.tags.access === 'customers' && hits(f.box, box)
    );
    assert.ok(lots.length >= 2);
    const obstacles = features.filter(f => f.kind === 'area' && (f.tags.building || f.tags.natural === 'water'));
    const streets = features.filter(
      f =>
        f.kind === 'line' &&
        f.tags.highway &&
        !['service', 'footway', 'path', 'cycleway', 'motorway', 'motorway_link'].includes(f.tags.highway) &&
        !f.tags.bridge
    );
    const graph = roadGraph(features);
    for (const lot of lots) {
      const aisle = features.find(f => f.id === lot.id + '/aisle');
      assert.equal(aisle?.tags.service, 'parking_aisle', lot.id);
      const [curb, destination] = aisle.p;
      assert.ok(contains(destination, lot.p));
      const street = streets.find(f => f.p.slice(1).some((end, i) => segDist2(curb, f.p[i], end) < 1e-6));
      assert.ok(street, aisle.id);
      assert.ok(
        !obstacles.some(
          f =>
            hits(f.box, aisle.box) &&
            f.p.some((a, i) => intersection(curb, destination, a, f.p[(i + 1) % f.p.length]))
        )
      );
      const start = street.p.find(q => dist(curb, q) > 2);
      const trip =
        pathfind(graph, start, destination, { maxSnap: 0.05 }) ||
        pathfind(graph, destination, start, { maxSnap: 0.05 });
      assert.ok(trip?.ways.includes(aisle.id));
    }
  }
});

test('endpoint routing and overlapping views use the same aisle', () => {
  const seed = 'Survey-10d7022a',
    box = centerBox([797, 192], 730, 430);
  const features = new World(seed).query(box, 17);
  const aisle = features.find(f => f.tags.service === 'parking_aisle' && f.tags.access === 'customers');
  assert.ok(aisle);
  const [a, b] = aisle.p,
    w = new World(seed);
  const drive = route(w, a, b, { buffer: 350, maxSnap: 0.05 });
  assert.ok(drive?.ways.includes(aisle.id));
  assert.ok(drive.snap.every(d => d < 0.05));
  assert.ok(w.blocks.map.size < 20);
  for (const query of [centerBox(b, 9), box]) {
    assert.deepEqual(
      w.query(query, 15).find(f => f.id === aisle.id),
      aisle
    );
    assert.deepEqual(
      w.query(query, 15, { display: true, compact: [] }).find(f => f.id === aisle.id),
      aisle
    );
  }
});
