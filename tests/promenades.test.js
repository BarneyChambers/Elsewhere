import test from 'node:test';
import assert from 'node:assert/strict';
import { World, extract, roadGraph, route } from '../src/index.js';
import { site } from '../src/network.js';
import { centerBox, dist, key } from '../src/math.js';

function reachable(fs, p) {
  const graph = roadGraph(fs, { mode: 'walk' });
  const start = graph.nodes.find(n => dist(n.p, p) < 0.01);
  assert.ok(start);
  const ways = new Set(),
    seen = new Set([start.id]),
    stack = [start.id];
  while (stack.length)
    for (const [next, , way] of graph.nodes[stack.pop()].next) {
      ways.add(way);
      if (!seen.has(next)) {
        seen.add(next);
        stack.push(next);
      }
    }
  return ways;
}

test('only reachable public promenade fragments remain around the wooded coves', () => {
  const seed = 'Survey-6b2d9feb';
  const w = new World(seed),
    town = site(w, 0, -402, 76);
  const frame = centerBox(town.p, 4400);
  const overview = w.query(frame, 11, { roadsOnly: true });
  const fs = w.query(frame, 15, { roadsOnly: true });
  const prefix = town.id + '/waterfront/promenade';
  const valid = fs.filter(f => f.id.startsWith(prefix));
  assert.equal(valid.length, 6);
  const ways = reachable(fs, town.p);
  for (const f of valid) {
    assert.ok(ways.has(f.id), f.id);
    assert.deepEqual(overview.find(g => g.id === f.id)?.p, f.p);
  }
  for (const [i, p] of [
    [0, [-21449282.4, 4038953.36]],
    [3, [-21442954.6, 4040944.07]]
  ]) {
    const crop = centerBox(p, 40);
    assert.ok(!new World(seed).query(crop, 15).some(f => f.id === prefix + i));
    assert.ok(!extract(w, crop).features.some(f => f.id === prefix + i));
  }
  const ferry = w.query(centerBox(town.p, 700), 16).find(f => f.tags.amenity === 'ferry_terminal');
  assert.ok(route(w, town.p, ferry.p[0], { mode: 'walk', buffer: 950, maxSnap: 5 }));
});

test('a pier keeps a usable walk when its nearest frontage is disconnected', () => {
  const w = new World('coast-check-35'),
    town = site(w, 0, -343, 395);
  const fs = w.query(centerBox(town.p, 5200), 15, { roadsOnly: true });
  const ways = reachable(fs, town.p);
  const id = town.id + '/waterfront/landing1',
    landing = fs.find(f => f.id === id);
  assert.ok(ways.has(id));
  const pier = fs.find(f => f.id === town.id + '/waterfront/pier1');
  assert.equal(key(landing.p.at(-1)), key(pier.p[0]));
  assert.ok(ways.has(pier.id));
  const crop = centerBox(landing.p[0], 1);
  assert.deepEqual(new World(w.seed).query(crop, 18).find(f => f.id === id)?.p, landing.p);
});
