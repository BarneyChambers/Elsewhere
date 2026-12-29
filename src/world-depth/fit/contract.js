/**
 * FIT.K01. Read-only inspection of one parcel's surveyed circulation graph.
 * All fields are required and non-null unless explicitly marked optional.
 * IDs are exact nonempty strings. Positions are [x,y,z] in SI metres, y up.
 * Lengths are finite positive metres. Levels are signed 16-bit floor indices.
 *
 * input.parcel is the site ID of the resolved pavement anchor.
 * input.door is the public entrance edge ID, incident on returnId.
 * input.rooms lists unique interior node IDs, preserved across unloads.
 * input.portals lists two-way Edge records {id,from,to,access,kind,width,height}.
 *   Endpoints are surveyed nodes. Access is public or staff. Passage is a
 *   level corridor, lift a vertical transfer, stairs a straight flight with
 *   an additional required positive u16 steps count. Width and height are
 *   measured clear apertures. Only lifts and passages carry accessible routes.
 *   Each lift endpoint must meet an open, physically clear passage of the
 *   same access class on that floor. A transfer or a turning disc alone
 *   cannot supply a horizontal indoorGraph landing. The passage must span
 *   at least 10 mm and have distinct centimetre survey keys.
 * input.level is the pavement floor, shared with the public entry landing.
 * input.sockets lists Pose records {id,room,at,access,fixture}. Each at is
 *   the surveyed use and turning centre in its room, beside a physical box.
 *   The interaction reaches the nearest fixture face at a nominal height
 *   of one metre, clamped to the fixture's vertical extent. A 50 mm hand
 *   envelope must remain clear between the socket and that face.
 * input.returnId is the pavement node, distinct from the staff approach.
 *
 * state retains planKey, u32 revision and any previous transaction receipts.
 * Context supplies the current pair and seed, entrance (an ID resolveRole
 * receipt), service (staff exterior node ID), points [{id,at,level,access}],
 * closed (edge IDs unavailable at the inspected hours) and solids. A solid
 * is {id,kind,at,metres}, with bottom centre at and full xyz extents. Kinds
 * are structure, fixture, occupied and decor. The caller supplies the final
 * collision boxes, including occupied queue envelopes, before portal culling.
 * pack is the offline PACK projection {recipe,source,fallback,collision,metres}
 * for the decorative module. Only box collision is supported by this adapter.
 * Receipt roomKeys are local to its planKey and parcel. No publication,
 * command, payer debit, occupancy change or clock advance occurs here.
 */
import { key, segDist2 } from '../../math.js';

const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const id = value => typeof value === 'string' && value.length > 0;
const own = (value, key) => Object.hasOwn(value, key);
const integer = (value, lo, hi) => Number.isInteger(value) && value >= lo && value <= hi;
const floor = value => integer(value, -32768, 32767);
const positive = value => Number.isFinite(value) && value > 0;
const access = value => value === 'public' || value === 'staff';
const vector = value => Array.isArray(value) && value.length === 3 &&
  [0, 1, 2].every(i => own(value, i) && Number.isFinite(value[i]));
const dimensions = value => vector(value) && value.every(positive);
const same = (a, b) => a.every((n, i) => n === b[i]);
const problem = (reason, field) => ({ reason, field });
const pathAt = (path, i) => path + '[' + i + ']';
const horizontal = p => [p[0], p[2]];
const radius = 0.45;
const turning = 0.75;
const headroom = 2.1;
const handClearance = 0.05;

function shape(value, required, path, optional = []) {
  if (!record(value)) return problem('invalid_record', path);
  for (const name of required) {
    if (!own(value, name)) return problem('missing_field', path + '.' + name);
  }
  for (const name of Object.keys(value).sort()) {
    if (!required.includes(name) && !optional.includes(name)) return problem('unknown_field', path + '.' + name);
  }
  return null;
}

function names(values, path, allowEmpty = false) {
  if (!Array.isArray(values) || (!allowEmpty && !values.length)) return problem('invalid_list', path);
  const seen = [];
  for (let i = 0; i < values.length; i++) {
    if (!own(values, i) || !id(values[i])) return problem('invalid_id', pathAt(path, i));
    if (seen.includes(values[i])) return problem('duplicate_id', pathAt(path, i));
    seen.push(values[i]);
  }
  return null;
}

