import test from 'node:test';
import assert from 'node:assert/strict';
import { World, route, pathfind, roadGraph, extract, toOSM } from '../src/index.js';
import { pruneVacantStreets } from '../src/fringe.js';
import { site } from '../src/network.js';
import { centerBox, inside, centroid, segDist2, along, length, line } from '../src/math.js';

const onRoad = (p, f) => f.p.some((q, i) => i && segDist2(p, f.p[i - 1], q) < 0.05 ** 2);

test('Woodcombe drops its four field cuts while keeping the last occupied block and Woodview Way', () => {
  const seed = 'Survey-937080c0',
    w = new World(seed),
    t = site(w, 1, 967, 54);
  const c = [15183458, 849947],
    frame = centerBox(c, 540),
    box = centerBox(t.p, 2500);
  const ids = ['aaa', 'aaaa', 'aaaaa', 'aaaaab'].map(x => t.id + '/bqmc1nn~' + x + '/s');
  const roads = w.query(box, 13, { roadsOnly: true }),
    scene = w.query(centerBox(c, 700), 18);
  const source = t.id + '~p2/3633/203',
    through = roads.find(f => f.source === source && f.tags.maxspeed === '50'),
    link = roads.find(f => f.id === t.id + '/bqmc1nn~aa/s');
  assert.equal(through.tags.name, 'Woodview Way');
  const sections = w.query(centerBox(t.p, 6100), 13, { roadsOnly: true }).filter(f => f.source === source);
  // The far end of Woodview Way enters a small English village.
  assert.deepEqual(sections.map(f => f.tags.maxspeed), ['50', '60', '30']);
  assert.deepEqual(sections.map(f => f.tags['elsewhere:village']), [undefined, undefined, 'english']);
  assert.equal(sections[2].tags.lane_markings, 'no');
  assert.ok(sections.every(f => f.tags.name === through.tags.name));
  assert.ok(sections.reduce((s, f) => s + length(f.p), 0) > 4700);
  for (let i = 1; i < sections.length; i++) assert.deepEqual(sections[i - 1].p.at(-1), sections[i].p[0]);
  assert.ok(length(link.p) > 210 && length(link.p) < 230);
  assert.ok(onRoad(link.p.at(-1), through));
  assert.ok(roads.some(f => f.tags.name === 'Main Street' && onRoad(link.p[0], f)));
  const fresh = new World(seed, { cacheScale: 0.06 });
  for (const view of [roads, scene, fresh.query(frame, 16)]) {
    assert.ok(view.every(f => !ids.some(id => f.id === id || f.id.startsWith(id + '/'))));
    for (const f of [through, link]) assert.deepEqual(view.find(g => g.id === f.id)?.p, f.p);
  }
  const homes = new Map(scene.filter(f => f.tags.building && inside(centroid(f.p), frame)).map(f => [f.id, f]));
  const paths = scene.filter(f => f.id.endsWith('/access') && homes.has(f.id.slice(0, -7)));
  assert.ok(homes.size >= 60 && paths.length >= 40);
  for (const f of paths) {
    const home = homes.get(f.id.slice(0, -7));
    assert.ok(
      scene.some(g => g.tags.highway && g.tags.name === home.tags['addr:street'] && onRoad(f.p[0], g)),
      f.id
    );
  }
  const graph = roadGraph(roads),
    start = along(link.p, 0.73 * length(link.p));
  for (const [a, b] of [
    [start, t.p],
    [t.p, start]
  ]) {
    const trip = route(w, a, b, { maxSnap: 0.05 });
    assert.ok(trip?.ways.includes(through.id) && trip.ways.includes(link.id));
    assert.deepEqual(pathfind(graph, a, b, { maxSnap: 0.05 }).ways, trip.ways);
  }
  const xml = toOSM(extract(w, frame, { zoom: 18 }));
  assert.match(xml, /k="name" v="Woodview Way"/);
  assert.doesNotMatch(xml, /Fairford Avenue|Abbey Road|Ridgeheath Way|Greenwick Way/);
});

test('Wilholm keeps its occupied parent and both directions to town after removing two empty cuts', () => {
  const w = new World('Halcyon'),
    t = site(w, 1, 0, -11);
  const roads = w.query(centerBox(t.p, 2500), 13, { roadsOnly: true }),
    base = t.id + '/b7h4fyn';
  assert.ok(!roads.some(f => f.id === base + '~a/s' || f.id === base + '~aa/s'));
  const parent = roads.find(f => f.id === base + '/s');
  assert.ok(length(parent.p) > 600);
  const graph = roadGraph(roads),
    end = parent.p[0];
  for (const [a, b] of [
    [end, t.p],
    [t.p, end]
  ])
    assert.ok(pathfind(graph, a, b, { maxSnap: 0.05 })?.ways.includes(parent.id));
  for (const p of t.rim)
    for (const [a, b] of [
      [p, t.p],
      [t.p, p]
    ])
      assert.ok(pathfind(graph, a, b, { maxSnap: 0.05 }));
});

test('a field loop needs a two-way detour and can never strand an occupied side street', () => {
  const trunk = line(
    'trunk',
    [
      [0, 0],
      [200, 0]
    ],
    { highway: 'secondary' }
  );
  const collector = line(
    'collector',
    [
      [0, 0],
      [0, 200]
    ],
    { highway: 'tertiary' }
  );
  const empty = line(
    'empty',
    [
      [0, 100],
      [100, 0]
    ],
    { highway: 'tertiary' }
  );
  const branch = line(
    'branch',
    [
      [50, 50],
      [50, 0]
    ],
    { highway: 'residential', oneway: 'yes' }
  );
  const plan = [collector, empty, branch],
    parents = new Map([
      [collector, [trunk, null]],
      [empty, [collector, trunk]],
      [branch, [empty, trunk]]
    ]);
  const land = [
    { kind: 'residential', roads: [collector] },
    { kind: 'meadow', roads: [empty, branch] }
  ];
  assert.deepEqual(pruneVacantStreets(plan, land, parents), [collector]);
  for (const kind of ['residential', 'park', 'school', 'landmark'])
    assert.deepEqual(pruneVacantStreets(plan, [...land, { kind, roads: [branch] }], parents), plan);
  trunk.tags.oneway = 'yes';
  assert.deepEqual(pruneVacantStreets(plan, land, parents), plan);
  delete trunk.tags.oneway;
  trunk.tags.access = 'private';
  assert.deepEqual(pruneVacantStreets(plan, land, parents), plan);
  delete trunk.tags.access;
  parents.delete(collector);
  assert.deepEqual(pruneVacantStreets(plan, land, parents), plan);
});
