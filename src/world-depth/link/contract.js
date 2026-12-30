/**
 * A-LINK.K01 · routeAccess(state, input, context)
 *
 * Inspect the host's directed survey. No command, booking, mutation, event
 * or persistent receipt. All listed fields are required and non-null unless
 * marked ?. IDs are exact, nonempty strings. Lists preserve order and have
 * no duplicates. Integer domains are inclusive. Metres and seconds are
 * whole units, heights and depths millimetres, grades parts per million.
 *
 * input identifies the inspected interval. Routes may use alternatives.
 *   edge          Id of one directed interval within a way
 *   from, to      Id of its start and end junctions
 *   modes         nonempty Mode[] permitted by this interval
 *   level         i16 start level, part of the start junction's identity
 *   metres        u32 distance over the interval
 *   seconds       u32 travel time in this direction
 *   clearanceMm   i32 least available height along the entire interval
 *   closures      Id[] of restrictions capable of closing this direction
 *
 * state {planKey, revision:u32} is the accepted read snapshot. planKey is
 * the exact JSON [generator, seed, "world", 1]. context supplies seed, pair
 * {game, atlas, pin, generator}, a trusted access Code and the following.
 *
 * graph {planKey, revision:u32, active:Id[], links:Link[]} is the complete
 * survey for this query. The host updates revision with every restriction
 * change. Only listed active IDs close links. Conditions are checked anew
 * on every read. A Link contains reading (same shape as input), endLevel
 * (i16), gradePpm (i32 steepest signed slope), access (nonempty Access[]),
 * turns (Id[] of legal next directed edges), depthMm? (u32 minimum water
 * depth, mandatory for boat) and platform? (Id beside the arrival).
 * Nothing infers a reverse direction, ramp or turn from coincident points.
 *
 * query {mode, to:Id, level:i16, heightMm:u32, marginMm:u32, draftMm:u32,
 * maxGradePpm:u32, platform?:Id, via?:Id} begins at input.from and its
 * level. via is an optional completed incoming edge limiting the first turn.
 * Require loaded height plus margin, and for boats draft plus margin. Round
 * available clearances down and requirements up when preparing the survey.
 * Limits are inclusive. Land modes require zero draft. Access and Mode
 * codes are enumerated below. An assist grant never creates a reverse edge.
 *
 * A read returns the same state, no events and one frozen result or
 * diagnostic. Path totals use safe integers or exact decimal strings.
 * Minimise seconds, then compare complete edge ID arrays in UTF-16 order.
 * Zero-second transfers are allowed. A directed edge cannot be repeated.
 */
import { Heap } from '../../path.js';
import { GENERATOR_ID } from '../../revision.js';
import { admitSeed } from '../admit.js';

const id = x => typeof x === 'string' && x.length > 0;
const hash = x => typeof x === 'string' && /^[a-f0-9]{40}$/.test(x);
const int = (min, max) => x => Number.isInteger(x) && x >= min && x <= max;
const i16 = int(-32768, 32767), i32 = int(-2147483648, 2147483647), u32 = int(0, 4294967295);
const mode = x => ['walk', 'wheelchair', 'cycle', 'drive', 'bus', 'boat', 'rail'].includes(x);
const access = x => ['public', 'assist', 'service'].includes(x);
const present = x => x != null;
const issue = (reason, field) => ({ reason, field });
const reading = { edge: id, from: id, to: id, modes: present, level: i16,
  metres: u32, seconds: u32, clearanceMm: i32, closures: present };
const query = { mode, to: id, level: i16, heightMm: u32, marginMm: u32, draftMm: u32, maxGradePpm: u32 };
const link = { reading: present, endLevel: i16, gradePpm: i32, access: present, turns: present };

function data(value, key) {
  const descriptor = Object.getOwnPropertyDescriptor(value, key);
  return descriptor?.enumerable && Object.hasOwn(descriptor, 'value');
}

// Check descriptors before reading values. Do not treat holes, inherited
// IDs, accessors or omitted dimensions as a measured zero.
function record(value, path, fields, optional = {}, exact = true) {
  if (value === null || typeof value !== 'object' || Array.isArray(value) ||
      ![null, Object.prototype].includes(Object.getPrototypeOf(value))) return issue('invalid_record', path);
  for (const [key, check] of Object.entries(fields)) {
    if (!data(value, key) || !check(value[key])) return issue('invalid_field', path + '.' + key);
  }
  for (const [key, check] of Object.entries(optional)) {
    if (Object.hasOwn(value, key) && (!data(value, key) || !check(value[key]))) return issue('invalid_field', path + '.' + key);
  }
  if (exact) for (const key of Reflect.ownKeys(value)) {
    if (!Object.hasOwn(fields, key) && !Object.hasOwn(optional, key)) return issue('unknown_field', path + '.' + String(key));
  }
}

