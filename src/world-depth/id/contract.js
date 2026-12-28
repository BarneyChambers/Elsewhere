/**
 * Read one role in a version 1 world. All IDs are exact, opaque, nonempty strings.
 * planKey is the complete JSON tuple [generator, seed, "world", 1]. The seed has
 * 1–80 UTF-16 code units, no CR/LF and no edge whitespace. No spelling is special.
 * schema is the unsigned 16-bit version. role names the requested logical role.
 * entity names its physical object, shared by aliases. level is a signed 16-bit
 * floor index. slot is the unsigned 16-bit logical slot. source, when present, is
 * the originating ID. No field may be null. Only source may be absent.
 *
 * State is an accepted snapshot with its planKey. Context supplies the pinned
 * pair, immutable plan { key, seed, version, bindings }, and the required
 * pure atlas lookup from resolve.js. Each canonical binding carries its ID,
 * role, siteId, slot, level and at:[x,y,z] in metres with positive y up.
 * A binding with aliasOf inherits its target's placement, but owns its own
 * progress key. A supplied source must agree with the canonical row.
 * An omitted source inherits that row's source, if present. Validate the entire manifest before returning any result.
 * This is an inspection. The caller retains its state and its prior receipt.
 */
const id = value => typeof value === 'string' && value.length > 0;
const own = (obj, key) => Object.hasOwn(obj, key);
const record = value => value !== null && typeof value === 'object' &&
  [Object.prototype, null].includes(Object.getPrototypeOf(value));
const integer = (n, lo, hi) => Number.isInteger(n) && n >= lo && n <= hi;
const u16 = value => integer(value, 0, 65535);
const i16 = value => integer(value, -32768, 32767);
const point = v => Array.isArray(v) && v.length === 3 &&
  [0, 1, 2].every(i => own(v, i) && Number.isFinite(v[i]));
const samePoint = (a, b) => point(a) && a.every((n, i) => n === b[i]);
const validSeed = s => id(s) && s.length <= 80 && s.trim() === s && !/[\r\n]/.test(s);
const fields = ['planKey', 'schema', 'role', 'entity', 'level', 'source', 'slot'];

function buildIndex(plan, fail) {
  const index = Object.create(null);
  const resolved = Object.create(null);
  const entities = new Set();
  const rows = plan.bindings;
  if (!Array.isArray(rows) && !record(rows)) return fail('invalid_manifest', 'context.plan.bindings');
  const pairs = Array.isArray(rows)
    ? Array.from(rows, (row, i) => [i, row]) : Object.entries(rows);
  // Keep the original input locations for error reports. Never sort the caller's rows.
  const nameOf = row => id(row?.role) ? row.role : '';
  pairs.sort(([, a], [, b]) => nameOf(a) < nameOf(b) ? -1 : nameOf(a) > nameOf(b) ? 1 : 0);
  for (const [name, row] of pairs) {
    const field = 'context.plan.bindings[' + JSON.stringify(name) + ']';
    if (!record(row) || !id(row.role) || (typeof name === 'string' && name !== row.role))
      return fail('invalid_role', field + '.role');
    if (own(index, row.role)) return fail('duplicate_binding', field + '.role');
    if (!u16(row.slot)) return fail('invalid_slot', field + '.slot');
    if (own(row, 'source') && !id(row.source)) return fail('invalid_id', field + '.source');
    if (own(row, 'aliasOf')) {
      if (!id(row.aliasOf)) return fail('missing_required_role', field + '.aliasOf');
    } else {
      if (!id(row.id)) return fail('invalid_id', field + '.id');
      if (entities.has(row.id)) return fail('duplicate_binding', field + '.id');
      if (!id(row.siteId)) return fail('invalid_id', field + '.siteId');
      if (!i16(row.level)) return fail('invalid_level', field + '.level');
      if (!point(row.at)) return fail('invalid_position', field + '.at');
      entities.add(row.id);
      resolved[row.role] = row;
    }
    index[row.role] = row;
  }
  // Resolve each chain once. Long chains are independent of the JS call stack.
  for (const role of Object.keys(index).sort()) {
    const chain = new Set();
    let target = role;
    while (!own(resolved, target)) {
      if (chain.has(target)) return fail('alias_cycle', 'context.plan.bindings.' + target + '.aliasOf');
      if (!own(index, target)) return fail('missing_required_role', 'context.plan.bindings.' + role + '.aliasOf');
      chain.add(target);
      target = index[target].aliasOf;
    }
    const canonical = resolved[target];
    for (const alias of chain) {
      const row = index[alias];
      const field = 'context.plan.bindings.' + alias;
      for (const key of ['id', 'siteId', 'level', 'source']) {
        if (own(row, key) && row[key] !== canonical[key]) return fail('duplicate_binding', field + '.' + key);
      }
      if (own(row, 'at') && !samePoint(row.at, canonical.at)) return fail('duplicate_binding', field + '.at');
      resolved[alias] = canonical;
    }
  }
  return { index, resolved };
}

