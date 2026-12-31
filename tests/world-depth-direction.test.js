import test from 'node:test';
import assert from 'node:assert/strict';
import { draw01, rankCandidates } from '../src/world-depth/random.js';
import { slotDraw, slotIndex, deck } from '../src/world-depth/direction/pick.js';
import { createWorld } from '../src/world.js';
import { saveWorld, restoreWorld } from '../src/saves.js';

// C/data/rng.json. Each row is one native UTF-16 seed and four exact uint32 outcomes.
const fixtures = [
  [[69,115,116,117,97,114,121], [3923706635,865370355,129900309,2877377421]],
  [[82,105,118,101,114,32,8710], [2387875656,3889464776,1832723231,756900990]],
  [[0], [3654088384,1716396154,3936431948,4083528921]],
  [[233], [717946032,2961503813,3171319047,3991614940]],
  [[101,769], [3190462061,548211748,2040504784,1084911464]],
  [[1575,1604,1593,1585,1576,1610,1577], [63405478,1520999885,4138329503,1529074447]],
  [[28783,21488], [1164773376,3723633192,2202022899,1215892811]],
  [[97,8232,98], [1832344483,2377296282,188411495,1172202129]],
  [[65,55357,56481,55357,56973,55357,57056,65039], [3042733710,2249878762,962112392,2835418913]],
  [[55296], [130642126,3215378643,3021706090,1975185540]],
  [[57343], [2155434312,3384271546,2518427183,864019007]],
  [[55357,56481,55357,56481,55357,56481,55357,56481,55357,56481,55357,56481,55357,56481,55357,56481,55357,56481,55357,56481,55357,56481,55357,56481,55357,56481,55357,56481,55357,56481,55357,56481,55357,56481,55357,56481,55357,56481,55357,56481,55357,56481,55357,56481,55357,56481,55357,56481,55357,56481,55357,56481,55357,56481,55357,56481,55357,56481,55357,56481,55357,56481,55357,56481,55357,56481,55357,56481,55357,56481,55357,56481,55357,56481,55357,56481,55357,56481,55357,56481], [2141829120,3802895481,605954312,3572910838]],
  [[8288], [2802732027,1456616677,2904875246,3020808172]],
  [[97,12,98], [2316715654,374504181,3861576332,3257509338]],
  [[97,34,98,92,99], [2508909188,4065103276,1514102055,2427934535]],
  [[120,120,120,120,120,120,120,120,120,120,120,120,120,120,120,120,120,120,120,120,120,120,120,120,120,120,120,120,120,120,120,120,120,120,120,120,120,120,120,120,120,120,120,120,120,120,120,120,120,120,120,120,120,120,120,120,120,120,120,120,120,120,120,120,120,120,120,120,120,120,120,120,120,120,120,120,120,120,120,120], [702489323,261628096,3979640747,868579181]]
];
const positions = [
  ['case', 'angle', 0], ['cast.01', 'label', 2],
  ['DS12', 'dialect', 15], ['mission.23', 'staging', 4294967295]
];

test('64 registered direction choices preserve the exact native seed and unsigned draw', () => {
  let checks = 0;
  for (const [units, results] of fixtures) {
    const seed = String.fromCharCode(...units);
    for (const [i, [role, slot, draw]] of positions.entries()) {
      const value = slotDraw(seed, role, slot, draw);
      assert.equal(value, draw01(seed, 'C', role, slot, draw));
      assert.equal(value * 2 ** 32, results[i]);
      checks++;
    }
    for (const n of [1, 2, 6, 35, 2 ** 32])
      assert.equal(slotIndex(seed, 'case', 'angle', n), Math.floor(results[0] / 2 ** 32 * n));
  }
  assert.equal(checks, 64);
});

test('role decks ignore labels, invocation order and abandoned rankings', () => {
  const names = ['access', 'repair', 'trust', 'ownership', 'time'];
  for (const seed of ['0', '00', 'River ∆']) {
    const ids = Object.freeze(names.slice());
    const expected = rankCandidates(seed, 'C', 'issue', ids);
    const abandoned = deck(seed, 'issue', ids);
    abandoned.shift();
    const renamed = names.map(key => ({ key, label: 'Changed ' + key })).reverse();
    const other = slotIndex(seed, 'DS12', 'motif', 8);
    assert.deepEqual(deck(seed, 'issue', renamed.map(row => row.key)), expected);
    assert.deepEqual(deck(seed, 'issue', ids), expected);
    assert.deepEqual(ids, names);
    assert.equal(slotIndex(seed, 'DS12', 'motif', 8), other);
  }
});

