import test from 'node:test';
import assert from 'node:assert/strict';
import { World, extract, route } from '../src/index.js';
import { centerBox, overlaps, contains, dist, lerp, segDist2 } from '../src/math.js';

test('a field entrance has a clear passage through the roadside housing strip', () => {
  const seed = 'Survey-8d8afa50',
    w = new World(seed),
    farm = 'p2/-1/-6~p2/-2/-6/farm36';
  const c = [-6979.782, -24767.702],
    box = centerBox(c, 180),
    base = 'p0/0/0/metro/artery2/strip/19/1';
  const fs = w.query(box, 18),
    lane = fs.find(f => f.id === farm + '/track');
  const [a, b] = lane.p,
    zone = fs.find(f => f.id === base + '/use'),
    yard = fs.find(f => f.id === farm);
  assert.ok(dist(b, c) < 0.01);
  assert.ok(
    fs.some(
      f =>
        f.tags.highway === 'tertiary' &&
        !f.tags.bridge &&
        !f.tags.access &&
        f.p.some((p, j) => j > 0 && segDist2(a, f.p[j - 1], p) < 1e-6)
    )
  );
  assert.ok(!overlaps(zone.p, yard.p) && !overlaps(zone.p, [a, b]));
  const dwellings = fs.filter(f => f.id.startsWith(base + '/lot') && f.tags.building);
  assert.deepEqual(dwellings.map(f => f.id.slice(-6)).sort(), ['lot0-2', 'lot0-3']);
  for (const f of dwellings) {
    assert.ok(f.p.every(p => contains(p, zone.p)));
    assert.ok(!overlaps(f.p, [a, b]) && !overlaps(f.p, yard.p));
  }
  const fresh = new World(seed);
  fresh.query(box, 17, { poisOnly: true });
  const found = fresh.query(box, 18);
  for (const f of [zone, yard, lane, ...dwellings])
    assert.deepEqual(
      found.find(g => g.id === f.id),
      f
    );
  const tiny = centerBox(lerp(a, b, 0.5), 2);
  const narrow = new World(seed).query(tiny, 14);
  assert.deepEqual(narrow.find(f => f.id === zone.id).p, zone.p);
  const crop = extract(w, tiny, { zoom: 18 });
  assert.ok(crop.features.some(f => f.id === lane.id));
  assert.ok(!crop.features.some(f => f.id.startsWith(zone.id)));
  const trip = route(w, a, b, { mode: 'walk', maxSnap: 0.1, buffer: 260 });
  assert.ok(trip?.ways.includes(lane.id) && Math.abs(trip.metres - dist(a, b)) < 0.01);
});
