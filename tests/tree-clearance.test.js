import test from 'node:test';
import assert from 'node:assert/strict';
import { World, extract, toOSM } from '../src/index.js';
import { displayQuery } from '../src/display.js';
import { streetDetails } from '../src/detail.js';
import { corridorIndex } from '../src/blocks.js';
import { segments } from '../src/topology.js';
import { dist, segDist2, centerBox, inside, pad, line, point } from '../src/math.js';

const streetTree = f => f.tags.natural === 'tree' && /\/tree\/\d+\/\d+$/.test(f.id);
test('the museum gate and smaller walks stay free of street trees, even at a crop edge', () => {
  const seed = 'Survey-7c776457',
    w = new World(seed);
  const b = centerBox([-1772, 145], 804.48, 474.5),
    wide = pad(b, 50);
  const scene = w.query(wide, 18),
    trees = scene.filter(f => streetTree(f) && inside(f.p[0], b));
  assert.ok(trees.length >= 86);
  const paths = segments(
    scene.filter(
      f =>
        f.kind === 'line' &&
        ['service', 'path', 'cycleway', 'footway', 'steps'].includes(f.tags.highway) &&
        !f.tags.bridge &&
        !f.tags.tunnel
    ),
    35,
    wide
  ).grid;
  for (const tree of trees) {
    for (const s of paths.query(centerBox(tree.p[0], 10))) {
      const t = s.f.tags,
        r = Number(t.width) / 2 || (t.highway === 'service' ? 1.5 : t.highway === 'cycleway' ? 1.2 : 1);
      assert.ok(segDist2(tree.p[0], s.a, s.b) >= r * r, tree.id + ' vs ' + s.f.id);
    }
  }
  const tree = trees.find(f => f.id === 'p0/0/0/ward/2s/s/tree/1/17');
  assert.ok(tree && dist(tree.p[0], [-1858.48, 227.886]) >= 3.99);
  const crop = centerBox(tree.p[0], 0.1),
    small = new World(seed, { cacheScale: 0.06 });
  assert.deepEqual(
    displayQuery(small, crop, 18).fs.find(f => f.id === tree.id),
    tree
  );
  const display = displayQuery(w, b, 18).fs.filter(streetTree);
  assert.deepEqual(display, trees);
  assert.ok(!displayQuery(w, centerBox(tree.p[0], 100), 15.6).fs.some(streetTree));
  const data = extract(w, centerBox(tree.p[0], 38), { zoom: 18 });
  assert.deepEqual(data.features.find(f => f.id === tree.id)?.p, tree.p);
  assert.match(toOSM(data), /k="natural" v="tree"/);
});

test('wider gates, private aprons and cycleways reserve their width without thinning unaffected rows', () => {
  const box = centerBox([0, 0], 600),
    w = new World('tree-rows');
  const roads = [
    line(
      'avenue',
      [
        [-550, 0],
        [550, 0]
      ],
      { highway: 'primary' }
    )
  ];
  const trees = paths =>
    streetDetails(w, roads, [w.home], box, 18, { box, paths, corridors: corridorIndex(roads, box) }).filter(
      streetTree
    );
  const baseline = trees([]);
  assert.ok(baseline.length > 5);
  const [x, y] = baseline[2].p[0];
  for (const obstacle of [
    line(
      'lane',
      [
        [x + 1.1, y - 10],
        [x + 1.1, y + 10]
      ],
      { highway: 'cycleway' }
    ),
    line(
      'drive',
      [
        [x + 2, y - 10],
        [x + 2, y + 10]
      ],
      { highway: 'service', access: 'private', width: '5' }
    ),
    point('gate', [x + 2, y], { barrier: 'gate', width: '7' })
  ]) {
    const shifted = trees([obstacle]);
    assert.ok(!shifted.some(g => dist(g.p[0], [x, y]) < 1));
    assert.deepEqual(
      shifted.filter(f => f.id !== baseline[2].id),
      baseline.filter(f => f.id !== baseline[2].id)
    );
  }
});
