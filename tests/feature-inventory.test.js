import test from 'node:test';
import assert from 'node:assert/strict';
import { cameraInventory, inventory } from '../tools/feature-inventory.mjs';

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

test('parallel coverage preserves repeated cameras, nonadjacent seeds and the serial inventory', async () => {
  const camera = seed => ({ seed, p: [0, 0], z: 9, r: 1500 });
  const sites = [camera('One'), camera('One'), camera('Two'), camera('One')];
  const serial = await cameraInventory(sites, 1);
  assert.equal(serial.windows, 4);
  assert.equal(serial.seeds, 2);
  assert.ok(Object.keys(serial.keys).length);
  assert.deepEqual(await cameraInventory(sites, 2), serial);
  await assert.rejects(cameraInventory(sites, 0), /workers/);
  await assert.rejects(cameraInventory([camera('One'), { seed: 'Two' }], 2), /Invalid camera bounds/);
});

test('camera partitions preserve cache boundaries, count distinct seeds and reject incomplete data', async () => {
  const { cameraRuns, mergeInventories, surveySites } = await import('../tools/feature-inventory.mjs');
  const sites = ['A', 'A', 'B', 'A'].map(seed => ({ seed }));
  assert.deepEqual(cameraRuns(sites).map(group => group.length), [2, 1, 1]);
  const parts = sites.map((site, i) => inventory([{ ...site, features: [{ tags: { highway: i ? 'track' : 'road' } }] }]));
  const result = mergeInventories(parts, 4, sites.map(site => site.seed));
  assert.deepEqual(result, { windows: 4, seeds: 2, keys: { highway: 4 }, values: { 'highway=road': 1, 'highway=track': 3 } });
  assert.throws(() => mergeInventories(parts.slice(1), 4, ['A', 'B']), /Incomplete/);
  assert.equal(surveySites(7).length, 201);
});