function checkWorld(state, input, context) {
  if (!record(context) || !record(context.pair)) return problem('invalid_pair', 'context.pair');
  const { pair, seed, entrance, pack } = context;
  if (!id(pair.generator) || !id(pair.game) || !id(pair.atlas) || pair.pin !== pair.atlas)
    return problem('version_conflict', 'context.pair');
  if (!id(seed) || seed.length > 80 || seed.trim() !== seed || /[\r\n]/.test(seed))
    return problem('invalid_seed', 'context.seed');
  const planKey = JSON.stringify([pair.generator, seed, 'world', 1]);
  if (!record(state) || state.planKey !== planKey) return problem('version_conflict', 'state.planKey');
  if (!integer(state.revision, 0, 4294967295)) return problem('invalid_revision', 'state.revision');
  if (!record(entrance) || entrance.planKey !== planKey) return problem('version_conflict', 'context.entrance.planKey');
  if (entrance.schema !== 1) return problem('version_conflict', 'context.entrance.schema');
  for (const name of ['role', 'canonicalRole', 'entity', 'siteId']) {
    if (!id(entrance[name])) return problem('invalid_id', 'context.entrance.' + name);
  }
  if (!integer(entrance.slot, 0, 65535)) return problem('invalid_slot', 'context.entrance.slot');
  if (entrance.siteId !== input.parcel) return problem('binding_conflict', 'context.entrance.siteId');
  if (entrance.level !== input.level) return problem('binding_conflict', 'context.entrance.level');
  if (!vector(entrance.at)) return problem('invalid_position', 'context.entrance.at');
  if (entrance.progressKey !== JSON.stringify([planKey, 'progress', entrance.role, entrance.slot]))
    return problem('binding_conflict', 'context.entrance.progressKey');
  if (!id(context.service) || context.service === input.returnId || input.rooms.includes(context.service))
    return problem('invalid_id', 'context.service');
  const error = shape(pack, ['recipe', 'source', 'fallback', 'collision', 'metres'], 'context.pack');
  if (error) return error;
  for (const name of ['recipe', 'source', 'fallback']) {
    if (!id(pack[name])) return problem('invalid_id', 'context.pack.' + name);
  }
  if (pack.source === pack.fallback) return problem('missing_fallback', 'context.pack.fallback');
  if (pack.collision !== 'box') return problem('invalid_collision', 'context.pack.collision');
  if (!dimensions(pack.metres)) return problem('invalid_dimension', 'context.pack.metres');
  return names(context.closed, 'context.closed', true);
}

function survey(input, context) {
  const expected = [...input.rooms, input.returnId, context.service];
  const points = context.points;
  if (!Array.isArray(points) || points.length !== expected.length) return problem('invalid_list', 'context.points');
  const ids = [];
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    const path = pathAt('context.points', i);
    const error = shape(p, ['id', 'at', 'level', 'access'], path);
    if (error) return error;
    if (!expected.includes(p.id)) return problem('unknown_node', path + '.id');
    if (ids.includes(p.id)) return problem('duplicate_id', path + '.id');
    ids.push(p.id);
    if (!vector(p.at)) return problem('invalid_position', path + '.at');
    if (!floor(p.level)) return problem('invalid_level', path + '.level');
    if (!access(p.access)) return problem('invalid_access', path + '.access');
    if (p.id === input.returnId) {
      if (p.access !== 'public') return problem('access_conflict', path + '.access');
      if (p.level !== input.level) return problem('binding_conflict', path + '.level');
      if (!same(p.at, context.entrance.at)) return problem('binding_conflict', path + '.at');
    }
    if (p.id === context.service && p.access !== 'staff') return problem('access_conflict', path + '.access');
    for (let j = 0; j < i; j++) {
      const other = points[j];
      if (same(p.at, other.at)) return problem('duplicate_position', path + '.at');
      if (Math.sign(p.level - other.level) !== Math.sign(p.at[1] - other.at[1]))
        return problem('inconsistent_floor', path + '.level');
    }
  }
  return null;
}

