import test from 'node:test';
import assert from 'node:assert/strict';
import { World, route, roadGraph, pathfind, extract, toOSM } from '../src/index.js';
import { centerBox, length, line, dist, segDist2 } from '../src/math.js';

const w = new World('Survey-8412b356');
const stops = [
  'stop/-147394511,279378296',
  'stop/-147467901,279150282',
  'stop/-147257096,279282082',
  'stop/-146881228,279565162'
];
const box = centerBox([-147109, 279427], 730);

test('public passenger links reach all four waiting pads without changing shop access', () => {
  const features = w.query(box, 18),
    byId = new Map(features.map(f => [f.id, f]));
  assert.equal(byId.get('bay/ward/bs~babbba/lot4-1/access').tags.access, 'customers');
  const drive = roadGraph(features);
  for (const [i, id] of stops.entries()) {
    const platform = byId.get(id),
      link = byId.get(id + '/walk');
    assert.deepEqual(link.p[0], platform.p[0]);
    assert.equal(link.tags.highway, 'footway');
    assert.equal(link.tags.vehicle, 'no');
    assert.ok(!drive.edges.some(e => e.way === link.id));
    const approach = byId.get(i ? 'bay/metro/connector/15-28/pavement1/1' : 'bay/ward/bs~ba/s');
    assert.ok(approach.p.slice(1).some((q, j) => segDist2(link.p.at(-1), approach.p[j], q) < 1e-8));
    assert.ok(Math.abs(length(link.p) - (i ? 1.2 : 5.35)) < 0.03);
    for (const z of [16, 17, 18]) {
      const crop = w.query(centerBox(platform.p[0], 0.18), z);
      assert.deepEqual(
        crop.find(f => f.id === link.id),
        link
      );
    }
  }
  const [a, b] = stops.map(id => byId.get(id).p[0]);
  for (const [start, end] of [
    [a, b],
    [b, a]
  ])
    for (const maxSnap of [0.05, 650]) {
      const trip = route(w, start, end, { mode: 'walk', maxSnap });
      assert.ok(Math.abs(trip.metres - 310.365) < 0.05);
      assert.equal(trip.ways.length, 4);
      assert.ok(trip.ways.every(id => !byId.get(id).tags.access));
      assert.ok(dist(start, trip.p[0]) < 0.01 && dist(end, trip.p.at(-1)) < 0.01);
    }
});
test('OSM shares each platform node with its walk and the walk end with a public through way', () => {
  const fs = w.query(box, 18);
  for (const id of stops.slice(0, 2)) {
    const p = fs.find(f => f.id === id).p[0];
    const lines = toOSM(extract(w, centerBox(p, 18))).split('\n');
    const node = lines.find(l => l.includes('k="highway" v="bus_stop"')).match(/ id="(.+?)"/)[1];
    const link = lines.find(l => l.includes('<nd ref="' + node + '"') && l.includes('k="highway" v="footway"'));
    const end = [...link.matchAll(/<nd ref="(.+?)"/g)].at(-1)[1];
    assert.notEqual(node, end);
    assert.ok(
      lines.some(
        l =>
          l !== link &&
          l.includes('<nd ref="' + end + '"') &&
          l.includes('k="highway"') &&
          !l.includes('k="access"')
      )
    );
  }
});
test('a second corridor joins an explicit pavement to an implicit street at walking zoom', () => {
  const other = new World('Survey-db9ebe01');
  const fs = other.query(centerBox([298804.16, -27695.88], 650), 18);
  // The original waiting pad overlapped Avenue de Ronart. The replacement
  // stays on the pavement of the same host and uses the same walking graph.
  const [a, b] = ['stop/298403132,-27389126', 'stop/298804982,-27698078'].map(id =>
    fs.find(f => f.boarding === id)
  );
  assert.ok(length(a.p) < 2 && length(b.p) > 3);
  const trip = route(other, a.p[0], b.p[0], { mode: 'walk', maxSnap: 0.05 });
  assert.equal(trip.ways[0], a.id);
  assert.equal(trip.ways.at(-1), b.id);
  assert.ok(trip.metres < 700);
});
test('a missing public link never reroutes a passenger through an unrelated private or customer gate', () => {
  const fs = [
    line(
      'pad',
      [
        [0, 0],
        [0, 1]
      ],
      { highway: 'footway' },
      { boarding: 'stop/0,0' }
    ),
    line(
      'gate',
      [
        [1, 0],
        [10, 0]
      ],
      { highway: 'footway', access: 'customers' }
    ),
    line(
      'private',
      [
        [0, 0],
        [10, 0]
      ],
      { highway: 'service', access: 'private' }
    ),
    line(
      'road',
      [
        [10, 0],
        [80, 0]
      ],
      { highway: 'residential' }
    )
  ];
  const graph = roadGraph(fs, { mode: 'walk' });
  assert.equal(pathfind(graph, [0, 0], [80, 0]), null);
  assert.deepEqual(pathfind(graph, [1, 0], [80, 0]).ways, ['gate', 'road']);
});
