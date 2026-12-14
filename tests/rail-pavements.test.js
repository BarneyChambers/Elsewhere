import test from 'node:test';
import assert from 'node:assert/strict';
import { World, route, extract } from '../src/index.js';
import { centerBox, dist, intersection, length, segDist2 } from '../src/math.js';

test('doors on the near side of T1 use the connected pavement without trespassing on the track', () => {
  const w = new World('Audit-85e371d7'),
    b = centerBox([-16740, 324575], 170),
    fs = w.query(b, 18),
    by = new Map(fs.map(g => [g.id, g])),
    parcels = w.parcelsIn(b),
    base = 'bay/ward/4o~abbabaab/lot2-',
    rail = by.get('bay/metro/transit0.0:51/part/484516'),
    side = by.get('bay/metro/connector/18-19/part/0/pavement1/1');
  assert.equal(rail.tags.railway, 'rail');
  assert.ok(!rail.tags.tunnel && !rail.tags.bridge);
  assert.equal(side.tags.footway, 'sidewalk');
  const crop = new World(w.seed);
  for (const k of [3, 4, 5]) {
    const id = base + k,
      plot = parcels.find(p => p.buildingId === id),
      door = by.get(plot.entranceId),
      walk = by.get(plot.accessId);
    assert.equal(plot.streetId, side.id);
    assert.equal(walk.tags.highway, 'footway');
    assert.equal(walk.tags.access, k === 3 ? 'private' : 'customers');
    assert.ok(Math.abs(length(walk.p) - 2.408) < 0.001);
    const [p, q] = walk.p;
    assert.ok(side.p.some((v, i) => i && segDist2(p, side.p[i - 1], v) < 1e-6));
    assert.deepEqual(q, door.p[0]);
    for (let i = 1; i < rail.p.length; i++) {
      const a = rail.p[i - 1],
        z = rail.p[i];
      assert.ok(!intersection(a, z, p, q));
      assert.ok(Math.min(segDist2(a, p, q), segDist2(z, p, q), segDist2(p, a, z), segDist2(q, a, z)) > 6.95 ** 2);
    }
    assert.deepEqual(
      crop.query(centerBox(p, 0.1), 17).find(f => f.id === walk.id),
      walk
    );
    assert.deepEqual(
      crop.parcelsIn(centerBox(door.p[0], 6)).find(g => g.id === plot.id),
      plot
    );
    const edges = extract(w, centerBox(p, 5)).features;
    assert.ok(edges.some(f => f.id === side.id && f.p.some(v => dist(v, p) < 0.002)));
  }
  const gate = by.get(base + '3/access').p[0],
    cafe = by.get(base + '4/door').p[0],
    pharmacy = by.get(base + '5/door').p[0];
  assert.equal(by.get(base + '4/business').tags.amenity, 'cafe');
  assert.equal(by.get(base + '5/business').tags.amenity, 'pharmacy');
  const opts = { mode: 'walk', maxSnap: 0.01, buffer: 270 };
  for (const [from, to, metres] of [
    [gate, cafe, 19.266],
    [pharmacy, cafe, 21.674]
  ]) {
    const trip = route(new World(w.seed), from, to, opts);
    assert.ok(trip?.ways.includes(side.id) && trip.ways.includes(base + '4/access'));
    assert.ok(Math.abs(trip.metres - metres) < 0.001);
    assert.ok(!trip.ways.includes(base + '3/access'));
  }
  assert.equal(route(w, by.get(base + '3/door').p[0], cafe, opts), null);
  assert.equal(route(w, pharmacy, cafe, { ...opts, mode: 'drive' }), null);
});
