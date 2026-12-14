import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/index.js';
import { coastalCeiling, continentalField, coastRay } from '../src/geography.js';
import { naturalTerrain, passHeight } from '../src/relief.js';
import { transport } from '../src/network.js';
import { centerBox, dist, along, add, random } from '../src/math.js';

test('early coastal bounds only skip detail above the effective terrain limit', () => {
  const r = random(9205);
  let shortcuts = 0;
  for (const seed of ['Halcyon', 'Survey-e2aaec5f', 'Survey-b44b0f74', 'barney']) {
    const w = new World(seed);
    for (let i = 0; i < 1600; i++) {
      const [x, y] = i < 800 ? [r(-50e6, 50e6), r(-50e6, 50e6)] : w.earth.bay.p.map(c => c + r(-250000, 250000));
      const limit = r(35, 6000);
      const exact = coastalCeiling(w, x, y);
      const capped = coastalCeiling(w, x, y, limit);
      if (exact === capped) continue;
      shortcuts++;
      assert.equal(capped, limit);
      assert.ok(exact >= limit, seed + ' ' + x + ',' + y);
    }
  }
  assert.ok(shortcuts > 0);
});

// Fixed locations from the original 500 m road surveys. Also survey the
// current alignments so that a change in route cannot conceal a terrain bug.
const coasts = [
  {
    seed: 'Survey-e2aaec5f',
    way: 'p1/407/225~p1/407/226',
    at: 4000,
    ends: [
      [6389123.41, 3531650.74],
      [6394680.31, 3553500.38]
    ],
    ground: [
      [6389323.91, 3535312.22],
      [6389398.01, 3535379.06],
      [6389428.37, 3535472.13],
      [6389417.11, 3535520.3],
      [6389385.2, 3535614.73],
      [6389411.33, 3535707.51],
      [6389446.51, 3535742.12]
    ]
  },
  {
    seed: 'Survey-11ebd6b4',
    way: 'p1/960/1145~p1/961/1146',
    at: 9000,
    ends: [
      [15073394.94, 17976889.6],
      [15081436.36, 17986312.07]
    ],
    ground: [
      [15078630.18, 17984084.52],
      [15078653.98, 17984181.56],
      [15078686.51, 17984276.03],
      [15078705.97, 17984322.04],
      [15078753.29, 17984410.03],
      [15078810.21, 17984492.1],
      [15078842, 17984530.62]
    ]
  }
];
test('coastal roads approach sea level without inheriting cliffs from small inlets', () => {
  for (const { seed, way, at, ends, ground } of coasts) {
    const w = new World(seed),
      mid = ground[3];
    const f = transport(w, centerBox(mid, 2600), 1).find(f => f.id === way);
    assert.ok(f && !f.tags.bridge && !f.tags.tunnel);
    assert.ok(dist(f.p[0], ends[0]) < 0.02 && dist(f.p.at(-1), ends[1]) < 0.02);
    for (const points of [ground, Array.from({ length: 11 }, (_, i) => along(f.p, at + i * 50))]) {
      const elevations = points.map(p => {
        const t = w.terrainAt(...p);
        assert.ok(!t.water && !t.ocean && t.elevation > 0);
        assert.ok(Math.abs(t.elevation - passHeight(w, p, true, true)) < 6);
        return t.elevation;
      });
      const change = Math.max(...elevations) - Math.min(...elevations);
      assert.ok(change > 8 && change < 75, way);
      for (let i = 1; i < points.length; i++)
        assert.ok(Math.abs(elevations[i] - elevations[i - 1]) < 0.21 * dist(points[i], points[i - 1]) + 1);
      w.clear();
      assert.deepEqual(
        [...points]
          .reverse()
          .map(p => w.terrainAt(...p).elevation)
          .reverse(),
        elevations
      );
    }
    const ray = coastRay(w, mid, [1, 0], 12000, 40);
    assert.ok(ray);
    const land = add(ray.shore, ray.u, -0.1),
      wet = add(ray.shore, ray.u, 0.1);
    assert.ok(coastalCeiling(w, ...land) > 0 && coastalCeiling(w, ...wet) < 0);
    assert.ok(passHeight(w, wet, true, true) < 0);
    for (const p of [land, wet]) assert.equal(naturalTerrain(w, ...p).elevation, 0);
  }
  const inland = [6362966.773646839, 3499114.535253127],
    w = new World(coasts[0].seed);
  assert.equal(naturalTerrain(w, ...inland).elevation, 2072);
  assert.equal(passHeight(w, inland, true, true), passHeight(w, inland, true, false));
});
test('shore gradient limits agree with the sign of the detailed coast through local blends', () => {
  const r = random(94327);
  for (const seed of ['barney', 'Independent shoreline 11', 'Halcyon']) {
    const w = new World(seed);
    const { head, bay, cape, ocean } = w.earth;
    for (const [frame, scale] of [
      [head, 89000],
      [bay, 185000],
      [cape, 1130000],
      [ocean, 2550000]
    ]) {
      for (let n = 0; n < 340; n++) {
        const p = frame.at((r() * 2 - 1) * scale, (r() * 2 - 1) * scale);
        const h = coastalCeiling(w, ...p);
        assert.ok(Number.isFinite(h));
        assert.equal(Math.sign(h), Math.sign(continentalField(w, ...p)));
      }
    }
  }
  // An outer shelf can be smoother than the cove field. Preserve that limit
  // when discarding finer octaves as well as in the full coastline.
  const w = new World('Independent shoreline 11');
  const pair = [
    [-913293.25, 17050098.51],
    [-913064.58, 17049653.86]
  ].map(p => naturalTerrain(w, ...p).elevation);
  assert.ok(Math.abs(pair[0] - pair[1]) < 85);
});
test('hillshade is continuous between cached shore tiles in overlapping windows', () => {
  const w = new World(coasts[1].seed, { cacheScale: 0.05 }),
    p = coasts[1].ground[3];
  for (const z of [11, 13, 16]) {
    const step = 100000 / 2 ** z;
    const a = w.terrainRaster(centerBox(p, 356 * step, 219 * step), z);
    w.clear();
    const b = w.terrainRaster(centerBox(add(p, [-1, 1], 39 * step), 172 * step, 105 * step), z);
    const x = Math.round((b.x - a.x) / a.step),
      y = Math.round((b.y - a.y) / a.step);
    assert.ok(x > 0 && y > 0 && a.step === b.step);
    for (let j = 0; j < b.height; j++) {
      const s = ((y + j) * a.width + x) * 4;
      assert.deepEqual(
        a.data.subarray(s, s + 4 * b.width),
        b.data.subarray(j * 4 * b.width, (j + 1) * 4 * b.width)
      );
    }
  }
});

