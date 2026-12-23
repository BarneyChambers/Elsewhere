import assert from 'node:assert/strict';
import test from 'node:test';
import { World, roadGraph, pathfind, extract, toOSM, streetPatch } from '../src/index.js';
import { add, area, centerBox, cross, dir, dist, dist2, hits, intersection, length, line, overlaps, segDist2, sub } from '../src/math.js';
import { townCircles } from '../src/town-circles.js';
import { circleLayout, circleStation } from '../src/circle-layout.js';

import { StreetLife } from '../src/street-life.js';
import { StreetNetwork, streetTiles } from '../src/traffic-network.js';

const seed = 'Salt-1XQQGTC', focus = [3725677.58, -4977954.45];
const box = centerBox(focus, 145), world = new World(seed);
const fs = world.query(box, 19);
const ring = fs.find(f => f.circle);
const exact = { maxSnap: 0.01 };

function simple(p) {
  for (let i = 0; i < p.length; i++) for (let j = i + 2; j < p.length; j++) {
    if (!i && j === p.length - 1) continue;
    assert.equal(intersection(p[i], p[(i + 1) % p.length], p[j], p[(j + 1) % p.length]), null);
  }
}

test('高湾 combines six incoming streets into a navigable five-arm loop', () => {
  const { centre, track, radius, arms, p } = ring.circle;
  assert.equal(arms.length, 5);
  assert.ok(dist(centre, focus) < 2);
  assert.ok(area(ring.p) < 0);
  assert.ok(length(ring.p) > Math.PI * track * 1.99);
  assert.equal(ring.tags.junction, 'roundabout');
  assert.equal(ring.tags.oneway, 'yes');
  assert.deepEqual(ring.p[0], ring.p.at(-1));
  simple(p);
  for (const [i, corner] of ring.circle.corners.entries()) {
    const a = arms[i], b = arms[(i + 1) % arms.length];
    assert.ok(dist(corner.p[0], circleStation(a, corner.start, a.w)) < 1e-6);
    assert.ok(dist(corner.p.at(-1), circleStation(b, corner.end, -b.w)) < 1e-6);
  }
  const streets = fs.filter(f => f.kind === 'line' && arms.some(a =>
    [f.p[0], f.p.at(-1)].some(q => dist2(a.join, q) < 1e-8)));
  const graph = roadGraph(streets);
  const live = streetPatch(fs, box).lanes.filter(l => l.way === ring.id);
  assert.equal(live.length, ring.p.length - 1);
  assert.ok(live.every(l => l.one === 1 && !l.walk && !l.fwdBays && !l.revBays));
  for (const a of arms) {
    assert.ok(ring.p.some(p => dist(p, a.join) < 1e-6));
    const node = graph.nodes.find(n => dist(a.join, n.p) < 0.001);
    assert.equal(node.next.length, 2);
    for (const b of arms) {
      if (a === b) continue;
      const trip = pathfind(graph, circleStation(a, radius + 3), circleStation(b, radius + 3), exact);
      assert.ok(trip?.ways.includes(ring.id));
      for (let i = 1; i < trip.p.length; i++) {
        const p = trip.p[i - 1], q = trip.p[i];
        assert.ok(segDist2(centre, p, q) > (track - 0.04) ** 2);
        if (Math.max(dist(p, centre), dist(q, centre)) < track + 0.01)
          assert.ok(cross(sub(p, centre), sub(q, centre)) < 0);
      }
    }
  }
});

test('one opening serves the parallel street and the former link is a connected T on its far side', () => {
  const { shared, arms, centre } = ring.circle;
  const graph = roadGraph(fs);
  const through = fs.find(f => f.id === shared.street);
  const connected = arms.filter(a => {
    const end = circleStation(a, 45);
    return through.p.some((p, i) => i && intersection(through.p[i-1], p, a.join, end));
  });
  assert.deepEqual(connected.map(a => a.host), [shared.via]);
  const cut = graph.nodes.find(n => dist(shared.to, n.p) < 0.001);
  assert.equal(cut.next.length, 3);
  for (const arm of arms) for (const reverse of [false, true]) {
    const start = shared.to, end = circleStation(arm, 14);
    const trip = reverse ? pathfind(graph, end, start, exact) : pathfind(graph, start, end, exact);
    assert.ok(trip.ways.includes(shared.street));
    assert.ok(trip.ways.includes(shared.via));
    assert.ok(trip.p.every(p => dist(p, centre) > ring.circle.apron));
  }
  const gap = add(centre, sub(shared.to, centre), 0.62);
  for (const f of fs) if (f.kind === 'line' && /^(secondary|tertiary|residential)$/.test(f.tags.highway))
    for (let j = 1; j < f.p.length; j++) assert.ok(segDist2(gap, f.p[j-1], f.p[j]) > 4 ** 2, f.id);
  const tiny = new World(seed).query(centerBox(shared.to, 6), 19);
  assert.equal(roadGraph(tiny).nodes.find(n => dist(shared.to, n.p) < 0.001).next.length, 3);
});

