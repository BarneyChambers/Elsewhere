import test from 'node:test';
import assert from 'node:assert/strict';
import { World, extract, route, roadGraph, toOSM } from '../src/index.js';
import { shoreWalks } from '../src/coast.js';
import {
  centerBox,
  lerp,
  add,
  sub,
  normal,
  unit,
  bounds,
  line,
  dist,
  length,
  rectangle,
  ringsIntersect,
  polygon
} from '../src/math.js';

const seed = 'Survey-ff0222a0',
  p = [13056318.484994, 19803692.874307],
  q = [13056324.946761, 19803698.102546];
for (const [name, a, b, drive] of [
  [seed, p, q, 492.904],
  ['barney', [-736527.4661846266, -1003164.0016724609], [-736538.3432777446, -1003164.758170693], 257.612]
]) {
  test('a dry coastal corner in ' + name + ' has a public walk, while vehicles go round the block', () => {
    const w = new World(name),
      c = lerp(a, b, 0.5),
      box = centerBox(c, 25),
      features = w.query(box, 18);
    const link = features.find(f => f.id.includes('/shore-walk/') && dist(f.p[0], a) < 0.01);
    assert.equal(link.tags.highway, 'footway');
    assert.equal(link.tags.vehicle, 'no');
    assert.ok(dist(link.p[1], b) < 0.01 && length(link.p) < 20);
    const strip = rectangle(c, unit(sub(b, a)), length(link.p), +link.tags.width);
    for (const f of features)
      if (f.tags.building || f.tags.natural === 'water' || f.tags.amenity === 'parking')
        assert.ok(!ringsIntersect(f.p, strip), f.id);
    for (let j = 0; j <= 34; j++)
      for (const side of [-0.9, 0, 0.9]) {
        const at = add(lerp(a, b, j / 34), normal(unit(sub(b, a))), side),
          ground = w.terrainAt(...at);
        assert.ok(!ground.ocean && !ground.water);
      }
    const only = new World(name).query(centerBox(c, 0.2), 13, { roadsOnly: true });
    assert.deepEqual(
      only.find(f => f.id === link.id),
      link
    );
    assert.ok(!roadGraph(features).edges.some(e => e.way === link.id));
    for (const [from, to] of [
      [a, b],
      [b, a]
    ]) {
      const walk = route(w, from, to, { mode: 'walk', buffer: 1100, maxSnap: 0.05 });
      assert.deepEqual(walk.ways, [link.id]);
      assert.ok(Math.abs(walk.metres - dist(a, b)) < 0.01);
    }
    const trip = route(w, a, b, { mode: 'drive', buffer: 1100, maxSnap: 0.05 });
    assert.ok(Math.abs(trip.metres - drive) < 0.01);
    if (name === seed) {
      assert.equal(trip.ways[0], 'p0/245/371/b1ma5s8q~abaaab/s');
      assert.equal(trip.ways.at(-1), 'p0/245/371/b1ma5s8q~abaaabb/s');
    }
    const data = extract(w, box);
    assert.deepEqual(data.features.find(f => f.id === link.id).p, link.p);
    const lines = toOSM(data)
      .split('\n')
      .filter(l => l.startsWith('<way '));
    const path = lines.find(l => l.includes('k="highway" v="footway"') && l.includes('k="width" v="1.8"'));
    assert.ok(path.includes('k="vehicle" v="no"'));
    const refs = [...path.matchAll(/<nd ref="(.+?)"/g)];
    assert.equal(refs.length, 2);
    for (const [ref] of refs)
      assert.ok(lines.some(l => l.includes(ref) && /v="(residential|living_street)"/.test(l)));
  });
}

test('a short dry gap is insufficient without continuous, unobstructed public frontage', () => {
  const w = new World(seed),
    c = lerp(p, q, 0.5),
    u = unit(sub(q, p)),
    v = normal(u);
  const a = add(p, u, -28),
    b = add(q, u, 24),
    tags = { highway: 'residential' };
  const before = [line('a', [a, c], tags), line('b', [b, c], tags)];
  const transverse = [add(c, v, -18), add(c, v, 18)];
  function count({ access, water = [], extra = [], blocks = [] } = {}) {
    const plan = [line('a', [a, p], { ...tags, access }), line('b', [b, q], tags)];
    shoreWalks(w, before, plan, [], blocks, water, extra);
    return plan.length - 2;
  }
  assert.equal(count(), 1);
  for (const access of ['private', 'customers', 'no']) assert.equal(count({ access }), 0);
  assert.equal(count({ water: [line('creek', transverse, { waterway: 'stream' }, { width: 1 })] }), 0);
  assert.equal(count({ extra: [line('fence', transverse, { barrier: 'fence' })] }), 0);
  const ps = rectangle(c, u, 2, 4);
  assert.equal(count({ blocks: [{ ps, roads: [], box: bounds(ps), kind: 'residential' }] }), 0);
  assert.equal(count({ extra: [polygon('house', ps, { building: 'house' })] }), 0);
  assert.equal(count({ extra: [line('rail', transverse, { railway: 'rail' })] }), 0);
});
