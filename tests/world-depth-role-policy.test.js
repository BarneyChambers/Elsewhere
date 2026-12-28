import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { World, GENERATOR_ID, saveWorld, restoreWorld } from '../src/index.js';
import { resolveRole as lookupPlacement } from '../src/world-depth/resolve.js';
import { resolveRole } from '../src/world-depth/id/contract.js';
import { eligibleResolveRole } from '../src/world-depth/id/owner/eligible.js';
import { evaluateResolveRole } from '../src/world-depth/id/owner/evaluate.js';
import { commitResolveRole } from '../src/world-depth/id/owner/commit.js';
import { refuseResolveRole } from '../src/world-depth/id/owner/refuse.js';
import { resumeResolveRole } from '../src/world-depth/id/owner/resume.js';
import { orderResolveRole } from '../src/world-depth/id/owner/order.js';
import { limitsResolveRole } from '../src/world-depth/id/owner/limits.js';

const { records: retained } = JSON.parse(readFileSync(new URL('../src/world-depth/id/examples.json', import.meta.url)));
const copy = value => JSON.parse(JSON.stringify(value));
const alias = 'T010-0001', terminal = 'T011-0001';

// Preserve the original v1 exchange. Build independent active requests
// from its observed placements and every generator-dependent tuple.
const records = retained.map(source => {
  const { state, input, context, expected } = copy(source);
  const { pair, plan } = context;
  assert.deepEqual(JSON.parse(plan.key), [pair.generator, plan.seed, 'world', 1]);
  const key = JSON.stringify([GENERATOR_ID, plan.seed, 'world', 1]);
  const { receipt } = expected;
  for (const row of plan.bindings) if (!row.aliasOf) {
    assert.equal(row.id, JSON.stringify([plan.key, 'entity', row.role, row.slot]));
    row.id = JSON.stringify([key, 'entity', row.role, row.slot]);
  }
  pair.generator = GENERATOR_ID;
  plan.key = state.planKey = input.planKey = receipt.planKey = key;
  input.entity = receipt.entity = plan.bindings.find(row => row.role === receipt.canonicalRole).id;
  receipt.progressKey = JSON.stringify([key, 'progress', input.role, input.slot]);
  expected.canonicalProgress = JSON.stringify([key, 'progress', receipt.canonicalRole, input.slot]);
  return { state, input, context, expected };
});

// Start from the published exchange. Eligibility uses tuple IDs and, on the
// first seed, a competing foreign binding. The refusal case has local IDs.
function requests(index) {
  const { state, input, context } = copy(records[index]);
  const eligible = { state, input, context };
  const refusal = copy(eligible);
  const rows = context.plan.bindings;
  rows.pop();
  context.mode = 'explore';
  context.permissions = { resolveRole: index ? true : [alias, terminal] };
  if (!index) {
    rows[0].modes = ['explore'];
    const other = records[1].context.plan;
    rows.push({ ...copy(other.bindings[1]), planKey: other.key });
  }
  refusal.state.futureEvents = [{ tick: 9, id: 'pending' }];
  refusal.state.authority = { owner: 'host', revision: 7 };
  refusal.input.entity = refusal.context.plan.bindings[1].id = 'terminal';
  refusal.context.plan.bindings[2].id = 'second';
  return { eligible, refusal };
}

// Only the one-hop lookup is a fixture. Observe exactly which rows reach
// selection, including attempts made before an eventual denial.
function exercise(fn, world, request, expected) {
  const { state, input, context } = request;
  const before = copy(request);
  let calls = 0;
  function lookup(plan, role) {
    calls++;
    assert.equal(plan.key, state.planKey);
    assert.equal(role, input.role);
    assert.deepEqual(plan.bindings, context.plan.bindings.filter(b => !b.planKey || b.planKey === plan.key));
    const row = plan.bindings.find(b => b.role === role);
    const physical = plan.bindings.find(b => b.role === (row.aliasOf ?? role));
    return { ...physical, role };
  }
  const result = fn(state, input, { ...context, world, lookup });
  assert.equal(calls, expected.ok ? 1 : 0);
  assert.equal(result.next, state);
  assert.deepEqual(result, { next: state, events: [], ...expected });
  assert(Object.isFrozen(result.receipt));
  assert.deepEqual(request, before);
  return result.receipt;
}

