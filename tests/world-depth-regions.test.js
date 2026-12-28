import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, GENERATOR_ID, restoreWorld, saveWorld } from '../src/index.js';
import { coastalCeiling } from '../src/geography.js';
import { resolveRole } from '../src/world-depth/id/contract.js';
import { compileRegions } from '../src/world-depth/reg/contract.js';

const isolated = String.fromCharCode(112, 97, 105, 114, 45, 55296, 45, 65);
const functions = ['coastal chain', 'wetlands and resort shore', 'bay metropolis',
  'farm, industrial and lake', 'upland and forest'];
const groups = [0,0,0,1,0,1,1,1,2,2,2,2,2,2,2,1,1,1,1,3,3,3,3,4,4,4,4,4];
const codes = groups.map((_, i) => 'DS' + String(i + 1).padStart(2, '0'));
const planKey = seed => JSON.stringify([GENERATOR_ID, seed, 'world', 1]);
// The contract treats the pair labels as opaque. The generator and native
// World come from this checkout. Release pin verification runs separately.
const pair = { game: 'regional-game', atlas: 'regional-atlas', pin: 'regional-atlas', generator: GENERATOR_ID };
const options = { cacheScale: 0.25 };

function issue(world) {
  const [x, z] = world.home.p.map(n => Math.round(n) || 0);
  const county = world.home.id + '/county';
  const borders = [[[x-9,z-9],[x+9,z-9],[x+9,z+9],[x-9,z+9],[x-9,z-9]]];
  const state = { planKey: planKey(world.seed), revision: 7, lastReceipt: { role: 'prior', revision: 7 } };
  const input = { county, functions: [...functions], terrain: ['ground','terrace','deck'],
    language: world.languageAt(x,z).code, settlements: [world.home.id], borders, coverage: [...codes] };
  return { state, input };
}

function read(world, progress, context = {}) {
  const { state, input } = progress;
  const before = structuredClone(progress);
  const identities = [];
  const answer = compileRegions(state, input, { world, seed: world.seed, pair, coastalCeiling,
    resolveRole(...args) {
      const value = resolveRole(...args);
      assert.equal(value.next, state);
      assert.deepEqual(value.events, []);
      if (value.ok) identities.push(value.receipt);
      return value;
    }, ...context });
  assert.equal(answer.next, state);
  assert.deepEqual(answer.events, []);
  assert.deepEqual(progress, before);
  return { answer, identities };
}

function checkReservation(world, progress, result) {
  const { answer, identities } = result;
  assert.equal(answer.ok, true, answer.reason);
  const r = answer.receipt;
  assert.equal(r.planKey, planKey(world.seed));
  assert.equal(r.county, progress.input.county);
  assert.equal(r.region, world.region(...r.origin));
  assert.equal(r.language, world.languageAt(...r.origin).code);
  assert.equal(r.returnCell, 0);
  assert.equal(r.width, 6);
  assert.equal(r.pitch, 24);
  assert.equal(r.expansion.originalCapacity, 0);
  assert.equal(r.cells.length, 29);
  assert.deepEqual(r.expansion.annex, r.cells.map((_, i) => i));
  assert.ok(r.access.path.length > 1);
  assert.deepEqual(r.access.path.at(-1), r.cells[r.returnCell].slice(0, 2));
  assert.equal(r.access.surfaces.length, r.access.path.length - 1);
  assert.equal(identities.length, 28);
  assert.deepEqual(r.addresses.map(row => row[0]).sort(), codes);
  assert.deepEqual(r.addresses.map(row => row[2]).sort((a,b) => a-b), codes.map((_,i) => i+1));
  for (const [role, fn, cell, settlement] of r.addresses) {
    const resolved = identities.find(row => row.role === role);
    const [x,z] = r.cells[cell];
    assert.equal(fn, functions[groups[codes.indexOf(role)]]);
    assert.equal(settlement, world.home.id);
    assert.equal(resolved.entity, JSON.stringify([r.planKey, 'entity', role, 0]));
    assert.equal(resolved.siteId, r.county + '/' + x + '/' + z);
    assert.deepEqual(resolved.at, [x,world.groundAt(x,z),z]);
    assert.equal(resolved.planKey, r.planKey);
    let cursor = cell;
    while (cursor !== r.returnCell) {
      const [a,b,parent] = r.cells[cursor];
      assert.ok(Number.isInteger(parent) && parent >= 0 && parent < cursor);
      const [c,d] = r.cells[parent];
      assert.equal(Math.abs(a-c) + Math.abs(b-d), r.pitch);
      cursor = parent;
    }
  }
}

