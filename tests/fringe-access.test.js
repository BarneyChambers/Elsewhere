import test from 'node:test';
import assert from 'node:assert/strict';
import { World, route, roadGraph, pathfind, extract, toOSM } from '../src/index.js';
import { land } from '../src/terrain.js';
import { shoreMarginAt } from '../src/geography.js';
import { dryCorridors } from '../src/coast.js';
import { trimLocalStreets } from '../src/fringe.js';
import { along, centerBox, length, line, dist, intersection, normal, unit, sub, add } from '../src/math.js';

const maxSnap = 0.05;

test('an inhabited group keeps its least expensive safe connection through empty land', () => {
  const road = (id, points) => line(id, points, { highway: 'residential', oneway: 'yes' });
  const west = road('west', [
      [0, -20],
      [0, 40]
    ]),
    east = road('east', [
      [1000, -20],
      [1000, 40]
    ]);
  const middle = road('middle', [
      [0, 0],
      [1000, 0]
    ]),
    south = road('south', [
      [260, 0],
      [260, 110]
    ]);
  const plan = [middle, south];
  const parents = new Map([
    [middle, [west, east]],
    [south, [middle, null]]
  ]);
  const block = { kind: 'residential', roads: [south], ps: south.p };
  const run = usable => trimLocalStreets(plan, [block], [], parents, usable);
  const short = run(() => true);
  assert.deepEqual(short[0].p, [
    [0, 0],
    [260, 0]
  ]);
  assert.ok(!short[0].tags.oneway);
  const detour = run((f, p) => p[0][0] > 0);
  assert.deepEqual(detour[0].p, [
    [260, 0],
    [1000, 0]
  ]);
  assert.deepEqual(
    run(() => false).map(f => f.id),
    ['south']
  );
  assert.deepEqual(
    trimLocalStreets(plan, [{ ...block, kind: 'open' }], [], parents, () => true),
    []
  );
});

test('all ten original streets near N-20 remain accessible, with the same junction in crops and exports', () => {
  const w = new World('tidal-5'),
    a = [3961.559, 344413.204],
    b = [3899.948, 344365.694],
    focus = [4089, 344487];
  const link = 'bay/ward/14~bbaabbaab/s';
  const small = w.query(centerBox(a, 7), 13, { roadsOnly: true }).find(f => f.id === link);
  const fs = w.query(centerBox(focus, 730), 17),
    roads = fs.filter(f => f.kind === 'line' && f.tags.highway),
    g = roadGraph(roads);
  const way = roads.find(f => f.id === link);
  assert.ok(way && length(way.p) > 79 && length(way.p) < 85);
  assert.deepEqual(small.p, way.p);
  const buildings = fs.filter(f => f.tags.building);
  assert.ok(buildings.length >= 90);
  for (const home of buildings) {
    for (let i = 1; i < way.p.length; i++)
      assert.ok(!home.p.some((p, j) => intersection(p, home.p[(j + 1) % home.p.length], way.p[i - 1], way.p[i])));
  }
  for (const name of [
    'bbaab',
    'bbaaba',
    'bbaabaa',
    'bbaabaaa',
    'bbaabb',
    'bbaabbaa',
    'bbaabbaaa',
    'bbaabbb',
    'bbaabbbb',
    'bbaabbbbb'
  ]) {
    const street = roads.find(f => f.id === 'bay/ward/14~' + name + '/s');
    assert.ok(street, name);
    const p = along(street.p, length(street.p) / 2);
    assert.ok(pathfind(g, p, b, { maxSnap }) && pathfind(g, b, p, { maxSnap }), name);
  }
  for (const mode of ['drive', 'walk']) {
    const trip = route(w, a, b, { mode, maxSnap, buffer: 1600 });
    assert.ok(trip?.metres > 100 && trip.metres < 105 && trip.ways.includes(link));
  }
  const local = extract(w, centerBox(a, 165), { zoom: 17 });
  const clipped = pathfind(roadGraph(local.features), a, b, { maxSnap });
  assert.ok(clipped && clipped.metres < 105);
});

test('narrow setbacks retain a dry shore street, but a genuine bay still breaks the road', () => {
  for (const [seed, id, p, a, b] of [
    [
      'Survey-951a746e',
      'bay/ward/o~abbabbbbaabb/s',
      [-57908, 329155],
      [-57900.142, 329156.508],
      [-57861.571, 329149.195]
    ],
    ['tidal-20', 'bay/ward/v~babaabba/s', [-63352, 272579], [-63380.342, 272586.883], [-63403.485, 272581.333]]
  ]) {
    const w = new World(seed),
      roads = w.query(centerBox(p, 750), 13, { roadsOnly: true }),
      f = roads.find(f => f.id === id);
    assert.ok(f && length(f.p) > 185);
    assert.ok(!roads.some(g => g.id.startsWith(id + '_shore')));
    assert.ok(dryCorridors(w, [f], 55, true).length > 1);
    for (let d = 0; d <= length(f.p); d++) {
      const q = along(f.p, d),
        n = normal(unit(sub(f.p.at(-1), f.p[0])));
      assert.ok(shoreMarginAt(w, q) > 0.00032 && land(w, ...q) > 0);
      for (const offset of [-5, 5]) assert.ok(shoreMarginAt(w, add(q, n, offset)) > 0);
    }
    assert.ok(pathfind(roadGraph(roads), a, b, { maxSnap }));
    const tip = along(f.p, length(f.p) / 2);
    const water = add(tip, [0, 1], 1500);
    assert.ok(land(w, ...water) < 0);
    const cut = line('inlet', [f.p[0], water, f.p.at(-1)], { highway: 'residential' });
    const parts = dryCorridors(w, [cut], 55, true, 0.00065, true);
    assert.ok(parts.length >= 2 && parts.every(g => g.p.every(q => land(w, ...q) > 0)));
  }
});

test('the only approach over a short river crossing has two dry approaches and a shared deck', () => {
  const w = new World('tidal-15'),
    a = [128048.82, 299496.1],
    b = [127638.33, 299767.42],
    p = [127892, 299600];
  const frame = centerBox(p, 520),
    id = 'bay/ward/hb~aa/s';
  const roads = w.query(frame, 13, { roadsOnly: true }),
    segments = roads.filter(f => f.id.startsWith(id + '/'));
  const deck = segments.find(f => f.tags.bridge);
  assert.equal(segments.length, 3);
  assert.ok(deck && deck.tags.layer === '1' && length(deck.p) > 30 && length(deck.p) < 40);
  for (const end of [deck.p[0], deck.p.at(-1)])
    assert.ok(segments.some(f => f !== deck && f.p.some(q => dist(q, end) < 0.001)));
  const trip = pathfind(roadGraph(roads), a, b, { maxSnap });
  assert.ok(trip && trip.ways.includes(deck.id));
  assert.match(toOSM(extract(w, centerBox(p, 76), { zoom: 17 })), /k="bridge" v="yes"/);
});
