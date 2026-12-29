import test from 'node:test';
import assert from 'node:assert/strict';
import examples from '../src/world-depth/fit/examples.json' with { type: 'json' };
import { fitVenue } from '../src/world-depth/fit/contract.js';
import { key, segDist2 } from '../src/math.js';

const saved = JSON.stringify(examples);
const reopen = () => JSON.parse(saved);
const copy = value => JSON.parse(JSON.stringify(value));
const units = seed => Array.from({ length: seed.length }, (_, i) => seed.charCodeAt(i));

function inspect(record, input = record.input) {
  const before = copy(record);
  const original = copy(input);
  const result = fitVenue(record.state, input, record.context);
  assert.deepEqual(record, before);
  assert.deepEqual(input, original);
  assert.deepEqual(result.next, before.state);
  assert.deepEqual(result.events, []);
  assert.deepEqual(copy(result), result);
  return result;
}

function refusal(record, reason, field) {
  const expected = { ok: false, next: copy(record.state), events: [], reason, receipt: { field } };
  assert.deepEqual(inspect(record), expected);
  assert.deepEqual(inspect(copy(record)), expected);
}

function inWorld(seed) {
  const record = reopen();
  const { state, context, expected, invalid } = record;
  const planKey = JSON.stringify([context.pair.generator, seed, 'world', 1]);
  state.planKey = planKey;
  context.seed = seed;
  const entrance = context.entrance;
  entrance.planKey = planKey;
  entrance.progressKey = JSON.stringify([planKey, 'progress', entrance.role, entrance.slot]);
  expected.next.planKey = planKey;
  expected.receipt.planKey = planKey;
  invalid.expected.next.planKey = planKey;
  return record;
}

function follow(record, route, start, edges) {
  let current = start;
  for (const id of edges) {
    const edge = record.input.portals.find(portal => portal.id === id);
    assert.ok(edge);
    assert.equal(edge.access, route.access);
    assert.ok(edge.from === current || edge.to === current);
    assert.ok(!record.context.closed.includes(id));
    current = edge.from === current ? edge.to : edge.from;
    const point = record.context.points.find(row => row.id === current);
    assert.equal(point.access, route.access);
  }
  return current;
}

test('FIT exchange binds the surveyed queue and independent approaches to one parcel', () => {
  const record = reopen();
  const { input, context, expected, compatibility } = record;
  const ground = at => [at[0], at[2]];
  const locate = id => ground(context.points.find(point => point.id === id).at);
  const hall = locate('hall');
  const turn = locate('turn');
  const counter = locate('counter');
  const queue = ground(context.solids.find(box => box.id === 'queue').at);
  assert.deepEqual([hall, turn, counter].map(at => key(at, 100)), compatibility.keys);
  assert.equal(segDist2(queue, hall, counter), compatibility.directGap2);
  assert.equal(segDist2(queue, hall, turn), compatibility.bypassGap2);
  assert.equal(segDist2(queue, turn, counter), compatibility.bypassGap2);
  assert.deepEqual(units(context.seed), record.seedUnits);
  assert.deepEqual(inWorld(context.seed), record);
  assert.equal(context.pair.pin, context.pair.atlas);
  assert.equal(input.level, 0);
  assert.equal(context.entrance.slot, 0);
  assert.ok(input.portals.every(edge => !Object.hasOwn(edge, 'steps')));
  const first = inspect(record);
  assert.deepEqual(first, expected);
  assert.equal(first.receipt.parcel, context.entrance.siteId);
  for (const route of first.receipt.routes) {
    const origin = route.access === 'public' ? input.returnId : context.service;
    const socket = input.sockets.find(row => row.id === route.socket);
    assert.equal(route.fixture, socket.fixture);
    assert.equal(follow(record, route, origin, route.inbound), socket.room);
    assert.equal(follow(record, route, socket.room, route.outbound), origin);
  }
  const restored = inspect(reopen());
  assert.deepEqual(restored, first);
  const repeated = inspect({ ...reopen(), state: copy(restored.next) });
  assert.deepEqual(repeated, first);
  assert.equal(repeated.next.receipts.length, record.savedReceiptCount);
  assert.deepEqual(repeated.receipt.roomKeys, expected.receipt.roomKeys);
  assert.equal(JSON.stringify(examples), saved);
});

