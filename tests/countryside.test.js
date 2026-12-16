import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/world.js';
import { centerBox } from '../src/math.js';
import { transport } from '../src/network.js';

// A fixed stratified sample of ordinary road tangents, selected on the
// preceding graph. No dependency on the new relief or showcase sites.
const transects = [
  ['Halcyon', -27840, -37813, 0.470776, 0.882253],
  ['Halcyon', -32967, -34265, -0.19973, 0.979851],
  ['Halcyon', -43395, 13052, 0.064769, 0.9979],
  ['Halcyon', -39108, 5596, 0.957647, -0.287945],
  ['Halcyon', -45896, 2262, -0.475604, -0.879659],
  ['Halcyon', -2447, 35591, -0.107528, 0.994202],
  ['Viridian', -41555, -31286, -0.370645, 0.928775],
  ['Viridian', -48401, 16977, 0.674943, 0.73787],
  ['Viridian', -4435, -40492, 0.999342, 0.03627],
  ['Viridian', -19359, -34150, -0.818892, 0.573948],
  ['Viridian', 20029, 58296, 0.907569, -0.419902],
  ['Viridian', -3005, 58728, -0.245318, -0.969443],
  ['Ember-Field', 716, -36029, 0.847611, -0.530617],
  ['Ember-Field', 10036, -52361, -0.456485, -0.889731],
  ['Ember-Field', 4502, -41656, -0.801589, 0.597876],
  ['Ember-Field', 17702, -40379, 0.36989, 0.929076],
  ['Ember-Field', 35505, -3676, 0.988843, -0.148958],
  ['Ember-Field', 48037, -2131, -0.566321, 0.824185],
  ['Nacre', -55008, -1287, -0.973996, 0.226563],
  ['Nacre', -60849, 1761, -0.99984, -0.017868],
  ['Nacre', -20451, 56484, 0.653514, -0.756915],
  ['Nacre', -17581, -59252, 0.433236, 0.901281],
  ['Nacre', -14888, 59476, 0.551711, 0.834036],
  ['Nacre', -16378, 48029, -0.51087, -0.859658]
];
const range = a => Math.max(...a) - Math.min(...a);
const median = a => a.toSorted((a, b) => a - b)[Math.floor((a.length - 1) / 2)];
test('rolling lowlands register at walking, driving and skyline scales on four seeds', () => {
  const horizons = [],
    lanes = [],
    shoulders = [],
    slopes = [],
    worlds = new Map();
  for (const [seed, x, y, e, n] of transects) {
    if (!worlds.has(seed)) worlds.set(seed, new World(seed));
    const w = worlds.get(seed);
    const sample = (a, b) => w.groundAt(x + e * a - n * b, y + n * a + e * b);
    const along = Array.from({ length: 41 }, (_, i) => sample((i - 20) * 32, 0));
    const across = Array.from({ length: 41 }, (_, i) => sample(0, (i - 20) * 32));
    horizons.push(range([...along, ...across]));
    lanes.push(range(along.slice(12, 29)));
    shoulders.push(range([...along.slice(18, 23), ...across.slice(18, 23)]));
    for (let i = 1; i < along.length; i++) slopes.push(Math.abs(along[i] - along[i - 1]) / 32);
  }
  assert.ok(median(shoulders) > 3, '128 m relief ' + median(shoulders));
  assert.ok(median(lanes) > 9, '512 m road tangent ' + median(lanes));
  assert.ok(median(horizons) > 26, '1280 m relief ' + median(horizons));
  assert.ok(
    slopes.toSorted((a, b) => a - b)[Math.floor(slopes.length * 0.98)] < 0.155,
    'too many steep approaches'
  );
  assert.ok(horizons.some(h => h < 24) && horizons.some(h => h > 49), 'retain open flats and real hills');
});
test('ordinary farm country remains continuous when queried from opposite sides of a sector or an atlas crop', () => {
  const w = new World('Ember-Field');
  const p = [4502, -41656],
    window = centerBox(p, 320);
  const a = w.terrainRaster(window, 15),
    b = w.terrainRaster(centerBox(p, 940), 15);
  const i = Math.round((a.x - b.x) / a.step),
    j = Math.round((a.y - b.y) / a.step);
  for (let y = 0; y < a.height; y++) {
    const k = ((j + y) * b.width + i) * 4;
    assert.deepEqual(a.data.slice(y * a.width * 4, (y + 1) * a.width * 4), b.data.slice(k, k + 4 * a.width));
  }
  const profile = Array.from({ length: 47 }, (_, i) => w.groundAt(4480, -41728 + i * 4));
  w.grade.clear();
  for (let i = 46; i >= 0; i--) {
    const z = -41728 + i * 4;
    assert.equal(w.groundAt(4480, z), profile[i]);
    assert.ok(Math.abs(w.groundAt(4480 - 0.001, z) - w.groundAt(4480 + 0.001, z)) < 0.001);
  }
  const f = transport(w, window, 2, false).find(f => f.id === 'p0/0/-1~p1/0/-2');
  assert.equal(f.tags.highway, 'secondary');
});