function reject(fn, world, control, change, reason, field, recovery, absent = false) {
  const request = copy(control);
  change(request);
  const receipt = recovery ? { field, absent, recovery } : { field };
  for (let i = 0; i < 2; i++) exercise(fn, world, request, { ok: false, reason, receipt });
}

function checkPolicy(world, { eligible, refusal }, index) {
  const deny = (...args) => reject(eligibleResolveRole, world, eligible, ...args);
  // The exact mixed manifest accepted by eligibility must remain valid for
  // evaluation. Conversely a foreign terminal cannot fill an absent local one.
  reject(evaluateResolveRole, world, eligible, request => {
    const other = records[1 - index].context.plan;
    request.context.plan.bindings = [
      request.context.plan.bindings[0], { ...copy(other.bindings[1]), planKey: other.key }
    ];
  }, 'missing_required_role', 'context.plan.bindings.' + alias + '.aliasOf');
  const refuse = (...args) => reject(refuseResolveRole, world, refusal, ...args);
  deny(r => { r.input = copy(records[1 - index].input); }, 'version_conflict', 'input.planKey');
  deny(r => { r.input.schema = 2; }, 'version_conflict', 'input.schema');
  deny(r => { r.context.plan.version = 2; }, 'version_conflict', 'context.plan.version');
  deny(r => { r.context.permissions.resolveRole = [terminal]; }, 'permission_denied', 'context.permissions.resolveRole');
  deny(r => { r.context.plan.bindings[1].version = 2; }, 'version_conflict', 'context.plan.bindings.' + terminal + '.version');
  if (!index) deny(r => { r.context.mode = 'survival'; }, 'mode_conflict', 'context.plan.bindings.' + alias + '.modes');
  const unbound = r => { r.context.plan.bindings[0].aliasOf = 'test-absent-target'; };
  const missing = 'context.plan.bindings.' + alias + '.aliasOf';
  deny(r => { r.context.plan.bindings[0].aliasOf = 'absent'; }, 'missing_required_role', missing);
  deny(r => {
    const rows = r.context.plan.bindings;
    rows[2] = { ...rows[1], role: 'T012-0001', slot: 1 };
  }, 'duplicate_binding', 'context.plan.bindings[2].id');
  refuse(unbound, 'missing_required_role', missing, 'restore_required_role');
  refuse(r => { r.context.plan.bindings[2].id = 'terminal'; }, 'duplicate_binding', 'context.plan.bindings[2].id', 'repair_manifest');
  refuse(r => { delete r.input; }, 'invalid_input', 'input', 'supply_input', true);
  refuse(r => { r.input = null; }, 'invalid_input', 'input', 'correct_input');
  refuse(r => { delete r.input.role; }, 'missing_field', 'input.role', 'supply_required_field', true);
  refuse(r => { r.input.role = 'absent-role'; }, 'missing_required_role', 'input.role', 'restore_required_role');
  refuse(r => { r.input.schema = 2; }, 'version_conflict', 'input.schema', 'reopen_matching_world');
  refuse(r => { r.input.level = -32769; }, 'invalid_level', 'input.level', 'correct_input');
  refuse(r => { r.input.slot = 65536; }, 'invalid_slot', 'input.slot', 'correct_input');
  refuse(r => { r.context.plan.bindings[0].aliasOf = alias; }, 'alias_cycle', missing, 'repair_manifest');
  refuse(r => { r.context.plan = copy(records[1 - index].context.plan); },
    'version_conflict', 'context.world.seed', 'reopen_matching_world');
  refuse(r => { r.input.entity = 'second'; }, 'binding_conflict', 'input.entity', 'reload_role_binding');
}

