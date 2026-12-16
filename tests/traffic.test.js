import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/world.js';
import { extract } from '../src/export.js';
import { roadGraph, pathfind } from '../src/path.js';
import { centerBox, dist, line, point } from '../src/math.js';
import { approaches, aspect } from '../src/traffic-rules.js';

const street = (id, ps, tags) => line(id, ps, { highway: 'primary', ...tags });
const light = point('intersection', [0, 0], { highway: 'traffic_signals' });

test('opposing drivers share green, the cross street waits through amber and a protected clearance', () => {
  const roads = [
    street('east', [
      [-80, 0],
      [80, 0]
    ]),
    street(
      'north',
      [
        [0, -50],
        [0, 50]
      ],
      { oneway: '-1' }
    ),
    street(
      'below',
      [
        [-9, -9],
        [9, 9]
      ],
      { tunnel: 'yes', layer: '-1' }
    )
  ];
  const arms = approaches(light, roads);
  assert.equal(arms.length, 3);
  assert.deepEqual(arms, approaches(light, roads.slice().reverse()));
  const west = arms.find(a => a.u[0] < -0.9),
    east = arms.find(a => a.u[0] > 0.9);
  const south = arms.find(a => a.u[1] > 0.9);
  assert.equal(west.timing, east.timing);
  const states = new Set();
  for (let i = 0; i < 480; i++) {
    states.add([west, south].map(a => aspect(a.timing, i / 10)).join('/'));
  }
  assert.deepEqual([...states].sort(), ['amber/red', 'green/red', 'red/amber', 'red/green', 'red/red']);
});

test('two opposing streets enter one signal at Avenida del Olmo, including narrow atlas extracts', () => {
  const w = new World('Survey-6e0e91da');
  const p = [10614697, 1228601];
  const signals = fs => fs.filter(f => f.tags.highway === 'traffic_signals' && dist(f.p[0], p) < 10);
  const fs = w.query(centerBox(p, 105), 19);
  const nodes = signals(fs);
  assert.equal(nodes.length, 1);
  const [node] = nodes;
  const arms = approaches(node, fs);
  assert.equal(arms.length, 4);
  assert.equal(new Set(arms.map(a => a.group)).size, 2);
  assert.equal(new Set(arms.map(a => a.way)).size, 3);
  const ids = [node.id];
  assert.deepEqual(
    signals(extract(w, centerBox(p, 40)).features).map(f => f.id),
    ids
  );
  const narrow = w.query(centerBox(node.p[0], 1.9), 19);
  assert.deepEqual(
    signals(narrow).map(f => f.controls),
    [node.controls]
  );
  assert(!signals(w.query(centerBox(node.controls[1], 1.9), 19)).length);
  assert(fs.some(f => f.tags.highway === 'traffic_signals' && dist(f.p[0], p) > 21));
});

test('drive graph honours reverse entries and leaves foot traffic a way through', () => {
  const a = [0, 0],
    b = [60, 0],
    c = [60, 70];
  for (const tag of [{ vehicle: 'no' }, { access: 'no', foot: 'yes' }, { highway: 'pedestrian' }]) {
    const map = [street('reverse', [a, b], { oneway: '-1' }), street('plaza', [b, c], tag)];
    const drive = roadGraph(map);
    assert(!pathfind(drive, a, b, { maxSnap: 0.01 }));
    assert(pathfind(drive, b, a, { maxSnap: 0.01 }));
    assert(!pathfind(drive, b, c, { maxSnap: 0.01 }));
    assert(pathfind(roadGraph(map, { mode: 'walk' }), a, c, { maxSnap: 0.01 }));
  }
});
