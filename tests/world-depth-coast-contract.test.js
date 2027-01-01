import test from 'node:test';
import assert from 'node:assert/strict';
import archived from '../src/world-depth/coast/examples.json' with { type: 'json' };
import { currentWorld } from './current-world.js';
import { classifyLanding } from '../src/world-depth/coast/contract.js';
import { rankCandidates } from '../src/world-depth/random.js';

const examples = currentWorld(archived);
const copy = value => JSON.parse(JSON.stringify(value));
const first = request => request.context.survey.entries[0];
const spare = request => request.context.survey.entries[1];
const fresh = () => copy(examples.cases[0].request);
const path = 'context.survey.entries[0].';

function run(request) {
  const { state, input, context } = request;
  const result = classifyLanding(state, input, context);
  assert.equal(result.next, state);
  assert.deepEqual(result.events, []);
  assert.ok(Object.isFrozen(result.receipt));
  assert.equal(result.reason === null, result.ok);
  if (!result.ok) assert.ok(result.receipt.field);
  return result;
}

function refuse(request, reason, field) {
  const result = run(request);
  assert.equal(result.ok, false);
  assert.equal(result.reason, reason);
  assert.equal(result.receipt.field, field);
  return result.receipt;
}

function change(request, name, value) {
  request.input[name] = value;
  first(request).reading[name] = value;
}

function freeze(o) {
  if (o && typeof o === 'object') {
    Object.values(o).forEach(freeze);
    Object.freeze(o);
  }
  return o;
}

test('literal approaches reopen in both orders, keep their last receipt and replace exactly one sounding', () => {
  assert.equal(classifyLanding.length, 3);
  assert.equal(examples.signature, 'classifyLanding(state, input, context)');
  assert.equal(examples.schema, 1);
  assert.equal(examples.cases.length, 2);
  const [a, b] = examples.cases;
  assert.notEqual(a.identity.berth, b.identity.berth);
  for (const original of [a, b, b, a]) {
    const row = copy(original);
    const { request, invalid, expected } = row;
    const { input, context } = request;
    assert.deepEqual(context.pair, examples.pair);
    assert.deepEqual(row, original);
    assert.equal(context.seed, String.fromCharCode(...row.seedUnits));
    assert.equal(input.cell, row.identity.berth);
    assert.equal(input.tideMm, 0);
    assert.equal(input.gradePpm, 0);
    assert.equal(first(request).return.access, 'public');
    assert.equal(first(request).return.surface, 'path');
    assert.equal(Object.hasOwn(input, 'name'), false);
    assert.deepEqual(row.stateDifference, []);
    assert.equal(row.committedReceiptsAfterTwoReads, 0);
    const oneChange = copy(request);
    assert.equal(first(oneChange).arc[1].depthMm, row.change.before);
    first(oneChange).arc[1].depthMm = row.change.after;
    assert.deepEqual(oneChange, invalid.request);
    assert.equal(row.change.field, invalid.expected.receipt.field);
    const before = JSON.stringify(request);
    const initial = run(freeze(request));
    assert.deepEqual(initial, expected);
    assert.equal(initial.receipt.depthMm, 1500);
    assert.equal(initial.receipt.spareMm, 0);
    assert.deepEqual(run(request), expected);
    assert.deepEqual(run(freeze(invalid.request)), invalid.expected);
    assert.deepEqual(run(copy(invalid.request)), invalid.expected);
    assert.equal(invalid.expected.receipt.shoreWalk, true);
    const retry = JSON.parse(before);
    assert.deepEqual(run(retry), initial);
    assert.deepEqual(retry, original.request);
    const another = copy(invalid.request);
    another.input = copy(spare(another).reading);
    const offered = run(another);
    assert.ok(offered.ok);
    assert.deepEqual(offered.receipt, invalid.expected.receipt.reserve);
    assert.deepEqual(offered.next.lastReceipt, request.state.lastReceipt);
    assert.equal(JSON.stringify(request), before);
  }
});

test('the entire loaded sweep must be wet, connected, clear and free of excluded vegetation', () => {
  for (const i of [0, 1, 2]) {
    for (const [name, value, why] of [
      ['water', 'land', 'dry'], ['cover', 'roots', 'vegetation'], ['cover', 'reeds', 'vegetation'],
      ['depthMm', 1499, 'shallow'], ['widthMm', 2199, 'narrow'], ['clearanceMm', 2299, 'overhead'],
      ['protected', true, 'protected'], ['from', 'displaced', 'disconnected']
    ]) {
      const req = fresh();
      first(req).arc[i][name] = value;
      const receipt = refuse(req, why, path + 'arc[' + i + '].' + name);
      assert.ok(receipt.shoreWalk);
      assert.ok(Object.isFrozen(receipt.reserve));
      assert.equal(receipt.reserve.cell, spare(req).reading.cell);
    }
  }
  const req = fresh();
  first(req).arc[1].cover = 'reeds';
  req.context.craft.allowReeds = true;
  assert.ok(run(req).ok);
  first(req).arc[1].cover = 'roots';
  refuse(req, 'vegetation', path + 'arc[1].cover');
  const loop = fresh();
  first(loop).arc[1].to = first(loop).arc[0].from;
  refuse(loop, 'loop', path + 'arc[1].to');
  const lost = fresh();
  first(lost).arc.pop();
  refuse(lost, 'wrong_cell', path + 'arc[1].to');
  const short = fresh();
  first(short).arc.shift();
  refuse(short, 'disconnected', path + 'arc[0].from');
});

