import test from 'node:test';
import assert from 'node:assert/strict';
import { World, metersPerPixel } from '../src/index.js';
import { centerBox, inside } from '../src/math.js';
import { summits } from '../src/relief.js';

const seed = 'Survey-b44b0f74',
  p = [1339889, 7457016],
  m = metersPerPixel(8.07),
  b = centerBox(p, 640 * m, 377.5 * m);

test('regional peaks are real local summits at every closer zoom', () => {
  const w = new World(seed);
  const coarse = summits(w, b, 8);
  assert.ok(coarse.length >= 8 && coarse.length < 120);
  assert.ok(coarse.some(f => f.tags['name:it']));
  assert.deepEqual(summits(w, b, 7.99), []);
  const detailed = new World(seed);
  for (const peak of coarse) {
    const at = peak.p[0],
      t = detailed.terrainAt(...at);
    assert.ok(!t.ocean && t.elevation >= 1700);
    assert.equal(String(t.elevation), peak.tags.ele);
    for (const z of [9, 10, 11, 14, 18]) {
      const matches = summits(detailed, centerBox(at, 640), z).filter(f => f.id === peak.id);
      assert.deepEqual(matches, [peak]);
    }
  }
});
test('regional selection survives pans, cache resets and tile splits', () => {
  const w = new World(seed, { cacheScale: 0.04 });
  const right = b.map((v, i) => (i === 0 ? v + m * 400 : v));
  const left = b.map((v, i) => (i === 2 ? v - m * 520 : v));
  const all = summits(w, b, 8);
  const group = fs => Object.fromEntries(fs.map(f => [f.id, f]));
  for (const slice of [right, left]) {
    w.clear();
    assert.deepEqual(group(summits(w, slice, 8)), group(all.filter(f => inside(f.p[0], slice))));
  }
});
test('flat starting plains and deep water remain free of regional peaks', () => {
  const w = new World('Halcyon');
  for (const at of [[0, 0], w.earth.ocean.p]) assert.deepEqual(summits(w, centerBox(at, 50000), 8), []);
});
