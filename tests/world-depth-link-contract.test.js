import test from 'node:test';
import assert from 'node:assert/strict';
import archived from '../src/world-depth/link/examples.json' with { type: 'json' };
import { currentWorld } from './current-world.js';
import { routeAccess } from '../src/world-depth/link/contract.js';

const examples = currentWorld(archived);
const text = JSON.stringify(examples);
const copy = value => JSON.parse(JSON.stringify(value));
const reopen = () => JSON.parse(text);
const call = row => routeAccess(row.state, row.input, row.context);
function read(index = 0) {
  const saved = reopen(), { state, seedUnits } = saved.cases[index];
  const seed = String.fromCharCode(...seedUnits);
  const graph = { ...state, links: saved.links, active: saved.active };
  const context = { seed, pair: saved.pair, access: saved.access, query: saved.query, graph };
  return { state, input: saved.input, context };
}

function checked(row, reason = null, field) {
  const before = copy(row);
  const result = call(row);
  assert.equal(result.ok, !reason);
  assert.equal(result.reason, reason);
  if (field) assert.equal(result.receipt.field, field);
  assert.equal(result.next, row.state);
  assert.deepEqual(result.events, []);
  assert.ok(Object.isFrozen(result.receipt));
  assert.deepEqual(row, before);
  assert.deepEqual(result, call(copy(row)));
  return result.receipt;
}

function close(row, active) {
  const graph = row.context.graph;
  row.state.revision++;
  graph.revision = row.state.revision;
  graph.active = active.slice();
}

test('read the exact saved exchange twice, then change one millimetre of loaded height', () => {
  const { expected, mutation, duplicate } = examples;
  assert.equal(examples.schema, 1);
  assert.equal(examples.signature, 'routeAccess(state, input, context)');
  assert.equal(examples.cases.length, 2);
  for (const i of [0, 1]) {
    const row = read(i);
    const result = checked(row);
    assert.deepEqual(call(row), examples.cases[i].accepted);
    assert.deepEqual(result.edges, expected.edges);
    assert.equal(result.seconds, expected.seconds);
    assert.equal(result.metres, expected.metres);
    assert.equal(result.level, 1);
    assert.equal(result.endLevel, 0);
    assert.equal(result.excluded, null);
    assert.ok(Object.isFrozen(result.edges) && Object.isFrozen(result.query) && Object.isFrozen(result.pair));
    const receipts = Array.from({ length: duplicate.reads }, () => JSON.stringify(call(read(i)).receipt));
    assert.equal(new Set(receipts).size, duplicate.distinctReceipts);
    assert.equal(Object.hasOwn(row.state, 'receipts'), false);
    assert.equal(duplicate.committedReceipts, 0);
    assert.equal(row.context.query.heightMm, mutation.before);
    row.context.query.heightMm = mutation.after;
    assert.equal(checked(row, mutation.reason, mutation.diagnostic).excluded, 'clearance');
    assert.deepEqual(call(row), examples.cases[i].refused);
    assert.equal(result.query.heightMm, 3100);
    row.context.query.heightMm--;
    row.context.query.marginMm = 1;
    checked(row, 'clearance');
    row.context.query.marginMm = 0;
    row.context.query.maxGradePpm = 74999;
    assert.deepEqual(checked(row).edges, examples.closed.detour);
    assert.equal(Object.hasOwn(row.context.query, 'via'), false);
  }
  assert.equal(JSON.stringify(examples), text);
});

test('closing and reopening ramps recomputes each route without mixing levels, turns or platforms', () => {
  const row = read(), c = examples.closed;
  const { links } = row.context.graph;
  const initial = checked(row);
  assert.equal(initial.seconds, 10);
  assert.ok(!initial.edges.includes('forbidden') && !initial.edges.includes('street'));
  close(row, c.one);
  const detour = checked(row);
  assert.deepEqual(detour.edges, c.detour);
  assert.equal(detour.excluded, 'closed');
  assert.equal(detour.seconds, 14);
  close(row, c.both);
  checked(row, c.reason, 'context.graph.active');
  close(row, ['tide']);
  assert.deepEqual(checked(row).edges, initial.edges);
  row.context.query.platform = 'Another stop';
  checked(row, 'no_route');
  delete row.context.query.platform;
  row.context.query.level = 1;
  checked(row, 'no_route');
  row.context.query.level = 0;
  row.input = copy(links.find(l => l.reading.edge === 'street').reading);
  assert.deepEqual(checked(row).edges, ['street']);
  row.state.revision--;
  checked(row, 'version_conflict', 'context.graph.revision');
});

