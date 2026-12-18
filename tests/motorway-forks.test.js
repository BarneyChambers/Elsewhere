import test from 'node:test';
import assert from 'node:assert/strict';
import { World, roadGraph, pathfind, route, extract, toOSM } from '../src/index.js';
import { centerBox, hits, dist, dot, sub, unit, key, intersection, contains } from '../src/math.js';
import { transport } from '../src/network.js';
import { motorwayNumber } from '../src/express.js';

function angle(a, b, c) {
  return (Math.acos(Math.min(1, dot(unit(sub(b, a)), unit(sub(c, b))))) * 180) / Math.PI;
}

for (const [seed, p, ends] of [
  [
    'Survey-b17ea58a',
    [3346.29, -11522.9],
    [
      [3127.056, -11504.537],
      [3566.21, -11528.59],
      [3454.76, -11678.9]
    ]
  ],
  [
    'Halcyon',
    [284.24, -10860.86],
    [
      [68.859, -10816.014],
      [500.563, -10900.914],
      [328.025, -11045.746]
    ]
  ]
]) {
  test(seed + ' motorway movements use the correct one-way connectors with no turn from the deck', () => {
    const w = new World(seed),
      box = centerBox(p, 295),
      scene = w.query(box, 16);
    const motorway = f => f.tags.highway === 'motorway',
      link = f => f.tags.highway === 'motorway_link';
    const ramps = scene.filter(link),
      spine = scene.find(f => motorway(f) && f.id.includes('/bypass'));
    assert.equal(ramps.length, 4);
    const graph = roadGraph(scene);
    const walk = roadGraph(scene, { mode: 'walk' });
    const freeways = new Set(scene.filter(f => link(f) || motorway(f)).map(f => f.id));
    assert.ok(!walk.edges.some(e => freeways.has(e.way)));
    assert.ok(walk.edges.length);
    const interior = new Set();
    for (const f of ramps) {
      assert.equal(f.tags.oneway, 'yes');
      assert.equal(f.tags.bridge, 'yes');
      assert.ok(f.tags['destination:ref']);
      let crosses = 0;
      for (let i = 1; i < f.p.length; i++) {
        for (let j = 1; j < spine.p.length; j++) {
          const hit = intersection(f.p[i - 1], f.p[i], spine.p[j - 1], spine.p[j], -1e-7);
          if (hit) {
            assert.ok(!graph.nodes.some(n => dist(n.p, hit.p) < 0.01));
            crosses++;
          }
        }
      }
      assert.equal(crosses, f.tags.layer === '2' ? 1 : 0);
      for (const q of f.p.slice(1, -1)) {
        assert.ok(!scene.some(h => h.tags.building && contains(q, h.p)));
        interior.add(key(q, 100));
      }
    }
    for (const n of graph.nodes) {
      if (interior.has(key(n.p, 100))) assert.equal(n.next.length, 1);
      if (n.next.some(e => freeways.has(e[2]))) assert.ok(n.next.every(e => freeways.has(e[2])));
    }
    const data = extract(w, box, { zoom: 15 });
    const xml = toOSM(data),
      planned = roadGraph(data.features, { noded: true });
    assert.equal(xml.match(/k="highway" v="motorway_link"/g)?.length, 4);
    const used = new Set();
    for (const a of ends)
      for (const b of ends)
        if (a !== b) {
          const opts = { maxSnap: 0.05 };
          const expected = Number(a === ends[2] || b === ends[2]);
          for (const trip of [pathfind(graph, a, b, opts), pathfind(planned, a, b, opts), route(w, a, b, opts)]) {
            assert.ok(trip);
            const forks = trip.ways.filter(id => id.includes('/fork/'));
            assert.equal(forks.length, expected);
            if (expected) used.add(forks[0]);
            for (let i = 1; i < trip.p.length - 1; i++)
              assert.ok(angle(trip.p[i - 1], trip.p[i], trip.p[i + 1]) < 25);
          }
        }
    assert.equal(used.size, 4);
    const crop = centerBox(ramps[0].p[8], 36);
    assert.deepEqual(
      w.query(crop, 14, { roadsOnly: true }).filter(link),
      ramps.filter(f => hits(f.box, crop))
    );
  });
}

