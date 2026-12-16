import { test } from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/world.js';
import { gradedSections, surveyedRoad } from '../src/pass-grade.js';
import { centerBox, nearest, dist, length } from '../src/math.js';
import { StreetNetwork, streetPatch } from '../src/traffic-network.js';
import { levelAt } from '../src/topology.js';
import { roadGraph, pathfind } from '../src/path.js';
import { structureAt } from '../src/grade.js';

const seed = 'Survey-76b9edeb';
const passes = [
  ['N-297', 'p0/-8/3~p1/-32/13', [-498787, 198615], [-499081, 198636], 0.095],
  ['N-12', 'p0/-6/3~p0/-8/3', [-417494, 176715], [-417708, 176505], 0.08]
];

function roads(w, id, p, r = 540, z = 17) {
  return w.query(centerBox(p, r), z, { roadsOnly: true }).filter(f => f.id === id || f.id.startsWith(id + ':'));
}

function pavement(w, fs, p) {
  let best = Infinity,
    feature,
    q;
  for (const f of fs)
    for (let i = 1; i < f.p.length; i++) {
      const a = nearest(p, f.p[i - 1], f.p[i]);
      if (dist(a, p) < best) {
        best = dist(a, p);
        q = a;
        feature = f;
      }
    }
  assert.ok(best < 2, 'the original alignment still passes within two metres');
  return structureAt(feature.structure, q, w.groundAt(...q));
}

test('Castilete follows the town streets before descending the hillside', () => {
  const w = new World('Salt-1X5H1H9');
  const box = centerBox([3227799, -8911176], 140);
  const id = 'p2/772/-2132~p2/773/-2132';
  const link = w.query(box, 10, { roadsOnly: true }).find(f => f.id === id);
  const street = w.query(box, 19);
  const approach = street.find(f => f.id === id + '/limit/0');
  // The first bend is well beyond the town. Both local crossings and the
  // speed-limit boundary lie inside that one straight.
  assert.ok(dist(link.p[0], link.p[1]) > 650 && length(approach.p) > 340);
  const survey = surveyedRoad(w, link).structure;
  const { path, heights } = survey;
  for (const { p, structure, ground } of w.elevationProfile(approach).samples) {
    assert.ok(Math.abs(structure - ground) < 0.35, `street at ${p} differs by ${structure - ground} m`);
    assert.ok(Math.abs(structure - structureAt(survey, p)) < 1e-6);
  }
  for (let i = 1; i < path.length; i++)
    assert.ok(Math.abs(heights[i] - heights[i - 1]) <= 0.125 * dist(path[i - 1], path[i]) + 1e-6);
  // Vertical survey stations must not restart the lamp sequence at each slope change.
  const lamps = street.filter(f => f.id.startsWith(id + '/lamp/'));
  assert.ok(lamps.length >= 5 && lamps.every(f => f.id.startsWith(id + '/lamp/1/')));
});

test('the two signed mountain routes climb at a drivable grade on the original 300 m alignments', () => {
  const w = new World(seed);
  for (const [ref, id, a, b, limit] of passes) {
    const fs = roads(w, id, a);
    const graph = roadGraph(fs);
    assert.ok(fs.length && fs.every(f => f.tags.ref === ref));
    for (const [from, to] of [
      [a, b],
      [b, a]
    ]) {
      const path = pathfind(graph, from, to, { maxSnap: 2 });
      assert.ok(path && path.metres > 299 && path.metres < 303, ref);
      const rise = Math.abs(pavement(w, fs, from) - pavement(w, fs, to));
      assert.ok(rise <= path.metres * limit, `${ref} rises ${rise} m over ${path.metres} m`);
    }
    assert.ok(
      fs.some(f => f.tags.bridge || f.tags.tunnel),
      'large differences require a structure'
    );
    for (const f of fs) {
      const profile = w.roadProfile(f);
      if (!profile) continue;
      assert.ok(profile.points.every(q => Math.abs(q.grade) <= limit + 1e-6));
      assert.ok(
        profile.points.every(
          q => Number.isFinite(q.ground) && Math.abs(q.elevation - structureAt(f.structure, q.p)) < 1e-6
        )
      );
    }
  }
});

test('the entire passes meet their exits and maintain one alignment through every structure', () => {
  for (const [world, ref, id, p, limit] of [
    ...passes.map(([name, key, a, , cap]) => [seed, name, key, a, cap]),
    ['Survey-b44b0f74', 'SS17', 'p0/25/140~p0/26/138', [1384941, 7419883], 0.08]
  ]) {
    const w = new World(world);
    const [original] = roads(w, id, p, 520, 9);
    assert.equal(original.tags.ref, ref);
    const road = surveyedRoad(w, original);
    assert.ok(road.pass);
    const { path, heights } = road.structure;
    for (const i of [0, path.length - 1]) {
      assert.ok(Math.abs(w.groundAt(...path[i]) - heights[i]) < 0.05);
      assert.equal(w.terrainAt(...path[i]).ocean, false);
    }
    const rows = gradedSections(w, original, [original], original.box);
    const graph = roadGraph(rows);
    let total = 0;
    for (let i = 1; i < path.length; i++) {
      const dz = heights[i] - heights[i - 1],
        span = dist(path[i], path[i - 1]);
      assert.ok(Math.abs(dz) <= span * limit + 0.00001, ref + ' ' + i);
      total += Math.hypot(dz, span);
    }
    for (const [start, end] of [
      [path[0], path.at(-1)],
      [path.at(-1), path[0]]
    ]) {
      const trip = pathfind(graph, start, end, { maxSnap: 0.05 });
      assert.ok(Math.abs(trip.metres - total) < 0.1);
    }
    for (const [i, f] of rows.entries()) {
      if (i) {
        assert.deepEqual(rows[i - 1].p.at(-1), f.p[0]);
        assert.equal(rows[i - 1].structure.heights.at(-1), f.structure.heights[0]);
      }
      if (f.tags.tunnel || f.tags.bridge) {
        assert.ok(f.pass.entrance && f.pass.exit);
        assert.ok(length(f.p) > 24, ref + ' has a ' + length(f.p).toFixed(1) + ' m structure');
      }
    }
  }
});