test('reverse and assist directions require their own live grants, physical arcs and turns', () => {
  const row = read(), { context: c } = row;
  const [out, , , , , , reverse, lift] = c.graph.links;
  row.input = copy(reverse.reading);
  c.query.to = 'cross';
  c.query.level = 1;
  delete c.query.platform;
  assert.deepEqual(checked(row).edges, examples.reverse.public);
  c.query.mode = 'wheelchair';
  checked(row, 'mode');
  c.access = 'assist';
  row.input = copy(lift.reading);
  assert.deepEqual(checked(row).edges, examples.reverse.assist);
  c.query.maxGradePpm = 39999;
  checked(row, 'grade');
  c.query.maxGradePpm = 75000;
  c.access = 'public';
  checked(row, 'restricted');
  row.input = copy(out.reading);
  c.query = { ...examples.query, via: reverse.reading.edge };
  checked(row, 'no_route');
  reverse.turns.push(out.reading.edge);
  assert.deepEqual(checked(row).edges, examples.expected.edges);
  c.query.via = lift.reading.edge;
  checked(row, 'restricted', 'context.query.via');
  c.query.via = 'street';
  checked(row, 'invalid_turn', 'context.query.via');
});

test('a berth requires both water and overhead clearance throughout the interval', () => {
  const row = read(), water = row.context.graph.links.at(-1);
  row.input = copy(water.reading);
  row.context.query = { mode: 'boat', to: 'bay', level: 0, heightMm: 2800, marginMm: 100,
    draftMm: 1200, maxGradePpm: 0 };
  assert.deepEqual(checked(row).edges, ['pier/bay']);
  row.context.query.draftMm++;
  checked(row, 'depth');
  row.context.query.draftMm--;
  row.context.query.heightMm++;
  checked(row, 'clearance');
  row.context.query.heightMm--;
  close(row, ['tide']);
  checked(row, 'temporarily_unavailable');
  delete water.depthMm;
  checked(row, 'invalid_field', 'context.graph.links[8].depthMm');
});

test('strict records report the first failing field, even on an unused turn', () => {
  for (const [path, value] of [
    ['edge', ''], ['from', null], ['to', 1], ['level', -32769], ['level', 32768], ['level', NaN],
    ['metres', -1], ['metres', 4294967296], ['seconds', 0.5], ['seconds', Infinity],
    ['clearanceMm', 2147483648], ['clearanceMm', -2147483649], ['closures', undefined]
  ]) {
    const row = read();
    row.input[path] = value;
    const reply = call(row);
    assert.equal(reply.ok, false);
    assert.equal(reply.receipt.field, 'input.' + path);
    assert.equal(reply.next, row.state);
    assert.deepEqual(reply.events, []);
    assert.ok(Object.is(row.input[path], value));
  }
  const row = read();
  for (const field of Object.keys(row.input)) {
    const changed = read();
    delete changed.input[field];
    checked(changed, 'invalid_field', 'input.' + field);
  }
  for (const [name, value, field] of [
    ['modes', ['bus', 'hike'], 'modes[1]'], ['closures', [''], 'closures[0]'], ['modes', [], 'modes'],
    ['closures', ['gate/E', 'gate/E'], 'closures[1]'], ['modes', new Array(3), 'modes[0]']
  ]) {
    const changed = read();
    changed.input[name] = value;
    assert.equal(call(changed).receipt.field, 'input.' + field);
  }
  let touched = false;
  const trap = { enumerable: true, get() { touched = true; return 0; } };
  const getter = read();
  Object.defineProperty(getter.input, 'metres', trap);
  assert.equal(call(getter).receipt.field, 'input.metres');
  Object.defineProperty(getter.context.graph.links[8].turns, '0', trap);
  getter.input = copy(row.input);
  assert.equal(call(getter).receipt.field, 'context.graph.links[8].turns[0]');
  assert.equal(touched, false);
  const inherited = read();
  inherited.input = Object.create(row.input);
  assert.equal(call(inherited).reason, 'invalid_record');
  const wrong = read();
  wrong.context.graph.links[0].turns.push('return/P');
  checked(wrong, 'invalid_turn', 'context.graph.links[0].turns[1]');
  wrong.context.graph.links[0].turns.pop();
  wrong.context.graph.links[1].endLevel = 1;
  wrong.context.graph.links[1].turns = ['return/P'];
  checked(wrong, 'invalid_turn', 'context.graph.links[1].turns[0]');
  const duplicate = read();
  duplicate.context.graph.links.push(copy(duplicate.context.graph.links[0]));
  checked(duplicate, 'duplicate_edge', 'context.graph.links[9].reading.edge');
  const stale = read();
  stale.input.clearanceMm++;
  checked(stale, 'survey_changed', 'input.clearanceMm');
  stale.input = copy(row.input);
  stale.input.closures = [];
  checked(stale, 'survey_changed', 'input.closures');
  stale.input = copy(row.input);
  stale.input.host = true;
  checked(stale, 'unknown_field', 'input.host');
  const closed = read();
  close(closed, ['gate/outside']);
  checked(closed, 'unknown_closure', 'context.graph.active[0]');
});

test('exact seed units bind the response to the accepted world, pin and revision', () => {
  const row = read();
  row.context.seed = '00';
  checked(row, 'wrong_world', 'state.planKey');
  row.context.seed = '0 ';
  checked(row, 'invalid_seed');
  row.context.seed = '0';
  row.context.pair.pin = 'f'.repeat(40);
  checked(row, 'wrong_pin');
  row.context.pair = copy(examples.pair);
  row.context.pair.generator = 'previous';
  checked(row, 'wrong_generator');
  for (const units of examples.extraSeedUnits) {
    const r = read();
    const seed = r.context.seed = String.fromCharCode(...units);
    r.context.graph.planKey = r.state.planKey = JSON.stringify([r.context.pair.generator, seed, 'world', 1]);
    const back = JSON.parse(checked(r).planKey)[1];
    assert.deepEqual(Array.from({ length: back.length }, (_, i) => back.charCodeAt(i)), units);
    r.context.graph.planKey = read().state.planKey;
    checked(r, 'wrong_world', 'context.graph.planKey');
  }
});

