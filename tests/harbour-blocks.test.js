import test from 'node:test';
import assert from 'node:assert/strict';
import { World, roadGraph, pathfind } from '../src/index.js';
import { site, anchors, footprint } from '../src/network.js';
import { waterfront } from '../src/coast.js';
import { harbourBlock, clearHarbourTurns } from '../src/harbour-blocks.js';
import { add, bounds, centerBox, dist, lerp, line, normal, rectangle, sub, unit } from '../src/math.js';
import { booleanRings, ringExterior } from '../src/geometry.js';
import { land, sheets } from '../src/terrain.js';
import { clearOfCorridors, corridorIndex, rightOfWay } from '../src/blocks.js';

const ports = [
  ['Survey-d8257a483bd4', 1, -795, 1535], // Малиново, one remaining street
  ['Survey-93f5637f3347', 1, -1584, -1648], // Северовка, nine of ten streets lost to the shore cut
  ['Halcyon', 0, -8, 66], // Praia da Serra, an entire detached inland network
  ['Faubourg', 0, -1559, -1174], // Боровоград, room on the long pier approach
  ['Halcyon', 1, -693, 1177], // São Bento das Pedras, no surviving inner street
  ['Spring Equinox', 1, -887, -804] // چاند کالونی, short dry link from a clipped high street
];
const harbourRoads = (fs, town) =>
  fs.filter(f => f.id.startsWith(town.id + '/harbour/') && f.tags.highway === 'tertiary');

test('an inhabited harbour grows from the actual landing even when a coastal preview arrives first', () => {
  for (const [seed, t, i, j] of ports) {
    const w = new World(seed),
      town = site(w, t, i, j),
      b = centerBox(town.p, 740);
    w.query(centerBox(town.p, 25), 11);
    const streetPlan = w.query(b, 13, { roadsOnly: true });
    const streets = harbourRoads(streetPlan, town);
    assert.ok(streets.length >= 3, town.name);

    const fs = new World(seed).query(b, 18);
    const byId = new Map(fs.filter(f => f.id.startsWith(town.id + '/')).map(f => [f.id, f]));
    const walk = roadGraph(fs, { mode: 'walk' });
    const drive = roadGraph(fs, { mode: 'drive' });
    for (const f of streets) {
      assert.deepEqual(byId.get(f.id)?.p, f.p);
      assert.ok(f.tags.name && !f.tags.bridge);
      for (const p of f.p) {
        if (dist(town.p, p) < 1 || dist(town.p, p) > 730) continue;
        for (const graph of [walk, drive]) {
          const trip = pathfind(graph, town.p, p, { maxSnap: 0.05 });
          assert.ok(trip && dist(trip.p.at(-1), p) < 0.05, f.id);
        }
      }
    }
    const central = [...byId.values()].filter(f => f.tags.building && dist(f.p[0], town.p) < 300);
    assert.ok(central.length > 20, town.name);
    const shops = [...byId.values()].filter(f => f.id.endsWith('/business') && dist(town.p, f.p[0]) < 450);
    const doors = shops.map(f => byId.get(f.id.slice(0, -9) + '/door')?.p[0]).filter(Boolean);
    assert.ok(doors.length >= 3, town.name);
    let reached = 0;
    for (const p of doors.slice(0, 10)) {
      const trip = pathfind(walk, town.p, p, { maxSnap: 0.05 });
      if (trip && dist(trip.p.at(-1), p) < 0.05) reached++;
    }
    assert.ok(reached >= 3, town.name);
  }
});

test('both full-width verges clear the detailed shore polygon and the sampled land surface', () => {
  for (const [seed, t, i, j] of ports) {
    const w = new World(seed),
      town = site(w, t, i, j);
    const streets = harbourRoads(w.query(centerBox(town.p, 1600), 13, { roadsOnly: true }), town);
    assert.ok(streets.length >= 3);
    for (const f of streets) {
      for (let i = 1; i < f.p.length; i++) {
        const a = f.p[i - 1],
          b = f.p[i],
          length = dist(a, b),
          u = unit(sub(b, a)),
          v = normal(u),
          width = rightOfWay(f),
          strip = rectangle(lerp(a, b, 0.5), u, length, 2 * width);
        const sea = sheets(w, bounds(strip), 14, 'sea');
        assert.equal(booleanRings([strip], sea.map(ringExterior), 'intersect').length, 0, f.id);
        const n = Math.ceil(length / 2);
        for (let k = 0; k <= n; k++)
          for (const d of [-width, 0, width]) assert.ok(land(w, ...add(lerp(a, b, k / n), v, d)) > 0, f.id);
      }
    }
  }
});

