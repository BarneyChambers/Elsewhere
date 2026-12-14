import test from 'node:test';
import assert from 'node:assert/strict';
import { World, extract, toOSM } from '../src/index.js';
import { centerBox, contains, lerp, dist } from '../src/math.js';
import { sheets, land } from '../src/terrain.js';
const seed = 'Survey-54a97865';
const lakes = [
  [7363678.5, 6692714.63],
  [7366358.5, 6694634.63],
  [7364878.5, 6693994.63],
  [7362878.5, 6694754.63],
  [7376198.5, 6696354.63],
  [7368158.5, 6702234.63],
  [7377718.5, 6700634.63]
];
function wet(fs, p) {
  return fs.find(g => g.tags.water && contains(p, g.p) && !g.holes?.some(h => contains(p, h)));
}
test('enclosed basins have inland habitat, terrain, rendered water and XML at street scale', () => {
  const w = new World(seed);
  for (const p of lakes) {
    const t = w.terrainAt(...p);
    assert.equal(t.biome, 'lake');
    assert.equal(t.ocean, false);
    assert.equal(t.water, 'lake');
    assert.equal(w.habitatAt(...p).biome, 'lake');
    const b = centerBox(p, 90);
    const scene = w.query(b, 17, { display: true });
    assert.equal(wet(scene, p)?.tags.water, 'lake');
    assert.ok(
      !scene.some(
        f => f.tags.amenity === 'ferry_terminal' || f.tags.man_made === 'breakwater' || f.tags.route === 'ferry'
      )
    );
    const data = extract(w, b);
    assert.equal(wet(data.features, p)?.tags.water, 'lake');
    assert.match(toOSM(data), /k="water" v="lake"/);
  }
});
test('one lake crosses four sheets without depending on cache or query order', () => {
  const w = new World(seed, { cacheScale: 0.04 });
  const points = [lakes[0], [7363718.5, 6692804.63], [7363198.5, 6692799.63], [7363198.5, 6692849.63]];
  const sample = (p, z) => wet(sheets(w, centerBox(p, 0.1), z, 'sea'), p);
  const parts = points.map(p => sample(p, 14));
  assert.equal(new Set(parts.map(g => g.id)).size, 4);
  assert.equal(new Set(parts.map(g => g.coastalLake)).size, 1);
  assert.ok(parts.every(g => g.coastalLake && g.tags.water === 'lake' && g.surface === 'basin'));
  w.clear();
  for (let i = points.length - 1; i >= 0; i--) {
    for (const p of lakes.slice(1)) w.terrainAt(...p);
    assert.deepEqual(sample(points[i], 19), parts[i]);
  }
  assert.ok(w.waterBodies.map.size <= w.waterBodies.cap);
});
test('a narrow, winding inlet through a dry-looking rim stays connected to open water', () => {
  const w = new World(seed),
    p = [7370800, 6706300];
  const passage = [p, [7371035, 6706455], [7371140, 6706460], [7409500, 6706460]];
  for (let i = 1; i < passage.length; i++) {
    const a = passage[i - 1],
      b = passage[i],
      n = Math.ceil(dist(a, b) / 2);
    for (let j = 0; j <= n; j++) assert.ok(land(w, ...lerp(a, b, j / n)) < 0);
  }
  for (const q of [p, passage.at(-1), w.earth.ocean.p]) {
    assert.equal(w.terrainAt(...q).ocean, true);
    assert.equal(w.habitatAt(...q).biome, 'ocean');
    assert.equal(wet(sheets(w, centerBox(q, 12), 17, 'sea'), q)?.tags.water, 'sea');
  }
});