test('one centimetre lost on the remaining public route refuses the unchanged accessible label', () => {
  const record = reopen();
  const { invalid } = record;
  const changed = copy(record.input);
  assert.equal(invalid.field, 'input.portals[2].width');
  assert.equal(changed.portals[2].width, 0.9);
  changed.portals[2].width = 0.89;
  assert.deepEqual(changed, invalid.input);
  assert.deepEqual(inspect(record, invalid.input), invalid.expected);
  const retried = reopen();
  assert.deepEqual(inspect(retried, retried.invalid.input), invalid.expected);
  assert.deepEqual(inspect(reopen()), record.expected);
});

test('queue departure opens the short route and staff closure cannot borrow the public entrance', () => {
  const record = reopen();
  const later = copy(record.expected);
  record.context.solids[1].at = copy(record.afterQueue.at);
  later.receipt.routes[0] = copy(record.afterQueue.route);
  later.receipt.blocked = copy(record.afterQueue.blocked);
  assert.deepEqual(inspect(record), later);
  const evening = reopen();
  evening.context.closed = copy(evening.afterHours.closed);
  assert.deepEqual(inspect(evening), { ...evening.afterHours.expected, next: evening.state });
  const publicClosed = reopen();
  publicClosed.context.closed = [publicClosed.input.door];
  assert.deepEqual(inspect(publicClosed), publicClosed.invalid.expected);
  assert.deepEqual(inspect(reopen()), evening.expected);
});

test('physical obstructions take precedence over dressing, turning and reaching', () => {
  const fixed = reopen();
  fixed.context.solids[2].kind = 'structure';
  assert.deepEqual(inspect(fixed), fixed.invalid.expected);
  const turn = reopen();
  turn.context.solids[4].at = [8, 0, 0.95];
  refusal(turn, 'blocked_use_space', 'input.sockets[0].at');
  const reach = reopen();
  reach.context.solids.push({ id: 'screen', kind: 'structure', at: [8.78, 0.95, 0], metres: [0.02, 0.1, 0.3] });
  refusal(reach, 'blocked_interaction', 'input.sockets[0].fixture');
  const privateUse = reopen();
  privateUse.input.sockets[1].access = 'public';
  refusal(privateUse, 'access_conflict', 'input.sockets[1].access');
});

test('exact world identities survive reversed reads, refusal retries and interrupted inspection', () => {
  function read(world) {
    const record = inWorld(world.seed);
    const bytes = JSON.stringify(record);
    const first = inspect(record);
    assert.deepEqual(first, record.expected);
    assert.deepEqual(units(JSON.parse(first.receipt.planKey)[1]), world.units);
    const reopened = JSON.parse(bytes);
    assert.deepEqual(units(reopened.context.seed), world.units);
    assert.deepEqual(inspect(reopened, reopened.invalid.input), record.invalid.expected);
    assert.deepEqual(inspect(reopened, reopened.invalid.input), record.invalid.expected);
    const restored = inspect(JSON.parse(bytes));
    assert.deepEqual(restored, first);
    return restored.receipt;
  }
  const worlds = reopen().worlds;
  const forward = worlds.map(read);
  assert.deepEqual(worlds.slice().reverse().map(read).reverse(), forward);
  for (let i = 0; i < forward.length; i++) {
    for (let j = 0; j < i; j++) assert.notEqual(forward[i].planKey, forward[j].planKey);
  }
  const conflict = inWorld(worlds[0].seed);
  conflict.context.entrance = inWorld(worlds[1].seed).context.entrance;
  refusal(conflict, 'version_conflict', 'context.entrance.planKey');
  const upper = inWorld('a'.repeat(78) + '🌿');
  assert.deepEqual(units(upper.context.seed).slice(-2), [55356, 57151]);
  assert.equal(upper.context.seed.length, 80);
  assert.deepEqual(inspect(upper), upper.expected);
  const over = inWorld(upper.context.seed + 'a');
  assert.deepEqual(units(over.context.seed).slice(-3), [55356, 57151, 97]);
  refusal(over, 'invalid_seed', 'context.seed');
});
