import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, chunkSize } from '../src/world.js';
import { compileRegions } from '../src/world-depth/reg/contract.js';
import { resolveRole } from '../src/world-depth/id/contract.js';
import { coastalCeiling } from '../src/geography.js';
import archived from '../src/world-depth/reg/examples.json' with { type: 'json' };
import { currentWorld } from './current-world.js';

const fixture = currentWorld(archived);

function replayCase(seed, fixture, release, api, assert) {
  const { createWorld, chunkSize, compileRegions, resolveRole, coastalCeiling } = api;
  const copy = value => JSON.parse(JSON.stringify(value));
  const units = value => Array.from({length: value.length}, (_, i) => value.charCodeAt(i));
  const keys = ['functions','terrain','settlements','coverage'];
  assert.equal(fixture.schema, 1);
  assert.equal(fixture.signature, 'compileRegions(state, input, context)');
  assert.equal(compileRegions.length, 3);
  assert.deepEqual(release, fixture.pair);
  assert.equal(release.pin, release.atlas);
  assert.equal(fixture.cases.length, 3);
  const matches = fixture.cases.filter(row => String.fromCharCode(...row.seedUnits) === seed);
  assert.equal(matches.length, 1);
  const bytes = JSON.stringify(matches[0]);
  const sample = JSON.parse(bytes);
  assert.deepEqual(sample, matches[0]);
  const { request, success, refusal } = sample;
  const prior = request.state;
  assert.equal(prior.planKey, JSON.stringify([release.generator,seed,'world',1]));
  assert.deepEqual(units(JSON.parse(prior.planKey)[1]), sample.seedUnits);
  assert.equal(Object.hasOwn(sample.identity,'source'), false);
  assert.equal(sample.identity.slot, 0);
  assert.equal(sample.identity.level, 0);
  assert.equal(success.receipt.returnCell, 0);
  const snapshot = JSON.stringify({ seed, generator: release.generator, request });
  const options = { cacheScale: 0.25 };
  const side = chunkSize(17);
  const [ox,oz] = success.receipt.origin;
  const i = Math.floor(ox / side), j = Math.floor(oz / side);
  const tiles = [[i-1,j-1],[i-1,j],[i,j-1],[i,j]];
  function visit(world, order) {
    assert.equal(world.generatorId, release.generator);
    assert.deepEqual(units(world.seed), sample.seedUnits);
    assert.equal(world.home.id, request.input.settlements[0]);
    assert.equal(world.languageAt(ox,oz).code, request.input.language);
    const ids = order.map(([x,z]) => world.chunk(x,z,17).id);
    assert.equal(new Set(ids).size, order.length);
    return ids;
  }
  function calculate(world, job, overrides = {}) {
    const before = copy(job);
    const identities = [];
    const value = compileRegions(job.state, job.input, {
      seed, pair: release, world, coastalCeiling,
      resolveRole(state, input, context) {
        const result = resolveRole(state, input, context);
        assert.equal(result.next, state);
        assert.deepEqual(result.events, []);
        assert.equal(result.ok, true, result.reason);
        identities.push(result);
        return result;
      }, ...overrides
    });
    assert.equal(value.next, job.state);
    assert.deepEqual(value.events, []);
    assert.deepEqual(job, before);
    assert.equal(identities.length, value.ok ? 28 : 0);
    return { value, identities };
  }
  // Read a serialized exchange with no access to the producing world or callbacks.
  function consume(wire) {
    const { value, identities } = JSON.parse(wire);
    const r = value.receipt;
    assert.deepEqual(value, success);
    assert.deepEqual(value.next, prior);
    assert.deepEqual(value.events, fixture.exchange.events);
    assert.deepEqual(Object.keys(value.next).filter(field =>
      JSON.stringify(value.next[field]) !== JSON.stringify(prior[field])), fixture.exchange.changedFields);
    assert.equal(r.cells.length, 29);
    assert.equal(r.expansion.originalCapacity, 0);
    assert.deepEqual(r.expansion.annex, r.cells.map((_, ix) => ix));
    assert.ok(r.rejectedObstructions > 0);
    assert.ok(r.access.path.length > 1);
    assert.equal(r.access.surfaces.length, r.access.path.length - 1);
    assert.deepEqual(r.access.path.at(-1), r.cells[r.returnCell].slice(0,2));
    assert.deepEqual(r.addresses.map(a => a[0]).sort(), [...request.input.coverage].sort());
    assert.deepEqual([...new Set(r.addresses.map(a => a[1]))].sort(), [...request.input.functions].sort());
    assert.deepEqual(r.addresses.map(a => a[2]).sort((a,b) => a-b), Array.from({length:28}, (_,n) => n+1));
    assert.deepEqual(identities[0].receipt, sample.identity);
    for (const [index, [role,,cell,settlement]] of r.addresses.entries()) {
      const binding = identities[index].receipt;
      const [x,z] = r.cells[cell];
      assert.equal(settlement, request.input.settlements[0]);
      assert.equal(binding.role, role);
      assert.equal(binding.entity, JSON.stringify([prior.planKey,'entity',role,0]));
      assert.equal(binding.siteId, r.county+'/'+x+'/'+z);
      assert.deepEqual([binding.at[0],binding.at[2]], [x,z]);
      let child = cell;
      while (child !== r.returnCell) {
        const [a,b,parent] = r.cells[child];
        assert.ok(Number.isInteger(parent) && parent >= 0 && parent < child);
        const [c,d] = r.cells[parent];
        assert.equal(Math.abs(a-c) + Math.abs(b-d), r.pitch);
        child = parent;
      }
    }
    return { ok: value.ok, planKey: r.planKey, county: r.county, resolved: identities.length,
      addresses: r.addresses.length, returnCell: r.returnCell, annex: r.expansion.annex.length,
      revision: value.next.revision, events: value.events, lastReceipt: value.next.lastReceipt };
  }
  const world = createWorld(seed, options);
  const forward = visit(world, tiles);
  const ceiling = coastalCeiling(world, ox, oz);
  assert.ok(Number.isFinite(ceiling));
  const pending = calculate(world, request);
  const first = consume(JSON.stringify(pending));
  assert.deepEqual(pending.value, success);
  // An interrupted caller has persisted only the original request. Reopen and
  // recover through the same owner, in reverse tile and demand order.
  const reopened = JSON.parse(snapshot);
  assert.equal(Number(Object.hasOwn(reopened,'reservation')), fixture.exchange.committedBeforeRetry);
  assert.equal(reopened.generator, release.generator);
  const cold = createWorld(reopened.seed, options);
  assert.notEqual(cold, world);
  const reverse = visit(cold, [...tiles].reverse());
  assert.deepEqual(reverse, [...forward].reverse());
  const disconnected = calculate(cold, reopened.request, { resolveRole: undefined }).value;
  assert.deepEqual(disconnected, { ok:false, next:prior, events:[], reason:'invalid_resolver',
    receipt:{field:'context.resolveRole'} });
  const altered = copy(reopened.request);
  altered.input.borders[0][1][0] += 0.5;
  assert.deepEqual(altered.input, refusal.input);
  const invalid = calculate(cold, altered).value;
  assert.deepEqual(invalid, refusal.response);
  const displaced = copy(reopened.request);
  displaced.input.borders[0] = displaced.input.borders[0].map(([x,z]) => [x+100,z+100]);
  const detached = calculate(cold, displaced).value;
  assert.deepEqual(detached, { ok:false, next:prior, events:[], reason:'insufficient_space',
    receipt:{field:'input.borders'} });
  assert.equal(JSON.stringify(reopened), snapshot);
  const retry = copy(reopened.request);
  for (const key of keys) retry.input[key].reverse();
  const recovered = calculate(cold, retry);
  const restored = consume(JSON.stringify(recovered));
  assert.deepEqual(recovered, pending);
  assert.deepEqual(restored, first);
  // The API returns one receipt per read, never an event or a state write.
  // Keep only the recovered receipt, then re-read on the restored caller.
  const publication = JSON.stringify({ ...reopened, reservation: recovered.value.receipt });
  const saved = JSON.parse(publication);
  const repeated = calculate(cold, saved.request);
  assert.deepEqual(repeated, recovered);
  assert.deepEqual(saved.reservation, repeated.value.receipt);
  assert.equal(JSON.stringify(saved), publication);
  const received = [recovered, repeated].filter(answer => answer.value.receipt).length;
  const persisted = Object.keys(saved).filter(key => !Object.hasOwn(reopened,key)).length;
  assert.equal(received, fixture.exchange.repeatedReadCount);
  assert.equal(persisted, fixture.exchange.publishedCount);
  assert.equal(JSON.stringify(matches[0]), bytes);
  return { prior, first, restored, invalid, observed: {
    input:request.input, invalidInput:altered.input, success:pending.value, resolve:pending.identities[0],
    units:units(cold.seed), forward, reverse, side, ceiling, detached, disconnected,
    rollback:{ prior:reopened.request.state, received, persisted, events:repeated.value.events }
  } };
}

const api = { createWorld, chunkSize, compileRegions, resolveRole, coastalCeiling };
const isolated = String.fromCharCode(112,97,105,114,45,55296,45,65);
for (const seed of ['0', '00', isolated]) {
  test('regional examples decode and retry in reverse tile order on '+JSON.stringify(seed), () => {
    const read = replayCase(seed, fixture, fixture.pair, api, assert);
    assert.equal(read.first.resolved, 28);
    assert.equal(read.restored.addresses, 28);
    assert.deepEqual(read.observed.rollback.prior, read.prior);
    assert.equal(read.invalid.reason, 'invalid_coordinate');
    assert.equal(read.invalid.receipt.field, 'input.borders[0][1][0]');
    return read;
  });
}
