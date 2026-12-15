import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/index.js';
import { centerBox } from '../src/math.js';
import { displayQuery, displayTransfer } from '../src/display.js';

test('detached neighbourhood frames keep visible string order when resident slots are reused', () => {
  const world = new World('Halcyon');
  const cache = world.displayBlocks;
  cache.cap = 7;
  const first = centerBox([-188466, 293757], 650);
  const snapshot = b => {
    const result = displayQuery(world, b, 14);
    const copy = structuredClone(result, { transfer: displayTransfer(result) });
    assert.equal(result.houses.props.byteLength, 0);
    assert.ok(cache.map.size <= cache.cap);
    const counts = new Map();
    for (const block of cache.map.values()) {
      for (const key of block.attributes) if (key) counts.set(key, (counts.get(key) || 0) + 1);
    }
    assert.equal(cache.dictionary.size, counts.size);
    for (const [key, n] of counts) {
      const item = cache.slots[key];
      assert.equal(item.refs, n);
      assert.equal(cache.dictionary.get(item.value), item);
    }
    return copy.houses;
  };
  const baseline = snapshot(first);
  assert.ok(baseline.count > 30);
  for (let i = 1; i <= 6; i++) snapshot(centerBox([-188466 + 645 * i, 293757 - 234 * i], 650));
  assert.deepEqual(snapshot(first), baseline);
  // A large view releases its indices after the packet has been built.
  const wide = snapshot(centerBox([-188466, 293757], 7050, 4210));
  assert.ok(wide.strings.length > 4096);
  assert.equal(cache.slots.length, cache.dictionary.size + 1);
  assert.equal(cache.free, 0);
  assert.deepEqual(snapshot(first), baseline);
  world.clear();
  assert.equal(cache.dictionary.size, 0);
  assert.equal(cache.slots.length, 1);
  assert.deepEqual(snapshot(first), baseline);
});
