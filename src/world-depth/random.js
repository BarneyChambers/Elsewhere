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
