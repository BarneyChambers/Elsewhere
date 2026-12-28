import { GENERATOR_ID } from '../../../revision.js';
import { schemaResolveRole } from './schema.js';

const own = (value, key) => Object.hasOwn(value, key);
const record = value => value !== null && typeof value === 'object' &&
  [Object.prototype, null].includes(Object.getPrototypeOf(value));
const id = value => typeof value === 'string' && value.length > 0;

// An untagged binding belongs to its enclosing plan. Explicitly tagged rows
// from other worlds must never shadow a local role or reach the pure lookup.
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

// The original contract has no mandatory policy fields. A supplied permission
// is either a Boolean or an exact allow-list of logical roles. Alias permission
// is independent of the canonical role's permission. Mode restrictions apply
// to the requested role and every physical dependency in its alias chain.
function policyFailure(state, context, plan, role) {
  if (own(context, 'permissions')) {
    const permissions = context.permissions;
    const grant = record(permissions) && own(permissions, 'resolveRole')
      ? permissions.resolveRole : false;
    if (grant !== true && !(Array.isArray(grant) && grant.every(id) && grant.includes(role)))
      return ['permission_denied', 'context.permissions.resolveRole'];
  }
  const current = own(state, 'mode') ? state.mode : context.mode;
  if ((own(state, 'mode') && !id(state.mode)) ||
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
  // The contract has already rejected cycles, missing targets and duplicates.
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

export function eligibleResolveRole(state, input, context) {
  const fail = (reason, field) => ({
    ok: false, next: state, events: [], reason, receipt: Object.freeze({ field })
  });
  if (!record(context) || !record(context.plan) || !record(context.pair))
    return schemaResolveRole(state, input, context);
  const { plan, positions } = localPlan(context.plan);
  let refusal = null;
  // Keep the accepted decoder and manifest validator in front of selection.
  // Only the validated role reaches this callback. Never synthesize a lookup.
  const checked = { ...context, plan };
  if (own(context, 'lookup') && typeof context.lookup === 'function') {
    checked.lookup = (active, role) => {
      if (context.pair.generator !== GENERATOR_ID) {
        refusal = ['version_conflict', 'context.pair'];
        return null;
      }
      refusal = policyFailure(state, context, active, role);
      if (refusal) return null;
      return context.lookup(active, role);
    };
  }
  const result = schemaResolveRole(state, input, checked);
  if (refusal) return fail(...refusal);
  if (!result.ok && positions) {
    const field = result.receipt.field.replace(/^context\.plan\.bindings\[(\d+)\]/,
      (match, index) => positions[index] === undefined ? match : 'context.plan.bindings[' + positions[index] + ']');
    if (field !== result.receipt.field) return fail(result.reason, field);
  }
  return result;
}
