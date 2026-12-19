import assert from 'node:assert/strict';
import test from 'node:test';
import { centerBox, dist, line, point, add, normal, overlaps } from '../src/math.js';
import { aspect } from '../src/traffic-rules.js';
import { streetPatch, StreetNetwork } from '../src/traffic-network.js';
import { StreetLife } from '../src/street-life.js';
import { obstacleIndex, overlapCar, yieldTo } from '../src/street-clearance.js';

const road = (id, p, tags) => line(id, p, { highway: 'secondary', maxspeed: '50', ...tags });
function setup(fs, r = 240) {
  const net = new StreetNetwork();
  net.attach('centre', streetPatch(fs, centerBox([0, 0], r)));
  const sim = new StreetLife(net, 123);
  return { net, sim, edges: [...net.edges.values()] };
}
const main = road('main', [
  [-240, 0],
  [240, 0]
]);
const crossing = [
  main,
  road('cross', [
    [0, -180],
    [0, 180]
  ]),
  point('signal', [0, 0], { highway: 'traffic_signals' })
];
const footprint = (c, length = 2.23, width = 0.97) =>
  [
    [1, 1],
    [1, -1],
    [-1, -1],
    [-1, 1]
  ].map(([x, y]) => add(add(c.p, c.u, x * length), normal(c.u), y * width));
const east = e => e.u[0] > 0.99;
const tick = (sim, time, span, ctx = {}) => {
  for (let i = 0; i < Math.round(span * 20); i++)
    sim.step(0.05, { time: time + (i + 1) / 20, minute: 480, mode: 'explore', auto: false, ...ctx });
};

test('a lane probe preserves first contact across cells, word boundaries, tall decks and long vehicles', () => {
  const list = Array.from({ length: 130 }, (_, i) => ({ i, p: [140 + i, 180], u: [1, 0] }));
  assert.equal(obstacleIndex(list.slice(0, 6)), undefined);
  const custom = list.slice();
  custom.find = fn => list.findLast(fn);
  assert.equal(obstacleIndex(custom), undefined);
  for (const i of [0, 31, 32, 63, 64, 95, 96, 129]) list[i].p = [i % 2 ? 2 : -2, i % 3 ? 0.8 : -0.8];
  list[0].y = 2.81;
  list[31].y = 2.8;
  // A trailer can overlap from a cell outside the ordinary contact search.
  Object.assign(list[33], { p: [51, 0], length: 100 });
  list[47].p = [96, -48];
  const c = { p: [-0.1, -0.1], u: [1, 0], y: 0, speed: 10 };
  const nearby = obstacleIndex(list);
  const hits = candidates => candidates.filter(b => overlapCar(c, b)).map(b => b.i);
  assert.deepEqual(hits(list), [31, 32, 33, 63, 64, 95, 96, 129]);
  assert.deepEqual(hits(nearby(list, c, true)), hits(list));
  // A second proposal after changing edge needs the new position.
  c.p = [95.9, -48.1];
  assert.deepEqual(hits(nearby(list, c, true)), [47]);
  const replacement = list.slice();
  assert.equal(nearby(replacement, c), replacement);
  list.push({ walk: true, p: c.p });
  assert.equal(nearby(list, c), list);
});

test('tied requests keep host priority even when a live obstacle moves after indexing', () => {
  const list = Array.from({ length: 96 }, () => ({ p: [-180, 90], u: [1, 0] }));
  const c = { p: [-3, 0], u: [1, 0], speed: 3 };
  list[31] = { p: [1, 0], u: [1, 0] };
  list[32] = { p: [-150, 0], walk: true };
  const nearby = obstacleIndex(list);
  list[32].p = [-0.1, 0];
  function decision(candidates) {
    const car = { ...c, target: 10, space: Infinity };
    for (const other of candidates) yieldTo(car, other, []);
    return car.waiting;
  }
  assert.equal(decision(list), 'queue');
  assert.equal(decision([...list].reverse()), 'crossing');
  assert.equal(decision(nearby(list, c)), decision(list));
});