test('bad choices never coerce the seed, skip a candidate or read an accessor', () => {
  for (const value of [0, -1, 1.5, '2', null, Infinity, NaN, 2 ** 53])
    assert.throws(() => slotIndex('0', 'case', 'angle', value), { code: 'invalid_count', field: 'count' });
  for (const draw of [-1, .5, 2 ** 32, NaN, Infinity, '1', null])
    assert.throws(() => slotDraw('0', 'case', 'angle', draw), { code: 'invalid_draw' });
  for (const key of ['', 'two words', 'x\n', null, 3, 'δ', String.fromCharCode(0)]) {
    assert.throws(() => slotDraw('0', key, 'angle'), { code: 'invalid_role' });
    assert.throws(() => slotDraw('0', 'case', key), { code: 'invalid_slot' });
    assert.throws(() => deck('0', 'case', ['ok', key]), { code: 'invalid_candidate_id', field: 'keys[1]' });
  }
  for (const seed of [null, 0, '', '0 ', ' 0', '0\n0', 'a'.repeat(81), '🚉'.repeat(41)]) {
    assert.throws(() => slotIndex(seed, 'case', 'angle', 8), { code: 'invalid_seed' });
    assert.throws(() => deck(seed, 'case', ['a']), { code: 'invalid_seed' });
  }
  for (const list of [null, [], 'a'])
    assert.throws(() => deck('0', 'case', list), { code: 'invalid_candidates' });
  const keys = Object.freeze(['z', 'a', 'z']);
  assert.throws(() => deck('0', 'case', keys), { code: 'duplicate_candidate' });
  assert.deepEqual(keys, ['z', 'a', 'z']);
  const gap = Object.defineProperty(['a', 'b'], 1, { get() { assert.fail('read an accessor'); } });
  for (const list of [gap, Array(2)])
    assert.throws(() => deck('0', 'case', list), { code: 'invalid_candidate_id' });
});

test('a fresh atlas save can reconstruct the same district art and chapter order', async () => {
  const families = ['movement', 'observation', 'negotiate', 'craft', 'pressure'];
  const choices = (seed, ids) => ({
    first: deck(seed, 'chapter.01', ids),
    dialect: slotIndex(seed, 'DS12', 'dialect', 6),
    motif: slotIndex(seed, 'DS12', 'motif', 8)
  });
  for (const seed of ['0', 'River ∆']) {
    const world = createWorld(seed, { cacheScale: .04 });
    const progress = choices(seed, families);
    const text = await saveWorld(world, { progress });
    const reopened = await restoreWorld(text);
    assert.equal(reopened.world.seed, seed);
    assert.deepEqual(reopened.progress, progress);
    assert.deepEqual(choices(reopened.world.seed, families.slice().reverse()), progress);
  }
});

test('failed choices identify the exact field while preserving Atlas error types', () => {
  const role = 'cast.10';
  for (const seed of ['0', '00']) {
    const before = deck(seed, role, ['__proto__', 'constructor', 'toString']);
    assert.throws(() => slotDraw(seed, role, 'look', 2 ** 32),
      { name: 'RangeError', code: 'invalid_draw', field: 'draw' });
    for (const keys of [['__proto__', 'a', '__proto__'], ['a', 'b', 'b', '']])
      assert.throws(() => deck(seed, role, keys),
        { name: 'TypeError', code: 'duplicate_candidate', field: 'keys[2]' });
    const missing = ['valid', 'absent', 'alsoValid'];
    delete missing[1];
    assert.throws(() => deck(seed, role, missing),
      { code: 'invalid_candidate_id', field: 'keys[1]' });
    const accessor = Object.defineProperty(['x'], 0, { get() { assert.fail('unexpected read'); } });
    assert.throws(() => deck(seed, role, accessor),
      { code: 'invalid_candidate_id', field: 'keys[0]' });
    assert.deepEqual(deck(seed, role, ['constructor', 'toString', '__proto__']), before);
  }
  for (const invalid of [' ', 'a'.repeat(81), null, 1]) {
    for (const call of [() => slotDraw(invalid, role, 'x'), () => deck(invalid, role, ['valid'])])
      assert.throws(call, { name: 'TypeError', code: 'invalid_seed', field: 'seed' });
  }
});