test('approach angles distinguish a continuation from a duplicate fork or a parallel strip', () => {
  const way = line('quay', [[0, 0], [100, 0]], { highway: 'tertiary' });
  const fits = ps => clearHarbourTurns(ps, [way]);
  assert.ok(fits([[0, 0], [-80, 10]]));
  assert.ok(fits([[100, 0], [170, 0]]));
  assert.ok(fits([[50, -100], [50, 200]]));
  assert.ok(!fits([[0, 0], [80, 10]]));
  assert.ok(!fits([[0, 0], [80, 0]]));
  assert.ok(!fits([[5, 6], [100, 6]]));
  assert.ok(!fits([[-5, -10], [110, 10]]));
});

test('an inaccessible lot, railway or missing waterfront cannot force a new inland avenue', () => {
  const [seed, ...args] = ports[0],
    w = new World(seed),
    town = site(w, ...args),
    ring = anchors(w, town).filter(f => f.kind === 'line'),
    shape = footprint(w, town),
    shore = waterfront(w, town).filter(f => f.tags.highway && f.tags.highway !== 'footway');
  const attempt = (inner, streets, water = []) => harbourBlock(w, town, shape, inner, streets, water);
  assert.ok(attempt(ring, shore));
  assert.equal(attempt([], []), undefined);
  const basin = { surface: 'basin', p: shape.p, box: shape.box, tags: { natural: 'water' } };
  assert.equal(attempt(ring, shore, [basin]), undefined);
  const rail = line('freight', ring[0].p, { railway: 'rail' });
  assert.equal(attempt(ring, [...shore, rail]), undefined);
});

test('a shallow inlet between dry corners leaves the house on land after the lot retry', () => {
  const w = new World('Halcyon'),
    fs = w.query(centerBox([-423650.512, 3509050.186], 76), 18);
  const houses = fs.filter(f => f.tags.building);
  assert.ok(houses.length > 20);
  assert.ok(houses.some(f => f.id === 'p0/-8/66/btz51pk~babbbbbba/lot3-1'));
  for (const f of houses)
    for (const [i, p] of f.p.entries())
      for (let j = 0; j < 20; j++) assert.ok(land(w, ...lerp(f.p.at(i - 1), p, j / 20)) > 0, f.id);
});

test('a school beside an inlet keeps the same dry hall in street and overview queries', () => {
  const seed = 'Shamal',
    b = centerBox([-8970012.09447, 837200.92134], 172),
    w = new World(seed),
    id = 'p1/-571/53/b7bxq1y~ababb/main';
  const hall = w.query(b, 18).find(f => f.id === id);
  assert.equal(hall.tags.building, 'school');
  const overview = new World(seed).query(b, 14, { display: true });
  assert.deepEqual(overview.find(f => f.id === id)?.p, hall.p);
  for (const [i, p] of hall.p.entries())
    for (let j = 0; j < 100; j++) assert.ok(land(w, ...lerp(hall.p.at(i - 1), p, j / 100)) > 0, id);
});

test('the new streets of Österyd preserve the existing school, door and public walk', () => {
  const w = new World('Audit-f9c09f1f'),
    town = site(w, 0, 172, -239),
    box = centerBox(town.p, 540),
    id = town.id + '/bcx3cka~abbbaaab',
    road = w.query(box, 13, { roadsOnly: true });
  assert.ok(harbourRoads(road, town).length);
  const fs = w.query(box, 18),
    own = fs.filter(f => f.id.startsWith(town.id + '/')),
    by = new Map(own.map(f => [f.id, f]));
  assert.equal(by.size, own.length);
  assert.ok(own.filter(f => f.tags.building).length > 100);
  const grounds = by.get(id + '/use'),
    entrance = by.get(id + '/main/door').p[0],
    streets = own.filter(f => f.kind === 'line' && f.tags.highway && !f.id.startsWith(id + '/'));
  assert.ok(dist(entrance, [9196255.587, -12771146.079]) < 0.01);
  assert.ok(clearOfCorridors(grounds.p, grounds.box, corridorIndex(streets, box)));
  const trip = pathfind(roadGraph(fs, { mode: 'walk' }), town.p, entrance, { maxSnap: 0.01 });
  assert.deepEqual(trip.ways.slice(-2), [id + '/approach', id + '/walk0']);
  assert.ok(dist(trip.p.at(-1), entrance) < 0.01);
});

test('healthy harbours and the capital keep their existing road plans', () => {
  const w = new World('Survey-6b2d9feb');
  for (const town of [site(w, 0, -402, 76), w.home]) {
    const roads = w.query(centerBox(town.p, 850), 13, { roadsOnly: true });
    assert.ok(roads.some(f => f.tags.highway));
    assert.equal(harbourRoads(roads, town).length, 0);
  }
});
