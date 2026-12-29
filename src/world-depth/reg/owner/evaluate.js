import { schemaCompileRegions } from './schema.js';

// Copy saved JSON without serialising numbers or seed strings. Freezing the
// caller's own objects would itself change the observable save on refusal.
function snapshot(value) {
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return Object.freeze(value.map(snapshot));
  return Object.freeze(Object.fromEntries(
    Object.entries(value).map(([key, item]) => [key, snapshot(item)])
  ));
}

/**
 * Evaluate one complete reservation against a private immutable save.
 * The accepted schema delegates to the native regional allocator. It ranks
 * surveyed approaches, repacks or extends connected plots, then resolves
 * scarce roles and their construction requirements in the supplied World.
 * Keep that allocator as the sole owner of feasibility and refusal ordering.
 * Its receipt is the proposal. Publication belongs to the caller, so neither
 * outcome advances the revision or replaces a saved transaction receipt.
 */
export function evaluateCompileRegions(state, input, context) {
  const prior = snapshot(state);
  const result = schemaCompileRegions(prior, input, context);
  return { ...result, next: state };
}
