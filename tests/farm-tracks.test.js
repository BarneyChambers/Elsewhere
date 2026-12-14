import test from 'node:test';
import assert from 'node:assert/strict';
import { World, roadGraph, pathfind } from '../src/index.js';
import { centerBox, pad, hits, intersection, contains, dist, segDist2 } from '../src/math.js';

function crosses(track, f) {
  if (!hits(track.box, f.box)) return false;
  if (f.kind === 'area' && contains(track.p[0], f.p)) return true;
  return track.p
    .slice(1)
    .some((b, i) =>
      f.p.some(
        (c, j) =>
          (f.kind === 'area' || j + 1 < f.p.length) && intersection(track.p[i], b, c, f.p[(j + 1) % f.p.length])
      )
    );
}
const tracks = features => features.filter(f => f.tags.highway === 'track');
test('agricultural tracks run from a road to a real field corner and avoid obstacles', () => {
  for (const [seed, box] of [
    ['Survey-8d8afa50', centerBox([-6695, -23010], 4909, 2896)],
    ['Survey-fc3c2768', centerBox([-8789, 21067], 3240, 1911)]
  ]) {
    const w = new World(seed);
    const all = w.query(pad(box, 480), 14);
    const lanes = tracks(all).filter(f => hits(f.box, box));
    assert.ok(lanes.length);
    const roads = all.filter(
      f => ['unclassified', 'tertiary', 'secondary', 'primary'].includes(f.tags.highway) && !f.tags.bridge
    );
    const obstacles = all.filter(
      f =>
        f.tags.building ||
        f.tags.natural === 'water' ||
        f.tags.waterway ||
        f.tags.aeroway === 'aerodrome' ||
        f.tags.landuse === 'military' ||
        ['motorway', 'motorway_link'].includes(f.tags.highway)
    );
    const fields = all.filter(f => f.surface === 'field' && f.tags.landuse !== 'forest');
    for (const f of lanes) {
      const root = f.id.endsWith('/spur') ? all.find(g => g.id === f.id.slice(0, -5)) : f;
      assert.ok(root && root.tags.highway === 'track', f.id);
      assert.ok(
        roads.some(g => g.p.slice(1).some((q, i) => segDist2(root.p[0], g.p[i], q) < 1e-6)),
        f.id
      );
      if (root !== f) {
        assert.ok(root.p.some(p => dist(p, f.p[0]) < 0.001));
        const graph = roadGraph([root, f], { mode: 'walk' });
        const walk = pathfind(graph, root.p[0], f.p.at(-1), { maxSnap: 0.01 });
        assert.deepEqual(walk.ways, [root.id, f.id]);
      }
      assert.ok(
        fields.some(g => g.p.some(p => dist(f.p.at(-1), p) < 0.01)),
        f.id
      );
      assert.ok(!obstacles.some(g => crosses(f, g)), f.id);
    }
    const snapshot = list => list.map(f => [f.id, f.p]).sort(([a], [b]) => a.localeCompare(b));
    assert.deepEqual(snapshot(tracks(new World(seed).query(box, 13))), snapshot(lanes));
    const end = lanes[0].p.at(-1);
    const piece = new World(seed).query(centerBox(end, 10), 15).find(f => f.id === lanes[0].id);
    assert.deepEqual(piece, lanes[0]);
  }
});