test('52 drivers and 36 walkers match full fleet scans while reading fewer parked positions', t => {
  function rush(full) {
    const lines = [];
    const lane = y => [[-224, y], [0, y], [224, y]];
    for (let i = 0; i < 13; i++) {
      lines.push(road('r' + i, lane(i * 32 - 192)));
      if (i < 12) lines.push(road('w' + i, lane(i * 32 - 183), { highway: 'footway' }));
    }
    const { sim, edges } = setup(lines);
    const cars = [], people = [];
    for (const e of edges) {
      if (!east(e) || e.from.p[0] >= 0) continue;
      if (e.walk) {
        for (const gap of [210, 76, 5]) people.push(sim.enter(e, e.len - gap, { speed: 1.1 }));
        continue;
      }
      for (const gap of [194, 143, 70, 0.25]) {
        const bay = cars.length === 49 && e.bays.find(b => b.at >= 76 && b.at <= 134);
        const c = sim.enter(e, bay ? bay.at : e.len - gap, { speed: 10 });
        if (bay) assert.ok(sim.park(c, bay, 0.15));
        cars.push(c);
      }
    }
    assert.equal(cars.length, 52);
    assert.equal(people.length, 36);
    cars[4].back = 1.5;
    sim.strand(cars[9], 'breakdown');
    let reads = 0;
    const list = Array.from({ length: 384 }, (_, i) => {
      const p = [((53 * i) % 447) - 220, (i % 13) * 32 - 206];
      return { get p() { reads++; return p; }, u: [1, 0], curb: true };
    });
    const barrier = { p: add(cars[0].p, cars[0].u, 13), u: [1, 0] };
    list.push(barrier, { p: add(people[0].p, people[0].u, 3.75), walk: true }, cars[3]);
    // The host can also supply its own iterable and search methods.
    const obstacles = full ? {
      [Symbol.iterator]: () => list.values(),
      some: fn => list.some(fn),
      find: fn => list.find(fn)
    } : list;
    return { sim, cars, people, barrier, obstacles, reads: () => reads };
  }
  const indexed = rush(false), full = rush(true);
  for (let k = 0; k < 36; k++) {
    for (const run of [indexed, full]) {
      if (k === 8) run.barrier.p[0] = 90;
      tick(run.sim, k / 20, 0.05, { obstacles: run.obstacles });
    }
    assert.deepEqual(indexed.sim.snapshot(), full.sim.snapshot(), 'tick ' + k);
    if (!k) {
      assert.equal(indexed.cars[0].waiting, 'queue');
      assert.equal(indexed.people[0].waiting, 'crossing');
    }
  }
  assert.ok(indexed.cars[3].trips && indexed.cars[4].reversed && indexed.cars[49].stop?.leaving);
  t.diagnostic(`Parked-position reads fell from ${full.reads()} to ${indexed.reads()}`);
  assert.ok(indexed.reads() * 4 < full.reads());
});

test('an eastbound driver brakes on red, holds clear of the junction and proceeds on the shared green', () => {
  const { sim, edges } = setup(crossing);
  const edge = edges.find(e => east(e) && e.signal);
  let t = 1;
  while (!(aspect(edge.signal, t) === 'red' && aspect(edge.signal, t - 0.05) !== 'red')) t += 0.05;
  const car = sim.enter(edge, edge.len - 54, { speed: 12 });
  tick(sim, t, 9);
  assert(car.p[0] < -6 && car.p[0] > -10 && car.p[1] > 1);
  assert.equal(car.speed, 0);
  assert.equal(car.waiting, 'red');
  tick(sim, t + 9, 7);
  assert(car.speed > 2 && dist([0, 0], car.p) < 12);
  tick(sim, t + 16, 4);
  assert(car.speed <= car.edge.limit && dist([0, 0], car.p) > 17);
});

test('cars form an orderly stopped queue behind a road obstruction, then disperse', () => {
  const { sim, edges } = setup([main]);
  const edge = edges.find(east);
  const cars = [45, 76, 106, 137].map(d => sim.enter(edge, 240 - d, { speed: 10 }));
  const obstruction = { p: [0, 1.9], u: [1, 0], length: 4.6, width: 2 };
  let worst = Infinity;
  for (let i = 0; i < 24 * 20; i++) {
    tick(sim, i / 20, 0.05, { obstacles: [obstruction] });
    for (let k = 0; k < cars.length; k++) worst = Math.min(worst, (k ? cars[k - 1].p[0] : 0) - cars[k].p[0]);
  }
  assert(worst > 5);
  assert(cars.every(c => !c.speed && c.stopped > 3));
  assert(cars.at(-1).p[0] > -36);
  tick(sim, 24, 12);
  assert(cars.every(c => c.speed > 6 && c.p[0] > 0));
});

test('two drivers arriving together yield to the through road and clear the box without clipping', () => {
  const { sim, edges } = setup([
    main,
    road(
      'side',
      [
        [0, -220],
        [0, 220]
      ],
      { highway: 'residential', maxspeed: '40' }
    )
  ]);
  const through = edges.find(e => east(e) && e.to.p[0] === 0);
  const side = edges.find(e => e.u[1] > 0.99 && e.to.p[1] === 0);
  const b = sim.enter(side, side.len - 35, { speed: 10, id: 'approach' });
  const a = sim.enter(through, through.len - 35, { speed: 10, id: 'through' });
  const body = v => footprint(v, 2.35, 1.06);
  let first,
    yielded = false;
  for (let i = 0; i < 240; i++) {
    tick(sim, i / 20, 0.05);
    if (b.waiting === 'yield') yielded = true;
    if (!first) first = [a, b].find(c => c.metres >= 35);
    assert(!overlaps(body(a), body(b)), 'vehicle footprints overlap at ' + i);
  }
  assert(yielded);
  assert.equal(first.id, a.id);
  assert(a.metres > 60 && b.metres > 60);
});