function small(links, goal = 'finish') {
  const row = read();
  const make = ([edge, from, to, seconds, turns, metres = 0]) => ({
    reading: { edge, from, to, modes: ['walk'], level: -32768, metres, seconds,
      clearanceMm: 2147483647, closures: [] },
    endLevel: -32768, gradePpm: -2147483648, access: ['public'], turns
  });
  row.context.graph.links = links.map(make);
  row.context.query = { mode: 'walk', to: goal, level: -32768, heightMm: 0,
    marginMm: 0, draftMm: 0, maxGradePpm: 4294967295 };
  row.input = copy(row.context.graph.links[0].reading);
  return row;
}

test('rank seconds before complete opaque IDs. Allow zero-time changes without looping', () => {
  const row = small([
    ['open', 'start', 'mid', 1, ['a!', 'a', 'z', '0']],
    ['a!', 'mid', 'finish', 9, []],
    ['a', 'mid', 'far', 0, ['z/end', '!']],
    ['z/end', 'far', 'finish', 9, []],
    ['!', 'far', 'mid', 0, ['a']],
    ['0', 'mid', 'finish', 10, []],
    ['z', 'mid', 'finish', 9, []]
  ]);
  const expected = ['open', 'a', 'z/end'];
  assert.deepEqual(checked(row).edges, expected);
  row.context.graph.links.reverse();
  for (const l of row.context.graph.links) l.turns.reverse();
  assert.deepEqual(checked(row).edges, expected);
  row.context.graph.links.find(l => l.reading.edge === 'z').reading.seconds = 8;
  assert.deepEqual(checked(row).edges, ['open', 'z']);
  row.context.query.to = 'start';
  assert.deepEqual(checked(row).edges, []);
  const max = 4294967295;
  const long = small([['east', 'start', 'mid', max, ['west'], max], ['west', 'mid', 'finish', max, [], max]]);
  const totals = checked(long);
  assert.equal(totals.seconds, max * 2);
  assert.equal(totals.metres, max * 2);
});

// Independent oracle for small directed graphs. Enumerate whole legal
// paths including zero-weight transfers, then sort the completed answers.
function enumerate(row) {
  const links = row.context.graph.links;
  const completed = [];
  function visit(l, ids, seconds) {
    const r = l.reading;
    if (ids.includes(r.edge)) return;
    const next = [...ids, r.edge];
    const cost = seconds + r.seconds;
    if (r.to === 'finish') completed.push({ ids: next, cost });
    else for (const edge of links) if (l.turns.includes(edge.reading.edge)) visit(edge, next, cost);
  }
  for (const l of links) if (l.reading.from === 'start') visit(l, [], 0);
  completed.sort((a, b) => {
    if (a.cost !== b.cost) return a.cost - b.cost;
    for (let i = 0; i < Math.min(a.ids.length, b.ids.length); i++) {
      if (a.ids[i] !== b.ids[i]) return a.ids[i] < b.ids[i] ? -1 : 1;
    }
    return a.ids.length - b.ids.length;
  });
  return completed[0];
}

test('all 256 restrictions on the same small junction agree with a separate exhaustive reader', () => {
  const high = String.fromCharCode(55357, 56320);
  const low = String.fromCharCode(57344);
  const codes = [high, low, 'x', 'x!', 'x/k', 'z', 'a', 'b'];
  let found = 0;
  for (let mask = 0; mask < 256; mask++) {
    const links = [
      [high, 'start', 'left', 1, ['x', 'x!', 'z']],
      [low, 'start', 'right', 1, ['x/k', 'a']],
      ['x', 'left', 'right', 0, ['a', 'x/k']],
      ['x!', 'left', 'left', 0, ['x', 'z']],
      ['x/k', 'right', 'left', 0, ['x', 'x!', 'z']],
      ['z', 'left', 'finish', 2, []],
      ['a', 'right', 'end', 0, ['b']],
      ['b', 'end', 'finish', 2, []]
    ];
    let turn = 0;
    for (const arc of links) arc[4] = arc[4].filter(() => mask & (1 << (turn++ % 8)));
    const row = small(links);
    if (mask % 2) row.context.graph.links.reverse();
    const expected = enumerate(row), reply = call(row);
    assert.equal(reply.ok, !!expected, String(mask));
    if (expected) {
      found++;
      assert.deepEqual(reply.receipt.edges, expected.ids);
      assert.equal(reply.receipt.seconds, expected.cost);
      assert.ok(codes.includes(reply.receipt.edges[0]));
    } else assert.equal(reply.reason, 'no_route');
  }
  assert.ok(found > 0 && found < 256);
});
