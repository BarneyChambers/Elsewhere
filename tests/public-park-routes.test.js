import assert from 'node:assert/strict';
import test from 'node:test';
import { World, roadGraph, pathfind, route, extract, toOSM } from '../src/index.js';
import { centerBox, line, pad, rectangle } from '../src/math.js';
import { corridorIndex, develop } from '../src/blocks.js';

const opts = { mode: 'walk', maxSnap: 0.1, buffer: 420 };
const seed = 'Survey-b236d04a';
for (const [s, base, c, expected] of [
  [seed, 'p1/782/1159/b102e8xo~baba', [12275599, 18197785], 70.98],
  [seed, 'p1/782/1159/benwa9h~bbaab', [12276221, 18198525], 71.35],
  ['Survey-6b2d9feb', 'p0/0/0/ward/2i~aaaba', [37, 60], 78.55]
])
  test('public walking uses both paths of ' + base, () => {
    const box = centerBox(c, 175),
      fs = new World(s).query(box, 18);
    const w = new World(s);
    const walk = i => fs.find(f => f.id === base + '/walk' + i);
    const [p, q] = [walk(0).p[0], walk(1).p[0]];
    const walking = w.query(box, 13, { roadsOnly: true, walkAccess: true });
    assert.equal(w.blocks.map.size, 0);
    assert.ok(!w.query(box, 13, { roadsOnly: true }).some(f => f.id.startsWith(base + '/walk')));
    const ex = extract(w, box, { zoom: 18 });
    for (const ways of [fs, walking, ex.features]) {
      const trip = pathfind(roadGraph(ways, opts), p, q, opts);
      assert.ok(Math.abs(trip.metres - expected) < 0.01);
      assert.ok(!roadGraph(ways).edges.some(e => e.way.startsWith(base + '/walk')));
    }
    for (const [a, b] of [
      [p, q],
      [q, p]
    ]) {
      const trip = route(w, a, b, opts);
      assert.ok(Math.abs(trip.metres - expected) < 0.01);
      assert.ok([0, 1].every(i => trip.ways.includes(walk(i).id)));
    }
    const hub = walk(0).p.at(-1);
    const crop = extract(w, centerBox(hub, 1), { zoom: 18 });
    const links = crop.features.filter(f => f.id.startsWith(base + '/walk'));
    const xml = toOSM(crop)
      .split('\n')
      .filter(t => t.includes('k="highway" v="footway"'));
    assert.ok(links.length >= 2);
    const refs = xml.map(t => Array.from(t.matchAll(/<nd ref="(\d+)"/g), a => a[1]));
    assert.ok(refs.flat().some(r => refs.filter(rs => rs.includes(r)).length >= links.length));
  });
test('a park can shorten a walk with both endpoints outside its block', () => {
  const w = new World(seed),
    base = 'p1/782/1159/benwa9h~bbaab';
  const a = [12276106.67167402, 18198534.94042524],
    b = [12276376.068074772, 18198551.608663663];
  const trip = route(w, a, b, opts);
  assert.ok(
    Math.abs(trip.metres - 322.67) < 0.03 &&
      trip.ways.includes(base + '/walk0') &&
      trip.ways.includes(base + '/walk1')
  );
  const drive = route(w, a, b, { ...opts, mode: 'drive', maxSnap: 7 });
  assert.ok(drive && !drive.ways.some(id => id.startsWith(base + '/walk')));
});
test('no public gate is placed on a private, non-walkable or rail-blocked edge', () => {
  const c = [0, 0],
    axis = [1, 0],
    ps = rectangle(c, axis, 104, 72);
  const roads = ps.map((p, i) => line('street' + i, [p, ps[(i + 1) % 4]], { highway: 'residential' }));
  roads[0].tags.access = 'private';
  roads[1].tags.foot = 'no';
  const rail = line(
    'rail',
    [
      [-26, 20],
      [26, 20]
    ],
    { railway: 'rail' }
  );
  const block = { id: 'test', kind: 'park', s: 1, c, axis, ps, A: 104 * 72, roads };
  const graph = corridorIndex([...roads, rail], pad(centerBox(c, 72), 5));
  const ways = develop(block, {}, graph, 13);
  const walk = ways.filter(f => f.id.startsWith('test/walk'));
  assert.deepEqual(walk.map(f => f.p[0]), [[-52, 0]]);
  // The stand shares this gate. Every other endpoint is in the park.
  const rack = ways.find(f => f.bikeStand);
  assert.equal(rack.bikeStand.street, roads[3].id);
  const entry = ways.find(f => f.id === rack.id + '/entry');
  assert.deepEqual(entry.p, [walk[0].p[0], rack.p[0]]);
  for (const f of ways) for (const [x, y] of f.p)
    assert.ok((Math.abs(x) < 52 && Math.abs(y) < 36) || (x === -52 && y === 0));
});
