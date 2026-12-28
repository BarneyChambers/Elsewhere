import { GENERATOR_ID } from '../revision.js';
import { admitSeed } from './admit.js';

function fail(code, field) {
  const error = new Error(code);
  error.code = code;
  error.field = field;
  throw error;
}

function own(record, key) {
  if (record === null || typeof record !== 'object') return undefined;
  return Object.getOwnPropertyDescriptor(record, key)?.value;
}

function identifier(value, field) {
  if (typeof value !== 'string' || value.length === 0) fail('invalid_identity', field);
  return value;
}

function integer(value, field) {
  const min = field === 'level' ? -32768 : 0;
  if (!Number.isInteger(value) || value < min || value > min + 65535) fail('invalid_identity', field);
  return value;
}

function boundary(state, context) {
  const seed = own(context, 'seed');
  try {
    admitSeed(seed);
  } catch {
    fail('invalid_seed', 'seed');
  }
  const planKey = JSON.stringify([GENERATOR_ID, seed, 'world', 1]);
  if (own(state, 'planKey') !== planKey) fail('world_mismatch', 'planKey');
  return { planKey, schema: integer(own(state, 'schema'), 'schema') };
}

function binding(row) {
  const role = identifier(own(row, 'role'), 'role');
  const entity = identifier(own(row, 'entity'), 'entity');
  const level = integer(own(row, 'level'), 'level');
  const slot = integer(own(row, 'slot'), 'slot');
  const result = { role, entity, level, slot };
  if (Object.hasOwn(row, 'source')) result.source = identifier(own(row, 'source'), 'source');
  return result;
}

function coordinates(row) {
  const position = own(row, 'position');
  if (!Array.isArray(position) || (position.length !== 2 && position.length !== 3)) {
    fail('invalid_identity', 'position');
  }
  const result = [];
  for (let i = 0; i < position.length; i++) {
    const value = own(position, i);
    if (!Number.isFinite(value)) fail('invalid_identity', 'position');
    result.push(value);
  }
  return result;
}

/**
 * Manifest rows carry the canonical binding, position in metres and optional
 * alias names. The enclosing plan owns the full world key and schema.
 * Export in UTF-16 name order so streaming order cannot affect saved bytes.
 */
export function buildRoleIndex(state, context) {
  const key = boundary(state, context);
  const manifest = own(state, 'manifest');
  if (!Array.isArray(manifest)) fail('invalid_manifest', 'manifest');
  const roles = new Map(), entities = new Set();
  function bind(name, identity) {
    identifier(name, 'role');
    if (roles.has(name)) fail('duplicate_role', 'role');
    roles.set(name, identity);
  }
  for (let i = 0; i < manifest.length; i++) {
    const row = own(manifest, i);
    const identity = { ...key, ...binding(row), position: coordinates(row) };
    for (const field of ['planKey', 'schema']) {
      if (Object.hasOwn(row, field) && own(row, field) !== key[field]) fail('world_mismatch', field);
    }
    if (entities.has(identity.entity)) fail('duplicate_binding', 'entity');
    entities.add(identity.entity);
    bind(identity.role, identity);
    if (!Object.hasOwn(row, 'aliases')) continue;
    const aliases = own(row, 'aliases');
    if (!Array.isArray(aliases)) fail('invalid_manifest', 'aliases');
    for (let j = 0; j < aliases.length; j++) bind(own(aliases, j), identity);
  }
  return Object.fromEntries([...roles.keys()].sort().map(name => [name, roles.get(name)]));
}

function required(index, role) {
  const identity = own(index, identifier(role, 'role'));
  if (identity === undefined || identity === null) fail('missing_required_role', 'role');
  return identity;
}

