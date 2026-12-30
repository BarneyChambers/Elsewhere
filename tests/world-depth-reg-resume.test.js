import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, restoreWorld, saveWorld, GENERATOR_ID } from '../src/index.js';
import { coastalCeiling } from '../src/geography.js';
import { resolveRole } from '../src/world-depth/id/contract.js';
import { countyFunctions, requiredRoles } from '../src/world-depth/reg/contract.js';
import { commitCompileRegions } from '../src/world-depth/reg/owner/commit.js';
import { resumeCompileRegions as survey } from '../src/world-depth/reg/owner/resume.js';
import { allocationCompileRegions as allocation } from '../src/world-depth/reg/owner/allocation.js';
import examples from '../src/world-depth/reg/examples.json' with { type: 'json' };

const options = { cacheScale: .06 };
const pair = { ...examples.pair, generator: GENERATOR_ID };
const tiles = [[-1,-1], [-1,0], [0,-1], [0,0]];

function job(row, lakeStage = 'current') {
  const seed = String.fromCharCode(...row.seedUnits);
  const world = createWorld(seed, { ...options, lakeStage });
  const { state, input } = structuredClone(row.request);
  state.mode = 'explore';
  state.planKey = JSON.stringify([GENERATOR_ID, seed, 'world', 1]);
  return { world, state, input };
}

function context(world, state, permit = true) {
  const settlement = world.home.id;
  const { planKey, mode, revision } = state;
  return { world, seed: world.seed, pair: { ...pair }, resolveRole, coastalCeiling,
    eligibility: { mode, permissions: [settlement],
      candidates: [{ settlement, planKey, mode, revision, permitted: permit }] } };
}

function inspect(value, state) {
  assert.equal(value.ok, true, value.reason);
  assert.equal(value.next, state);
  assert.deepEqual(value.events, []);
  const { addresses, cells, access, returnCell, pitch } = value.receipt;
  assert.equal(addresses.length, 28);
  assert.deepEqual(new Set(addresses.map(r => r[0])), new Set(requiredRoles));
  assert.deepEqual(new Set(addresses.map(r => r[1])), new Set(countyFunctions));
  assert.equal(new Set(addresses.map(r => r[2])).size, 28);
  assert.equal(returnCell, 0);
  assert.equal(cells.length, 29);
  assert.deepEqual(access.path.at(-1), cells[0].slice(0, 2));
  for (const [, , start] of addresses) {
    for (let i = start; i !== returnCell;) {
      const [x, z, prior] = cells[i];
      assert.ok(Number.isSafeInteger(prior) && prior >= 0 && prior < i);
      const [a, b] = cells[prior];
      assert.ok(x === a || z === b);
      assert.equal(Math.abs(a - x) + Math.abs(b - z), pitch);
      i = prior;
    }
  }
}

function rejected(value, state, reason, field) {
  assert.equal(value.ok, false);
  assert.equal(value.next, state);
  assert.equal(value.reason, reason);
  assert.deepEqual(value.receipt, { field });
  assert.deepEqual(value.events, []);
}

// Native persistence and the direct owner form an independent reference.
for (const row of examples.cases.slice(0, 3)) {
  test('district reservations remeasure both decisions after native restore ' + row.seedUnits.join('-'), async () => {
    const { world, state, input } = job(row);
    for (const tile of tiles) world.chunk(...tile, 17);
    const live = context(world, state);
    const before = structuredClone({ state, input });
    const { result, snapshot } = survey.checkpoint(state, input, live);
    inspect(result, state);
    assert.ok(Object.isFrozen(snapshot.input.borders[0][0]));
    assert.equal(snapshot.committedVersion, state.revision);
    assert.deepEqual(snapshot.input, input);
    assert.notEqual(snapshot.input.borders[0], input.borders[0]);
    assert.deepEqual({ state, input }, before);
    assert.deepEqual(Object.keys(snapshot).sort(),
      ['committedVersion', 'input', 'lakeStage', 'mode', 'pair', 'planKey', 'schema', 'seed', 'surface']);
    const bytes = await saveWorld(world, { progress: { state, snapshot } });
    const fresh = await restoreWorld(bytes, options);
    const saved = fresh.progress;
    assert.notEqual(fresh.world, world);
    for (const tile of [...tiles].reverse()) fresh.world.chunk(...tile, 17);
    for (const permit of [false, true]) {
      const continuous = commitCompileRegions(state, input, context(world, state, permit));
      const restored = survey.restore(saved.state, saved.snapshot, context(fresh.world, saved.state, permit));
      assert.deepEqual(restored, continuous);
      if (permit) {
        inspect(restored, saved.state);
        assert.deepEqual(restored.receipt, result.receipt);
        assert.notEqual(restored.receipt, result.receipt);
      } else {
        rejected(restored, saved.state, 'no_eligible_settlement', 'context.eligibility.candidates');
      }
    }
    assert.deepEqual(saved.state, before.state);
    assert.equal(await saveWorld(fresh.world, { progress: saved }), bytes);
  });
}