test('a cropped approach carries the same portals, profile and road identity across zooms', () => {
  const w = new World(seed, { cacheScale: 0.08 });
  const [, id, a] = passes[0];
  const fragments = roads(w, id, a, 730, 13);
  const bridge = fragments.find(f => f.tags.bridge && f.pass?.entrance);
  assert.ok(bridge);
  const p = bridge.p[0];
  const before = fragments.find(f => !f.tags.bridge && dist(f.p.at(-1), p) < 0.001);
  assert.ok(before);
  const h = structureAt(bridge.structure, p);
  assert.equal(h, structureAt(before.structure, p));
  w.clear();
  for (const z of [19, 16, 12]) {
    const narrow = roads(w, id, p, 4, z);
    const match = narrow.find(f => f.id === bridge.id);
    assert.deepEqual(match, bridge);
    const incoming = narrow.find(f => f.id === before.id);
    assert.equal(structureAt(incoming.structure, p), h);
  }
  const [coarse] = roads(w, id, p, 4, 9);
  const design = surveyedRoad(w, coarse);
  assert.ok(Math.abs(structureAt(design.structure, p) - h) < 0.001);
  assert.ok(w.roadProfile(coarse).points.every(q => Math.abs(q.grade) <= 0.095001));
  assert.equal(w.elevationProfile(bridge).samples[0].structure, h);
  const flat = new World('Halcyon');
  const [low] = roads(flat, 'p0/0/0~p0/0/1', [0, -165], 11500, 9);
  assert.ok(low);
  assert.equal(surveyedRoad(flat, low), low);
  assert.ok(roads(flat, low.id, low.p[2], 350).every(f => !f.pass));
});

test('stacked mountain tunnels never create a turn between decks, even at a clipped vertex', () => {
  const w = new World(seed);
  const p = [-496037.2095421805, 198616.2940324789];
  const box = centerBox(p, 75);
  const ways = w.query(box, 19, { roadsOnly: true }).filter(f => f.tags.highway && f.tags.tunnel);
  assert.equal(ways.length, 2);
  const [a, b] = ways;
  assert.ok(Math.abs(structureAt(a.structure, p) - structureAt(b.structure, p)) > 840);
  const graph = roadGraph(ways);
  assert.ok(
    graph.nodes.every(n => n.next.length <= 2),
    'no four-way junction inside the mountain'
  );
  assert.notEqual(levelAt(a, p), levelAt(b, p));
  for (const f of ways) {
    const other = f === a ? b : a;
    assert.ok(pathfind(graph, f.p[0], f.p.at(-1), { maxSnap: 0.01 }));
    assert.ok(!pathfind(graph, f.p[0], other.p.at(-1), { maxSnap: 0.01 }));
  }
  // Owning tiles on either side of the crossing both end a lane there.
  // Each bore must continue onto its own other half in either load order.
  for (const order of [
    [0, 1],
    [1, 0]
  ]) {
    const net = new StreetNetwork();
    for (const i of order) {
      const range = i ? [p[0], box[1], box[2], box[3]] : [box[0], box[1], p[0], box[3]];
      net.attach('side' + i, streetPatch(ways, range));
    }
    const crossing = [...net.nodes.values()].filter(n => dist(n.p, p) < 0.01);
    assert.equal(crossing.length, 2);
    for (const n of crossing) {
      assert.equal(n.next.length, 2);
      assert.equal(n.junction, false);
      assert.equal(new Set(n.next.map(e => e.way)).size, 1);
    }
  }
});

test('an actual portal connects to daylight while artificial survey boundaries stay on the deck', () => {
  const w = new World(seed);
  const fs = roads(w, passes[0][1], [-499075.15, 198635.41]);
  const tunnel = fs.find(f => f.tags.tunnel && f.pass.exit);
  const mouth = tunnel.p.at(-1);
  assert.equal(levelAt(tunnel, mouth), 0);
  const corner = tunnel.p[0];
  const near = roads(w, passes[0][1], corner);
  const other = near.find(f => f.id !== tunnel.id && dist(f.p.at(-1), corner) < 0.001);
  assert.ok(other.tags.tunnel);
  assert.notEqual(levelAt(other, corner), 0);
  assert.equal(levelAt(other, corner), levelAt(tunnel, corner));
  const graph = roadGraph([...new Map([...fs, ...near].map(f => [f.id, f])).values()]);
  assert.ok(pathfind(graph, other.p[0], mouth, { maxSnap: 0.01 }));
});
