import test from 'node:test';
import assert from 'node:assert/strict';
import { World, extract, route, roadGraph, pathfind, toOSM } from '../src/index.js';
import { centerBox, dist, lerp, line, polygon, rectangle, ringsIntersect } from '../src/math.js';
import { streetDetails } from '../src/detail.js';
import { corridorIndex } from '../src/blocks.js';

const seed = 'Survey-4f069efc';
const cases = [
  ['cycleway', [499.64305112011834, 196.7056335946877], [501.1737205289673, 198.18348054793046]],
  ['footway', [4.146, -0.174], [4.85, -1.407]]
];
for (const [type, p, q] of cases)
  test(type + ' tips share one walkable corner in detailed views, routes and exports', () => {
    const w = new World(seed),
      box = centerBox(p, 120),
      options = { mode: 'walk', maxSnap: 0.1, buffer: 380 };
    const fs = w.query(box, 17),
      shown = w.query(box, 17, { display: true }),
      data = extract(w, box, { zoom: 17 });
    const corner = fs.find(f => f.id.includes('/corner/') && f.tags.highway === type);
    assert.ok(corner);
    const [a, b] = corner.p;
    assert.ok(dist(a, p) < 0.001 && dist(b, q) < 0.001);
    assert.deepEqual(
      new World(seed).query(centerBox(lerp(a, b, 0.5), 0.05), 16).find(f => f.id === corner.id),
      corner
    );
    for (const collection of [fs, shown, data.features]) {
      const g = roadGraph(collection, options);
      const trip = pathfind(g, a, b, options);
      assert.ok(trip?.ways.includes(corner.id) && Math.abs(trip.metres - dist(a, b)) < 0.001);
      assert.equal(pathfind(roadGraph(collection), a, b, { maxSnap: 0.1 }), null);
      assert.ok(!collection.some(f => f.tags.building && ringsIntersect(f.p, corner.p)));
    }
    const fast = route(w, a, b, options);
    assert.ok(fast?.ways.includes(corner.id) && Math.abs(fast.metres - dist(a, b)) < 0.001);
    assert.equal(route(w, a, b, { maxSnap: 0.1, buffer: 380 }), null);
    const ways = toOSM(data).match(/<way .*?<\/way>/g);
    const tags = 'k="highway" v="' + type + '"';
    const links = ways.filter(s => s.includes(tags));
    assert.ok(
      links.some(s => {
        const refs = s.match(/<nd ref="\d+"\/>/g);
        return (
          refs.length === data.features.find(f => f.id === corner.id).p.length &&
          [refs[0], refs.at(-1)].every(r => links.some(t => t !== s && t.includes(r)))
        );
      })
    );
  });
test('grade, access, traffic, barriers and flooded ground can all veto a corner', () => {
  const w = new World(seed),
    p = cases[0][1],
    q = cases[0][2],
    box = centerBox(p, 120);
  const roads = w.query(box, 17).filter(f => ['p0/0/0~p1/0/2:0/part/0', 'p0/0/0~p2/0/5:0/part/0'].includes(f.id));
  const [a, b] = roads,
    mid = lerp(p, q, 0.5);
  function links(tags = {}, obstacles = []) {
    const streets = [a, { ...b, tags: { ...b.tags, ...tags } }];
    const cs = corridorIndex([...streets, ...obstacles], box);
    return streetDetails(w, streets, [{ t: 0, p, r: 3000 }], box, 17, null, cs).filter(f =>
      f.id.includes('/corner/')
    );
  }
  assert.equal(links().length, 1);
  for (const tags of [
    { access: 'private' },
    { access: 'no' },
    { foot: 'no' },
    { bicycle: 'no' },
    { layer: '1' },
    { bridge: 'yes' },
    { tunnel: 'yes' }
  ])
    assert.equal(links(tags).length, 0);
  const pair = [
    [mid[0] - 9, mid[1] + 9],
    [mid[0] + 9, mid[1] - 9]
  ];
  for (const tags of [{ barrier: 'fence' }, { highway: 'residential' }, { railway: 'rail' }])
    assert.equal(links({}, [line('divider', pair, tags)]).length, 0);
  const ring = rectangle(mid, [1, 0], 0.4, 0.4);
  assert.equal(links({}, [polygon('lot', ring, { building: 'yes' })]).length, 0);
  assert.equal(links({}, [polygon('water', ring, { natural: 'water' }, { surface: 'basin' })]).length, 0);
});
