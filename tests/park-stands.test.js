import assert from 'node:assert/strict';
import test from 'node:test';
import { bounds, dist, line, pad, rectangle, segDist2 } from '../src/math.js';
import { corridorIndex, develop } from '../src/blocks.js';
import { roadGraph, pathfind } from '../src/path.js';
import { categoryOf } from '../src/search.js';

const c = [0, 0], u = [1, 0], ps = rectangle(c, u, 118, 90);
function park(tags = {}, detail = 19, barriers = []) {
  const roads = ps.map((a, i) => line('road' + i, [a, ps[(i + 1) % ps.length]], {
    highway: 'residential', name: 'Thames Drive', ...tags
  }));
  const block = { id:'green', c, ps, kind:'park', A:118*90, axis:u, roads, s:621 };
  const corridors = corridorIndex(roads.concat(barriers), pad(bounds(ps), 20));
  const fs = develop(block, { k:1 }, corridors, detail);
  const rack = fs.find(f => f.bikeStand);
  return { fs: roads.concat(fs), rack };
}

test('the cycle approach terminates at a public stand beside a dry park path', () => {
  const { fs, rack } = park();
  assert.equal(rack.tags.bicycle_parking, 'stands');
  assert.equal(rack.tags.capacity, '4');
  const entry = fs.find(f => f.id === rack.id + '/entry');
  const exit = fs.find(f => f.id === rack.id + '/exit');
  const road = fs.find(f => f.id === rack.bikeStand.street);
  assert.deepEqual(entry.p.at(-1), rack.p[0]);
  assert.deepEqual(exit.p[0], rack.p[0]);
  const opts = { maxSnap:0.02 };
  const byBike = pathfind(roadGraph(fs, { mode:'cycle' }), road.p[0], rack.p[0], opts);
  assert.deepEqual(byBike.ways, [road.id, entry.id]);
  assert.equal(pathfind(roadGraph(fs), road.p[0], rack.p[0], opts), null);
  const walk = pathfind(roadGraph(fs, { mode:'walk' }), rack.p[0], c, opts);
  assert.equal(walk.ways[0], exit.id);
  assert.equal(walk.ways.length, 2);
  assert.ok(walk.metres < 60);
  assert.equal(categoryOf('bike rack'), 'bicycle_parking');
  assert.equal(categoryOf('bike shop'), 'bicycle');
});

test('the park keeps the same approach at road zoom and leaves room for riders', () => {
  const { fs, rack } = park();
  const plain = park({}, 13).fs;
  for (const way of fs.filter(f => f.id.startsWith(rack.id))) assert.deepEqual(plain.find(f => f.id === way.id), way);
  for (const f of fs) {
    if (f.tags.natural === 'tree' || f.tags.amenity === 'bench')
      assert.ok(dist(f.p[0],rack.bikeStand.centre) > 1.55);
    if (f.kind === 'line' && f.tags.highway)
      assert.ok(segDist2(rack.bikeStand.centre,...f.p) > 1.7**2);
  }
});

test('fences, restricted approaches and rail corridors do not become bike access', () => {
  for (const tags of [{ access:'private' }, { bicycle:'no' }, { vehicle:'no' }, { highway:'motorway' }, { tunnel:'yes' }])
    assert.equal(park(tags).rack, undefined);
  const barriers = [line('rail', [[-60,0],[60,0]], { railway:'rail' })];
  assert.equal(park({},19,barriers).rack, undefined);
});
