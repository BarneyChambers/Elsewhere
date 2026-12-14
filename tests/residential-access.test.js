import test from 'node:test';
import assert from 'node:assert/strict';
import { World, roadGraph, extract } from '../src/index.js';
import { corridorIndex, develop } from '../src/blocks.js';
import { bounds, centerBox, dist, inside, lerp, line, pad, polygon, rectangle, segDist2 } from '../src/math.js';
import { segments } from '../src/topology.js';

const seed = 'Survey-8f0e547f';
test('residential front doors meet an actual street without making a public shortcut', () => {
  for (const [world, center, mpp, minimum] of [
    [seed, [-170646, 287437], 0.219096824, 42],
    ['Survey-0622b7ad', [236, 1795], 0.965695644, 737]
  ]) {
    const b = centerBox(center, mpp * 640, mpp * 377.5),
      wider = pad(b, 150),
      fs = new World(world).query(wider, 18),
      byId = new Map(fs.map(f => [f.id, f]));
    const streets = fs.filter(
        f => f.kind === 'line' && f.tags.highway && !f.tags.access && !f.tags.bridge && !f.tags.tunnel
      ),
      index = segments(streets, 45, wider).grid;
    let count = 0;
    for (const door of fs) {
      if (!door.id.endsWith('/door') || !inside(door.p[0], b)) continue;
      const base = door.id.slice(0, -5),
        building = byId.get(base);
      if (!['house', 'apartments', 'semidetached_house', 'detached'].includes(building?.tags.building)) continue;
      const walk = byId.get(base + '/access');
      assert.ok(walk, base);
      assert.equal(walk.tags.access, door.tags.access || 'private');
      assert.deepEqual(walk.p.at(-1), door.p[0]);
      const gate = walk.p[0];
      assert.ok(
        index.test(centerBox(gate, 0.05), s => segDist2(gate, s.a, s.b) < 0.001 ** 2),
        base
      );
      count++;
    }
    assert.ok(count >= minimum, String(count));
  }
});

test('the apartment keeps its original address and shares a wall point with its private approach across crops', () => {
  const id = 'bay/ward/ib~aababbaaa/lot0-4',
    center = [-170512.644, 287432.332],
    w = new World(seed),
    tiny = w.query(centerBox(center, 0.5), 18),
    path = tiny.find(f => f.id === id + '/access'),
    wall = tiny.find(f => f.id === id);
  assert.equal(wall.tags['addr:housenumber'], '175');
  assert.equal(path.tags.highway, 'footway');
  assert.equal(path.tags.access, 'private');
  assert.ok(dist(path.p.at(-1), center) < 0.001);
  for (const r of [0.5, 30]) {
    const fs = extract(new World(seed), centerBox(center, r)).features;
    const door = fs.find(f => f.id === id + '/door').p[0];
    assert.ok(fs.find(f => f.id === id).p.some(q => dist(q, door) < 0.003));
    assert.ok(dist(fs.find(f => f.id === path.id).p.at(-1), door) < 0.003);
    for (const mode of ['walk', 'drive']) assert.ok(!roadGraph(fs, { mode }).edges.some(e => e.way === path.id));
  }
});

test('a clipped street, garden wall, or pond prevents a new frontage walk without deleting the door', () => {
  const ps = rectangle([0, 0], [1, 0], 160, 140),
    town = new World(seed).home,
    roads = ps.map((p, i) => line('road' + i, [p, ps[(i + 1) % 4]], { highway: 'residential' })),
    block = {
      id: 'block',
      s: 1,
      c: [0, 0],
      ps,
      roads,
      box: bounds(ps),
      axis: [1, 0],
      kind: 'residential',
      A: 22400,
      density: 0.12,
      layout: 'grid'
    };
  const build = streets => develop(block, town, corridorIndex(streets, centerBox([0, 0], 200)));
  const without = build([]),
    normal = build(roads);
  const added = normal.find(
    f => f.tags.highway === 'footway' && f.id.endsWith('/access') && !without.some(g => g.id === f.id)
  );
  assert.ok(added);
  const doorId = added.id.slice(0, -7) + '/door',
    midpoint = lerp(...added.p, 0.42),
    ring = rectangle(midpoint, [1, 0], 0.7, 0.7);
  for (const fs of [
    without,
    build([...roads, polygon('pond', ring, { natural: 'water' }, { surface: 'basin' })]),
    build([...roads, line('wall', [ring[0], ring[2]], { barrier: 'wall' })])
  ]) {
    assert.ok(!fs.some(f => f.id === added.id));
    assert.deepEqual(
      fs.find(f => f.id === doorId),
      normal.find(f => f.id === doorId)
    );
  }
});
