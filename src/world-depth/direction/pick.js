import { admitSeed } from '../admit.js';
import { draw01, rankCandidates } from '../random.js';

function reject(code, field, Kind = Error) {
  const error = new Kind(code);
  error.code = code;
  error.field = field;
  throw error;
}

// Preserve the shared seed validator's error type and code. Direction callers
// also need the field when an authored decision cannot be compiled.
function checkSeed(seed) {
  try {
    admitSeed(seed);
  } catch (error) {
    error.field = 'seed';
    throw error;
  }
}

// Stable catalogue keys use visible ASCII. The native seed and localised
// display names are never converted into catalogue keys.
function key(value, kind, field = kind) {
  if (typeof value !== 'string' || !value.length || /[^!-~]/.test(value))
    reject('invalid_' + kind, field);
}

/** Read a named C decision without consuming any other slot's draws. */
export function slotDraw(seed, role, slot, draw = 0) {
  key(role, 'role');
  key(slot, 'slot');
  try {
    return draw01(seed, 'C', role, slot, draw);
  } catch (error) {
    if (error.code === 'invalid_seed') error.field = 'seed';
    if (error.code === 'invalid_draw') error.field = 'draw';
    throw error;
  }
}

/** A simple choice uses draw zero and the declared order of this catalogue. */
export function slotIndex(seed, role, slot, count) {
  if (!Number.isSafeInteger(count) || count < 1) reject('invalid_count', 'count');
  return Math.floor(slotDraw(seed, role, slot, 0) * count);
}

/** Rank immutable IDs independently of traversal order and display names. */
export function deck(seed, role, keys) {
  key(role, 'role');
  if (!Array.isArray(keys) || !keys.length) reject('invalid_candidates', 'keys');
  checkSeed(seed);
  const ids = [];
  const seen = Object.create(null);
  for (let i = 0; i < keys.length; i++) {
    // Read only an own data property. A hole or getter is not an authored ID.
    const field = 'keys[' + i + ']';
    const entry = Object.getOwnPropertyDescriptor(keys, i);
    if (!entry || !Object.hasOwn(entry, 'value')) reject('invalid_candidate_id', field);
    const id = entry.value;
    key(id, 'candidate_id', field);
    if (Object.hasOwn(seen, id)) reject('duplicate_candidate', field, TypeError);
    seen[id] = true;
    ids.push(id);
  }
  // Atlas owns both the score and the UTF-16 code-unit tie breaker.
  return rankCandidates(seed, 'C', role, ids);
}
