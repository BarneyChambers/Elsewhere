import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, linkSync, mkdtempSync, readFileSync, rmSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveRole } from '../src/world-depth/id/contract.js';

const examples = new URL('../src/world-depth/id/examples.json', import.meta.url);
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const reload = value => JSON.parse(JSON.stringify(value));
const signature = 'resolveRole(state, input, context)';

function readExchange(bytes) {
  const data = JSON.parse(bytes);
  const declaration = resolveRole.toString().match(/^function\s+([^\{]+)\{/);
  assert.equal(declaration?.[1].trim(), signature);
  assert.equal(data.version, 1);
  assert.equal(data.contract.ticket, 'A-ID.K01');
  assert.equal(data.contract.signature, signature);
  assert.equal(data.contract.signatureDigest, sha(signature));
  assert.equal(data.records.length, 2);
  return data;
}

// This inert two-argument provider is deliberately independent of the service
// index. It is used only for the single-hop aliases in these saved examples.
function fixtureLookup(plan, role) {
  const requested = plan.bindings.find(row => row.role === role);
  if (!requested) return null;
  const physical = plan.bindings.find(row => row.role === (requested.aliasOf ?? role));
  return physical ? { ...physical, role } : null;
}

function replayLookup(plan, role) {
  const byRole = new Map(plan.bindings.map(row => [row.role, row]));
  const row = byRole.get(role);
  const canonical = byRole.get(row?.aliasOf ?? role);
  return canonical ? { ...canonical, role } : null;
}

function exchange(record, provider) {
  const { state, input, context, expected } = record;
  const before = reload(record);
  const env = { ...context, lookup: provider ? fixtureLookup : replayLookup };
  const actual = resolveRole(state, input, env);
  assert.deepEqual(expected.nextDelta, []);
  assert.deepEqual([expected.ok, expected.events, expected.reason], [true, [], null]);
  assert.deepEqual(actual, {
    ok: true, next: state, reason: null, events: [], receipt: expected.receipt
  });
  assert.equal(actual.next, state);
  assert(Object.isFrozen(actual.receipt));
  assert(Object.isFrozen(actual.receipt.at));
  assert.equal(actual.receipt.role, 'T010-0001');
  assert.equal(actual.receipt.canonicalRole, 'T011-0001');
  assert.equal(actual.receipt.planKey, JSON.stringify([context.pair.generator, context.plan.seed, 'world', 1]));
  assert.equal(actual.receipt.progressKey, JSON.stringify([input.planKey, 'progress', input.role, input.slot]));
  assert.equal(actual.receipt.level, 0);
  assert.equal(actual.receipt.slot, 0);
  assert.equal(Object.hasOwn(input, 'source'), false);
  assert.equal(Object.hasOwn(actual.receipt, 'source'), false);
  const direct = resolveRole(state, { ...input, role: 'T011-0001' }, env);
  assert(direct.ok);
  assert.equal(direct.receipt.progressKey, expected.canonicalProgress);
  assert.notEqual(direct.receipt.progressKey, actual.receipt.progressKey);
  for (const field of ['planKey', 'entity', 'level', 'siteId', 'at'])
    assert.deepEqual(direct.receipt[field], actual.receipt[field]);
  assert.deepEqual(record, before);
  return actual;
}


// Each fork receives one role. The files are exclusive, write-once outputs in
// a disposable test directory or the coordinator's private revision directory.
const roles = ['producer', 'consumer'];
const resource = role => 'fixture/identity/' + role + '-receipt';
const get = name => JSON.parse(readFileSync(name));
const execution = randomUUID();

function publish(name, record) {
  const temp = '.' + execution + '.pending';
  writeFileSync(temp, JSON.stringify(record), { flag: 'wx', flush: true });
  try {
    linkSync(temp, name);
    return true;
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    assert.deepEqual(get(name), record, 'Conflicting durable record');
    return false;
  } finally {
    unlinkSync(temp);
  }
}

function permit(scope, role, grant) {
  assert(roles.includes(role));
  assert.equal(grant.role, role);
  assert.equal(grant.task, 'A-ID.K02');
  assert.equal(grant.operation, scope.operation);
  assert.equal(grant.output, resource(role));
  assert.equal(grant.signatureDigest, scope.contract.signatureDigest);
  assert.equal(grant.fixtureDigest, scope.fixtureDigest);
  assert.deepEqual(grant, scope.grants[role]);
  return role + '-receipt.json';
}

function perform(stage) {
  const scope = get('reservations.json');
  const original = readFileSync(examples);
  const fixture = readExchange(original);
  assert.equal(scope.task, 'A-ID.K02');
  assert.deepEqual(scope.contract, fixture.contract);
  assert.equal(sha(original), scope.fixtureDigest);
  // Keep the captured exchange byte-exact. Its producer predates the check
  // that aliases and their terminal share one physical source.
  assert.equal(scope.contract.moduleDigest, '2aa805c811ef28df79dae5e11082acf588301c1ca82653763ef39eee75884acd');
  assert.equal(sha(readFileSync(new URL('../src/world-depth/id/contract.js', import.meta.url))),
    'd59f971aef2a791d5e8cb9ee9f614883b69de6564d94e316ad349a05050a8c1f');
  for (const role of roles) permit(scope, role, scope.grants[role]);
  assert.notEqual(scope.grants.producer.id, scope.grants.consumer.id);
  const file = 'generation.json';
  const created = stage === 'notice' && !existsSync(file);
  if (created) publish(file, {
    operation: scope.operation, signatureDigest: scope.contract.signatureDigest,
    fixtureDigest: scope.fixtureDigest, publishedBy: execution, bytes: original.toString('base64')
  });
  const stored = get(file);
  assert.equal(stored.operation, scope.operation);
  assert.equal(stored.signatureDigest, scope.contract.signatureDigest);
  const bytes = Buffer.from(stored.bytes, 'base64');
  assert.deepEqual(bytes, original);
  assert.equal(sha(bytes), stored.fixtureDigest);
  const stat = statSync(file, { bigint: true });
  const output = {
    stage, execution, created, publishedBy: stored.publishedBy, operation: stored.operation,
    signatureDigest: stored.signatureDigest, fixtureDigest: stored.fixtureDigest,
    generation: sha(readFileSync(file)), fileId: String(stat.ino), modified: String(stat.mtimeNs)
  };
  if (stage === 'notice') return { ...output, acknowledged: false };
  assert.notEqual(stored.publishedBy, execution);
  if (stage === 'reconnect') return { ...output, acknowledged: true };
  const results = role => {
    const records = readExchange(bytes).records;
    if (role === 'consumer') records.reverse();
    const pairs = records.map(row => {
      const response = exchange(row, role === 'producer');
      return [row.context.plan.seed, sha(JSON.stringify(response.receipt))];
    });
    return Object.fromEntries(pairs);
  };
  if (roles.includes(stage)) {
    const grant = scope.grants[stage];
    const name = permit(scope, stage, grant);
    // Only this role's receipt is writable. The approved exchange is read-only.
    const receipt = { grant, generation: output.generation, receipts: results(stage), execution };
    if (existsSync(name)) receipt.execution = get(name).execution;
    const wrote = publish(name, receipt);
    return { ...output, wrote, receipt: sha(readFileSync(name)), job: receipt.execution };
  }
  assert.equal(stage, 'verify');
  const prior = roles.map(role => {
    const grant = scope.grants[role];
    const path = permit(scope, role, grant);
    const record = get(path);
    assert.deepEqual(record.grant, grant);
    assert.equal(record.generation, output.generation);
    assert.deepEqual(record.receipts, results(role));
    return { record, path, hash: sha(readFileSync(path)) };
  });
  assert.notEqual(prior[0].record.execution, prior[1].record.execution);
  assert.deepEqual(prior[0].record.receipts, prior[1].record.receipts);
  assert.throws(() => permit(scope, 'consumer', scope.grants.producer), assert.AssertionError);
  assert.throws(() => permit(scope, 'producer', { ...scope.grants.producer,
    signatureDigest: sha('resolveRole(plan, role)') }), assert.AssertionError);
  assert.throws(() => publish(prior[0].path, prior[1].record), assert.AssertionError);
  assert.throws(() => publish(file, { ...stored, operation: 'different' }), assert.AssertionError);
  assert.equal(sha(readFileSync(file)), output.generation);
  for (const row of prior) assert.equal(sha(readFileSync(row.path)), row.hash);
  return { ...output, swappedRoleRefused: true, staleSignatureRefused: true,
    differentOperationRefused: true, occupiedOutputRefused: true, unchanged: true };
}

function recoveryTest() {
  const folder = mkdtempSync(join(tmpdir(), 'world-identity-'));
  try {
    const bytes = readFileSync(examples);
    const { contract } = readExchange(bytes);
    const fixtureDigest = sha(bytes);
    const operation = sha(JSON.stringify([contract, fixtureDigest]));
    const task = 'A-ID.K02';
    const grants = Object.fromEntries(roles.map(role => [role, {
      task, role, operation, output: resource(role), id: sha(operation + role),
      signatureDigest: contract.signatureDigest, fixtureDigest
    }]));
    writeFileSync(join(folder, 'reservations.json'), JSON.stringify({ task, operation,
      contract, fixtureDigest, grants }), { flag: 'wx', flush: true });
    function fork(stage) {
      const result = spawnSync(process.execPath, [fileURLToPath(import.meta.url), 'identity-job', stage],
        { cwd: folder, timeout: 10000, encoding: 'utf8', windowsHide: true,
          env: { ...process.env, NODE_TEST_CONTEXT: undefined } });
      assert.equal(result.status, 0, result.stderr);
      return JSON.parse(result.stdout);
    }
    const interrupted = fork('notice');
    assert(interrupted.created && !interrupted.acknowledged);
    // The first process has exited before acknowledging the delivery. A new
    // process receives the same notice with no in-memory generation state.
    const reopened = fork('reconnect');
    const repeated = fork('notice');
    const producer = fork('producer');
    const consumer = fork('consumer');
    assert(producer.wrote && consumer.wrote);
    assert.notEqual(producer.job, consumer.job);
    const verified = fork('verify');
    const receipts = [interrupted, reopened, repeated, producer, consumer, verified];
    assert.equal(new Set(receipts.map(r => r.execution)).size, receipts.length);
    assert.equal(receipts.filter(r => r.created).length, 1);
    for (const row of receipts) {
      assert.equal(row.operation, operation);
      assert.equal(row.fixtureDigest, fixtureDigest);
      assert.equal(row.generation, interrupted.generation);
      assert.equal(row.publishedBy, interrupted.execution);
      assert.equal(row.fileId, interrupted.fileId);
      assert.equal(row.modified, interrupted.modified);
    }
    assert(verified.unchanged && verified.swappedRoleRefused && verified.staleSignatureRefused &&
      verified.differentOperationRefused && verified.occupiedOutputRefused);
    assert.deepEqual(readFileSync(examples), bytes);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

if (process.argv[2] === 'identity-job') {
  process.stdout.write(JSON.stringify(perform(process.argv[3])));
} else {
  test('separate reservations consume one durable exchange after an interrupted notice', recoveryTest);

  test('the producer and consumer read one exchange revision in either order after reconnect', () => {
    const bytes = readFileSync(examples);
    const producer = readExchange(bytes);
    const afterReconnect = readFileSync(examples);
    assert.equal(sha(afterReconnect), sha(bytes));
    const consumer = readExchange(afterReconnect);
    assert.deepEqual(producer.records.map(row => row.context.plan.seed), ['0', '00']);
    const { state, input, context } = producer.records[0];
    const absent = resolveRole(state, input, context);
    assert.deepEqual(absent, {
      ok: false, next: state, events: [], reason: 'invalid_lookup', receipt: { field: 'context.lookup' }
    });
    const computed = producer.records.map(row => exchange(row, false));
    assert.notEqual(computed[0].receipt.planKey, computed[1].receipt.planKey);
    assert.notDeepEqual(computed[0].receipt.at, computed[1].receipt.at);
    // Discard delivery, reopen the saved input and retry once in reverse order.
    for (const i of [1, 0]) {
      const record = consumer.records[i];
      record.context.plan.bindings.reverse();
      const replay = exchange(reload(record), true);
      assert.deepEqual(replay, computed[i]);
      const results = [computed[i], replay];
      assert.deepEqual(consumer.duplicateRead, {
        attempts: results.length,
        distinctReceipts: new Set(results.map(r => JSON.stringify(r.receipt))).size,
        committedEvents: results.flatMap(r => r.events).length
      });
    }
    const wrongRevision = reload(producer);
    wrongRevision.contract.signatureDigest = sha('resolveRole(plan, role)');
    assert.throws(() => readExchange(JSON.stringify(wrongRevision)), assert.AssertionError);
  });

  test('one changed field refuses before any lookup, leaves the last receipt and permits a clean retry', () => {
    const { records } = readExchange(readFileSync(examples));
    for (const initial of records) {
      assert.deepEqual(initial.refusals.map(r => r.reason), ['missing_required_role', 'duplicate_binding', 'version_conflict']);
      for (const { path, value, reason, field } of initial.refusals) {
        const record = reload(initial);
        const owner = path.slice(0, -1).reduce((obj, key) => obj[key], record);
        assert(Object.hasOwn(owner, path.at(-1)));
        assert.notDeepEqual(owner[path.at(-1)], value);
        owner[path.at(-1)] = value;
        const { state, input, context } = record;
        const before = reload(record);
        let calls = 0;
        const invoke = () => resolveRole(state, input, {
          ...context, lookup() { calls++; return null; }
        });
        const denial = invoke();
        assert.deepEqual(denial, { ok: false, next: state, events: [], reason, receipt: { field } });
        assert.equal(denial.next, state);
        assert.deepEqual(invoke(), denial);
        assert.equal(calls, 0);
        assert.deepEqual(record, before);
        assert.deepEqual(state.lastReceipt, initial.state.lastReceipt);
        exchange(reload(initial), false);
      }
    }
  });

  test('exact native seed code units, integer bounds and special property names survive JSON', () => {
    const { context: { pair } } = readExchange(readFileSync(examples)).records[0];
    const seeds = ['0', '00', 'A', 'a', 'a  b', '\u00e9', 'e\u0301', '\ud800', '\ufffd', 'x'.repeat(78) + '\ud83d\ude8b'];
    const seen = new Set();
    for (const seed of seeds) {
      const planKey = JSON.stringify([pair.generator, seed, 'world', 1]);
      const role = '__proto__';
      const row = { role, id: 'test-entity', siteId: 'test-site', slot: 65535, level: -32768, at: [0, 0, 0] };
      const input = { planKey, schema: 1, role, entity: row.id, level: row.level, slot: row.slot };
      const context = { pair, plan: { key: planKey, seed, version: 1, bindings: [row] } };
      const [snapshot, request, env] = reload([{ planKey }, input, context]);
      const receipt = resolveRole(snapshot, request, { ...env, lookup: fixtureLookup }).receipt;
      assert.equal(receipt.planKey, planKey);
      assert.equal(JSON.parse(receipt.planKey)[1], seed);
      assert.equal(receipt.slot, row.slot);
      assert.equal(receipt.level, row.level);
      seen.add(receipt.planKey);
    }
    assert.equal(seen.size, seeds.length);
  });
}