test('a driver pulls into a free bay, waits for a passing car, then rejoins without teleporting', () => {
  const { sim, edges } = setup([main]);
  const e = edges.find(east),
    bay = e.bays.find(b => b.at > 120 && b.at < 350);
  assert(bay);
  const car = sim.enter(e, bay.at - 46, { speed: 9 });
  assert(sim.park(car, bay, 5));
  const other = sim.enter(e, bay.at - 122, { speed: 7 });
  assert(!sim.park(other, bay, 5));
  let maxStep = 0,
    stopped = 0,
    departed = false;
  for (let i = 0; i < 600; i++) {
    const p = car.p;
    tick(sim, i / 20, 0.05);
    maxStep = Math.max(maxStep, dist(p, car.p));
    if (car.parked) {
      stopped++;
      assert.equal(car.speed, 0);
      assert(dist(car.p, bay.p) < 0.06);
    } else if (stopped) departed = true;
    assert(dist(car.p, other.p) > 2.5);
  }
  assert(maxStep < 0.75 && stopped >= 99 && departed && car.p[0] > bay.p[0] + 30);
});

test('settlement size, rush hour and survival mode govern a repeatable population of drivers and walkers', () => {
  const run = (mode, minute, residents) => {
    const fs = Array.from({ length: 8 }, (_, i) =>
      road('r' + i, [
        [-220, -160 + i * 45],
        [220, -160 + i * 45]
      ])
    );
    for (let i = 0; i < 6; i++)
      fs.push(
        road(
          'w' + i,
          [
            [-220, -154 + i * 45],
            [220, -154 + i * 45]
          ],
          { highway: 'footway' }
        )
      );
    const { net, sim } = setup(fs);
    net.patches.get('centre').residents = residents;
    sim.step(0.05, { time: 0, minute, mode, focus: [0, 0], radius: 300 });
    return sim.travellers.map(c => [c.id, c.walk, c.edge.way, c.p]);
  };
  const rush = run('explore', 480, 6500);
  assert(rush.some(a => a[1]) && rush.some(a => !a[1]));
  assert.deepEqual(rush, run('explore', 480, 6500));
  assert(rush.length > run('explore', 125, 6500).length * 2);
  assert(rush.length > run('explore', 480, 10).length * 1.5);
  const scarce = run('survival', 480, 6500);
  assert(scarce.length > 0 && scarce.length < rush.length * 0.3);
  assert.equal(run('horde', 480, 6500).length, 0);
});

test('the two junctions 2.2 m apart in Briar do not admit conflicting turns together', () => {
  const { sim, edges } = setup([
    road('through', [
      [-2, -200],
      [0, 0],
      [0.22, 2.2],
      [2, 175]
    ]),
    road('right', [
      [0, 0],
      [200, 38]
    ]),
    road('left', [
      [-220, -32],
      [0.22, 2.2]
    ])
  ]);
  const right = edges.find(e => e.way === 'right' && e.u[0] < 0);
  const up = edges.find(e => e.u[1] < -0.9 && e.len > 50 && e.from.p[1] > 0);
  const a = sim.enter(up, up.len - 30, { speed: 8, id: 'a' });
  const b = sim.enter(right, right.len - 30, { speed: 8, id: 'b' });
  for (let i = 0; i < 300; i++) {
    tick(sim, i / 20, 0.05);
    assert(dist(a.p, b.p) > 3);
  }
  assert(a.metres > 48 && b.metres > 48);
});

test('a stranded car and the queue behind it survive a JSON save, unload and resume', () => {
  const { sim, net, edges } = setup([main]);
  const e = edges.find(east);
  const lead = sim.enter(e, 240);
  sim.strand(lead, 'breakdown');
  sim.enter(e, 205, { speed: 11 });
  tick(sim, 0, 8);
  const recorded = JSON.parse(JSON.stringify(sim.snapshot()));
  assert.equal(recorded.agents.length, 2);
  assert(recorded.agents[0].incident === 'breakdown');
  const rebuilt = new StreetNetwork(),
    next = new StreetLife(rebuilt, 123, recorded);
  tick(next, 8, 0.25);
  assert.equal(next.travellers.length, 0);
  rebuilt.attach('centre', streetPatch([main], centerBox([0, 0], 240)));
  tick(next, 8.25, 0.2);
  const [a, b] = next.travellers;
  assert.deepEqual([a.incident, a.speed, b.speed], ['breakdown', 0, 0]);
  assert(dist(b.p, sim.travellers[1].p) < 0.05);
  next.remove(a);
  tick(next, 9, 5);
  assert(b.speed > 5);
});