function checkEdges(input, context, node) {
  const ids = [];
  let front = false;
  let service = false;
  for (let i = 0; i < input.portals.length; i++) {
    const edge = input.portals[i];
    const path = pathAt('input.portals', i);
    const error = shape(edge, ['id', 'from', 'to', 'access', 'kind', 'width', 'height'], path, ['steps']);
    if (error) return error;
    if (!id(edge.id)) return problem('invalid_id', path + '.id');
    if (ids.includes(edge.id)) return problem('duplicate_id', path + '.id');
    ids.push(edge.id);
    const a = node(edge.from);
    const b = node(edge.to);
    if (!a) return problem('unknown_node', path + '.from');
    if (!b || a === b) return problem('unknown_node', path + '.to');
    if (!access(edge.access)) return problem('invalid_access', path + '.access');
    if (a.access !== edge.access || b.access !== edge.access) return problem('access_conflict', path + '.access');
    if (!['passage', 'lift', 'stairs'].includes(edge.kind)) return problem('invalid_kind', path + '.kind');
    for (const field of ['width', 'height']) {
      if (!positive(edge[field])) return problem('invalid_dimension', path + '.' + field);
    }
    const rise = Math.abs(a.at[1] - b.at[1]);
    const run = Math.hypot(a.at[0] - b.at[0], a.at[2] - b.at[2]);
    if (!Number.isFinite(rise) || !Number.isFinite(run)) return problem('invalid_position', path + '.to');
    if (edge.kind === 'stairs') {
      if (!integer(edge.steps, 2, 65535) || Math.abs(a.level - b.level) !== 1 ||
          rise / edge.steps < 0.1 || rise / edge.steps > 0.19 || run / (edge.steps - 1) < 0.25 ||
          edge.width < 0.9 || edge.height < headroom) return problem('invalid_stairs', path + '.steps');
    } else if (own(edge, 'steps')) return problem('unknown_field', path + '.steps');
    if (edge.kind === 'lift' && (run !== 0 || rise < 0.1)) return problem('invalid_lift', path + '.to');
    if (edge.kind === 'passage' && (rise !== 0 || run <= 0)) return problem('invalid_passage', path + '.to');
    if (a.id === input.returnId || b.id === input.returnId) {
      if (edge.id !== input.door || edge.kind !== 'passage') return problem('invalid_entrance', path + '.id');
      front = true;
    }
    if (a.id === context.service || b.id === context.service) {
      if (edge.kind !== 'passage') return problem('invalid_entrance', path + '.kind');
      service = true;
    }
  }
  if (!front) return problem('invalid_entrance', 'input.door');
  if (!service) return problem('missing_service', 'context.service');
  for (let i = 0; i < context.closed.length; i++) {
    if (!ids.includes(context.closed[i])) return problem('unknown_portal', pathAt('context.closed', i));
  }
  return null;
}

function boxFor(solid) {
  const [x, y, z] = solid.at;
  const [w, h, d] = solid.metres;
  return { id: solid.id, kind: solid.kind, low: [x - w / 2, y, z - d / 2], high: [x + w / 2, y + h, z + d / 2] };
}

function boxesFor(context) {
  const boxes = [];
  if (!Array.isArray(context.solids)) return problem('invalid_list', 'context.solids');
  for (let i = 0; i < context.solids.length; i++) {
    const solid = context.solids[i];
    const path = pathAt('context.solids', i);
    const error = shape(solid, ['id', 'kind', 'at', 'metres'], path);
    if (error) return error;
    if (!id(solid.id)) return problem('invalid_id', path + '.id');
    if (boxes.some(box => box.id === solid.id)) return problem('duplicate_id', path + '.id');
    if (!['structure', 'fixture', 'occupied', 'decor'].includes(solid.kind)) return problem('invalid_kind', path + '.kind');
    if (!vector(solid.at)) return problem('invalid_position', path + '.at');
    if (!dimensions(solid.metres)) return problem('invalid_dimension', path + '.metres');
    if (solid.kind === 'decor' && !same(solid.metres, context.pack.metres))
      return problem('scale_mismatch', path + '.metres');
    const box = boxFor(solid);
    if (!vector(box.low) || !vector(box.high) || box.low.some((n, j) => n >= box.high[j]))
      return problem('invalid_dimension', path + '.metres');
    boxes.push(box);
  }
  return { boxes };
}

// Squared distance to the closed footprint, including the interior.
function gap2(at, box) {
  const dx = Math.max(0, box.low[0] - at[0], at[0] - box.high[0]);
  const dz = Math.max(0, box.low[2] - at[2], at[2] - box.high[2]);
  return dx * dx + dz * dz;
}

// Clip the swept upright body to the box's vertical interval. A horizontal
// capsule meets a rectangle at an endpoint, a crossed side or a corner.
function intersects(a, b, box, clearance) {
  let lo = 0;
  let hi = 1;
  const dy = b[1] - a[1];
  if (dy === 0) {
    if (a[1] >= box.high[1] || a[1] + headroom <= box.low[1]) return false;
  } else {
    const start = (box.low[1] - headroom - a[1]) / dy;
    const end = (box.high[1] - a[1]) / dy;
    lo = Math.max(lo, Math.min(start, end));
    hi = Math.min(hi, Math.max(start, end));
    if (lo >= hi) return false;
  }
  const at = t => a.map((n, i) => n + (b[i] - n) * t);
  const first = at(lo);
  const last = at(hi);
  const limit = clearance * clearance;
  if (gap2(first, box) < limit || gap2(last, box) < limit) return true;
  const p = horizontal(first);
  const q = horizontal(last);
  let enter = 0;
  let leave = 1;
  for (const axis of [0, 2]) {
    const step = last[axis] - first[axis];
    if (step === 0) {
      if (first[axis] < box.low[axis] || first[axis] > box.high[axis]) leave = -1;
    } else {
      const u = (box.low[axis] - first[axis]) / step;
      const v = (box.high[axis] - first[axis]) / step;
      enter = Math.max(enter, Math.min(u, v));
      leave = Math.min(leave, Math.max(u, v));
    }
  }
  if (enter <= leave) return true;
  for (const x of [box.low[0], box.high[0]]) {
    for (const z of [box.low[2], box.high[2]]) {
      if (segDist2([x, z], p, q) < limit) return true;
    }
  }
  return false;
}

