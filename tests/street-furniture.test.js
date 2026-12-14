import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/index.js';
import { centerBox, inside, pad, segDist2, line } from '../src/math.js';
import { segments } from '../src/topology.js';
import { corridorIndex } from '../src/blocks.js';
import { streetDetails } from '../src/detail.js';

const fixture = f => f.tags.highway === 'street_lamp' || (f.tags.natural === 'tree' && f.id.includes('/tree/'));
const ground = f => f.kind === 'line' && f.tags.highway && !f.tags.bridge && !f.tags.tunnel;
function check(features, box) {
  const index = segments(features.filter(ground), 40, pad(box, 5)).grid;
  const points = features.filter(f => fixture(f) && inside(f.p[0], box));
  for (const f of points) {
    const p = f.p[0];
    for (const g of index.query(centerBox(p, 1.5))) {
      const minor = ['footway', 'cycleway', 'path', 'service', 'track'].includes(g.f.tags.highway);
      assert.ok(segDist2(p, g.a, g.b) >= (minor ? 0.3 : 1.5) ** 2, f.id + ' on ' + g.f.id);
    }
  }
  return points;
}

test('narrow streets retain lamps, moving them around crossings and private paths', () => {
  const box = centerBox([0, 0], 130),
    w = new World('Alpine');
  const roads = [
    line(
      'lane',
      [
        [-114, 0],
        [114, 0]
      ],
      { highway: 'unclassified' }
    ),
    line(
      'main',
      [
        [-19, -110],
        [-19, 110]
      ],
      { highway: 'primary' }
    )
  ];
  const path = line(
    'drive',
    [
      [19, 0],
      [19, 12]
    ],
    { highway: 'service', access: 'private' }
  );
  const details = streetDetails(w, roads, [w.home], box, 18, {
    box,
    corridors: corridorIndex(roads, box),
    paths: [path]
  });
  const points = check([...roads, path, ...details], box);
  assert.ok(points.filter(f => f.id.startsWith('lane/lamp')).length >= 5);
  assert.deepEqual(path.p, [
    [19, 0],
    [19, 12]
  ]);
});

test('street fixtures agree in narrow views while access paths and signals remain unchanged', () => {
  for (const [seed, p] of [
    ['Survey-bff20ace', [7424662, -2741983]],
    ['Survey-5a47af32', [1087, 2501]],
    ['Survey-4d6faa07', [-15367600, 18793097]]
  ]) {
    const w = new World(seed),
      b = centerBox(p, 370, 210);
    const features = w.query(pad(b, 45), 18);
    const points = check(features, b);
    assert.ok(points.length > 49);
    const small = new World(seed);
    for (const f of points.filter((_, i) => !(i % 19))) {
      const v = small.query(centerBox(f.p[0], 0.15), 18);
      assert.deepEqual(
        v.find(g => g.id === f.id),
        f
      );
    }
    const protect = f =>
      f.tags.access === 'private' || f.tags.highway === 'traffic_signals' || f.tags.highway === 'crossing';
    assert.deepEqual(w.query(pad(b, 45), 17).filter(protect), features.filter(protect));
  }
});
