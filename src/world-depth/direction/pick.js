import { draw01, rankCandidates } from '../random.js';

function reject(code, field) {
  const error = Error(code);
  error.code = code;
  error.field = field;
  throw error;
}

// These are stable catalogue identifiers. Translated labels and the native
// world seed never pass through this check.
function key(value, kind, field = kind) {
  if (typeof value !== 'string' || !/^[!-~]+$/.test(value))
    reject('invalid_' + kind, field);
}

/** The shared Atlas helper owns exact seed admission and the uint32 draw range. */
export function slotDraw(seed, role, slot, draw = 0) {
  key(role, 'role');
  key(slot, 'slot');
  return draw01(seed, 'C', role, slot, draw);
}

/** A simple choice uses draw zero and the declared order of this catalogue. */
export function slotIndex(seed, role, slot, count) {
  if (!Number.isSafeInteger(count) || count < 1) reject('invalid_count', 'count');
  return Math.floor(slotDraw(seed, role, slot) * count);
}

/** A deck ranks immutable keys, independent of traversal and display order. */
export function deck(seed, role, keys) {
  key(role, 'role');
  if (!Array.isArray(keys) || !keys.length) reject('invalid_candidates', 'keys');
  const ids = [];
  for (let i = 0; i < keys.length; i++) {
    // Never run an accessor while validating an authored catalogue.
    const id = Object.getOwnPropertyDescriptor(keys, i)?.value;
    key(id, 'candidate_id', 'keys[' + i + ']');
    ids.push(id);
  }
  // Validate duplicates and resolve ties once, in Atlas code-unit order.
  return rankCandidates(seed, 'C', role, ids);
}
