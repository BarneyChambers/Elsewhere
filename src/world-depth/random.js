import { hash, roll } from '../math.js';
import { admitSeed } from './admit.js';

function invalid(code, Kind = TypeError) {
  const error = new Kind(code);
  error.code = code;
  throw error;
}

function requireKey(value, code) {
  if (typeof value !== 'string' || value.length === 0) invalid(code);
}

function checkDecision(seed, domain, role) {
  admitSeed(seed);
  requireKey(domain, 'invalid_domain');
  requireKey(role, 'invalid_role');
}

/** A named decision has no cursor. Each caller owns its domain, role, slot and draw. */
export function draw01(seed, domain, role, slot, draw = 0) {
  checkDecision(seed, domain, role);
  requireKey(slot, 'invalid_slot');
  if (!Number.isInteger(draw) || draw < 0 || draw > 4294967295) invalid('invalid_draw', RangeError);
  return roll(hash(JSON.stringify(['ew1', seed, domain, role, slot])), draw);
}

function ordinal(left, right) {
  return left < right ? -1 : left > right ? 1 : 0;
}

/**
 * The caller filters service constraints before supplying eligible IDs.
 * Validate the complete set before drawing. Score in UTF-16 order so even
 * the sequence of requests is independent of the caller's traversal order.
 */
export function rankCandidates(seed, domain, role, eligibleIds) {
  checkDecision(seed, domain, role);
  if (!Array.isArray(eligibleIds)) invalid('invalid_candidates');
  const ids = new Set();
  for (let i = 0; i < eligibleIds.length; i++) {
    const id = Object.getOwnPropertyDescriptor(eligibleIds, i)?.value;
    requireKey(id, 'invalid_candidate_id');
    if (ids.has(id)) invalid('duplicate_candidate');
    ids.add(id);
  }
  const scored = [...ids].sort(ordinal).map(id => ({
    id,
    score: draw01(seed, domain, role, id, 0)
  }));
  scored.sort((a, b) => a.score - b.score || ordinal(a.id, b.id));
  return scored.map(entry => entry.id);
}