test('the shading has no periodic stripes at the coastal sampling interval', () => {
  const w = new World(coasts[1].seed),
    p = coasts[1].ground[3];
  for (const [z, period] of [
    [13.35, 4],
    [15.35, 8]
  ]) {
    const scale = 100000 / 2 ** z;
    const { data, width, height, step, x, y } = w.terrainRaster(centerBox(p, 640 * scale, 377.5 * scale), z);
    const originX = Math.round(x / step),
      originY = Math.round(y / step);
    const sums = Array.from({ length: period }, () => [0, 0]);
    // A seam makes one row or column in each period consistently brighter
    // than its neighbours. Ignore the colour changes at biome boundaries.
    function measure(offset, delta, index) {
      const d = Math.abs(data[offset] - data[offset - delta]);
      if (d > 22) return;
      const cells = sums[((index % period) + period) % period];
      cells[0] += d;
      cells[1]++;
    }
    for (let j = 1; j < height; j++)
      for (let i = 1; i < width; i++) {
        const offset = 4 * (j * width + i) + 1;
        measure(offset, 4, originX + i);
        measure(offset, 4 * width, originY + j);
      }
    const mean = sums.map(([value, n]) => value / n);
    assert.ok(Math.min(...mean) > 0.4 && Math.max(...mean) < Math.min(...mean) * 1.35);
  }
});
