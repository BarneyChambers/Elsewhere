import test from 'node:test';
import assert from 'node:assert/strict';
import { inventory } from '../tools/feature-inventory.mjs';

test('tag inventory counts windows once per key or kind and ignores empty and off-screen tags', () => {
  const sample = (tags, x = 1) => ({ box: [x, 1, x + 1, 2], tags });
  const cafe = sample({ amenity: 'cafe', name: 'Arcade', shop: null, ref: '' });
  const window = {
    seed: 'one',
    bounds: [0, 0, 4, 4],
    features: [cafe, cafe, sample({ amenity: 'pub' }), sample({ highway: 'track' }, 6)]
  };
  const result = inventory([window, { seed: 'one', features: [cafe] }, { seed: 'two', features: [] }]);
  assert.deepEqual(result, {
    seeds: 2,
    windows: 3,
    keys: { amenity: 2, name: 2 },
    values: { 'amenity=cafe': 2, 'amenity=pub': 1 }
  });
});