function resolveBoth(world, { eligible, refusal }, index, reverse) {
  const { receipt, canonicalProgress } = records[index].expected;
  assert.equal(receipt.planKey, JSON.stringify([GENERATOR_ID, world.seed, 'world', 1]));
  const boxes = [[-64, -64, 64, 64], [64, -64, 192, 64]];
  const site = (reverse ? boxes.reverse() : boxes).flatMap(box => world.query(box, 18))
    .find(f => f.id === receipt.siteId);
  assert(site);
  assert.deepEqual([site.p[0][0], 0, site.p[0][1]], receipt.at);
  return [[eligibleResolveRole, eligible], [evaluateResolveRole, eligible], [refuseResolveRole, refusal]].map(([fn, request]) => {
    const expected = fn === refuseResolveRole ? { ...receipt, entity: 'terminal' } : receipt;
    const first = exercise(fn, world, request, { ok: true, reason: null, receipt: expected });
    const direct = copy(request);
    if (reverse) direct.context.plan.bindings.reverse();
    direct.input.role = terminal;
    if (fn !== refuseResolveRole) direct.context.permissions.resolveRole = [terminal];
    const canonical = exercise(fn, world, direct, { ok: true, reason: null,
      receipt: { ...expected, role: terminal, progressKey: canonicalProgress } });
    assert.notEqual(first.progressKey, canonical.progressKey);
    return first;
  });
}

for (const [index, seed] of ['0', '00'].entries()) {
  test('role selection and refusal preserve the saved world ' + JSON.stringify(seed), async () => {
    const world = new World(seed, { cacheScale: 0.08 });
    const progress = requests(index);
    if (retained[index].context.pair.generator !== GENERATOR_ID) {
      const prior = retained[index];
      exercise(eligibleResolveRole, world, prior,
        { ok: false, reason: 'version_conflict', receipt: { field: 'context.pair' } });
    }
    const saved = await saveWorld(world, { progress });
    const original = resolveBoth(world, progress, index, false);
    checkPolicy(world, progress, index);
    verifyPublication(world, progress.eligible, original[0]);
    assert.equal(await saveWorld(world, { progress }), saved);
    const restored = await restoreWorld(saved, { cacheScale: 0.08 });
    assert.equal(restored.world.seed, seed);
    assert.deepEqual(restored.progress, progress);
    checkPolicy(restored.world, restored.progress, index);
    verifyPublication(restored.world, restored.progress.eligible, original[0]);
    assert.deepEqual(resolveBoth(restored.world, restored.progress, index, true), original);
    assert.equal(await saveWorld(restored.world, { progress: restored.progress }), saved);
  });
}

function verifyPublication(world, request, expected) {
  const { state, input, context } = request;
  const original = copy(request);
  let lookups = 0;
  function lookup(plan, role) {
    lookups++;
    const row = plan.bindings.find(b => b.role === terminal);
    assert.equal(plan.bindings.length, 2);
    return { ...row, role };
  }
  const publish = () => commitResolveRole(state, input, { ...context, world, lookup });
  const result = publish();
  assert.equal(result.ok, true);
  const { index, ...receipt } = result.receipt;
  assert.deepEqual(receipt, expected);
  assert.equal(Object.getPrototypeOf(index), null);
  assert.deepEqual(Object.keys(index), [alias, terminal]);
  assert.equal(index[alias], index[terminal]);
  assert.deepEqual(index[terminal], {
    role: terminal, entity: expected.entity, siteId: expected.siteId,
    level: expected.level, at: expected.at
  });
  for (const value of [result, result.events, result.receipt, index, index[alias], index[alias].at]) {
    assert(Object.isFrozen(value));
  }
  assert.throws(() => { index[alias].at[0]++; }, TypeError);
  assert.equal(result.next, state);
  assert.deepEqual(result.events, []);
  assert.deepEqual(publish(), result);
  assert.equal(lookups, 2);
  const rejected = copy(context);
  rejected.plan.bindings[1].version = 2;
  const denied = commitResolveRole(state, input, { ...rejected, world, lookup });
  assert.equal(denied.ok, false);
  assert.equal(denied.reason, 'version_conflict');
  assert.equal(denied.next, state);
  assert.deepEqual(denied.events, []);
  assert(!Object.hasOwn(denied.receipt, 'index'));
  assert.equal(lookups, 2);
  assert.deepEqual(publish(), result);
  assert.deepEqual(request, original);
}