function list(value, path, check, required = false, unique = true) {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype ||
      (required && !value.length)) return issue('invalid_list', path);
  // The topology pass checks link identity by edge ID. Other lists hold codes or IDs.
  const seen = unique ? new Set() : null;
  for (let i = 0; i < value.length; i++) {
    if (!data(value, i) || !check(value[i])) return issue('invalid_field', path + '[' + i + ']');
    if (seen?.has(value[i])) return issue('duplicate_value', path + '[' + i + ']');
    seen?.add(value[i]);
  }
  if (Reflect.ownKeys(value).length !== value.length + 1) return issue('invalid_list', path);
}

function edgeFields(value, path) {
  return record(value, path, reading) || list(value.modes, path + '.modes', mode, true) ||
    list(value.closures, path + '.closures', id);
}

function checkEnvelope(state, input, context) {
  const error = edgeFields(input, 'input') ||
    record(state, 'state', { planKey: id, revision: u32 }, {}, false) ||
    record(context, 'context', { seed: id, pair: present, graph: present, access, query: present }, {}, false) ||
    record(context.pair, 'context.pair', { game: hash, atlas: hash, pin: hash, generator: id }) ||
    record(context.query, 'context.query', query, { platform: id, via: id }) ||
    record(context.graph, 'context.graph', { planKey: id, revision: u32, links: present, active: present }) ||
    list(context.graph.active, 'context.graph.active', id) ||
    list(context.graph.links, 'context.graph.links', present, true, false);
  if (error) return error;
  const { pair, graph, seed, query: q } = context;
  try { admitSeed(seed); } catch { return issue('invalid_seed', 'context.seed'); }
  if (pair.generator !== GENERATOR_ID) return issue('wrong_generator', 'context.pair.generator');
  if (pair.atlas !== pair.pin) return issue('wrong_pin', 'context.pair.pin');
  if (state.planKey !== JSON.stringify([GENERATOR_ID, seed, 'world', 1])) return issue('wrong_world', 'state.planKey');
  if (graph.planKey !== state.planKey) return issue('wrong_world', 'context.graph.planKey');
  if (graph.revision !== state.revision) return issue('version_conflict', 'context.graph.revision');
  if (q.mode !== 'boat' && q.draftMm) return issue('invalid_field', 'context.query.draftMm');
}

const at = index => 'context.graph.links[' + index + ']';
const joins = (a, node, level) => a.reading.to === node && a.endLevel === level;
const same = (a, b) => Array.isArray(a) ? a.length === b.length && a.every((s, i) => s === b[i]) : a === b;
const byId = (a, b) => a < b ? -1 : a > b ? 1 : 0;

// Construct the complete map before checking any turns. A producer may
// return sectors in either order. Even a blocked branch must be verifiable.
function topology(input, { graph, query: q, access: grant }) {
  const links = new Map(), closures = new Set(), from = [], incoming = new Map();
  for (const [i, item] of graph.links.entries()) {
    const path = at(i);
    const error = record(item, path, link, { depthMm: u32, platform: id }) ||
      edgeFields(item.reading, path + '.reading') ||
      list(item.access, path + '.access', access, true) || list(item.turns, path + '.turns', id);
    if (error) return error;
    const r = item.reading;
    if (r.modes.includes('boat') && !Object.hasOwn(item, 'depthMm')) return issue('invalid_field', path + '.depthMm');
    if (links.has(r.edge)) return issue('duplicate_edge', path + '.reading.edge');
    links.set(r.edge, item);
    incoming.set(r.edge, []);
    for (const key of r.closures) closures.add(key);
    if (r.from === input.from && r.level === input.level) from.push(r.edge);
  }
  for (const [i, item] of graph.links.entries()) {
    for (const [j, key] of item.turns.entries()) {
      const next = links.get(key)?.reading;
      if (!next || !joins(item, next.from, next.level)) return issue('invalid_turn', at(i) + '.turns[' + j + ']');
      incoming.get(key).push(item.reading.edge);
    }
  }
  for (const [i, key] of graph.active.entries()) {
    if (!closures.has(key)) return issue('unknown_closure', 'context.graph.active[' + i + ']');
  }
  const selected = links.get(input.edge)?.reading;
  if (!selected) return issue('unknown_edge', 'input.edge');
  for (const key of Object.keys(reading)) {
    if (!same(input[key], selected[key])) return issue('survey_changed', 'input.' + key);
  }
  const via = Object.hasOwn(q, 'via') && links.get(q.via);
  if (Object.hasOwn(q, 'via') && (!via || !joins(via, input.from, input.level))) {
    return issue('invalid_turn', 'context.query.via');
  }
  if (via && (!via.access.includes(grant) || !via.reading.modes.includes(q.mode))) {
    return issue('restricted', 'context.query.via');
  }
  const done = item => joins(item, q.to, q.level) && (!Object.hasOwn(q, 'platform') ||
    Object.hasOwn(item, 'platform') && item.platform === q.platform);
  const arrived = input.from === q.to && input.level === q.level &&
    (!Object.hasOwn(q, 'platform') || !!via && done(via));
  return { links, incoming, starts: via ? via.turns : from, done, arrived };
}