test('a road cutting eases the approach to a rolling divide without moving its centreline', () => {
  const w = new World('Viridian');
  const p = [-39847.911, 40058.392],
    b = centerBox(p, 256);
  const f = transport(w, b, 0, false).find(f => f.id === 'p0/-1/1~p0/0/1');
  const sections = w.query(b, 17).filter(s => s.id.startsWith(f.id) && s.kind === 'line' && s.tags.highway);
  assert.ok(
    sections.some(f => f.pass),
    'missing surveyed cutting'
  );
  const profile = w.elevationProfile(f);
  for (const s of sections) {
    if (!s.pass) continue;
    const { path, heights } = s.structure;
    for (let i = 1; i < path.length; i++) {
      const run = Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
      assert.ok(Math.abs(heights[i] - heights[i - 1]) <= run * 0.08 + 1e-6);
    }
  }
  assert.ok(profile.samples.some(q => Math.abs(q.structure - q.ground) > 1));
});

test('the roadside inspector measures the finished hillside and excludes water and roof surfaces', () => {
  const w = new World('Ember-Field');
  const q = w.hillsideAt(4502, -41656);
  assert.ok(q && q.slope > 0.01 && q.slope < 0.1);
  assert.equal(q.elevation, w.groundAt(4502, -41656));
  assert.ok(Number.isFinite(q.relative) && Number.isFinite(q.aspect));
  assert.ok(q.position);
  assert.equal(w.hillsideAt(...w.earth.ocean.p), null);
  assert.throws(() => w.hillsideAt(NaN, 0), TypeError);
  w.clear();
  assert.deepEqual(w.hillsideAt(4502, -41656), q);
});
test('the batched hillshade follows the continuous ground across negative and positive districts', () => {
  const w = new World('Nacre'),
    field = w.grade.lowlands;
  for (const step of [0.82, 6.56, 81.0546875]) {
    const x = -12340,
      y = 42978;
    const fast = field.raster(x, y, 96, step);
    for (let j = 0; j <= 96; j += 6)
      for (let i = 0; i <= 96; i += 4) {
        const v = fast(i - 1, j - 1, 168);
        assert.ok(Math.abs(v - field.at(x + step * i, y + step * j, 168)) < 1e-8);
      }
  }
  const h = field.at(-12288, 43008, 168);
  for (let i = 0; i < 37; i++) field.at(-12288 + 6411 * i, 43008 - 63 * i, 168);
  assert.ok(field.zones.size <= 32);
  assert.equal(h, field.at(-12288, 43008, 168));
  assert.ok(Math.abs(h - field.at(-12288.001, 43008.001, 168)) < 0.001);
});
test('fresh lowland relief fades at occupied floodplains and within the surveyed town centre', () => {
  const w = new World('Halcyon');
  const [x, y] = w.home.p;
  assert.equal(w.grade.lowlands.at(x, y, 158), 0);
  let wet = 0;
  const fs = w.query([0, -18600, 5500, 0], 13, { roadsOnly: false });
  for (const f of fs)
    if (f.tags.waterway === 'river') {
      for (let i = 3; i < f.p.length; i += 31) {
        const p = f.p[i],
          t = w.terrainAt(...p);
        if (!t.water) continue;
        wet++;
        assert.ok(Math.abs(w.grade.lowlands.at(...p, t.elevation)) < 0.24);
      }
    }
  assert.ok(wet > 4);
});

test('lowland relief honours existing lease surveys and the clear spans of river bridges', () => {
  const w = new World('Halcyon');
  const expected = [-56194.356030755385, -31441.359977791173];
  // A query at walking scale can be the first contact with this district.
  w.groundAt(...expected);
  const yard = w.utilityDistrict();
  assert.deepEqual(yard.plots[0].start, expected);
  assert.ok(Math.abs(w.groundAt(...yard.junction) - yard.lane) < 0.02);
  w.clear();
  assert.deepEqual(w.utilityDistrict().plots[0].start, expected);
  const r = new World('Ember-Field'),
    p = [36460.36, -3826.91];
  for (const size of [16, 400]) {
    const deck = r.query(centerBox(p, size), 19).find(f => f.id === 'p0/0/0~p0/1/0:143/bridge/303838');
    assert.ok(deck?.tags.bridge);
    assert.equal(deck.pass, undefined, 'ordinary river bridge owns its deck and approaches');
    assert.equal(r.watercourseAt(...p)?.water, 'stream');
  }
});