export function resolveRole(state, input, context) {
  const fail = (reason, field) => ({
    ok: false, next: state, events: [], reason, receipt: Object.freeze({ field })
  });
  if (!record(input)) return fail('invalid_input', 'input');
  for (const key of Object.keys(input)) {
    if (!fields.includes(key)) return fail('unknown_field', 'input.' + key);
  }
  for (const key of fields) {
    if (key !== 'source' && !own(input, key)) return fail('missing_field', 'input.' + key);
  }
  for (const key of ['planKey', 'role', 'entity', 'source']) {
    if (own(input, key) && !id(input[key])) return fail('invalid_id', 'input.' + key);
  }
  if (!u16(input.schema)) return fail('invalid_schema', 'input.schema');
  if (input.schema !== 1) return fail('version_conflict', 'input.schema');
  if (!i16(input.level)) return fail('invalid_level', 'input.level');
  if (!u16(input.slot)) return fail('invalid_slot', 'input.slot');
  if (!record(context) || !record(context.pair)) return fail('invalid_pair', 'context.pair');
  const { pair, plan } = context;
  if (!id(pair.generator) || !id(pair.game) || !id(pair.atlas) || pair.atlas !== pair.pin)
    return fail('version_conflict', 'context.pair');
  if (!record(plan) || !validSeed(plan.seed)) return fail('invalid_seed', 'context.plan.seed');
  if (plan.version !== 1) return fail('version_conflict', 'context.plan.version');
  const key = JSON.stringify([pair.generator, plan.seed, 'world', 1]);
  if (plan.key !== key) return fail('version_conflict', 'context.plan.key');
  if (input.planKey !== key) return fail('version_conflict', 'input.planKey');
  if (!record(state) || state.planKey !== key) return fail('version_conflict', 'state.planKey');

  const result = buildIndex(plan, fail);
  if (result.ok === false) return result;
  const requested = result.index[input.role];
  const binding = result.resolved[input.role];
  if (!binding) return fail('missing_required_role', 'input.role');
  if (binding.id !== input.entity) return fail('binding_conflict', 'input.entity');
  if (binding.level !== input.level) return fail('binding_conflict', 'input.level');
  if (requested.slot !== input.slot) return fail('binding_conflict', 'input.slot');
  if (own(input, 'source') && (!own(binding, 'source') || input.source !== binding.source))
    return fail('binding_conflict', 'input.source');
  // Success always requires the pure atlas lookup. The index only validates
  // the supplied manifest and checks the answer. It cannot stand in for it.
  if (!own(context, 'lookup') || typeof context.lookup !== 'function')
    return fail('invalid_lookup', 'context.lookup');
  let actual;
  try {
    actual = context.lookup(plan, input.role);
  } catch {
    return fail('missing_required_role', 'input.role');
  }
  if (!actual) return fail('missing_required_role', 'input.role');
  if (actual.role !== input.role || actual.id !== binding.id || actual.siteId !== binding.siteId ||
      actual.level !== binding.level || !samePoint(actual.at, binding.at) ||
      own(actual, 'source') !== own(binding, 'source') ||
      (own(binding, 'source') && actual.source !== binding.source))
    return fail('binding_conflict', 'context.lookup');
  const receipt = Object.freeze({
    planKey: key, schema: input.schema, role: input.role, canonicalRole: binding.role,
    entity: actual.id, siteId: actual.siteId, at: Object.freeze(actual.at.slice()),
    level: actual.level, slot: requested.slot, ...(own(binding, 'source') ? { source: binding.source } : {}),
    progressKey: JSON.stringify([key, 'progress', input.role, input.slot])
  });
  return { ok: true, next: state, events: [], reason: null, receipt };
}
