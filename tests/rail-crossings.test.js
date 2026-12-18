import test from 'node:test';
import assert from 'node:assert/strict';
import { World, extract, toOSM, roadGraph } from '../src/index.js';
import { centerBox, line, key } from '../src/math.js';
import { nodeLines } from '../src/topology.js';

test('rail crossings classify foot and cycle paths once and let vehicles win on a shared node', () => {
  const rail = line(
    'rail',
    [
      [-10, 0],
      [0, 0],
      [10, 0]
    ],
    { railway: 'rail' }
  );
  const way = (highway, tags = {}) =>
    line(
      highway,
      [
        [0, -5],
        [0, 0],
        [0, 5]
      ],
      { highway, ...tags }
    );
  for (const highway of ['path', 'footway', 'cycleway', 'steps', 'pedestrian']) {
    const walk = way(highway);
    assert.deepEqual(
      nodeLines([rail, walk]).crossings.map(f => f.tags.railway),
      ['crossing']
    );
    for (const roads of [
      [walk, way('service')],
      [way('service'), walk]
    ])
      assert.deepEqual(
        nodeLines([rail, ...roads]).crossings.map(f => f.tags.railway),
        ['level_crossing']
      );
  }
  assert.equal(nodeLines([rail, way('track')]).crossings[0].tags.railway, 'level_crossing');
  assert.equal(nodeLines([rail, way('track', { motor_vehicle: 'no' })]).crossings[0].tags.railway, 'crossing');
  for (const tags of [
    { bridge: 'yes', layer: '1' },
    { tunnel: 'yes', layer: '-1' },
    { bridge: 'yes' },
    { layer: '2' }
  ])
    assert.deepEqual(nodeLines([rail, way('footway', tags)]).crossings, []);
});

test('coastal road and two pavements share three correctly tagged OSM rail nodes', () => {
  const w = new World('Survey-2e9b09eb'),
    b = centerBox([229957.92398, -216736.3407], 60);
  const ex = extract(w, b, { zoom: 18 }),
    xml = toOSM(ex).split('\n');
  const markers = ex.features.filter(f => f.id.startsWith('crossing/'));
  assert.deepEqual(markers.map(f => f.tags.railway).sort(), ['crossing', 'crossing', 'level_crossing']);
  assert.equal(new Set(markers.map(f => key(f.p[0]))).size, 3);
  const items = xml.filter(s => s.includes('<node ') && /k="railway" v="(level_)?crossing"/.test(s));
  assert.equal(items.length, 3);
  const paths = [];
  for (const node of items) {
    const id = node.match(/<node id="(\d+)"/)[1];
    const ways = xml.filter(s => s.includes('<nd ref="' + id + '"/>'));
    // The vehicle crossing sits at the shared end of two branch lines.
    assert.equal(
      ways.filter(s => s.includes('k="railway" v="rail"')).length,
      node.includes('v="crossing"') ? 1 : 2
    );
    const road = ways.filter(s => s.includes('k="highway"'));
    assert.equal(road.length, 1);
    const kind = road[0].match(/k="highway" v="([^"]+)"/)[1];
    const path = kind === 'footway' || kind === 'cycleway';
    assert.equal(path, node.includes('v="crossing"'));
    if (path) paths.push(kind);
    if (kind === 'cycleway') {
      assert.match(road[0], /k="foot" v="designated"/);
      assert.match(road[0], /k="bicycle" v="designated"/);
    }
  }
  assert.deepEqual(paths.sort(), ['cycleway', 'footway']);
  for (const mode of ['walk', 'drive']) {
    const g = roadGraph(ex.features, { mode });
    const byId = new Map(ex.features.map(f => [f.id, f.tags]));
    assert.ok(g.edges.length && g.edges.every(e => !byId.get(e.way).railway));
    assert.equal(
      g.edges.some(e => byId.get(e.way).highway === 'footway'),
      mode === 'walk'
    );
    assert.equal(
      g.edges.some(e => byId.get(e.way).highway === 'cycleway'),
      mode === 'walk'
    );
  }
});