test('worn vehicles can fail in service and stop once, away from intersections and bridges', () => {
  const { sim, edges } = setup([main]);
  const edge = edges.find(east);
  const outcomes = new Map();
  for (let i = 0; i < 320; i++) {
    const car = sim.enter(edge, 49, { speed: 11 });
    tick(sim, 0, 26, { mode: 'survival' });
    if (car.incident) {
      assert(car.metres > 60 && car.speed === 0);
      assert.equal(car.indicator, 2);
      outcomes.set(car.incident, (outcomes.get(car.incident) || 0) + 1);
    }
    sim.remove(car);
  }
  assert(outcomes.get('breakdown') > 2 && outcomes.get('abandoned') > 2);
  assert([...outcomes.values()].reduce((a, b) => a + b) < 40);
});

test('drivers wait for oncoming traffic then pass a kerbside car without clipping it', () => {
  const { sim, edges } = setup([
    road(
      'local',
      [
        [-240, 0],
        [240, 0]
      ],
      { highway: 'residential' }
    )
  ]);
  const parked = { p: [0, 2.18], u: [-1, 0], curb: true };
  const car = sim.enter(edges.find(east), 206, { speed: 8 });
  const oncoming = sim.enter(
    edges.find(e => !east(e)),
    210,
    { speed: 8 }
  );
  let wait = false;
  for (let i = 0; i < 320; i++) {
    tick(sim, i / 20, 0.05, { obstacles: [parked] });
    if (car.waiting === 'queue') wait = true;
    if (Math.abs(car.p[0]) < 4.5) assert(parked.p[1] - car.p[1] > 1.98);
    if (Math.abs(car.p[0] - oncoming.p[0]) < 4.5) assert(Math.abs(car.p[1] - oncoming.p[1]) > 1.98);
  }
  assert(wait);
  assert(car.p[0] > 25 && Math.abs(car.shift) < 0.01);
  assert(oncoming.p[0] < -25);
});

test('even a short approach to a badly parked car keeps a full body clear', () => {
  const { sim, edges } = setup([main]);
  const parked = { p: [0, 2.43], u: [-0.9, Math.sqrt(0.19)], curb: true };
  const car = sim.enter(edges.find(east), 232, { speed: 6 });
  for (let i = 0; i < 130; i++) {
    tick(sim, i / 20, 0.05, { obstacles: [parked] });
    assert(!overlaps(footprint(car), footprint(parked)));
  }
});

test('a blocked path turns a walker back instead of walking through a prop', () => {
  const { sim, edges } = setup([
    road(
      'walk',
      [
        [-90, 0],
        [90, 0]
      ],
      { highway: 'footway' }
    )
  ]);
  const person = sim.enter(edges.find(east), 87, { speed: 1.1 });
  let closest = -100;
  for (let i = 0; i < 170; i++) {
    tick(sim, i / 20, 0.05, { walkable: p => p[0] < 0 });
    closest = Math.max(closest, person.p[0]);
  }
  assert(closest < 0 && closest > -0.12);
  assert(person.p[0] < -2 && person.u[0] < -0.9);
});

test('a driver already past a junction releases it if a parked car ahead forces a wait', () => {
  const { sim, edges } = setup([
    road(
      'local',
      [
        [-240, 0],
        [240, 0]
      ],
      { highway: 'residential' }
    ),
    road(
      'north',
      [
        [0, -180],
        [0, 180]
      ],
      { highway: 'residential' }
    )
  ]);
  const approach = edges.find(e => east(e) && e.to.p[0] === 0);
  const eastbound = edges.find(e => east(e) && e.from.p[0] === 0);
  const west = edges.find(e => e.from.p[0] > 200 && e.u[0] < -0.99);
  const a = sim.enter(approach, approach.len - 10, { speed: 7 });
  a.next = [eastbound];
  const b = sim.enter(west, west.len - 13, { speed: 6 });
  b.next = [edges.find(e => e.from.p[1] === 0 && e.u[1] < -0.99)];
  const parked = { p: [19, 2.18], u: [-1, 0], curb: true };
  tick(sim, 0, 18, { obstacles: [parked] });
  assert(a.p[0] > 32 && b.p[1] < -32);
});

test('a car joining mid-pass gives the oncoming driver room to finish', () => {
  const { sim, edges } = setup([
    road(
      'local',
      [
        [-240, 0],
        [240, 0]
      ],
      { highway: 'residential' }
    )
  ]);
  const parked = { p: [0, 2.06], u: [-1, 0], curb: true };
  const car = sim.enter(edges.find(east), 221, { speed: 7 });
  let late,
    closest = Infinity;
  for (let i = 0; i < 470; i++) {
    if (!late && car.p[0] > -4)
      late = sim.enter(
        edges.find(e => !east(e)),
        228,
        { speed: 8 }
      );
    tick(sim, i / 20, 0.05, { obstacles: [parked] });
    if (late && Math.abs(late.p[0] - car.p[0]) <= 4.5) closest = Math.min(closest, Math.abs(late.p[1] - car.p[1]));
  }
  assert(late && late.p[0] < -20 && car.p[0] > 20);
  assert(closest > 1.98);
});

