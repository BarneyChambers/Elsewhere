import { GENERATOR_ID } from '../../../revision.js';
import { schemaResolveRole } from './schema.js';

const own = (value, key) => Object.hasOwn(value, key);
const record = value => value !== null && typeof value === 'object' &&
  [Object.prototype, null].includes(Object.getPrototypeOf(value));
const id = value => typeof value === 'string' && value.length > 0;

// Untagged rows belong to their enclosing plan. Keep malformed tags for
// validation and retain original array positions for contract error receipts.
function localPlan(plan) {
  const rows = plan.bindings;
  if (!Array.isArray(rows) && !record(rows)) return { plan };
  const local = row => !record(row) || !own(row, 'planKey') ||
    !id(row.planKey) || row.planKey === plan.key;
  if (Array.isArray(rows)) {
    const bindings = [];
    const positions = [];
    for (let i = 0; i < rows.length; i++) {
      if (!local(rows[i])) continue;
      bindings.push(rows[i]);
      positions.push(i);
    }
    if (bindings.length === rows.length) return { plan };
    return { plan: { ...plan, bindings }, positions };
  }
  const bindings = Object.create(null);
  let changed = false;
  for (const [name, row] of Object.entries(rows)) {
    if (local(row)) bindings[name] = row;
    else changed = true;
  }
  return changed ? { plan: { ...plan, bindings } } : { plan };
}

// The contract has already validated the complete local manifest, including
// duplicate entities, missing roles and cycles, before entering this check.
function policyFailure(prior, context, plan, role) {
  if (context.pair.generator !== GENERATOR_ID)
    return ['version_conflict', 'context.pair'];
  if (own(context, 'permissions')) {
    const permissions = context.permissions;
    const grant = record(permissions) && own(permissions, 'resolveRole')
      ? permissions.resolveRole : false;
    if (grant !== true && !(Array.isArray(grant) && grant.every(id) && grant.includes(role)))
      return ['permission_denied', 'context.permissions.resolveRole'];
  }
  const current = own(prior, 'mode') ? prior.mode : context.mode;
  if ((own(prior, 'mode') && !id(prior.mode)) ||
      (own(context, 'mode') && (!id(context.mode) || context.mode !== current)))
    return ['mode_conflict', 'context.mode'];
  const index = Object.create(null);
  const rows = Object.values(plan.bindings);
  rows.sort((a, b) => a.role < b.role ? -1 : a.role > b.role ? 1 : 0);
  for (const row of rows) {
    if (own(row, 'planKey') && row.planKey !== plan.key)
      return ['version_conflict', 'context.plan.bindings.' + row.role + '.planKey'];
    index[row.role] = row;
  }
  let row = index[role];
  while (row) {
    const field = 'context.plan.bindings.' + row.role;
    if (own(row, 'version') && row.version !== plan.version)
      return ['version_conflict', field + '.version'];
    if (own(row, 'modes') && (!Array.isArray(row.modes) ||
        !row.modes.every(id) || !row.modes.includes(current)))
      return ['mode_conflict', field + '.modes'];
    if (!own(row, 'aliasOf')) break;
    row = index[row.aliasOf];
  }
  return null;
}

export function evaluateResolveRole(state, input, context) {
  if (!record(state)) return schemaResolveRole(state, input, context);
  // Capture only the saved fields used by the rule. Do not freeze the save
  // itself or read unrelated transaction history through caller accessors.
  const prior = Object.create(null);
  for (const name of ['planKey', 'mode']) {
    const descriptor = Object.getOwnPropertyDescriptor(state, name);
    if (descriptor) prior[name] = own(descriptor, 'value') ? descriptor.value : undefined;
  }
  Object.freeze(prior);
  const fail = (reason, field) => ({
    ok: false, next: state, events: [], reason, receipt: Object.freeze({ field })
  });
  let checked = context;
  let positions;
  let refusal = null;
  if (record(context) && record(context.plan) && record(context.pair)) {
    const local = localPlan(context.plan);
    positions = local.positions;
    checked = { ...context, plan: local.plan };
    if (own(context, 'lookup') && typeof context.lookup === 'function') {
      checked.lookup = (plan, role) => {
        refusal = policyFailure(prior, context, plan, role);
        if (refusal) return null;
        const actual = context.lookup(plan, role);
        if (actual && own(actual, 'planKey') && actual.planKey !== plan.key)
          refusal = ['version_conflict', 'context.lookup.planKey'];
        else if (actual && own(actual, 'version') && actual.version !== plan.version)
          refusal = ['version_conflict', 'context.lookup.version'];
        return refusal ? null : actual;
      };
    }
  }
  // The accepted schema and contract own input decoding, the sorted role
  // index, placement checks and the immutable proposed receipt.
  const result = schemaResolveRole(prior, input, checked);
  if (refusal) return fail(...refusal);
  if (!result.ok && positions) {
    const field = result.receipt.field.replace(/^context\.plan\.bindings\[(\d+)\]/,
      (match, index) => positions[index] === undefined ? match : 'context.plan.bindings[' + positions[index] + ']');
    if (field !== result.receipt.field) return fail(result.reason, field);
  }
  return { ...result, next: state };
}
