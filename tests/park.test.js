import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/index.js';
import { contains, dist, segDist2, centerBox, inside, pad } from '../src/math.js';

test('park trees respect paths, benches, play areas and adjoining trees across query boundaries', () => {
  const w = new World('Survey-6fa9cce3');
  const park = w
    .query(centerBox([78, 186], 150), 18)
    .find(f => f.tags.leisure === 'park' && contains([78, 186], f.p));
  assert.ok(park);
  const prefix = park.id.slice(0, -3);
  const features = w.query(pad(park.box, 16), 18).filter(f => f.id.startsWith(prefix));
  const trees = features.filter(f => f.tags.natural === 'tree');
  const walks = features.filter(f => f.tags.highway === 'footway');
  assert.ok(walks.length >= 2);
  assert.ok(trees.length >= 10);
  for (const [i, t] of trees.entries()) {
    const p = t.p[0];
    assert.ok(contains(p, park.p));
    for (const path of walks)
      for (let j = 1; j < path.p.length; j++) assert.ok(segDist2(p, path.p[j - 1], path.p[j]) >= 4);
    for (const feature of features) {
      if (feature.tags.amenity === 'bench') assert.ok(dist(p, feature.p[0]) >= 2);
      if (feature.tags.leisure === 'playground') assert.ok(!contains(p, feature.p));
    }
    for (const other of trees.slice(i + 1)) assert.ok(dist(p, other.p[0]) >= 3);
  }
  const window = centerBox(trees[0].p[0], 35);
  w.clear();
  const part = w.query(window, 16).filter(f => f.id.startsWith(prefix) && f.tags.natural === 'tree');
  assert.deepEqual(
    part,
    trees.filter(f => inside(f.p[0], window))
  );
});