test('opposing traffic can back out of a pinch without reversing into a queue', () => {
  const { sim, edges } = setup([
    road(
      'local',
      [
        [-240, 0],
        [240, 0]
      ],
      { highway: 'residential' }
    )
  ]);
  const parked = { p: [0, 1.89], u: [-0.995, 0.09987492], curb: true };
  const car = sim.enter(edges.find(east), 222, { speed: 7 });
  let late,
    backed = false;
  for (let i = 0; i < 600; i++) {
    if (!late && car.p[0] > -3)
      late = sim.enter(
        edges.find(e => !east(e)),
        233,
        { speed: 7 }
      );
    const first = car.p[0],
      other = late?.p[0];
    tick(sim, i / 20, 0.05, { obstacles: [parked] });
    if (first > car.p[0] + 0.005 || other < late?.p[0] - 0.005) backed = true;
    if (late) assert(dist(late.p, car.p) > 1.98);
  }
  assert(late && late.p[0] < -20 && car.p[0] > 20);
  assert(backed);
});

test('long queues divert fresh trips onto a free branch and clear without a traffic reset', () => {
  const { sim, edges } = setup([
    main,
    road('bypass', [
      [0, 0],
      [0, 230]
    ])
  ]);
  const right = edges.find(e => east(e) && e.from.p[0] === 0);
  const left = edges.find(e => east(e) && e.to.p[0] === 0);
  const obstruction = sim.enter(right, 60);
  sim.strand(obstruction, 'breakdown');
  const follower = sim.enter(right, 46, { speed: 4 });
  tick(sim, 0, 16);
  assert.equal(follower.speed, 0);
  const arrival = sim.enter(left, left.len - 34, { speed: 8 });
  tick(sim, 16, 11);
  assert.equal(arrival.edge.way, 'bypass');
  sim.remove(obstruction);
  tick(sim, 27, 6);
  assert(follower.speed > 3);
});

test('a skew approach which has crossed its stop line on green finishes the turn through amber', () => {
  const { sim, edges } = setup([
    ...crossing,
    road('fork', [
      [0, 0],
      [-146, -44]
    ])
  ]);
  const e = edges.find(e => east(e) && e.signal);
  assert(e.clearance > 14);
  let t = 0;
  while (!(aspect(e.signal, t) === 'amber' && aspect(e.signal, t - 0.05) === 'green')) t += 0.05;
  const driver = sim.enter(e, e.len - e.clearance - 0.01, { speed: 0.2 });
  driver.next = [edges.find(o => east(o) && o.from.p[0] === 0)];
  tick(sim, t - 0.14, 5.5);
  assert(driver.metres > e.clearance + 3);
});

test('a physical barrier blocks a driver until the host clears the road', () => {
  const { sim, edges } = setup([main]);
  const c = sim.enter(edges.find(east), 193, { speed: 9 });
  tick(sim, 0, 9, { clearLane: p => p[0] < -2.3 || p[0] > 2.3 });
  assert(c.p[0] < -2.3 && !c.speed);
  tick(sim, 9, 6);
  assert(c.p[0] > 15);
});

test('reserving a bay requires a clear swept exit as well as an empty space', () => {
  const { sim, edges } = setup([main]);
  const e = edges.find(east),
    bay = e.bays[2];
  const car = sim.enter(e, bay.at - 40, { speed: 8 });
  const box = add(bay.p, e.u, 4.1);
  const clear = (p, edge, kind, u) => kind !== 'park' || dist(p, box) > 2.6;
  assert.equal(sim.park(car, bay, 5, clear), false);
  assert.equal(sim.bays.size, 0);
  assert(sim.park(car, bay, 5, () => true));
});

test('saving during a committed turn retains right of way and the exit across the light change', () => {
  const { sim, net, edges } = setup(crossing);
  const e = edges.find(e => east(e) && e.signal);
  let t = 0;
  while (aspect(e.signal, t) !== 'green') t += 0.1;
  const lead = sim.enter(e, e.len - 8.6, { speed: 4 });
  tick(sim, t, 1.85);
  assert(lead.grant);
  const resumed = new StreetLife(net, 123, JSON.parse(JSON.stringify(sim.snapshot())));
  resumed.step(0, { auto: false, time: t + 1.85 });
  assert.equal(resumed.travellers[0].grant?.release, lead.grant.release);
  tick(resumed, t + 1.85, 3);
  tick(sim, t + 1.85, 3);
  assert.deepEqual(resumed.travellers[0].p, lead.p);
});

test('a queue in the opposite lane behind the driver cannot block a pass ahead', () => {
  const { sim, edges } = setup([main]);
  const parked = { p: [0, 2.88], u: [-1, 0], curb: true };
  const car = sim.enter(edges.find(east), 229.5);
  const behind = sim.enter(
    edges.find(e => !east(e)),
    252
  );
  sim.strand(behind, 'breakdown');
  for (let i = 0; i < 220; i++) {
    tick(sim, i / 20, 0.05, { obstacles: [parked] });
    if (Math.abs(car.p[0]) < 4.6) assert(parked.p[1] - car.p[1] > 1.98);
  }
  assert(car.p[0] > 16, 'there is space to drive forward');
  assert.deepEqual(behind.p, [-12, -1.88]);
});