test('walks, crossings and road exports agree on the new island', () => {
  const { centre, radius, p } = ring.circle;
  const paths = fs.filter(f => f.rotary?.kind === 'walk');
  assert.equal(paths.length, 10);
  const crossings = paths.filter(f => f.tags.footway === 'crossing');
  for (const mode of ['walk', 'wheelchair', 'cycle']) {
    const graph = roadGraph(paths, { mode });
    for (const f of crossings.slice(1)) {
      const trip = pathfind(graph, crossings[0].p[0], f.p.at(-1), exact);
      assert.ok(trip?.p.every(q => dist(q, centre) > radius - 0.1));
    }
  }
  for (const f of fs) {
    if (f.tags.building && f.kind === 'area') assert.ok(!overlaps(p, f.p), f.id);
    if (f.tags.highway && f.kind === 'line' && f !== ring)
      for (let i = 1; i < f.p.length; i++) assert.ok(segDist2(centre, f.p[i-1], f.p[i]) > 10 ** 2, f.id);
  }
  const osm = toOSM(extract(world, box));
  assert.match(osm, /k="junction" v="roundabout"/);
  assert.match(osm, /k="highway" v="give_way"/);
});

test('tile edges and a regional route do not restore the original crossroads', () => {
  for (const q of [focus, ...ring.circle.arms.map(a => circleStation(a, 33))]) {
    const crop = centerBox(q, 11);
    const other = new World(seed).query(crop, 19);
    const relevant = f => f.kind === 'line' && f.tags.highway && hits(f.box, crop);
    const paths = input => input.filter(relevant).map(f => [f.id, f.p]).sort(([a], [b]) => a.localeCompare(b));
    assert.deepEqual(paths(other), paths(fs));
  }
  const roads = world.query(box, 13, { roadsOnly: true });
  assert.deepEqual(roads.find(f => f.id === ring.id)?.p, ring.p);
  assert.ok(roads.every(f => f.tags.highway));
});

test('tangent returns handle a skew mouth and reject overlapping approaches', () => {
  const c = [127, -70];
  const layout = angles => circleLayout(c, angles.map((x, i) => ({
    u: dir(x), p: c, width: 7.1, host: 'way/' + i, limit: 23
  })), 13.5);
  for (const angles of [[0, 1.2, 3, 5], [0, 0.73, 2, 3.4, 5.4], [0, 0.63, 2, 2.68, 4, 5]]) {
    const { arms, p, corners, radius } = layout(angles);
    simple(p);
    for (const [i, turn] of corners.entries()) {
      const a = arms[i], b = arms[(i + 1) % arms.length];
      assert.ok(dist(turn.p[0], circleStation(a, turn.start, a.w)) < 1e-5);
      assert.ok(dist(turn.p.at(-1), circleStation(b, turn.end, -b.w)) < 1e-5);
      assert.ok(turn.p.every(q => dist(c, q) >= radius - 0.13));
    }
  }
  assert.equal(layout([0, 0.12, 2.6, 4]), undefined);
  const town = { id: 'test', t: 0, s: 1 };
  const ways = Array.from({ length: 8 }, (_, i) => {
    const p = i < 6 ? c : add(c, [240, 240]);
    return line('test/' + i, [p, add(p, dir(Math.PI * i / 3), 90)], { highway: 'tertiary', maxspeed: '30' });
  });
  assert.equal(townCircles(town, ways, []).length, 1);
  assert.equal(townCircles(town, ways, [line('rail', [[128, -100], [128, -60]], { railway: 'rail' })]).length, 0);
});

test('five simultaneous drivers yield, make one circuit or less and leave the junction', () => {
  const net = new StreetNetwork();
  for (const { id, patch } of streetTiles(world, focus)) net.attach(id, patch);
  const approaches = [...net.edges.values()].filter(e => !e.circle && e.to.next.some(o => o.way === ring.id));
  assert.equal(approaches.length, 5);
  const sim = new StreetLife(net, 72);
  const cars = approaches.map(e => sim.enter(e, e.len - 12, { speed: 3 }));
  const travel = new Map(), exited = new Set();
  let yielded = false;
  for (let i = 0; i < 1600 && sim.travellers.length; i++) {
    sim.step(0.05, { time: i * 0.05, minute: 480, mode: 'explore', auto: false });
    for (const c of cars) {
      if (c.waiting === 'yield') yielded = true;
      if (c.edge.way === ring.id) {
        if (!travel.has(c)) travel.set(c, c.metres);
        assert.ok(dist(c.p, ring.circle.centre) > ring.circle.apron + 1);
        assert.ok(c.metres - travel.get(c) < length(ring.p) + 0.01);
      } else if (travel.has(c) && !exited.has(c) && dist(c.p, ring.circle.centre) > 17) {
        exited.add(c);
        sim.remove(c);
      }
    }
  }
  assert.ok(yielded);
  assert.equal(exited.size, 5);
});

test('a second city approach can host a smaller ring without a junction-specific override', () => {
  for (const [p, n] of [[[3726344, -4978678], 5], [[3725199, -4976667], 4]]) {
    const roads = world.query(centerBox(p, 65), 19);
    const f = roads.find(f => f.circle);
    assert.equal(f.circle.arms.length, n);
    const graph = roadGraph(roads);
    for (const a of f.circle.arms) {
      const node = graph.nodes.find(v => dist(a.join, v.p) < 0.001);
      assert.equal(node.next.length, 2);
    }
    simple(f.circle.p);
    for (const home of roads.filter(g => g.tags.building && g.kind === 'area'))
      assert.ok(!overlaps(home.p, f.circle.p), home.id);
  }
});