// The body can turn without being able to reach the counter. Reserve the
// full segment to its nearest face independently of the walking envelope.
// Clipping against all three expanded slabs catches thin and diagonal
// obstructions without sampling. Only the intended fixture may be touched.
function interaction(at, fixture) {
  const start = [at[0], at[1] + 1, at[2]];
  const end = start.map((n, i) => Math.max(fixture.low[i], Math.min(fixture.high[i], n)));
  return { start, end, fixture };
}

function obstructs(reach, box) {
  if (box === reach.fixture) return false;
  let enter = 0;
  let leave = 1;
  for (let axis = 0; axis < 3; axis++) {
    const origin = reach.start[axis];
    const delta = reach.end[axis] - origin;
    const low = box.low[axis] - handClearance;
    const high = box.high[axis] + handClearance;
    if (delta === 0) {
      if (origin < low || origin > high) return false;
    } else {
      const a = (low - origin) / delta;
      const b = (high - origin) / delta;
      enter = Math.max(enter, Math.min(a, b));
      leave = Math.min(leave, Math.max(a, b));
      if (enter > leave) return false;
    }
  }
  return true;
}

function checkSockets(input, node, boxes) {
  const ids = [];
  const reaches = [];
  for (let i = 0; i < input.sockets.length; i++) {
    const pose = input.sockets[i];
    const path = pathAt('input.sockets', i);
    const error = shape(pose, ['id', 'room', 'at', 'access', 'fixture'], path);
    if (error) return error;
    if (!id(pose.id)) return problem('invalid_id', path + '.id');
    if (ids.includes(pose.id)) return problem('duplicate_id', path + '.id');
    ids.push(pose.id);
    if (!input.rooms.includes(pose.room)) return problem('unknown_node', path + '.room');
    const room = node(pose.room);
    if (!access(pose.access)) return problem('invalid_access', path + '.access');
    if (room.access !== pose.access) return problem('access_conflict', path + '.access');
    if (!vector(pose.at)) return problem('invalid_position', path + '.at');
    if (!same(pose.at, room.at)) return problem('binding_conflict', path + '.at');
    const fixture = boxes.find(box => box.id === pose.fixture && box.kind === 'fixture');
    if (!fixture || fixture.low[1] > pose.at[1] + 1.2 || fixture.high[1] <= pose.at[1] ||
        gap2(pose.at, fixture) > 1.2 ** 2) return problem('unusable_fixture', path + '.fixture');
    if (boxes.some(box => box.kind !== 'decor' && intersects(pose.at, pose.at, box, turning)))
      return problem('blocked_use_space', path + '.at');
    const reach = interaction(pose.at, fixture);
    if (boxes.some(box => box.kind !== 'decor' && obstructs(reach, box)))
      return problem('blocked_interaction', path + '.fixture');
    reaches.push(reach);
  }
  for (const group of ['public', 'staff']) {
    if (!input.sockets.some(pose => pose.access === group)) return problem('missing_service', 'input.sockets');
  }
  return { reaches };
}

// Breadth first over the physical graph. Input order breaks equal-length ties.
// A private entrance never becomes a fallback for a missing public passage.
function traverse(start, group, edges) {
  const visits = [{ id: start, route: [] }];
  for (let i = 0; i < visits.length; i++) {
    const current = visits[i];
    for (const edge of edges) {
      if (edge.access !== group || edge.kind === 'stairs') continue;
      if (edge.from !== current.id && edge.to !== current.id) continue;
      const target = edge.from === current.id ? edge.to : edge.from;
      if (!visits.some(row => row.id === target)) visits.push({ id: target, route: [...current.route, edge.id] });
    }
  }
  return visits;
}

