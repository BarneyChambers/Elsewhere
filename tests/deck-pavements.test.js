import test from 'node:test';
import assert from 'node:assert/strict';
import { World, extract, roadGraph, pathfind, route, toOSM } from '../src/index.js';
import { centerBox, dist, length, lerp } from '../src/math.js';
import { streetDetails } from '../src/detail.js';

const mode = 'walk',
  maxSnap = 0.2,
  opts = { mode, maxSnap, buffer: 530 };
const foot = f => ['footway', 'cycleway'].includes(f.tags.highway);

test('exit 18 keeps a separate pedestrian crossing above the motorway in the map, graph and XML', () => {
  const w = new World('Survey-eaa4c681'),
    id = 'p0/0/0/metro/connector/85-177/',
    b = centerBox([4025, 8722], 510, 510),
    fs = w.query(b, 19),
    find = s => fs.find(f => f.id === id + s),
    a = find('part/0/pavement-1/1').p.at(-1),
    q = find('part/853804/pavement-1/1').p[0],
    path = find('bridge/811631/pavement-1'),
    deck = find('bridge/811631');
  assert.ok(dist(a, [4039.504, 8737.38]) < 0.002 && dist(q, [4009.784, 8707.459]) < 0.002);
  assert.deepEqual(path.p, [a, q]);
  assert.equal(path.tags.layer, deck.tags.layer);
  assert.equal(path.tags.bridge, 'yes');
  assert.ok(!find('bridge/811631/pavement1'));
  for (const c of [a, lerp(a, q, 0.5), q])
    assert.deepEqual(
      w.query(centerBox(c, 6, 6), 16).find(f => f.id === path.id),
      path
    );
  for (const trip of [
    route(w, a, q, opts),
    pathfind(roadGraph(fs, { mode }), a, q, opts),
    pathfind(roadGraph(fs.filter(foot), { mode }), q, a, opts)
  ]) {
    assert.ok(Math.abs(trip.metres - 42.173) < 0.002);
    assert.deepEqual(trip.ways, [path.id]);
  }
  const drive = roadGraph(fs);
  assert.ok(drive.turns.states.length > 0);
  const ramps = drive.edges.filter(e => drive.turns.ways.get(e.way) === 'motorway_link');
  assert.ok(ramps.length > 3 && ramps.every(e => e.oneway));
  assert.ok(!drive.edges.some(e => e.way === path.id));
  const across = pathfind(drive, deck.p[0], deck.p.at(-1), { maxSnap });
  assert.deepEqual(across.ways, [deck.id]);
  const xml = toOSM(extract(w, b, { zoom: 18 })),
    ways = xml.split('\n').filter(l => l.startsWith('<way ')),
    nodes = f => [...f.matchAll(/<nd ref="(\d+)"\/>/g)].map(m => m[1]),
    raised = ways.find(f => f.includes('v="sidewalk"') && f.includes('k="bridge"'));
  assert.match(raised, /k="layer" v="1"/);
  assert.match(xml, /k="restriction" v="no_u_turn"/);
  const below = ways.filter(f => f.includes('v="motorway"')).flatMap(nodes);
  assert.ok(below.length);
  for (const id of nodes(raised)) {
    assert.ok(!below.includes(id));
    assert.ok(ways.some(f => f !== raised && f.includes('v="sidewalk"') && nodes(f).includes(id)));
  }
});

test('both pavements join their own side, without adding a rural or prohibited link', () => {
  const w = new World('Survey-a27172ef'),
    box = centerBox([8005, 1781], 145, 145),
    id = 'p0/0/0/metro/connector/180-217/',
    fs = w.query(box, 17).filter(f => f.id.startsWith(id)),
    pavements = fs.filter(f => f.tags.bridge && foot(f));
  assert.equal(pavements.length, 2);
  for (const p of pavements) {
    const a = p.p[0],
      b = p.p.at(-1),
      trip = route(w, a, b, opts);
    assert.ok(Math.abs(trip.metres - length(p.p)) < 0.01);
    assert.deepEqual(trip.ways, [p.id]);
    assert.ok(fs.some(f => foot(f) && dist(f.p.at(-1), a) < 1e-6));
    assert.ok(fs.some(f => foot(f) && dist(f.p[0], b) < 1e-6));
  }
  const roads = fs
      .filter(f => f.kind === 'line' && f.tags.highway && !foot(f))
      .sort((a, b) => b.p[0][0] - a.p[0][0]),
    town = { t: 0, metro: true, p: [0, 0] },
    raised = (towns, tags = {}) =>
      streetDetails(
        w,
        roads.map(f => ({ ...f, tags: { ...f.tags, ...tags } })),
        towns,
        box,
        16
      ).filter(f => f.tags.bridge);
  assert.equal(raised([town]).length, 2);
  assert.equal(raised([]).length, 0);
  assert.equal(raised([town], { foot: 'no' }).length, 0);
  assert.equal(raised([town], { access: 'private' }).length, 0);
});