test('low water, high water, deck step and both signs of grade include their exact limits', () => {
  const req = fresh();
  change(req, 'tideMm', -1);
  refuse(req, 'shallow', path + 'reading.depthMm');
  change(req, 'depthMm', 1501);
  refuse(req, 'shallow', path + 'arc[0].depthMm');
  req.context.craft.draftMm = 1199;
  assert.ok(run(req).ok);
  req.context.craft.draftMm = 1200;
  change(req, 'tideMm', 100);
  assert.equal(run(req).receipt.clearanceMm, 2300);
  change(req, 'tideMm', 101);
  refuse(req, 'overhead', path + 'reading.clearanceMm');
  change(req, 'tideMm', 100);
  first(req).return.dryMm = 100;
  assert.equal(refuse(req, 'wet_return', path + 'return.dryMm').shoreWalk, false);
  first(req).return.surface = 'pier';
  assert.ok(run(req).ok);
  first(req).return.stepMm = 320;
  assert.equal(run(req).receipt.stepMm, 260);
  first(req).return.stepMm = 319;
  assert.equal(refuse(req, 'deck_step', path + 'return.stepMm').shoreWalk, true);
  first(req).return.stepMm = 740;
  assert.ok(run(req).ok);
  first(req).return.stepMm = 741;
  refuse(req, 'deck_step', path + 'return.stepMm');
  first(req).return.stepMm = 540;
  for (const sign of [-1, 1]) {
    change(req, 'gradePpm', sign * 60000);
    assert.ok(run(req).ok);
    change(req, 'gradePpm', sign * 60001);
    assert.equal(refuse(req, 'steep', path + 'reading.gradePpm').shoreWalk, false);
  }
});

test('a dry return is public, continuous, unsealed and checked even with a deep approach', () => {
  for (const [name, value, why] of [
    ['access', 'sealed', 'closed_return'], ['access', 'private', 'closed_return'],
    ['rootEdge', 'unrelated', 'wrong_return'], ['protected', true, 'protected'],
    ['clear', false, 'blocked_return'], ['dry', false, 'wet_return'], ['dryMm', 541, 'invalid_floor']
  ]) {
    const req = fresh();
    first(req).return[name] = value;
    assert.equal(refuse(req, why, path + 'return.' + name).shoreWalk, false);
  }
});

test('the spare berth is chosen after protections, with seed-stable ties and no fictitious reservation', () => {
  const req = copy(examples.cases[0].invalid.request);
  const rows = req.context.survey.entries;
  const alternate = copy(rows[1]);
  alternate.reading.cell = alternate.arc[2].to = 'another-water-cell';
  alternate.return.rootEdge = alternate.reading.rootEdge = 'another-gate';
  rows.push(alternate);
  const seed = req.context.seed;
  const [firstId] = rankCandidates(seed, 'coast', 'reserve', [alternate.reading.cell, spare(req).reading.cell]);
  const choice = () => run(req).receipt.reserve;
  assert.equal(choice().cell, firstId);
  const reversed = copy(req);
  reversed.context.survey.entries.reverse();
  assert.deepEqual(run(reversed).receipt.reserve, choice());
  alternate.arc[0].protected = true;
  assert.equal(choice(), null);
  alternate.arc[0].protected = false;
  alternate.return.protected = true;
  assert.equal(choice().cell, spare(req).reading.cell);
  spare(req).return.rootEdge = spare(req).reading.rootEdge = alternate.return.rootEdge;
  assert.equal(choice(), null);
  assert.equal(run(req).receipt.shoreWalk, true);
  rows.splice(1);
  assert.equal(choice(), null);
  assert.equal(run(req).next.revision, 7);
});

test('protecting a reach also excludes its reverse and protecting a cell closes approaches through it', () => {
  const req = fresh();
  const a = first(req), b = spare(req);
  const [start, end] = [a.arc[0].from, a.arc[0].to];
  b.openWater = b.arc[0].from = end;
  b.arc[0].to = b.arc[1].from = start;
  b.arc[0].protected = true;
  assert.equal(refuse(req, 'protected', path + 'arc[0].protected').reserve, null);
  b.arc[0].protected = false;
  b.reading.protected = true;
  a.arc[1].to = a.arc[2].from = b.reading.cell;
  assert.equal(refuse(req, 'protected', path + 'arc[1].to').reserve, null);
});

