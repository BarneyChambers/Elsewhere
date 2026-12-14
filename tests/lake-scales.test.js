import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { World, extract, toOSM } from '../src/index.js';
import { displayQuery } from '../src/display.js';
import { centerBox, contains } from '../src/math.js';
import { sheets } from '../src/terrain.js';
import { drawCamera } from '../tools/survey-locations.mjs';

const wet = (fs, p) => fs.find(f => f.tags.water && contains(p, f.p) && !f.holes?.some(h => contains(p, h)));

test('lakes keep one component and water classification through coarse and fine maps and XML', () => {
  for (const [seed, p] of [
    ['Survey-5dc759cf', [3584652, -12483109]],
    ['Survey-54a97865', [7363678.5, 6692714.63]]
  ]) {
    const w = new World(seed),
      b = centerBox(p, 60);
    assert.equal(w.terrainAt(...p).water, 'lake');
    const component = wet(sheets(w, b, 19, 'sea'), p).coastalLake;
    for (const z of [12, 13, 14, 19]) {
      const polygon = wet(displayQuery(w, b, z).fs, p);
      assert.equal(polygon?.coastalLake, component);
      assert.equal(polygon.tags.water, 'lake');
      const data = extract(w, b, { zoom: z });
      assert.equal(wet(data.features, p)?.tags.water, 'lake');
      assert.match(toOSM(data), /k="water" v="lake"/);
    }
  }
});

test('coarse lakes join across sheets but the neighbouring inlet remains sea', () => {
  const w = new World('Survey-54a97865', { cacheScale: 0.05 }),
    left = [7363198.5, 6692799.63],
    right = [7363678.5, 6692714.63],
    inlet = [7370800, 6706300];
  const sample = (p, z) => wet(sheets(w, centerBox(p, 1), z, 'sea'), p);
  for (const z of [12, 13, 14, 19]) {
    const a = sample(left, z),
      b = sample(right, z);
    assert.ok(a.coastalLake && a.id !== b.id);
    assert.equal(a.coastalLake, b.coastalLake);
    assert.equal(sample(inlet, z).tags.water, 'sea');
    assert.equal(sample(w.earth.ocean.p, z).tags.water, 'sea');
    w.clear();
    assert.deepEqual(sample(right, z), b);
    assert.deepEqual(sample(left, z), a);
  }
});
test('survey cameras distinguish a harbour on a lake from a marine shore and retain historical coordinates', () => {
  const archived = JSON.parse(readFileSync(new URL('../docs/reviews/09/locations.json', import.meta.url)))
    .picks[5];
  assert.equal(archived.camera, '#seed=Survey-5dc759cf&x=3584652&y=-12483109&z=12.75');
  assert.equal(new World(archived.seed).terrainAt(archived.x, archived.y).water, 'lake');
  for (const round of [9, 10, 11]) {
    const camera = drawCamera(round, 5);
    assert.equal(camera.category, 'coast');
    assert.ok(camera.site.offshore && !camera.fallback);
    const w = new World(camera.seed);
    assert.ok(w.terrainAt(...camera.site.offshore).ocean);
    assert.equal(camera.ocean, w.terrainAt(camera.x, camera.y).ocean);
    assert.deepEqual(drawCamera(round, 5), camera);
    if (round === 9) assert.notEqual(camera.camera, archived.camera);
  }
});