for (const [index, seed] of ['0', '00'].entries()) {
  test('aliases resolve in stable order at both integer boundaries on ' + JSON.stringify(seed), () => {
    const world = new World(seed, { cacheScale: 0.08 });
    const { eligible, refusal } = requests(index);
    const before = copy(eligible);
    const resolve = (plan, role) => {
      const row = plan.bindings.find(b => b.role === role);
      return { ...plan.bindings.find(b => b.role === (row.aliasOf ?? role)), role };
    };
    const trace = [];
    const lookup = (plan, role) => {
      trace.push(plan.bindings.map(b => b.role));
      return resolve(plan, role);
    };
    const order = ({ state, input, context }) => orderResolveRole(state, input, { ...context, world, lookup });
    const first = order(eligible);
    assert.equal(first.ok, true, first.reason);
    const reversed = copy(eligible);
    reversed.context.plan.bindings.reverse();
    assert.deepEqual(order(reversed), first);
    assert.deepEqual(trace, [[alias, terminal], [alias, terminal]]);
    const ranked = copy(reversed);
    ranked.context.plan.bindings.find(b => b.role === terminal && !b.planKey).priority = 4;
    assert.deepEqual(order(ranked), first);
    assert.deepEqual(trace.at(-1), [terminal, alias]);
    assert.deepEqual(eligible, before);
    for (const [level, slot] of [[-32768, 0], [32767, 65535]]) {
      const { state, input, context } = copy(refusal);
      input.level = context.plan.bindings[1].level = level;
      input.slot = context.plan.bindings[0].slot = slot;
      const check = values => limitsResolveRole(state, { ...input, ...values }, { ...context, world, lookup: resolve });
      const valid = check({});
      assert.equal(valid.ok, true, valid.reason);
      assert.equal(valid.receipt.level, level);
      assert.equal(valid.receipt.slot, slot);
      assert.equal(valid.next, state);
      for (const [name, value] of [['level', -32769], ['level', 32768], ['level', 0.5],
        ['slot', -1], ['slot', 65536], ['slot', '1']]) {
        const bad = check({ [name]: value });
        assert.equal(bad.reason, 'invalid_' + name);
        assert.equal(bad.receipt.field, 'input.' + name);
        assert.equal(bad.next, state);
        assert.deepEqual(bad.events, []);
      }
      assert.deepEqual(check({}), valid);
    }
  });
}