test('schema, identity and revision errors identify the field before attempting recovery', () => {
  for (const [name, value] of [
    ['cell', ''], ['rootEdge', false], ['gradePpm', 2147483648], ['gradePpm', -2147483649],
    ['depthMm', null], ['depthMm', NaN], ['depthMm', -1], ['tideMm', Infinity], ['tideMm', 0.5],
    ['clearanceMm', -Infinity], ['protected', 1], ['protected', 'false']
  ]) {
    const req = fresh();
    req.input[name] = value;
    assert.deepEqual(refuse(req, 'invalid_field', 'input.' + name), { field: 'input.' + name });
  }
  for (const [edit, why, field] of [
    [r => delete r.input.protected, 'invalid_field', 'input.protected'],
    [r => { r.input.label = 'Chosen by name'; }, 'unknown_field', 'input.label'],
    [r => { r.input.cell += ' '; }, 'unknown_cell', 'input.cell'],
    [r => { r.input.depthMm++; }, 'survey_changed', 'input.depthMm'],
    [r => { r.state.planKey += ' '; }, 'wrong_world', 'state.planKey'],
    [r => { r.state.revision = 4294967296; }, 'invalid_field', 'state.revision'],
    [r => { r.context.survey.revision--; }, 'stale_survey', 'context.survey.revision'],
    [r => { r.context.survey.planKey = 'other'; }, 'wrong_world', 'context.survey.planKey'],
    [r => { r.context.pair.generator += 'x'; }, 'wrong_generator', 'context.pair.generator'],
    [r => { r.context.pair.pin = 'a'.repeat(40); }, 'wrong_pin', 'context.pair.pin'],
    [r => { r.context.pair.game = 'abc'; }, 'invalid_field', 'context.pair.game'],
    [r => { r.context.craft.draftMm = 2147483647; }, 'overflow', 'context.craft.marginMm'],
    [r => { change(r, 'tideMm', 2147483647); }, 'overflow', path + 'reading.depthMm'],
    [r => { change(r, 'tideMm', -2147483648); }, 'overflow', path + 'reading.clearanceMm'],
    [r => { first(r).arc[1].cover = 'unknown'; }, 'invalid_field', path + 'arc[1].cover'],
    [r => { first(r).arc[1].water = 'missing'; }, 'invalid_field', path + 'arc[1].water'],
    [r => { first(r).arc[0].widthMm = NaN; }, 'invalid_field', path + 'arc[0].widthMm'],
    [r => { first(r).return.surface = 'roof'; }, 'invalid_field', path + 'return.surface'],
    [r => { first(r).return.access = 'maybe'; }, 'invalid_field', path + 'return.access'],
    [r => { delete first(r).arc[1]; }, 'invalid_field', path + 'arc[1]'],
    [r => { first(r).arc.length = 0; }, 'invalid_list', path + 'arc'],
    [r => { spare(r).arc[1].widthMm = 2.9; }, 'invalid_field', 'context.survey.entries[1].arc[1].widthMm'],
    [r => { spare(r).reading.cell = r.input.cell; }, 'duplicate_cell', 'context.survey.entries[1].reading.cell']
  ]) {
    const req = fresh();
    edit(req);
    assert.deepEqual(refuse(req, why, field), { field });
  }
  const getter = fresh();
  Object.defineProperty(first(getter).arc[1], 'depthMm', { get() { assert.fail('getter called'); } });
  refuse(getter, 'invalid_field', path + 'arc[1].depthMm');
  const slot = fresh();
  Object.defineProperty(first(slot).arc, 1, { get() { assert.fail('slot read'); } });
  refuse(slot, 'invalid_field', path + 'arc[1]');
});

test('the plan retains exact UTF-16 code units through a read, refusal and reopened save', () => {
  for (const units of [[48], [48, 48], [97, 769], [225], [120, 55296, 121], [55357, 56994], Array(80).fill(66)]) {
    const req = fresh();
    const seed = String.fromCharCode(...units);
    req.context.seed = seed;
    req.state.planKey = req.context.survey.planKey = JSON.stringify([examples.pair.generator, seed, 'world', 1]);
    const reopened = copy(req);
    assert.ok(run(reopened).ok);
    first(reopened).arc[1].depthMm = 1490;
    const bad = refuse(reopened, 'shallow', path + 'arc[1].depthMm');
    assert.deepEqual(run(copy(reopened)).receipt, bad);
    assert.deepEqual(Array.from({ length: seed.length }, (_, i) => reopened.context.seed.charCodeAt(i)), units);
  }
  for (const seed of [' x', 'x ', 'a\nb', 'a\rb', 'x'.repeat(81)]) {
    const req = fresh();
    req.context.seed = seed;
    refuse(req, 'invalid_seed', 'context.seed');
  }
});
