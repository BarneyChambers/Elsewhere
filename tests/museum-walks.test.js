import assert from 'node:assert/strict';
import test from 'node:test';
import { World, extract, roadGraph, pathfind, route } from '../src/index.js';
import { centerBox, length, dist } from '../src/math.js';

function uniqueWalks(fs) {
  const g = roadGraph(fs, { mode: 'walk' }),
    seen = new Set();
  for (const { a, b, way } of g.edges) {
    const k = Math.min(a, b) + '/' + Math.max(a, b);
    assert.ok(!seen.has(k), way + ' overlaps another museum walk');
    seen.add(k);
  }
  return g;
}

test('the museum fountains share the main walk as far as each turn', () => {
  for (const [seed, id, p, oldDistance] of [
    ['Survey-297319e3', 'p0/0/0/landmark/museum', [-917.161, -948.628], 45.14],
    ['barney', 'bay/landmark/museum', [43585.147, 293534.845], 53.82]
  ]) {
    const w = new World(seed),
      box = centerBox(p, 260),
      walks = fs => fs.filter(f => f.id.startsWith(id + '/path/'));
    const paths = walks(w.query(box, 17));
    const g = uniqueWalks(paths),
      ex = uniqueWalks(walks(extract(w, box, { zoom: 17 }).features));
    assert.equal(paths.length, 6);
    const path = n => paths.find(f => f.id === id + '/path/' + n);
    const door = path(3).p.at(-1),
      joint = path(3).p[1];
    for (const [main, branch] of [
      [path(4), path(7)],
      [path(34), path(37)]
    ]) {
      assert.deepEqual(branch.p[0], main.p[1]);
      assert.deepEqual(main.p[0], joint);
      assert.ok(+main.tags.width > +branch.tags.width);
      const tip = branch.p.at(-1);
      assert.ok(Math.abs(length(branch.p) + dist(joint, branch.p[0]) - oldDistance) < 0.01);
      for (const graph of [g, ex, uniqueWalks(walks(extract(w, centerBox(joint, 67), { zoom: 17 }).features))]) {
        assert.ok(Math.abs(pathfind(graph, joint, tip, { maxSnap: 0.05 }).metres - oldDistance) < 0.02);
      }
      const trip = route(w, door, tip, { mode: 'walk', maxSnap: 0.1, buffer: 380 });
      assert.ok(trip && Math.abs(trip.metres - dist(door, joint) - oldDistance) < 0.02);
    }
    assert.equal(roadGraph(paths).edges.length, 0);
  }
});