for (const [index, seed] of ['0', '00'].entries()) {
  test('role checkpoints rebuild the index from saved rows on ' + JSON.stringify(seed), async () => {
    const world = new World(seed, { cacheScale: 0.08 });
    for (const role of [alias, terminal]) {
      const { state, input, context } = requests(index).eligible;
      input.role = role;
      const original = copy({ state, input, context });
      let calls = 0;
      function lookup(plan, requested) {
        calls++;
        assert.equal(requested, role);
        return { ...plan.bindings.find(b => b.role === terminal), role };
      }
      const checkpoint = resumeResolveRole.checkpoint(state, input, { ...context, lookup, world });
      assert.equal(checkpoint.result.ok, true);
      assert.equal(checkpoint.snapshot.committedVersion, state.revision);
      assert.deepEqual({ state, input, context }, original);
      const saved = await saveWorld(world, { progress: checkpoint.snapshot });
      const restored = await restoreWorld(saved, { cacheScale: 0.08 });
      const { progress } = restored;
      assert.deepEqual(progress, checkpoint.snapshot);
      const live = {
        ...progress.context, savedPair: progress.context.pair, pair: copy(context.pair),
        committedVersion: progress.committedVersion, world: restored.world, lookup
      };
      const result = resumeResolveRole(progress.state, progress.input, live);
      assert.deepEqual(result, checkpoint.result);
      assert.notEqual(result.receipt.index, checkpoint.result.receipt.index);
      assert.equal(result.receipt.index[alias], result.receipt.index[terminal]);
      assert.equal(calls, 2);
      for (const key of ['game', 'atlas', 'pin', 'generator', 'committedVersion']) {
        const patch = key === 'committedVersion'
          ? { committedVersion: state.revision - 1 }
          : { savedPair: { ...live.savedPair, [key]: 'other' } };
        const denied = resumeResolveRole.checkpoint(progress.state, progress.input, { ...live, ...patch });
        assert.equal(denied.snapshot, null);
        assert.equal(denied.result.next, progress.state);
        assert.deepEqual(denied.result, {
          ok: false, next: progress.state, reason: 'version_conflict', events: [],
          receipt: { field: key === 'committedVersion' ? 'context.committedVersion' : 'context.savedPair' }
        });
      }
      assert.equal(calls, 2);
      assert.equal(await saveWorld(restored.world, { progress }), saved);
    }
  });
}

for (const [index, seed] of ['0', '00'].entries()) {
  test('aliases inherit the canonical source before lookup on ' + JSON.stringify(seed), async () => {
    const local = requests(index).eligible;
    const { input, context: { plan } } = local;
    plan.bindings = plan.bindings.slice(0, 2);
    const [first, second] = plan.bindings;
    const source = 'official/' + seed;
    second.source = input.source = source;
    first.aliasOf = 'transfer';
    plan.bindings.push({ role: 'transfer', aliasOf: terminal, slot: 4 });
    const saved = await saveWorld(new World(seed), { progress: local });
    const { progress } = await restoreWorld(saved);
    for (const sample of [local, progress]) {
      const { state, input, context } = copy(sample);
      const request = copy(sample);
      const aliasRow = context.plan.bindings[0];
      let calls = 0;
      function lookup(plan, role) {
        calls++;
        return lookupPlacement(plan, role);
      }
      const select = (query, ctx = context) => resolveRole(state, query, { ...ctx, lookup });
      const result = select(input);
      assert.equal(result.ok, true);
      assert.equal(result.receipt.source, source);
      const direct = select({ ...input, role: terminal });
      assert.equal(direct.receipt.source, source);
      assert.deepEqual(direct.receipt.at, result.receipt.at);
      assert.notEqual(direct.receipt.progressKey, result.receipt.progressKey);
      const omitted = copy(input);
      delete omitted.source;
      assert.deepEqual(select(omitted), result);
      assert.equal(calls, 3);
      const changed = select({ ...input, source: 'other/' + seed });
      assert.equal(changed.reason, 'binding_conflict');
      assert.equal(changed.receipt.field, 'input.source');
      assert.equal(changed.next, state);
      assert.deepEqual(changed.events, []);
      for (const position of [0, 2]) {
        const conflict = copy(context);
        conflict.plan.bindings[position].source = 'other/' + seed;
        assert.throws(() => lookupPlacement(conflict.plan, alias), { code: 'duplicate_binding', field: 'source' });
        const denied = select(input, conflict);
        assert.equal(denied.reason, 'duplicate_binding');
        assert.match(denied.receipt.field, /[.]source$/);
        assert.equal(denied.next, state);
        assert.deepEqual(denied.events, []);
      }
      assert.equal(calls, 3);
      assert.deepEqual({ state, input, context }, request);
      const bad = resolveRole(state, input, { ...context, lookup: (plan, role) =>
        ({ ...lookupPlacement(plan, role), source: 'other/' + seed }) });
      assert.equal(bad.reason, 'binding_conflict');
      assert.equal(bad.receipt.field, 'context.lookup');
      aliasRow.source = source;
      context.plan.bindings.reverse();
      assert.deepEqual(select(input), result);
    }
  });
}
