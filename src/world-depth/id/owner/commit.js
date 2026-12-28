import { eligibleResolveRole } from './eligible.js';

// Eligibility supplies the validated, world-local manifest. Keep the index
// private until every alias has a placement, including unrequested aliases.
function completedIndex(plan) {
  const rows = Object.values(plan.bindings);
  rows.sort((a, b) => a.role < b.role ? -1 : a.role > b.role ? 1 : 0);
  const bindings = Object.create(null);
  const placements = Object.create(null);
  for (const row of rows) {
    if (Object.hasOwn(row, 'version') && row.version !== plan.version) {
      return { field: 'context.plan.bindings.' + row.role + '.version' };
    }
    bindings[row.role] = row;
    if (!Object.hasOwn(row, 'aliasOf')) {
      placements[row.role] = Object.freeze({
        role: row.role, entity: row.id, siteId: row.siteId,
        level: row.level, at: Object.freeze([...row.at])
      });
    }
  }
  // The contract has already ruled out cycles and absent targets. Memoize
  // the paths iteratively so long alias chains need no recursive calls.
  for (const row of rows) {
    let role = row.role;
    const path = [];
    while (!Object.hasOwn(placements, role)) {
      path.push(role);
      role = bindings[role].aliasOf;
    }
    for (const alias of path) placements[alias] = placements[role];
  }
  const index = Object.create(null);
  for (const row of rows) index[row.role] = placements[row.role];
  return { index: Object.freeze(index) };
}

export function commitResolveRole(state, input, context) {
  // Forward malformed requests to the existing decoder with its original
  // error precedence. No lookup or index escapes a rejected calculation.
  if (context === null || typeof context !== 'object' ||
      ![Object.prototype, null].includes(Object.getPrototypeOf(context)) ||
      !Object.hasOwn(context, 'lookup') || typeof context.lookup !== 'function') {
    return eligibleResolveRole(state, input, context);
  }
  let staged;
  const proposal = eligibleResolveRole(state, input, {
    ...context,
    lookup(plan, role) {
      staged = completedIndex(plan);
      if (staged.field) return null;
      return context.lookup(plan, role);
    }
  });
  const fail = (reason, field) => ({
    ok: false, next: state, events: [], reason, receipt: Object.freeze({ field })
  });
  if (staged?.field) return fail('version_conflict', staged.field);
  if (!proposal.ok) return proposal;
  const { receipt } = proposal;
  const placement = staged.index[receipt.role];
  if (!placement || placement.role !== receipt.canonicalRole ||
      placement.entity !== receipt.entity || placement.siteId !== receipt.siteId ||
      placement.level !== receipt.level ||
      !placement.at.every((value, i) => value === receipt.at[i])) {
    return fail('binding_conflict', 'context.lookup');
  }
  // Publish one immutable receipt containing the complete index and world
  // key. The caller can replace its previous product in one reference swap.
  // This inspection never advances the saved revision or replaces its receipt.
  const committed = Object.freeze({ ...receipt, at: placement.at, index: staged.index });
  return Object.freeze({ ...proposal, receipt: committed, events: Object.freeze([]) });
}
