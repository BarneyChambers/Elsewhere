import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/world.js';
import { centerBox, hash } from '../src/math.js';
import { transport } from '../src/network.js';
import { weathering } from '../src/weathering.js';

test('wind, resistant strata and dry channels survive zoom and seed changes', () => {
  const samples = [];
  for (const seed of ['Sorrel-1UOCYIS', 'Viridian', 'Halcyon']) {
    const s = hash(seed), counts = { wash: 0, stone: 0, bench: 0, dune: 0 };
    const out = {};
    for (let x = -960; x <= 960; x += 16) for (let z = -640; z <= 640; z += 16) {
      const f = weathering(s, x, z, out);
      assert.equal(f, out);
      for (const k in counts) {
        assert.ok(f[k] >= 0 && f[k] <= 1, k);
        if (f[k] > 0.62) counts[k]++;
      }
      if (f.wash > 0.8) assert.ok(f.dune < 0.2 && f.stone < 0.33);
    }
    for (const n of Object.values(counts)) assert.ok(n > 65 && n < 5200, JSON.stringify(counts));
    const x = -(2 ** 36), y = 2 ** 35;
    const f = weathering(s, x, y);
    samples.push(f);
    const q = weathering(s, x + 0.001, y - 0.001);
    for (const k in counts) assert.ok(Math.abs(f[k] - q[k]) < 0.001);
    assert.deepEqual(weathering(s, x, y), f);
  }
  assert.notDeepEqual(samples[0], samples[1]);
  assert.notDeepEqual(samples[1], samples[2]);
});

test('the Tirta Harapan desert has actual incisions and raised beds west of the last streets', () => {
  const w = new World('Sorrel-1UOCYIS'), offsets = [], points = [];
  // Four by six 128 m sectors immediately west and north of the camera.
  for (let x = 5191360; x < 5191872; x += 16) for (let z = -9859904; z < -9859136; z += 16) {
    const t = w.terrainAt(x, z);
    assert.equal(t.biome, 'desert');
    const h = w.grade.localGrade(x, z, t, true);
    const delta = w.grade.hills.weather(x, z, h, t.moisture, t.temperature);
    assert.equal(w.grade.fine(x / 16, z / 16), h + w.grade.hills.at(x, z) + delta);
    offsets.push(delta);
    if (Math.abs(delta) > 3) points.push([x, z, w.groundAt(x, z)]);
  }
  assert.ok(Math.min(...offsets) < -1.1 && Math.max(...offsets) > 4);
  assert.ok(points.length > 30);
  w.clear();
  for (const [x, z, h] of points.reverse()) assert.equal(w.groundAt(x, z), h);
});

test('settlement centres, channel beds and road alignments retain their established grades', () => {
  const w = new World('Halcyon');
  const wear = p => w.grade.hills.weather(...p, 128, 0.08, 0.79);
  assert.equal(wear(w.home.p), 0);
  const b = centerBox([-27840, -37813], 340);
  const ways = transport(w, b, 2, false);
  let checked = 0;
  for (const f of ways) for (const p of f.p) {
    if (p[0] < b[0] || p[0] > b[2] || p[1] < b[1] || p[1] > b[3]) continue;
    assert.equal(wear(p), 0);
    checked++;
  }
  assert.ok(checked > 1);
  const crossing = [-1163.96, -852.8];
  assert.ok(w.watercourseAt(...crossing));
  assert.equal(wear(crossing), 0);
});

test('a moving 3 km grade survey reuses the overlap, checks wrapping coordinates and clears on reload', () => {
  const w = new World('Windward basins');
  const g = w.grade;
  let calls = 0;
  const height = (x, z) => x * .37 - z * .19;
  g.sample = (x, z) => {
    calls++;
    return height(x, z);
  };
  const left = 324410, north = -616285;
  function sweep(offset) {
    for (let j = 0; j < 128; j++) for (let i = 0; i < 192; i++) {
      const x = left + i + offset, z = north + j;
      assert.equal(g.fine(x, z), height(x * 16, z * 16));
    }
  }
  sweep(0);
  sweep(16);
  sweep(0);
  // Only the 256 m strip beyond the leading edge needs to be sampled.
  assert.equal(calls, 208 * 128);
  for (const [x, z] of [[0, 0], [256, 0], [0, -256], [0, 0],
    [left + 256, north], [left, north + 256], [left, north], [-1, -1], [255, 255], [-1, -1]]) {
    assert.equal(g.fine(x, z), height(x * 16, z * 16));
  }
  g.clear();
  g.sample = () => -7;
  assert.equal(g.fine(left, north), -7);
  assert.equal(g.fine(-1, -1), -7);
});