test('a saved region cannot lend its authority to another release, mode, stage or revision', () => {
  const { world, state, input } = job(examples.cases[0]);
  const live = context(world, state);
  const { result, snapshot } = survey.checkpoint(state, input, live);
  inspect(result, state);
  let samples = 0;
  const cold = { ...live, coastalCeiling() { samples++; throw Error('premature survey'); } };
  const restore = (edit, changes = {}, expected = state) =>
    survey.restore(expected, { ...snapshot, ...edit }, { ...cold, ...changes });
  for (const [name, value] of [['planKey','another'], ['committedVersion',8], ['schema',2], ['seed','00'],
    ['lakeStage','high'], ['pair',{ ...pair, pin: 'other' }]]) {
    rejected(restore({ [name]: value }), state, 'version_conflict', 'snapshot.' + name);
  }
  rejected(restore({ mode: 'other' }), state, 'mode_conflict', 'snapshot.mode');
  rejected(restore({ receipt: result.receipt }), state, 'invalid_checkpoint', 'snapshot');
  rejected(restore({ surface: 'scene' }), state, 'invalid_sampler', 'context.accessSurvey');
  rejected(restore({}, { savedPair: { ...pair, game: 'another' } }), state, 'version_conflict', 'context.savedPair');
  rejected(restore({}, { committedVersion: 8 }), state, 'version_conflict', 'context.committedVersion');
  rejected(restore({}, { world: createWorld('0', { ...options, lakeStage: 'low' }) }),
    state, 'version_conflict', 'snapshot.lakeStage');
  const newer = { ...state, revision: state.revision + 1 };
  rejected(restore({}, {}, newer), newer, 'version_conflict', 'snapshot.committedVersion');
  const missing = { ...input };
  delete missing.coverage;
  const failed = survey.checkpoint(state, missing, cold);
  assert.equal(failed.snapshot, null);
  rejected(failed.result, state, 'missing_field', 'input.coverage');
  assert.equal(samples, 0);
  live.pair.pin = 'replaced';
  input.borders[0][0][0] += 2;
  assert.equal(snapshot.pair.pin, pair.pin);
  assert.notEqual(snapshot.input.borders[0][0][0], input.borders[0][0][0]);
});

test('an interrupted resolver publishes no address and a retry reads the actual world again', () => {
  const { world, state, input } = job(examples.cases[1]);
  const live = context(world, state);
  const original = structuredClone({ state, input });
  let reads = 0;
  assert.throws(() => survey.checkpoint(state, input, { ...live, resolveRole(...args) {
    if (++reads === 15) throw Error('lost before commit');
    return resolveRole(...args);
  } }), /lost before commit/);
  assert.equal(reads, 15);
  assert.deepEqual({ state, input }, original);
  const ok = survey.checkpoint(state, input, live);
  inspect(ok.result, state);
  const blocked = survey.restore(state, ok.snapshot, { ...live, coastalCeiling: () => NaN });
  rejected(blocked, state, 'invalid_sample', 'context.coastalCeiling');
  assert.deepEqual(survey.restore(state, ok.snapshot, live), ok.result);
  assert.deepEqual({ state, input }, original);
});

test('only immutable data is shared while two district readers overlap', () => {
  const { world, state, input } = job(examples.cases[0]);
  const host = context(world, state);
  const scope = allocation.scope();
  const idle = { handles: 0, records: 0, bytes: 0 };
  const before = structuredClone({ state, input });
  const second = structuredClone(state);
  let count = 0;
  const measured = { ...host, resolveRole(...args) { count++; return resolveRole(...args); } };
  for (let pass = 0; pass < 2; pass++) {
    const a = scope.acquire(state, input, measured);
    inspect(a.result, state);
    const keys = ['input', 'receipt', 'limits'];
    const bytes = keys.reduce((total, key) => total + Buffer.byteLength(JSON.stringify(a.result[key])), 0);
    assert.deepEqual(scope.stats(), { handles: 1, records: 3, bytes });
    assert.ok(Object.isFrozen(a.result.receipt.addresses[0]));
    assert.ok(Object.isFrozen(a.result.input.borders[0][0]));
    assert.equal(Object.isFrozen(state), false);
    assert.equal(Object.isFrozen(input.borders[0][0]), false);
    const b = scope.acquire(second, structuredClone(input), measured);
    inspect(b.result, second);
    for (const key of keys) assert.equal(a.result[key], b.result[key]);
    assert.equal(count, (pass + 1) * 56);
    assert.deepEqual(scope.stats(), { handles: 2, records: 3, bytes });
    const bad = scope.acquire(state, input, { ...host, coastalCeiling: () => NaN });
    rejected(bad.result, state, 'invalid_sample', 'context.coastalCeiling');
    assert.equal(bad.release, null);
    assert.throws(() => scope.acquire(state, input, { ...host, resolveRole() { throw Error('cancelled'); } }), /cancelled/);
    assert.deepEqual(scope.stats(), { handles: 2, records: 3, bytes });
    const [first, last] = pass ? [a, b] : [b, a];
    assert.equal(first.release(), true);
    assert.equal(first.release(), false);
    assert.deepEqual(scope.stats(), { handles: 1, records: 3, bytes });
    assert.equal(last.release(), true);
    assert.deepEqual(scope.stats(), idle);
    assert.equal(last.release(), false);
    assert.deepEqual({ state, input }, before);
  }
});

test('equal bounds may share memory without mixing two native districts or their results', () => {
  const scope = allocation.scope();
  const acquire = row => {
    const { world, state, input } = job(row);
    const { result, release } = scope.acquire(state, input, context(world, state));
    inspect(result, state);
    return { result, release };
  };
  const a = acquire(examples.cases[0]), b = acquire(examples.cases[1]);
  assert.notEqual(a.result.receipt.planKey, b.result.receipt.planKey);
  assert.notEqual(a.result.receipt, b.result.receipt);
  assert.equal(a.result.limits, b.result.limits);
  const unique = new Set([a.result.input, a.result.receipt, a.result.limits, b.result.input, b.result.receipt, b.result.limits]);
  assert.equal(scope.stats().records, unique.size);
  assert.equal(scope.stats().bytes, [...unique].reduce((s, v) => s + Buffer.byteLength(JSON.stringify(v)), 0));
  b.release();
  assert.equal(scope.stats().records, 3);
  a.release();
  assert.deepEqual(scope.stats(), { handles: 0, records: 0, bytes: 0 });
});
