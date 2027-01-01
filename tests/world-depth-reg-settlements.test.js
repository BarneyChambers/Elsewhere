import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, restoreWorld, saveWorld } from '../src/index.js';
import { site } from '../src/network.js';
import { coastalPlaces } from '../src/coast.js';
import { coastalCeiling } from '../src/geography.js';
import { resolveRole } from '../src/world-depth/id/contract.js';
import { compileRegions } from '../src/world-depth/reg/contract.js';
import archived from '../src/world-depth/reg/examples.json' with { type: 'json' };
import { currentWorld } from './current-world.js';

const fixture = currentWorld(archived);

const sample = fixture.cases[0];
const options = { cacheScale: 0.25 };
function box(l,t,r,b) { return [[l,t],[r,t],[r,b],[l,b],[l,t]]; }
function request(...ids) {
  const row = structuredClone(sample.request);
  row.input.settlements = ids;
  return row;
}
function call(world, row, options = {}) {
  const snapshot = structuredClone(row);
  const answer = compileRegions(row.state, row.input, {
    world, seed: world.seed, pair: fixture.pair, resolveRole, coastalCeiling, ...options
  });
  assert.equal(answer.next, row.state);
  assert.deepEqual(answer.events, []);
  assert.deepEqual(row, snapshot);
  return answer;
}
function deny(world, row, index = 0) {
  const answer = call(world, row, { resolveRole() { assert.fail('Invalid town reached ID resolution'); } });
  assert.deepEqual(answer, { ok:false, next:row.state, events:[], reason:'invalid_settlement',
    receipt:{field:'input.settlements[' + index + ']'} });
  return answer;
}

test('a loaded county cannot redirect its addresses to an out-of-bounds native town', async () => {
  const world = createWorld('0', options);
  const remote = site(world, 0, 10, 30);
  assert.equal(remote.id, 'p0/10/30');
  assert.notEqual(world.languageAt(...remote.p).code, sample.request.input.language);
  const row = request(world.home.id, remote.id);
  const saved = await saveWorld(world, {progress:row});
  const denied = deny(world, row, 1);
  const cold = await restoreWorld(saved, options);
  assert.deepEqual(deny(cold.world, cold.progress, 1), denied);
  assert.equal(await saveWorld(cold.world, {progress:cold.progress}), saved);
  assert.deepEqual(call(cold.world, request(cold.world.home.id)), sample.success);
  return {remote:remote.id, refusal:denied.reason, field:denied.receipt.field};
});

test('a public approach cannot borrow another world or publish a missing measurement', () => {
  const world = createWorld('0', options);
  const row = request(world.home.id);
  const bounds = [-16777216, -16777216, 16777216, 16777216];
  let resolved = 0;
  function measure(accessSurvey) {
    return call(world, row, { accessSurvey, resolveRole() { resolved++; } });
  }
  const stale = measure({ world:createWorld('00', options), bounds, clear:() => true });
  assert.equal(stale.reason, 'invalid_sampler');
  const absent = measure({ world, bounds, clear:() => undefined });
  assert.equal(absent.reason, 'invalid_sample');
  assert.equal(absent.receipt.field, 'context.accessSurvey');
  assert.equal(resolved, 0);
  const missing = call(world, row, { resolveRole(state, input, context) {
    const result = resolveRole(state, input, context);
    return { ...result, receipt:{ ...result.receipt, at:new Array(3) } };
  } });
  assert.equal(missing.reason, 'binding_conflict');
  assert.equal(missing.receipt.field, 'input.coverage');
});

test('place references reject alternate spellings, malformed cells, absent towns and child IDs', () => {
  const world = createWorld('0', options);
  assert.ok(!site(world, 2, 0, 0));
  const invalid = ['p0/000/000','p0/-0/0','p1/01/0','p2/0/0','p0/1e2/0',
    'p0/9007199254740993/1','p0/'+'9'.repeat(81)+'/0','p0/0/0/lot','cape/000','cape/0','bay','bay/1'];
  for (const id of invalid) deny(world, request(id));
  const legitimate = request('0','00','authored-village');
  const answer = call(world, legitimate);
  assert.ok(answer.ok, answer.reason);
  assert.deepEqual([...new Set(answer.receipt.addresses.map(entry => entry[3]))].sort(),
    [...legitimate.input.settlements].sort());
  return {refused:invalid, opaque:legitimate.input.settlements};
});

test('native towns and coastal settlements must be local, including excluded areas', () => {
  const world = createWorld('0', options);
  const islands = structuredClone(world.islandDestinations());
  const remote = site(world, 0, 10, 30);
  const cape = coastalPlaces(world).find(t => t.id === 'cape/0');
  const bay = coastalPlaces(world).find(t => t.id === 'bay');
  assert.ok(cape && bay);
  const row = request(world.home.id, remote.id, cape.id, bay.id);
  row.input.borders = [box(-16777216,-16777216,16777216,16777216)];
  const first = call(world, row);
  assert.ok(first.ok, first.reason);
  assert.deepEqual([...new Set(first.receipt.addresses.map(entry => entry[3]))].sort(),
    [...row.input.settlements].sort());
  const reversed = structuredClone(row);
  reversed.input.settlements.reverse();
  assert.deepEqual(call(world, reversed), first);
  const [x,z] = remote.p.map(Math.floor);
  row.input.borders.push(box(x-10,z-10,x+10,z+10));
  deny(world, row, 1);
  assert.deepEqual(world.islandDestinations(), islands);
  return {accepted:reversed.input.settlements, excluded:remote.id, islands:islands.length};
});

test('custom record worlds retain their local IDs and an interrupted resolution cannot contaminate retry', () => {
  const world = createWorld('0', options);
  const source = {seed:world.seed, generatorId:world.generatorId, home:world.home};
  for (const key of ['languageAt','region','terrainAt','habitatAt','groundAt','chunk']) {
    source[key] = world[key].bind(world);
  }
  const synthetic = request('p0/000/000');
  const answer = call(source, synthetic, {coastalCeiling:(_,x,z) => coastalCeiling(world,x,z)});
  assert.equal(answer.ok, true);
  assert.ok(answer.receipt.addresses.every(row => row[3] === synthetic.input.settlements[0]));
  const row = request(world.home.id);
  const before = structuredClone(row);
  let count = 0;
  assert.throws(() => call(world, row, {
    resolveRole(...args) {
      if (++count === 15) throw Error('Stop during resolution');
      return resolveRole(...args);
    }
  }), /Stop during resolution/);
  assert.deepEqual(row, before);
  assert.deepEqual(call(world, row), sample.success);
  return {count, synthetic:answer.ok, retry:sample.success.receipt.addresses.length};
});
