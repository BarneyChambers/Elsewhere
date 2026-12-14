import test from 'node:test';
import assert from 'node:assert/strict';
import { comparePixels, pairViews } from '../tools/compare-reviews.mjs';

test('camera comparisons allow reordered views but reject changes of location', () => {
  const a = { slug: '01-map', seed: 'Halcyon', x: 4, y: -5, z: 10, camera: '#seed=Halcyon&x=4&y=-5&z=10' };
  const b = { ...a, slug: '02-map' };
  assert.deepEqual(pairViews([a, b], [b, a]), [
    [a, a],
    [b, b]
  ]);
  for (const diff of [{ seed: 'barney' }, { x: 5 }, { y: -3 }, { z: 11 }, { camera: '' }, { slug: '03-map' }]) {
    assert.throws(() => pairViews([a], [{ ...a, ...diff }]), /Different camera/);
  }
  assert.throws(() => pairViews([a, a], [a, b]), /repeated/);
  assert.throws(() => pairViews([a], [{ ...a, slug: '../bad' }]), /Invalid/);
  assert.throws(() => pairViews([a], []), /Unequal/);
});

test('report the smallest map rectangle containing visible shifts, including isolated pixels', () => {
  const a = new Uint8Array(4 * 3 * 4),
    b = a.slice();
  b[0] = 255; // Above the map.
  b[4 * 4 + 2] = 19; // Small blue-channel shift, outside the marked region.
  b[7 * 4] = 20;
  b[9 * 4 + 1] = 90;
  assert.deepEqual(comparePixels(a, b, 4, 3, 1), { changed: 2, any: 3, peak: 90, bounds: [1, 1, 3, 2] });
  assert.equal(comparePixels(b, a, 4, 3, 2).changed, 1);
  assert.equal(comparePixels(a, a, 4, 3, 1).bounds, null);
  assert.throws(() => comparePixels(a, b, 3, 3, 1), /sizes/);
});
