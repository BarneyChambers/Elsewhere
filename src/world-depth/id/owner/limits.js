import { refuseResolveRole } from './refuse.js';

// Keep integer decoding and manifest validation in the accepted owner chain.
// In particular, do not narrow numbers through typed arrays or bitwise casts.
// A successful read must preserve every supplied numeric field exactly.
export function limitsResolveRole(state, input, context) {
  const result = refuseResolveRole(state, input, context);
  if (!result.ok) return result;

  for (const field of ['schema', 'level', 'slot']) {
    const supplied = Object.getOwnPropertyDescriptor(input, field).value;
    if (result.receipt[field] !== supplied) {
      return {
        ok: false, next: state, events: [], reason: 'binding_conflict',
        receipt: Object.freeze({
          field: 'input.' + field, absent: false, recovery: 'reload_role_binding'
        })
      };
    }
  }
  return result;
}
