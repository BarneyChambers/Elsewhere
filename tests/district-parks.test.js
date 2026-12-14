import test from 'node:test';
import assert from 'node:assert/strict';
import { World, roadGraph, route, extract, toOSM } from '../src/index.js';
import { centerBox, contains, hits, pad, segDist2, area, dist } from '../src/math.js';

const w = new World('Survey-a80c7767');
for (const [ward, c] of [
  ['6p', [6467.678, -1704.01]],
  ['4f', [-2284.39, -4047.86]]
]) {
  test('district ' + ward + ' keeps its public gates, walks and planting across windows', () => {
    const id = 'p0/0/0/ward/' + ward + '/green',
      home = f => f.id.startsWith(id + '/');
    const tiny = centerBox(c, 50);
    const garden = w.query(tiny, 11).find(f => f.id === id);
    assert.equal(garden.tags.leisure, 'park');
    assert.ok(area(garden.p) > 170000);
    const box = pad(garden.box, 45);
    const scene = w.query(box, 17);
    assert.deepEqual(
      scene.find(f => f.id === id),
      garden
    );
    const parts = scene.filter(home),
      paths = parts.filter(f => f.tags.highway === 'footway');
    const trees = parts.filter(f => f.tags.natural === 'tree');
    assert.equal(new Set(parts.map(f => f.id)).size, parts.length);
    assert.ok(paths.length >= 3 && trees.length > 20);
    assert.equal(roadGraph(paths).edges.length, 0);
    const streets = scene.filter(
      f => f.kind === 'line' && f.tags.highway && !['footway', 'cycleway', 'path'].includes(f.tags.highway)
    );
    const touches = (p, f, d) => f.p.some((q, i) => i && segDist2(p, f.p[i - 1], q) < d * d);
    for (const path of paths) {
      assert.ok(streets.some(f => touches(path.p[0], f, 0.01)));
      assert.ok(path.p.slice(1).every(p => contains(p, garden.p)));
      assert.ok(dist(path.p.at(-1), c) < 0.05);
    }
    const obstacles = scene.filter(
      f => (f.tags.building || f.tags.natural === 'water') && hits(f.box, garden.box)
    );
    for (const tree of trees) {
      const p = tree.p[0];
      assert.ok(contains(p, garden.p));
      assert.ok(!paths.some(f => touches(p, f, 3.9)));
      assert.ok(!streets.some(f => touches(p, f, 12)));
      assert.ok(!obstacles.some(f => contains(p, f.p)));
    }
    const a = paths[0].p[0],
      b = paths.at(-1).p[0];
    const trip = route(w, a, b, { mode: 'walk', maxSnap: 0.02 });
    assert.ok(trip && trip.ways.length >= 2 && trip.ways.every(id => paths.some(f => f.id === id)));
    assert.deepEqual(
      w.query(tiny, 17, { display: true }).filter(home),
      parts.filter(f => hits(f.box, tiny))
    );
    assert.deepEqual(
      w.query(tiny, 14).filter(home),
      paths.filter(f => hits(f.box, tiny))
    );
    const data = extract(w, tiny, { zoom: 17 });
    assert.equal(data.features.filter(home).filter(f => f.tags.highway).length, paths.length);
    assert.match(toOSM(data), /k="highway" v="footway"/);
  });
}
test('natural woodland and pocket parks retain separate treatments', () => {
  const wild = w.query(centerBox([7551, 683], 300), 17);
  const wood = wild.find(f => f.id === 'p0/0/0/ward/8d/green');
  assert.equal(wood.tags.natural, 'wood');
  assert.ok(!wild.some(f => f.id.startsWith(wood.id + '/')));
  const small = w.query(centerBox([5854, -1748], 130), 16),
    id = 'p0/0/0/ward/5a~aaaabbab';
  assert.equal(small.find(f => f.id === id + '/use').tags.leisure, 'park');
  assert.ok(small.some(f => f.id.startsWith(id + '/walk') && f.tags.highway === 'footway'));
  assert.ok(!small.some(f => f.id.startsWith(id + '/green/')));
});