test('a water crossing preserves its ramp but releases the rest of the trunk road for grading', () => {
  const w = new World('Ember-Field');
  const p = [49414.955, -37259.512],
    id = 'p0/1/-1~p0/1/0:85';
  const read = r => w.query(centerBox(p, r), 17).filter(f => f.id.startsWith(id) && f.tags.highway === 'trunk');
  const ways = read(520);
  const bridge = ways.find(f => f.id === id + '/bridge/1540413');
  const approach = ways.find(f => f.id === id + '/part/1650462/approach/0');
  const cutting = ways.find(f => f.id === id + '/part/1650462');
  assert.equal(bridge.tags.bridge, 'yes');
  assert.ok(!bridge.pass && !approach.pass && cutting.pass);
  assert.deepEqual(bridge.p.at(-1), approach.p[0]);
  assert.deepEqual(approach.p.at(-1), cutting.p[0]);
  const { path, heights } = cutting.structure;
  assert.equal(heights[0], w.groundAt(...approach.p.at(-1)));
  for (let i = 1; i < path.length; i++) {
    const run = Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
    assert.ok(Math.abs(heights[i] - heights[i - 1]) <= 0.075 * run + 1e-6);
  }
  w.clear();
  const crop = read(18).find(f => f.id === cutting.id);
  assert.deepEqual(crop.structure, cutting.structure);
});

test('rolling ground breaks short sightlines while some ordinary lowlands stay open', () => {
  const worlds = new Map(),
    rises = [];
  let hidden = 0,
    open = 0,
    far = 0;
  for (const [seed, x, y, e, n] of transects) {
    if (!worlds.has(seed)) worlds.set(seed, new World(seed));
    const w = worlds.get(seed);
    for (const [a, b] of [
      [e, n],
      [-n, e]
    ]) {
      const h = Array.from({ length: 65 }, (_, k) => w.groundAt(x + (k - 32) * 12 * a, y + (k - 32) * 12 * b));
      rises.push(Math.abs(h[32] - (h[24] + h[40]) * 0.5));
      for (const sign of [1, -1]) {
        const obscured = n => {
          const start = h[32] + 2.5,
            end = h[32 + sign * n] + 1.2;
          for (let k = 1; k < n; k++) if (h[32 + sign * k] > start + ((end - start) * k) / n) return true;
          return false;
        };
        if (obscured(16)) hidden++;
        if (obscured(32)) far++;
        else open++;
      }
    }
  }
  assert.ok(median(rises) > 0.91, 'short relief ' + median(rises));
  assert.ok(hidden >= 12 && far >= 34 && open >= 22, [hidden, far, open].join('/'));
});

test('the rural portion of a mixed secondary link is graded without moving its town frontage', () => {
  const w = new World('Ember-Field');
  const p = [4502.480895020277, -41656.132694050044],
    id = 'p0/0/-1~p1/0/-2';
  const read = r => w.query(centerBox(p, r), 17, { roadsOnly: true }).filter(f => f.id.startsWith(id));
  const fs = read(2550);
  const site = w.earthworkAt(...p, fs);
  assert.ok(site, 'a single vertex near a town must not veto kilometres of open road');
  const rural = fs.find(f => f.id === site.id);
  assert.equal(rural.pass.limit, 0.095);
  const frontage = fs.find(f => f.id === id + ':41');
  const original = transport(w, centerBox(p, 3000), 2, false).find(f => f.id === id);
  assert.deepEqual(frontage.p, original.p.slice(41, 49));
  assert.ok(!frontage.pass);
  assert.deepEqual(frontage.p.at(-1), rural.p[0]);
  const { path, heights } = rural.structure;
  for (let i = 1; i < path.length; i++) {
    const run = Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
    assert.ok(Math.abs(heights[i] - heights[i - 1]) <= run * 0.095 + 1e-6);
  }
  for (const k of [0, path.length - 1]) assert.ok(Math.abs(w.groundAt(...path[k]) - heights[k]) < 0.00001);
  w.clear();
  assert.deepEqual(w.earthworkAt(...p, read(62)), site);
});
