import test from 'node:test';
import assert from 'node:assert/strict';
import { World, metersPerPixel, extract, toOSM } from '../src/index.js';
import {
  centerBox,
  pad,
  hits,
  area,
  centroid,
  inside,
  dist,
  segDist2,
  contains,
  ringsIntersect,
  intersection
} from '../src/math.js';
import { displayQuery } from '../src/display.js';

for (const [seed, x, y, z] of [
  ['Survey-c6bf5220', -502, 8798, 17.05],
  ['Survey-318abb3a', 7398, 1356, 16.97]
]) {
  test('private gardens fit the backs of occupied plots in ' + seed, () => {
    const w = new World(seed);
    const m = metersPerPixel(z),
      b = centerBox([x, y], 640 * m, 377.5 * m);
    const fs = w.query(pad(b, 95), 19);
    const gardens = fs.filter(
      f => f.tags.leisure === 'garden' && f.tags.access === 'private' && inside(centroid(f.p), b)
    );
    assert.ok(gardens.length >= 5);
    if (seed === 'Survey-c6bf5220') {
      for (const suffix of ['a8~abaab', 'a8~abababb', 'a8~ababbab', 'a8~abbbba', 'ae~bbabaa'])
        assert.ok(gardens.some(f => f.id.endsWith('/' + suffix + '/garden')));
      const angles = gardens.map(f => Math.atan2(f.p[1][1] - f.p[0][1], f.p[1][0] - f.p[0][0]));
      assert.ok(new Set(angles.map(a => Math.round(Math.cos(2 * a) * 10))).size >= 3);
    }
    assert.ok(new Set(gardens.map(f => Math.round(area(f.p)))).size >= 5);
    assert.ok(gardens.some(f => f.p.length > 4));
    const trees = fs.filter(f => f.id.endsWith('/garden/tree'));
    assert.ok(trees.length > 0);
    for (const f of gardens) {
      const block = fs.find(g => g.id === f.id.replace('/garden', '/use'));
      assert.ok(f.p.every(p => contains(p, block.p)));
      assert.ok(dist(centroid(f.p), centroid(block.p)) > 1);
      const tree = trees.find(t => t.id === f.id + '/tree');
      if (tree) assert.ok(contains(tree.p[0], f.p));
      let rearGap = Infinity;
      for (const g of fs) {
        if (!hits(pad(f.box, 8), g.box) || g.tags.tunnel === 'yes' || g.tags.bridge === 'yes') continue;
        if (g.tags.building)
          for (const p of f.p.slice(0, 2))
            g.p.forEach((q, i) => {
              rearGap = Math.min(rearGap, segDist2(p, q, g.p.at(i - 1)));
            });
        if (g.kind === 'area' && (g.tags.building || g.tags.natural === 'water' || g.tags.amenity === 'parking'))
          assert.ok(!ringsIntersect(f.p, g.p), g.id);
        if (g.kind === 'line' && (g.tags.waterway || g.tags.highway || g.tags.railway)) {
          assert.ok(
            g.p.every(p => !contains(p, f.p)),
            g.id
          );
          assert.ok(
            g.p.every((p, i) => !i || !f.p.some((q, j) => intersection(g.p[i - 1], p, q, f.p.at(j - 1)))),
            g.id
          );
        }
      }
      assert.ok(rearGap > 0.5 ** 2 && rearGap < 8 ** 2, f.id + ' ' + Math.sqrt(rearGap));
      const crop = pad(f.box, 3);
      const local = extract(w, crop, { zoom: 19 });
      assert.deepEqual(local.features.find(g => g.id === f.id)?.p, f.p);
      assert.match(toOSM(local), /k="leisure" v="garden"/);
      const compact = displayQuery(w, crop, 15).fs.find(g => g.id === f.id);
      assert.deepEqual(compact?.p, f.p);
    }
  });
}
