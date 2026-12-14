import assert from 'node:assert/strict';
import test from 'node:test';
import { World, extract, toOSM, metersPerPixel } from '../src/index.js';
import { centerBox, centroid, contains, dist, hits, overlaps, pad, area, segDist2 } from '../src/math.js';

const seed = 'Survey-ae7c4dfd',
  scale = metersPerPixel(14.98);
const runs = [
  [seed, centerBox([-34080, -24962], scale * 640, scale * 377.5), 12],
  ['barney', centerBox([18209, 19440], 2700, 2100), 18]
];

function crosses(ring, g) {
  return g.kind === 'area' ? overlaps(ring, g.p) : g.p.some((q, i) => i > 0 && overlaps(ring, [g.p[i - 1], q]));
}

for (const [s, b, count] of runs)
  test('farm buildings fit distinct dry yards with a clear central lane in ' + s, () => {
    const w = new World(s),
      fs = w.query(pad(b, 150), 18);
    const yards = fs.filter(f => f.tags.landuse === 'farmyard' && hits(f.box, b));
    assert.equal(yards.length, count);
    const sizes = new Set(),
      barns = new Set(),
      houses = new Set(),
      counts = new Set(),
      types = new Set(),
      driveShapes = new Set();
    let tracks = 0;
    for (const f of yards) {
      const parts = fs.filter(k => k.id.startsWith(f.id + '/')),
        buildings = parts.filter(g => g.tags.building);
      const house = buildings.find(k => k.tags.building === 'farm'),
        barn = buildings.find(k => k.tags.building === 'barn');
      const trees = parts.filter(g => g.tags.natural === 'tree'),
        lane = parts.find(g => g.tags.highway);
      assert.ok(house.tags['addr:housenumber'] && house.tags['addr:street']);
      assert.ok(lane?.tags.highway === 'track' || lane?.tags.access === 'private');
      if (lane.tags.highway === 'track') tracks++;
      else driveShapes.add(lane.p.length);
      assert.ok(
        fs.some(
          g =>
            g !== lane &&
            g.tags.highway &&
            g.kind === 'line' &&
            !g.tags.bridge &&
            g.p.some((p, i) => i > 0 && segDist2(lane.p[0], g.p[i - 1], p) < 1e-6)
        ),
        f.id
      );
      sizes.add(Math.round(area(f.p)));
      houses.add(Math.round(area(house.p)));
      barns.add(Math.round(area(barn.p)));
      counts.add(buildings.length);
      types.add(f.p.length);
      for (const g of fs) {
        if (g === f || !hits(g.box, f.box) || g.id.startsWith(f.id + '/')) continue;
        if (
          g.tags.railway ||
          g.tags.waterway ||
          g.tags.natural === 'water' ||
          g.tags.highway ||
          g.tags.building ||
          g.tags.landuse === 'farmyard' ||
          g.tags.barrier
        )
          assert.ok(!crosses(f.p, g), f.id + ' vs ' + g.id);
      }
      for (const g of buildings) {
        assert.ok(g.p.every(p => contains(p, f.p)));
        for (const k of parts) if (g !== k) assert.ok(!crosses(g.p, k), g.id);
        for (const tree of trees) assert.ok(!contains(tree.p[0], g.p));
      }
      for (const tree of trees) {
        const a = tree.p[0];
        assert.ok(contains(a, f.p));
        assert.ok(lane.p.every((q, i) => !i || segDist2(a, lane.p[i - 1], q) > 9));
        assert.ok(trees.every(t => t === tree || dist(a, t.p[0]) > 4));
      }
    }
    assert.ok([sizes, houses, barns].every(set => set.size >= count * 0.9));
    assert.ok(types.size >= 2 && counts.size >= 2 && driveShapes.size >= 2);
    assert.ok(tracks >= count / 3);
  });

test('a river and a shared frontage leave room for two smaller holdings with independent access', () => {
  const w = new World(seed),
    fs = w.query(runs[0][1], 18);
  const id = 'p2/-8/-6~p2/-9/-6/farm';
  for (const [n, streetNo, access] of [
    [6, '66', 'drive'],
    [7, '73', 'track'],
    [8, '86', 'drive']
  ]) {
    const yard = fs.find(f => f.id === id + n),
      c = centroid(yard.p),
      b = centerBox(c, 90);
    assert.equal(area(yard.p) < 2000, n !== 8);
    const narrow = new World(seed).query(b, 14);
    for (const suffix of ['', '/house', '/barn', '/' + access]) {
      const way = id + n + suffix;
      assert.deepEqual(
        narrow.find(f => f.id === way),
        fs.find(f => f.id === way)
      );
    }
    const house = fs.find(f => f.id === yard.id + '/house');
    assert.equal(house.tags['addr:housenumber'], streetNo);
    const ex = extract(new World(seed), b, { zoom: 18 });
    assert.ok(ex.features.some(f => f.id === yard.id && f.tags.landuse === 'farmyard'));
    assert.ok(toOSM(ex).includes('k="addr:housenumber" v="' + streetNo + '"'));
  }
});