test('recomputing aligned roads does not reverse cached motorway gates', () => {
  const w = new World('Survey-b17ea58a');
  const b = centerBox(w.home.p, 22200);
  const region = () => transport(w, b, 0).filter(f => f.tags.highway?.startsWith('motorway'));
  const initial = region();
  assert.equal(initial.filter(f => f.id.includes('/fork/')).length, 4);
  const plan = w.expressways.map.get(w.home.id);
  assert.ok(plan);
  w.routes.clear();
  assert.deepEqual(region(), initial);
  assert.equal(w.expressways.map.get(w.home.id), plan);
});

test('regional motorway numbering is unique across cell seams, all bearings and bypasses', () => {
  const w = new World('Survey-30e5e8e6');
  const town = (i, j) => ({ id: 'p0/' + i + '/' + j });
  const codes = new Set();
  for (let i = -5; i < 3; i++) for (let j = -2; j < 6; j++) {
    for (let x = 0; x <= 3; x++) for (let y = x ? -3 : 0; y <= 3; y++) {
      const from = town(i, j), to = town(i + x, j + y);
      const number = motorwayNumber(w, from, to);
      assert.equal(number, motorwayNumber(w, to, from));
      assert.ok(Number.isInteger(number) && number > 0 && !codes.has(number));
      codes.add(number);
    }
  }
  assert.equal(codes.size, 64 * 25);
  const bay = { id: 'bay' };
  assert.ok(!codes.has(motorwayNumber(w, bay)));
  for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) {
    const number = motorwayNumber(w, town(i, j), bay);
    assert.equal(number, motorwayNumber(w, bay, town(i, j)));
    assert.ok(Number.isInteger(number) && !codes.has(number));
    codes.add(number);
  }
});

test('regional references survive independent detailed crops, ramps, structures and XML', () => {
  for (const [seed, p] of [
    ['Survey-30e5e8e6', [-47318, -159873]],
    ['Survey-b17ea58a', [3346, -11523]]
  ]) {
    const w = new World(seed);
    const b = centerBox(p, 117000, 75000);
    const motor = fs => fs.filter(f => f.tags.highway === 'motorway');
    const roads = motor(w.query(b, 9));
    const refs = new Map();
    for (const f of roads) {
      const route = f.id.split(':')[0];
      if (!refs.has(route)) refs.set(route, f.tags.ref);
      assert.equal(f.tags.ref, refs.get(route));
    }
    assert.ok(refs.size > 6);
    assert.equal(new Set(refs.values()).size, refs.size);
    if (seed === 'Survey-30e5e8e6') {
      assert.equal(refs.get('p0/1/-2~p0/2/-2'), 'A82');
      assert.equal(refs.get('p0/-2/-3~p0/-3/-4'), 'A56');
    }
    const corridors = seed === 'Survey-30e5e8e6'
      ? ['p0/-1/-4~p0/0/-3', 'p0/1/-2~p0/2/-2', 'p0/-2/-3~p0/-3/-4', 'p0/0/-2~p0/0/-3']
      : ['p0/0/0/bypass'];
    const cold = new World(seed);
    for (const id of corridors.reverse()) {
      const road = roads.find(f => f.id.split(':')[0] === id);
      assert.ok(road, id);
      const crop = centerBox(road.p[Math.floor(road.p.length / 2)], 48);
      for (const world of [cold, w]) {
        const pieces = motor(world.query(crop, 17, { roadsOnly: true })).filter(f => f.id.startsWith(id));
        assert.ok(pieces.length, id);
        for (const piece of pieces) assert.equal(piece.tags.ref, refs.get(id));
      }
      const xml = toOSM(extract(w, crop));
      assert.ok(xml.includes('k="ref" v="' + refs.get(id) + '"'), id);
    }
    const fresh = transport(cold, b, 0, false);
    for (const f of fresh) {
      if (f.tags.highway === 'motorway' && refs.has(f.id)) assert.equal(f.tags.ref, refs.get(f.id));
      if (f.tags.highway === 'motorway_link' && f.tags['destination:ref'])
        assert.ok(motor(fresh).some(r => r.tags.ref === f.tags['destination:ref']), f.id);
    }
  }
});
