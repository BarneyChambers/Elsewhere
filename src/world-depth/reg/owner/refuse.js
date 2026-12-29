import { readCompileRegions } from './read.js';

// The contract owns error precedence, field paths and all native surveys.
// Recovery is advice for the caller. It never changes the saved exchange,
// retries a command, substitutes a role or grants authority to a new world.
function recoveryFor(reason, field, input) {
  if (reason === 'missing_field' || (reason === 'invalid_input' && input == null)) {
    return { kind: 'absent', action: 'supply_input' };
  }
  switch (reason) {
    case 'invalid_state':
    case 'invalid_revision':
      return { kind: 'denied', action: 'reopen_saved_state' };
    case 'version_conflict':
    case 'invalid_pair':
      return { kind: 'denied', action: 'reopen_matching_pair' };
    case 'invalid_seed':
      return { kind: 'denied', action: 'restore_exact_seed' };
    case 'invalid_context':
    case 'invalid_world':
    case 'invalid_sampler':
    case 'invalid_sample':
      return { kind: 'denied', action: 'restore_native_survey' };
    case 'invalid_resolver':
      return { kind: 'denied', action: 'restore_role_resolver' };
    case 'missing_required_role':
      return { kind: 'denied', action: 'restore_required_roles' };
    case 'missing_function':
      return { kind: 'denied', action: 'restore_county_functions' };
    case 'insufficient_space':
      return { kind: 'denied', action: 'resurvey_connected_border' };
    case 'invalid_settlement':
      return { kind: 'denied', action: 'select_local_settlement' };
    case 'invalid_coordinate':
      return { kind: 'denied', action: field === 'context.world.home.p'
        ? 'restore_native_survey' : 'supply_bounded_integer' };
    case 'invalid_ring':
    case 'invalid_point':
    case 'open_ring':
    case 'crossing_border':
    case 'outside_border':
    case 'nested_hole':
      return { kind: 'denied', action: 'repair_border' };
    case 'unknown_field':
      return { kind: 'denied', action: 'remove_unknown_field' };
    case 'unknown_code':
      return { kind: 'denied', action: field === 'input.language'
        ? 'read_native_language' : 'select_supported_code' };
    case 'duplicate_value':
      return { kind: 'denied', action: 'remove_duplicate' };
    case 'invalid_list':
    case 'invalid_count':
      return { kind: 'denied', action: 'repair_list' };
    case 'invalid_id':
      return { kind: 'denied', action: 'supply_valid_id' };
    case 'invalid_input':
      return { kind: 'denied', action: 'supply_input_record' };
    default:
      // Preserve any more specific identity refusal from the pinned owner.
      return { kind: 'denied', action: 'review_reported_field' };
  }
}

/**
 * Keep the accepted read intact. For a refusal retain the original reason,
 * receipt, events and next state, including opaque prior transaction data.
 * The separate recovery value can be discarded to recover the old response.
 */
export function refuseCompileRegions(state, input, context) {
  const result = readCompileRegions(state, input, context);
  if (result.ok) return result;
  const recovery = recoveryFor(result.reason, result.receipt.field, input);
  return { ...result, recovery };
}