function barrier(item, { query: q, access: grant }, active) {
  const r = item.reading;
  if (!item.access.includes(grant)) return 'restricted';
  if (!r.modes.includes(q.mode)) return 'mode';
  if (Math.abs(item.gradePpm) > q.maxGradePpm) return 'grade';
  if (r.clearanceMm < q.heightMm + q.marginMm) return 'clearance';
  if (q.mode === 'boat' && item.depthMm < q.draftMm + q.marginMm) return 'depth';
  if (r.closures.some(k => active.has(k))) return 'closed';
  return null;
}

// Different incoming edges at a junction may permit different turns.
// Find the best time including each edge by walking backwards through
// the explicitly permitted turns.
function shortest(network, barriers, allowClosed) {
  const { links, incoming, done } = network;
  const seconds = new Map(), pending = new Heap(), settled = new Set();
  function offer(key, tail) {
    const blocked = barriers.get(key);
    if (blocked && !(allowClosed && blocked === 'closed')) return;
    const cost = tail + BigInt(links.get(key).reading.seconds);
    if (seconds.has(key) && seconds.get(key) <= cost) return;
    seconds.set(key, cost);
    pending.put(key, cost);
  }
  for (const [key, item] of links) if (done(item)) offer(key, 0n);
  while (pending.items.length) {
    const key = pending.pop();
    if (settled.has(key)) continue;
    settled.add(key);
    for (const previous of incoming.get(key)) offer(previous, seconds.get(key));
  }
  return seconds;
}

// Search only minimum-time continuations. A sorted, iterative depth-first
// traversal finds the first complete ID sequence, keeping prefixes shorter
// than their extensions. Visiting each directed edge once also terminates
// zero-time cycles. Neither discovery order nor punctuation joins IDs.
function path(network, times) {
  const { links, starts, done, arrived } = network;
  if (arrived) return [];
  let best;
  for (const key of starts) {
    const value = times.get(key);
    if (value !== undefined && (best === undefined || value < best)) best = value;
  }
  if (best === undefined) return null;
  const options = (keys, target) => keys.filter(k => times.get(k) === target).sort(byId).reverse();
  const stack = [options(starts, best)], seen = new Set(), selected = [];
  while (stack.length) {
    const key = stack.at(-1).pop();
    if (key === undefined) {
      stack.pop();
      selected.pop();
      continue;
    }
    if (seen.has(key)) continue;
    seen.add(key);
    selected.push(key);
    const edge = links.get(key);
    if (done(edge)) return selected;
    stack.push(options(edge.turns, times.get(key) - BigInt(edge.reading.seconds)));
  }
  return null;
}

const amount = n => n <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(n) : String(n);

export function routeAccess(state, input, context) {
  const decline = problem => ({ ok: false, next: state, events: [], reason: problem.reason, receipt: Object.freeze(problem) });
  const error = checkEnvelope(state, input, context);
  if (error) return decline(error);
  const network = topology(input, context);
  if (network.reason) return decline(network);
  const active = new Set(context.graph.active), barriers = new Map();
  for (const [key, item] of network.links) barriers.set(key, barrier(item, context, active));
  const excluded = barriers.get(input.edge);
  const route = path(network, shortest(network, barriers, false));
  const q = context.query;
  const identity = { schema: 1, planKey: state.planKey, revision: state.revision, access: context.access, mode: q.mode,
    pair: Object.freeze({ ...context.pair }), query: Object.freeze({ ...q }),
    inspected: input.edge, excluded, from: input.from, level: input.level, to: q.to, endLevel: q.level };
  if (!route) {
    // Only report a temporary closure when reopening edges restores a route.
    const possible = active.size && path(network, shortest(network, barriers, true));
    if (possible) return decline({ ...identity, ...issue('temporarily_unavailable', 'context.graph.active') });
    const field = { clearance: 'input.clearanceMm', grade: 'context.query.maxGradePpm', mode: 'context.query.mode',
      restricted: 'context.access', depth: 'context.query.draftMm' }[excluded];
    return decline({ ...identity, ...issue(field ? excluded : 'no_route', field || 'context.query.to') });
  }
  let metres = 0n, seconds = 0n;
  for (const key of route) {
    const r = network.links.get(key).reading;
    metres += BigInt(r.metres);
    seconds += BigInt(r.seconds);
  }
  const receipt = Object.freeze({ ...identity, edges: Object.freeze(route), metres: amount(metres), seconds: amount(seconds) });
  return { ok: true, next: state, events: [], reason: null, receipt };
}