test('steer around a parked car on the far side of a bend using the outgoing lane', () => {
  const { sim, edges } = setup([
    road(
      'bend',
      [
        [-70, -65],
        [0, 0],
        [112, 0]
      ],
      { highway: 'residential' }
    )
  ]);
  const entry = edges.find(e => e.u[0] > 0 && e.u[1] > 0);
  const car = sim.enter(entry, entry.len - 22, { speed: 7 });
  const parked = { p: [7.5, 2.13], u: [-1, 0], curb: true };
  for (let i = 0; i < 280; i++) {
    const p = car.p;
    tick(sim, i / 20, 0.05, { obstacles: [parked] });
    assert(dist(p, car.p) < 1, 'follow the bend continuously');
    if (Math.abs(car.p[0] - 7.5) < 4.4) assert(parked.p[1] - car.p[1] > 1.98);
  }
  assert(car.p[0] > 25, 'the exit is open even if the incoming tangent points at the car');
});

test('the next car in a line of parked cars does not cancel a pass in progress', () => {
  const { sim, edges } = setup([
    road(
      'local',
      [
        [-240, 0],
        [240, 0]
      ],
      { highway: 'residential' }
    )
  ]);
  const row = [
    [-6, 2.14],
    [1.92, 2.17],
    [12.92, 1.96]
  ].map(p => ({ p, u: [-1, 0], curb: true }));
  const car = sim.enter(edges.find(east), 240);
  car.shift = -1.53;
  car.p = [0, 0.021];
  const west = sim.enter(
    edges.find(e => !east(e)),
    227.8
  );
  west.shift = 0.7;
  west.p = [12.2, -2.251];
  for (let i = 0; i < 480; i++) {
    tick(sim, i / 20, 0.05, { obstacles: row });
    for (const a of [car, west]) {
      for (const b of row) if (Math.abs(a.p[0] - b.p[0]) < 4.4) assert(b.p[1] - a.p[1] > 1.98);
    }
    if (Math.abs(car.p[0] - west.p[0]) < 4.4) assert(car.p[1] - west.p[1] > 1.98);
  }
  assert(car.p[0] > 28 && west.p[0] < -18, 'both drivers have room to clear the row');
});

test('drivers at staggered bays take turns and keep their rear corners clear until both pass', () => {
  const { sim, edges } = setup([main]);
  const row = [
    { p: [5.42, 2.94], u: [-Math.cos(0.02), Math.sin(0.02)], curb: true },
    { p: [-5.58, -3.03], u: [Math.cos(0.07), -Math.sin(0.07)], curb: true }
  ];
  const a = sim.enter(edges.find(east), 235.58);
  const b = sim.enter(
    edges.find(e => !east(e)),
    235.58
  );
  for (let i = 0; i < 360; i++) {
    tick(sim, i / 20, 0.05, { obstacles: row });
    for (const v of [a, b]) {
      for (const o of row) if (Math.abs(v.p[0] - o.p[0]) < 4.46) assert(Math.abs(v.p[1] - o.p[1]) >= 1.98);
    }
    if (Math.abs(a.p[0] - b.p[0]) < 4.46) assert(a.p[1] - b.p[1] >= 1.98);
  }
  assert(a.p[0] > 35 && b.p[0] < -35, 'both vehicles passed through the gap');
});

test('walkers turn back at the kerb of a dead-end pavement but can use an onward crossing', () => {
  const path = road(
    'pavement',
    [
      [-40, 0],
      [-2, 0],
      [0, 0]
    ],
    { highway: 'footway', footway: 'sidewalk' }
  );
  const side = road('side', [
    [0, -40],
    [0, 40]
  ]);
  const cross = road(
    'walk',
    [
      [0, 0],
      [40, 0]
    ],
    { highway: 'footway', footway: 'crossing' }
  );
  function walk(fs, through) {
    const { sim, edges } = setup(fs);
    const walker = sim.enter(
      edges.find(e => e.walk && east(e) && e.from.p[0] === -40),
      27
    );
    let closest = -40;
    for (let i = 0; i < 360; i++) {
      tick(sim, i / 20, 0.05);
      closest = Math.max(closest, walker.p[0]);
    }
    if (through === 'bridge') assert(closest > -1);
    else if (through) assert(closest > 4.5);
    else {
      assert(closest <= -4.4 && closest > -6, 'no lingering inside the carriageway');
      assert(walker.p[0] < closest - 5);
    }
  }
  walk([side, path], false);
  walk([side, path, cross], true);
  walk([{ ...side, tags: { ...side.tags, bridge: 'yes', layer: '1' } }, path], 'bridge');
});

