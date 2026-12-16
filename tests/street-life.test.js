import assert from 'node:assert/strict';
import test from 'node:test';
import { centerBox, dist, line, point, add, normal, overlaps } from '../src/math.js';
import { aspect } from '../src/traffic-rules.js';
import { streetPatch, StreetNetwork } from '../src/traffic-network.js';
import { StreetLife } from '../src/street-life.js';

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
const east = e => e.u[0] > 0.99;
const tick = (sim, time, span, ctx = {}) => {
  for (let i = 0; i < Math.round(span * 20); i++)
    sim.step(0.05, { time: time + (i + 1) / 20, minute: 480, mode: 'explore', auto: false, ...ctx });
};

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
  const body = c =>
    [
      [1, 1],
      [1, -1],
      [-1, -1],
      [-1, 1]
    ].map(([x, y]) => add(add(c.p, c.u, x * 2.35), normal(c.u), y * 1.06));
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
  const body = c =>
    [
      [1, 1],
      [1, -1],
      [-1, -1],
      [-1, 1]
    ].map(([x, y]) => add(add(c.p, c.u, x * 2.23), normal(c.u), y * 0.97));
  for (let i = 0; i < 130; i++) {
    tick(sim, i / 20, 0.05, { obstacles: [parked] });
    assert(!overlaps(body(car), body(parked)));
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
