import { evaluateResolveRole } from './evaluate.js';

const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0;
const own = (row, key) => Object.hasOwn(row, key);

// Called only after the evaluator has isolated this world and validated the
// entire manifest. Aliases share a physical ID but remain distinct decisions.
function orderedPlan(plan) {
  const rows = Object.values(plan.bindings);
  const index = Object.create(null);
  const ids = Object.create(null);
  for (const row of rows) {
    index[row.role] = row;
    if (!own(row, 'aliasOf')) ids[row.role] = row.id;
  }
  for (const row of rows) {
    const chain = [];
    let role = row.role;
    while (!own(ids, role)) {
      chain.push(role);
      role = index[role].aliasOf;
    }
    for (const alias of chain) ids[alias] = ids[role];
  }
  // Higher declared priorities come first. Unranked bindings have priority
  // zero. Exact UTF-16 role order breaks shared-ID ties without a random draw.
  const priority = row => own(row, 'priority') && Number.isFinite(row.priority) ? row.priority : 0;
  rows.sort((a, b) => compare(priority(b), priority(a)) ||
    compare(ids[a.role], ids[b.role]) || compare(a.role, b.role));
  if (Array.isArray(plan.bindings)) return { ...plan, bindings: rows };
  const bindings = Object.create(null);
  for (const row of rows) bindings[row.role] = row;
  return { ...plan, bindings };
}

export function orderResolveRole(state, input, context) {
  // Preserve original positions for all validation receipts. Only the pure
  // lookup receives a reordered copy. Never change the requested identity.
  if (!context || typeof context !== 'object' ||
      ![Object.prototype, null].includes(Object.getPrototypeOf(context)) ||
      !own(context, 'lookup') || typeof context.lookup !== 'function')
    return evaluateResolveRole(state, input, context);
  return evaluateResolveRole(state, input, {
    ...context,
    lookup: (plan, role) => context.lookup(orderedPlan(plan), role)
  });
}