test('a parked car beyond a junction does not bar someone turning off before it', () => {
  const { sim, edges } = setup([
    main,
    road(
      'turn',
      [
        [0, 0],
        [0, -140]
      ],
      { highway: 'residential' }
    )
  ]);
  const car = sim.enter(
    edges.find(e => e.from.p[0] < 0 && east(e)),
    210,
    { speed: 6 }
  );
  car.next = [edges.find(e => e.u[1] < -0.9)];
  const parked = { p: [6.6, 2.2], u: [-1, 0], curb: true };
  let biggest = 0;
  for (let i = 0; i < 260; i++) {
    const p = car.p;
    tick(sim, i / 20, 0.05, { obstacles: [parked] });
    biggest = Math.max(biggest, dist(p, car.p));
  }
  assert(car.p[1] < -30, 'space on the selected exit is available');
  assert(biggest < 0.7);
});

test('drivers follow a continuous path when roads of different widths join', () => {
  const { sim, edges } = setup([
    road(
      'thin',
      [
        [-45, 0],
        [0, 0]
      ],
      { width: '5.7' }
    ),
    road(
      'wide',
      [
        [0, 0],
        [45, 0]
      ],
      { width: '10.5' }
    )
  ]);
  const car = sim.enter(
    edges.find(e => e.way === 'thin' && east(e)),
    39
  );
  let jump = 0;
  for (let i = 0; i < 80; i++) {
    const y = car.p[1];
    tick(sim, i / 20, 0.05);
    jump = Math.max(jump, Math.abs(car.p[1] - y));
  }
  assert(car.p[0] > 6 && car.p[1] > 2.4);
  assert(jump < 0.12, 'no instantaneous lateral shift onto a neighbouring car');
});

test('a following driver holds at the skew stop line until the leader finishes turning back', () => {
  const { sim, edges } = setup([
    main,
    road('fork', [
      [0, 0],
      [-110, -62]
    ])
  ]);
  const eastbound = edges.find(e => east(e) && e.from.p[0] < 0);
  assert(eastbound.clearance > 13);
  const turning = sim.enter(eastbound, eastbound.len - 20, { speed: 6 });
  turning.next = [edges.find(e => e.way === 'fork' && e.from === eastbound.to)];
  const follower = sim.enter(eastbound, eastbound.len - 32, { speed: 6 });
  follower.next = [edges.find(e => e.from === eastbound.to && east(e))];
  for (let i = 0; i < 340; i++) {
    tick(sim, i / 20, 0.05);
    if (turning.grant && turning.metres < 25) assert(follower.p[0] <= -eastbound.clearance + 0.12);
  }
  assert(turning.p[1] < -14 && follower.p[0] > 20);
});

test('a long parked van with its rear quarter in the lane has a physical footprint', () => {
  const { sim, edges } = setup([main]);
  const eastbound = edges.find(east);
  const driver = sim.enter(eastbound, eastbound.len / 2 - 7, { speed: 9 });
  const van = { p: [0, 2], u: [1, 0], length: 6.8, width: 2.26, curb: true };
  tick(sim, 0, 0.3, { obstacles: [van] });
  assert(driver.p[0] <= -(3.4 + 2.27), 'a short braking distance cannot put the nose inside the van');
});

test('a driver can back over the preceding lane seam to make room for a close pass', () => {
  const { sim, edges } = setup([
    road(
      'seam',
      [
        [-90, 0],
        [0, 0],
        [90, 0]
      ],
      { highway: 'residential' }
    )
  ]);
  const entry = edges.find(e => east(e) && e.from.p[0] < 0);
  const exit = edges.find(e => east(e) && e.from.p[0] === 0);
  const car = sim.enter(exit, 0.61);
  car.prev = [entry];
  car.trips = 1;
  const parked = { p: [5.42, 2.18], u: [-1, 0], curb: true };
  const behind = { p: [-15.4, 1.55], u: [1, 0] };
  let reversed = false;
  for (let i = 0; i < 500; i++) {
    const p = car.p;
    tick(sim, i / 20, 0.05, { obstacles: [parked, behind] });
    if (car.p[0] < -4) reversed = true;
    assert(car.p[0] > behind.p[0] + 4.5);
    if (Math.abs(parked.p[0] - car.p[0]) < 4.5) assert(parked.p[1] - car.p[1] >= 1.98);
    assert(dist(p, car.p) < 0.8);
  }
  assert(reversed && car.p[0] > 26);
  assert.equal(car.trips, 1);
  assert.equal(car.edge, exit);
});

test('priority at staggered bays is decided by the lead vehicles, even with older cars behind', () => {
  const { sim, edges } = setup([main]);
  const row = [
    { p: [5.42, 2.94], u: [-Math.cos(0.02), Math.sin(0.02)], curb: true },
    { p: [-5.58, -3.03], u: [Math.cos(0.07), -Math.sin(0.07)], curb: true }
  ];
  const left = edges.find(east),
    right = edges.find(e => !east(e));
  const a = sim.enter(left, 229.61),
    b = sim.enter(right, 229.61);
  const first = sim.enter(left, 235.58),
    second = sim.enter(right, 235.58);
  tick(sim, 0, 32, { obstacles: row });
  assert(first.p[0] > a.p[0] && second.p[0] < b.p[0]);
  assert(a.p[0] > 24 && b.p[0] < -24);
});