// indoorGraph first nodes horizontal ways, then joins surveyed floor stops.
// Match its minimum span and centimetre floor keys. checkEdges already binds
// both endpoints of a passage to the same floor and access class.
function surveyedPassage(edge, node) {
  const a = horizontal(node(edge.from).at);
  const b = horizontal(node(edge.to).at);
  return Math.hypot(a[0] - b[0], a[1] - b[1]) >= 0.01 && key(a, 100) !== key(b, 100);
}

function compile(input, context, node, boxes, reaches) {
  const fixed = boxes.filter(box => box.kind !== 'decor');
  const touches = (edge, box) => {
    const a = node(edge.from).at;
    const b = node(edge.to).at;
    return intersects(a, b, box, radius) || intersects(a, a, box, turning) || intersects(b, b, box, turning);
  };
  // Decide all horizontal clearances before examining any lift. A later
  // passage in the input can support an earlier lift. Stairs, closed ways,
  // occupied passages and other lifts cannot create a landing.
  const clear = input.portals.filter(edge => !context.closed.includes(edge.id) &&
    edge.width >= 2 * radius && edge.height >= headroom &&
    (edge.kind !== 'passage' || surveyedPassage(edge, node)) &&
    !fixed.some(box => touches(edge, box)));
  const passages = clear.filter(edge => edge.kind === 'passage');
  const connected = (name, group) => passages.some(edge => edge.access === group &&
    (edge.from === name || edge.to === name));
  const open = clear.filter(edge => edge.kind !== 'lift' ||
    (connected(edge.from, edge.access) && connected(edge.to, edge.access)));
  const blocked = input.portals.filter(edge => !open.includes(edge)).map(edge => edge.id);
  const publicNodes = traverse(input.returnId, 'public', open);
  const staffNodes = traverse(context.service, 'staff', open);
  const find = room => (node(room).access === 'public' ? publicNodes : staffNodes).find(row => row.id === room);
  const routes = [];
  for (let i = 0; i < input.sockets.length; i++) {
    const pose = input.sockets[i];
    const visit = find(pose.room);
    if (!visit) return problem(pose.access === 'public' ? 'no_accessible_route' : 'no_staff_route',
      pathAt('input.sockets', i) + '.room');
    routes.push({ socket: pose.id, access: pose.access, fixture: pose.fixture, room: pose.room,
      inbound: visit.route.slice(), outbound: visit.route.slice().reverse() });
  }
  for (let i = 0; i < input.rooms.length; i++) {
    if (!find(input.rooms[i])) return problem('unreachable_room', pathAt('input.rooms', i));
  }
  // Reserve approaches, turning space and hand paths before dressing.
  const suppressed = boxes.filter(box => box.kind === 'decor' &&
    (open.some(edge => touches(edge, box)) || input.sockets.some(pose => intersects(pose.at, pose.at, box, turning)) ||
      reaches.some(reach => obstructs(reach, box))))
    .map(box => box.id);
  return { routes, blocked, suppressed };
}

export function fitVenue(state, input, context) {
  const refuse = error => ({ ok: false, next: state, events: [], reason: error.reason, receipt: { field: error.field } });
  const error = shape(input, ['parcel', 'door', 'rooms', 'portals', 'level', 'sockets', 'returnId'], 'input');
  if (error) return refuse(error);
  for (const name of ['parcel', 'door', 'returnId']) {
    if (!id(input[name])) return refuse(problem('invalid_id', 'input.' + name));
  }
  if (!floor(input.level)) return refuse(problem('invalid_level', 'input.level'));
  const rooms = names(input.rooms, 'input.rooms');
  if (rooms) return refuse(rooms);
  if (input.rooms.includes(input.returnId)) return refuse(problem('duplicate_id', 'input.returnId'));
  for (const name of ['portals', 'sockets']) {
    if (!Array.isArray(input[name]) || !input[name].length) return refuse(problem('invalid_list', 'input.' + name));
  }
  const world = checkWorld(state, input, context) || survey(input, context);
  if (world) return refuse(world);
  const node = name => context.points.find(point => point.id === name);
  const edges = checkEdges(input, context, node);
  if (edges) return refuse(edges);
  const geometry = boxesFor(context);
  if (geometry.reason) return refuse(geometry);
  const sockets = checkSockets(input, node, geometry.boxes);
  if (sockets.reason) return refuse(sockets);
  const layout = compile(input, context, node, geometry.boxes, sockets.reaches);
  if (layout.reason) return refuse(layout);
  const receipt = {
    planKey: state.planKey, parcel: input.parcel, door: input.door, returnId: input.returnId,
    service: context.service, level: input.level, recipe: context.pack.recipe,
    roomKeys: input.rooms.map(room => [room, node(room).level]), ...layout
  };
  return { ok: true, next: state, events: [], reason: null, receipt };
}
