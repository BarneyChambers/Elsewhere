import test from 'node:test';
import assert from 'node:assert/strict';
import { GENERATOR_ID } from '../src/revision.js';
import { sectorId, sectorIndex, worldContract, worldIdentity } from '../src/world-contract.js';

test('network worlds use a specific atlas, generation parameters and centred sectors', () => {
  assert.ok(worldContract.includes(GENERATOR_ID));
  const game = { seed: 'Rye', nonce: 2, mode: 'explore' };
  const id = worldIdentity(game);
  assert.equal(worldIdentity({ ...game, clock: 120 }), id);
  for (const edit of [{ seed: 'Ash' }, { nonce: 3 }, { mode: 'survival' }])
    assert.notEqual(worldIdentity({ ...game, ...edit }), id);
  assert.throws(() => worldIdentity({ ...game, nonce: NaN }));
  for (const i of [0, 1, -1, 2 ** 31, -(2 ** 31)]) {
    const p = i * 128;
    assert.equal(sectorIndex(p - 64), i);
    assert.equal(sectorIndex(p + 63.999), i);
    assert.equal(sectorIndex(p + 64), i + 1);
    assert.equal(sectorId(i, -i), String(i) + ':' + String(-i));
  }
});