for (const seed of ['0', '00', isolated]) {
  test('a real small county survives a lost reply and native save retry on ' + JSON.stringify(seed), async () => {
    const world = createWorld(seed, options);
    const original = issue(world);
    const saved = await saveWorld(world, { progress: original });
    const pending = read(world, original);
    checkReservation(world, original, pending);

    // Lose the computed answer. Reopen only the bytes that predate it.
    const restored = await restoreWorld(saved, options);
    assert.notEqual(restored.world, world);
    assert.equal(restored.world.seed, seed);
    assert.deepEqual(restored.progress, original);
    assert.equal(await saveWorld(restored.world, { progress: restored.progress }), saved);
    const retry = structuredClone(restored.progress);
    for (const field of ['functions', 'terrain', 'settlements', 'coverage']) retry.input[field].reverse();
    const after = read(restored.world, retry);
    assert.deepEqual(after, pending);
    assert.deepEqual(after.answer.next.lastReceipt, { role: 'prior', revision: 7 });
    const published = { ...restored.progress, reservation: after.answer.receipt };
    const persisted = await saveWorld(restored.world, { progress: published });
    const cold = await restoreWorld(persisted, options);
    assert.deepEqual(cold.progress.reservation, pending.answer.receipt);
    assert.deepEqual(read(cold.world, cold.progress), pending);
    assert.equal(await saveWorld(cold.world, { progress: cold.progress }), persisted);
    return { seed, original, pending, saved, persisted };
  });
}

test('unsupported and foreign regional reads refuse without changing the caller', () => {
  const world = createWorld('00', options);
  const issued = issue(world);
  const attempts = [];
  function reject(reason, field, update = {}, context = {}) {
    const progress = { state: issued.state, input: { ...issued.input, ...update } };
    const { answer, identities } = read(world, progress, context);
    assert.deepEqual(answer, { ok: false, next: issued.state, events: [], reason, receipt: { field } });
    assert.equal(identities.length, 0);
    attempts.push({ reason: answer.reason, field: answer.receipt.field });
  }
  const deck = { ...issued, input: { ...issued.input, terrain: ['deck'] } };
  const supported = read(world, deck);
  checkReservation(world, deck, supported);
  assert.ok(supported.answer.receipt.cells.every(cell => cell[3] === 'deck'));
  reject('invalid_world', 'context.world', { terrain: ['deck'] }, { world: undefined });
  reject('invalid_sampler', 'context.coastalCeiling', {}, { coastalCeiling: undefined });
  reject('invalid_resolver', 'context.resolveRole', {}, { resolveRole: undefined });
  reject('version_conflict', 'context.world.seed', {}, { world: createWorld('0', options) });
  reject('version_conflict', 'context.pair.pin', {}, { pair: { ...pair, pin: 'other' } });
  reject('missing_required_role', 'input.coverage', { coverage: codes.slice(1) });
  reject('duplicate_value', 'input.coverage[27]', { coverage: [...codes.slice(0,27), codes[0]] });
  reject('unknown_code', 'input.language', { language: 'unknown-native-language' });
  const borders = structuredClone(issued.input.borders);
  borders[0][1][0] += 0.5;
  reject('invalid_coordinate', 'input.borders[0][1][0]', { borders });
  reject('insufficient_space', 'input.borders',
    { borders: [issued.input.borders[0].map(([x,z]) => [x+100,z+100])] });
  assert.deepEqual(read(world, deck), supported);
  return { attempts, deck: supported.answer.receipt.cells.length };
});
