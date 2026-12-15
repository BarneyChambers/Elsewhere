import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/world.js';
import { coastalPlaces } from '../src/coast.js';
import { BuiltGround } from '../src/grade.js';
import { add, dist } from '../src/math.js';

test('coastal town approaches rise gradually from the quays and remain stable after a cache reset', () => {
  for (const [seed, id] of [
    ['barney', 'cape/0'],
    ['Salt-1XQQGTC', 'cape/5'],
    ['Halcyon', 'bay']
  ]) {
    const w = new World(seed);
    const town = coastalPlaces(w).find(s => s.id === id);
    const { shore, u } = town.coast;
    const at = d => add(shore, u, -d);
    const sea = at(-94);
    assert.equal(w.terrainAt(...sea).ocean, true);
    assert.equal(w.groundAt(...sea), 0);
    const ramp = Array.from({ length: 30 }, (_, i) => at(40 + 16 * i));
    const levels = ramp.map(p => w.groundAt(...p));
    assert.ok(levels[0] > 0 && levels[0] < 5);
    for (let i = 1; i < ramp.length; i++) {
      const slope = Math.abs(levels[i] - levels[i - 1]) / dist(ramp[i], ramp[i - 1]);
      assert.ok(slope < 0.1, seed + ' ' + id + ' grade ' + slope);
    }
    assert.ok(levels.at(-1) > levels[0] + 2);
    w.grade.clear();
    assert.deepEqual(ramp.reverse().map(p => w.groundAt(...p)), levels.reverse());
  }
});

test('the Ash waterfront eases back to the original inland surface outside the town', () => {
  const w = new World('Ash-JHQNUG');
  const p = [-10684138.9, 909846.6];
  const at = d => add(p, [-0.72, 0.694], d);
  const first = w.groundAt(...p);
  assert.ok(first > 0 && first < 5);
  assert.ok(Math.abs(w.groundAt(...at(64)) - first) < 3);
  // Remove coastal influences for an independent reference at the inland end.
  const inland = new BuiltGround(w);
  inland.towns = (x, y) => w.grade.towns(x, y).filter(t => !t.port);
  for (let d = 8000; d <= 8500; d += 32) {
    const q = at(d);
    assert.equal(w.groundAt(...q), inland.height(...q));
  }
});
