import { readResolveRole } from './read.js';

// Preserve the owner's reason and field. Recovery describes an action for the
// caller and never edits a saved world, repairs a manifest or grants authority.
function recoveryFor(reason, field) {
  if (reason === 'version_conflict' || reason === 'invalid_pair') return 'reopen_matching_world';
  if (reason === 'missing_field') return 'supply_required_field';
  if (reason === 'invalid_lookup') return 'supply_role_lookup';
  if (reason === 'missing_required_role') return 'restore_required_role';
  if (reason === 'duplicate_binding' || reason === 'alias_cycle' || field.startsWith('context.plan.bindings'))
    return 'repair_manifest';
  if (reason === 'binding_conflict') return 'reload_role_binding';
  if (reason === 'invalid_seed') return 'reopen_matching_world';
  if (field.startsWith('context.')) return 'restore_context';
  return 'correct_input';
}

export function refuseResolveRole(state, input, context) {
  const result = readResolveRole(state, input, context);
  if (result.ok) return result;

  const { reason, receipt } = result;
  const absent = reason === 'missing_field' ||
    (reason === 'invalid_input' && input === undefined);
  const recovery = absent && receipt.field === 'input'
    ? 'supply_input' : recoveryFor(reason, receipt.field);
  return {
    ...result,
    receipt: Object.freeze({ ...receipt, absent, recovery })
  };
}