// The ID owner supplies the published v1 plan as an array or role-keyed
// object. Keep the requested role and slot, but take all physical fields
// from its canonical placement. Validate the whole plan before returning.
function placedRole(plan, role) {
  const seed = own(plan, 'seed');
  admitSeed(seed);
  const planKey = JSON.stringify([GENERATOR_ID, seed, 'world', 1]);
  if (own(plan, 'version') !== 1 || own(plan, 'key') !== planKey) fail('version_conflict', 'key');
  const rows = own(plan, 'bindings');
  if (!rows || typeof rows !== 'object') fail('invalid_manifest', 'bindings');
  const list = Array.isArray(rows);
  if (list && Object.keys(rows).length !== rows.length) fail('invalid_manifest', 'bindings');
  const names = list ? Array.from({ length: rows.length }, (_, i) => i) : Object.keys(rows).sort();
  const index = new Map(), resolved = new Map(), entities = new Set();
  for (const key of names) {
    const row = own(rows, key);
    const name = identifier(own(row, 'role'), 'role');
    if (!list && name !== key) fail('invalid_role', 'role');
    if (index.has(name)) fail('duplicate_binding', 'role');
    const slot = integer(own(row, 'slot'), 'slot');
    const entry = { role: name, slot };
    if (Object.hasOwn(row, 'source')) entry.source = identifier(own(row, 'source'), 'source');
    if (Object.hasOwn(row, 'aliasOf')) {
      entry.aliasOf = identifier(own(row, 'aliasOf'), 'aliasOf');
      entry.row = row;
    } else {
      const id = identifier(own(row, 'id'), 'id');
      if (entities.has(id)) fail('duplicate_binding', 'id');
      entities.add(id);
      const siteId = identifier(own(row, 'siteId'), 'siteId');
      const level = integer(own(row, 'level'), 'level');
      const at = coordinates({ position: own(row, 'at') });
      if (at.length !== 3) fail('invalid_identity', 'at');
      const placement = { id, siteId, level, at, canonicalRole: name };
      if (Object.hasOwn(entry, 'source')) placement.source = entry.source;
      resolved.set(name, placement);
    }
    index.set(name, entry);
  }
  for (const name of [...index.keys()].sort()) {
    const path = new Set();
    let target = name;
    while (!resolved.has(target)) {
      if (path.has(target)) fail('alias_cycle', 'aliasOf');
      if (!index.has(target)) fail('missing_required_role', 'aliasOf');
      path.add(target);
      target = index.get(target).aliasOf;
    }
    const placement = resolved.get(target);
    for (const alias of path) {
      const row = index.get(alias).row;
      // An alias can repeat the canonical source but cannot supply a new one.
      for (const key of ['id', 'siteId', 'level', 'source']) {
        if (Object.hasOwn(row, key) && own(row, key) !== own(placement, key)) fail('duplicate_binding', key);
      }
      if (Object.hasOwn(row, 'at')) {
        const at = own(row, 'at');
        if (!Array.isArray(at) || at.length !== 3 || placement.at.some((n, i) => own(at, i) !== n)) {
          fail('duplicate_binding', 'at');
        }
      }
      resolved.set(alias, placement);
    }
  }
  const entry = index.get(identifier(role, 'role'));
  if (!entry) fail('missing_required_role', 'role');
  return { planKey, role, slot: entry.slot, ...resolved.get(role) };
}

/**
 * A direct lookup on a published index returns the canonical identity or
 * throws missing_required_role. The ID operation translates lookup failures
 * to read-only receipts and verifies the caller's complete binding.
 */
export function resolveRole(state, input, context) {
  if (typeof input === 'string' && context === undefined) {
    if (typeof own(state, 'key') === 'string' || typeof own(state, 'version') === 'number' ||
        typeof own(state, 'seed') === 'string' || Array.isArray(own(state, 'bindings'))) {
      return placedRole(state, input);
    }
    return required(state, input);
  }
  try {
    const index = buildRoleIndex(state, context);
    for (const field of ['planKey', 'schema']) {
      const value = own(input, field);
      if (field === 'schema') integer(value, field);
      if (value !== own(state, field)) fail('world_mismatch', field);
    }
    const requested = binding(input);
    const identity = required(index, requested.role);
    for (const field of ['entity', 'level', 'slot', 'source']) {
      if (field === 'source' && !Object.hasOwn(requested, field)) continue;
      if (own(requested, field) !== own(identity, field)) fail('identity_mismatch', field);
    }
    return { ok: true, next: state, events: [], reason: null, receipt: identity };
  } catch (error) {
    if (!Object.hasOwn(error, 'code') || !Object.hasOwn(error, 'field')) throw error;
    return { ok: false, next: state, events: [], reason: error.code, receipt: { field: error.field } };
  }
}