test('a walker turning back at a blind bend retraces the clear side of the corner', () => {
  const { sim, edges } = setup([
    road(
      'bend',
      [
        [-30, 0],
        [0, 0],
        [0, 30]
      ],
      { highway: 'footway' }
    )
  ]);
  const incoming = edges.find(east);
  const person = sim.enter(incoming, incoming.len - 3, { speed: 1.1 });
  let closest = -Infinity;
  for (let i = 0; i < 170; i++) {
    tick(sim, i / 20, 0.05, { walkable: p => p[0] < -0.31 });
    closest = Math.max(closest, person.p[0]);
  }
  assert(closest < -0.31 && closest > -0.44);
  assert(person.p[0] < -2 && person.u[0] < -0.9);
});

test('a driver at a shallow merge lets the car across their nose go first', () => {
  const { sim, edges } = setup([
    main,
    road(
      'fork',
      [
        [-90, -13],
        [0, 0]
      ],
      { highway: 'residential' }
    )
  ]);
  const entry = edges.find(e => e.way === 'main' && east(e) && e.from.p[0] < 0);
  const exit = edges.find(e => e.way === 'main' && east(e) && e.from === entry.to);
  const next = edges.find(e => e.way === 'fork' && e.to === entry.to);
  const rear = sim.enter(entry, entry.len - 17.86);
  rear.next = [exit];
  tick(sim, 0, 0.05);
  assert(rear.grant);
  const front = sim.enter(next, next.len - 12.85);
  front.next = [exit];
  front.shift = 0.73;
  front.p = add(front.p, next.n, front.shift);
  for (let i = 1; i < 300; i++) {
    tick(sim, i / 20, 0.05);
    assert(dist(front.p, rear.p) > 4.6);
    assert(front.p[0] > rear.p[0]);
  }
  assert(front.p[0] > 20 && rear.p[0] > 10, 'the rear car must release the merge for the driver blocking its way');
});

test('two queues caught between parked cars make room from the back without losing a driver', () => {
  const { sim, edges } = setup([
    road(
      'local',
      [
        [-240, 0],
        [240, 0]
      ],
      { highway: 'residential' }
    )
  ]);
  const a = edges.find(east),
    b = edges.find(e => !east(e));
  const row = [
    { p: [-5.1, 2.13], u: [-Math.cos(0.05), Math.sin(0.05)], curb: true },
    { p: [11.6, -2.2], u: [1, 0], curb: true }
  ];
  const place = (edge, at, shift) => {
    const c = sim.enter(edge, at);
    c.shift = shift;
    c.p = add(c.p, edge.n, shift);
    return c;
  };
  const left = place(a, 240, -1.92);
  const right = place(b, 235.28, 0.69);
  for (const d of [6.5, 13]) {
    place(a, 240 - d, -1.88);
    place(b, 235.28 - d, -1.58);
  }
  const tail = sim.travellers.at(-1);
  let gaveSpace = false;
  for (let i = 0; i < 1200; i++) {
    const prior = sim.travellers.map(c => c.p);
    tick(sim, i / 20, 0.05, { obstacles: row });
    if (tail.p[0] > 21) gaveSpace = true;
    for (const [j, c] of sim.travellers.entries()) {
      assert(dist(c.p, prior[j]) < 0.8);
      for (const v of [...row, ...sim.travellers]) {
        if (c === v) continue;
        assert(!overlaps(footprint(c), footprint(v)));
      }
    }
  }
  assert.equal(sim.travellers.length, 6);
  assert(gaveSpace && left.p[0] > 24 && right.p[0] < -24);
});

test('a car can back down a street but cannot reverse into a junction across a sector seam', () => {
  const { sim, edges } = setup([
    road(
      'seam',
      [
        [-90, 0],
        [-2.5, 0],
        [0, 0],
        [90, 0]
      ],
      { highway: 'residential' }
    ),
    road('cross', [
      [-2.5, -90],
      [-2.5, 90]
    ])
  ]);
  const entry = edges.find(e => east(e) && e.to.p[0] === -2.5);
  const seam = edges.find(e => east(e) && e.from.p[0] === -2.5);
  const exit = edges.find(e => east(e) && e.from.p[0] === 0);
  assert(entry.to.junction && !exit.from.junction);
  const car = sim.enter(exit, 0.61);
  car.prev = [seam, entry];
  car.trips = 2;
  const parked = { p: [5.42, 2.18], u: [-1, 0], curb: true };
  for (let i = 0; i < 160; i++) {
    tick(sim, i / 20, 0.05, { obstacles: [parked] });
    assert(car.p[0] >= 0.6, 'leave the junction clear for crossing traffic');
    assert(!overlaps(footprint(car), footprint(parked)));
  }
  tick(sim, 8, 4);
  assert(car.p[0] > 10, 'move on when the lane reopens');
});
