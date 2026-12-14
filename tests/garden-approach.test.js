import test from 'node:test';
import assert from 'node:assert/strict';
import { World, route, extract, toOSM, roadGraph, pathfind } from '../src/index.js';
import { centerBox, pad, segDist2, intersection, dist } from '../src/math.js';
import { coastalPlaces } from '../src/coast.js';

const walking = { mode: 'walk', maxSnap: 0.2, buffer: 720 };

test('a confined bay garden still uses its original entrance', () => {
  const w = new World('park92-7'),
    bay = coastalPlaces(w).find(t => t.id === 'bay');
  const site = w.landmarkSites(bay).find(s => s.type === 'opera_house');
  assert.ok(!site.parts.some(f => f.id.endsWith('/garden-walk')));
  assert.ok(site.parts.some(f => f.tags.highway === 'footway' && dist(f.p[0], site.front) < 0.01));
});

test('Blumenweg reaches Museum Bachstadt through its rear garden without moving the front door', () => {
  const seed = 'Survey-7c776457',
    w = new World(seed),
    site = w.landmarkSites(w.home).find(f => f.type === 'museum');
  const door = site.parts.find(f => f.tags.entrance === 'main'),
    walk = site.parts.find(f => f.id.endsWith('/garden-walk')),
    gate = site.parts.find(f => f.id.endsWith('/garden-gate'));
  assert.equal(site.parts.filter(f => f.tags.amenity === 'fountain').length, 2);
  assert.equal(site.feature.holes.length, 2);
  assert.ok(dist(door.p[0], [-1861.743, 165.293]) < 0.001);
  assert.equal(gate.tags.foot, 'yes');
  assert.deepEqual(gate.p[0], walk.p[1]);
  const start = [-1872.783, 18.935],
    end = door.p[0];
  for (const [a, b] of [
    [start, end],
    [end, start]
  ]) {
    const trip = route(w, a, b, walking);
    assert.ok(trip.ways.includes(walk.id) && trip.metres < 375 && trip.metres > 300);
    assert.equal(route(w, a, b, { ...walking, mode: 'drive' }), null);
  }
  const other = route(w, [-1856.432, 233.174], end, walking);
  assert.ok(Math.abs(other.metres - 68.56) < 0.02);
  const b = pad(site.box, 35),
    model = extract(w, b, { zoom: 18 }),
    xml = toOSM(model);
  assert.ok(
    pathfind(roadGraph(model.features, { mode: 'walk', noded: true }), start, end, walking).ways.includes(walk.id)
  );
  assert.match(xml, /k="barrier" v="entrance"/);
  const fresh = new World(seed, { cacheScale: 0.05 });
  const crop = fresh.query(centerBox(gate.p[0], 5), 18);
  for (const f of [gate, walk])
    assert.deepEqual(
      crop.find(q => q.id === f.id),
      f
    );
});

test('an opera house can use a public approach but a private residence stays closed', () => {
  const w = new World('Halcyon'),
    sites = w.landmarkSites(w.home);
  const s = sites.find(f => f.type === 'opera_house'),
    priv = sites.find(f => f.type === 'residence');
  assert.ok(!priv.parts.some(f => f.id.includes('/garden-')));
  assert.ok(priv.parts.filter(f => f.tags.highway).every(f => f.tags.access === 'private'));
  const walk = s.parts.find(f => f.id.endsWith('/garden-walk')),
    door = s.parts.find(f => f.tags.entrance === 'main');
  const [start, , end] = walk.p;
  assert.ok(route(w, start, door.p[0], walking)?.ways.includes(walk.id));
  for (const f of s.parts) {
    if (f.tags.natural === 'tree') assert.ok(segDist2(f.p[0], start, end) >= 9);
    if (f.tags.building || f.tags.natural === 'water' || f.tags.landuse === 'flowerbed')
      assert.ok(!f.p.some((q, i) => intersection(start, end, f.p.at(i - 1), q)), f.id);
  }
});
