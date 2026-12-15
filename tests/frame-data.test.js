import test from 'node:test';
import assert from 'node:assert/strict';
import { RecentMaps, mapPatch, resolveMapPatch } from '../app/frame-data.js';
import { World } from '../src/world.js';
import { centerBox } from '../src/math.js';
import { displayQuery } from '../src/display.js';

test('a map patch preserves order, repeated IDs, changed tags, holes and precise coordinates', () => {
  const a = { id: 'a', tags: { name: '¡Plaza!', level: 1 }, p: [[100.5, -21.5]], holes: [[[1, 2]]] };
  const b = { id: 'b', p: [[1, 2]], tags: { name: '市场' } };
  const base = [a, b, { id: 'old' }];
  const next = [
    structuredClone(b),
    { ...a, tags: { ...a.tags, level: 2 } },
    { ...a, holes: [[[1, 3]]] },
    { ...a, p: [[100.5, -21.50000001]] },
    { id: 'new' },
    structuredClone(a),
    { ...b, p: new Float64Array([1, 2]) }
  ];
  const delta = mapPatch(base, next);
  assert.deepEqual(delta.map(v => typeof v === 'number' ? v : null), [1, null, null, null, null, 0, null]);
  assert.deepEqual(resolveMapPatch(base, structuredClone(delta)), next);
  assert.throws(() => resolveMapPatch([], [0]), /Missing map feature/);
});

test('worker references reconstruct the full native display records over a pan and a reversal', () => {
  const world = new World('Halcyon');
  let last = [], received = [], reused = 0;
  for (const x of [0, 112, 256, 112, 0]) {
    const { fs } = displayQuery(world, centerBox([x, -165], 386, 322), 17.4);
    const patch = mapPatch(last, fs);
    reused += patch.filter(v => typeof v === 'number').length;
    received = resolveMapPatch(received, structuredClone(patch));
    assert.deepEqual(received, structuredClone(fs));
    last = fs;
  }
  assert.ok(reused > 50);
});

test('only complete frames at the same camera, zoom, size and device scale can be restored', () => {
  const cache = new RecentMaps(80000);
  const item = x => ({ cam: { x, y: 8, w: 100, h: 100, z: 15.6 }, canvas: { width: 100, height: 100 }, scale: 1, fs: [] });
  const first = item(0), second = item(1), third = item(2);
  cache.put(first);
  cache.put(second);
  cache.put({ ...third, preview: true });
  assert.equal(cache.take(third.cam, 1, 0), null);
  cache.put(third);
  assert.equal(cache.take(first.cam, 1, 0), null);
  assert.equal(cache.take({ ...second.cam, w: 99 }, 1, 0), null);
  assert.equal(cache.take({ ...second.cam, z: 15.601 }, 1, 0), null);
  assert.equal(cache.take(second.cam, 2, 0), null);
  assert.equal(cache.take({ ...second.cam, x: 1 + 1e-9 }, 1, 1e-8), second);
  assert.equal(cache.take(second.cam, 1, 0), null);
  cache.clear();
  assert.equal(cache.take(third.cam, 1, 0), null);
  cache.put({ ...third, canvas: { width: 400, height: 400 } });
  assert.equal(cache.take(third.cam, 1, 0), null);
});
