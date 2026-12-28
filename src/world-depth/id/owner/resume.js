import { commitResolveRole } from './commit.js';

const record = value => value !== null && typeof value === 'object' &&
  [Object.prototype, null].includes(Object.getPrototypeOf(value));
const own = (value, key) => Object.hasOwn(value, key);
const pairFields = ['game', 'atlas', 'pin', 'generator'];

function refusal(state, field) {
  return {
    ok: false, next: state, events: [], reason: 'version_conflict',
    receipt: Object.freeze({ field })
  };
}

// A checkpoint carries the accepted revision independently of the request's
// world schema. Legacy inspections without a checkpoint retain their decoder.
export function resumeResolveRole(state, input, context) {
  if (!record(context)) return commitResolveRole(state, input, context);
  if (own(context, 'committedVersion')) {
    const version = context.committedVersion;
    if (!record(state) || !Number.isSafeInteger(version) || version < 0 ||
        !own(state, 'revision') || state.revision !== version) {
      return refusal(state, 'context.committedVersion');
    }
  }
  if (own(context, 'savedPair')) {
    const { savedPair, pair } = context;
    if (!record(savedPair) || !record(pair) ||
        pairFields.some(key => !own(savedPair, key) || savedPair[key] !== pair[key])) {
      return refusal(state, 'context.savedPair');
    }
  }
  // Commit validates the complete local manifest and constructs a fresh
  // null-prototype index. Never hydrate a placement from a saved receipt.
  return commitResolveRole(state, input, context);
}

// Capture only durable JSON data after validation. A failed calculation has
// no checkpoint to publish. The host supplies its live pair and pure lookup
// again on reopen, along with savedPair and the recorded committedVersion.
resumeResolveRole.checkpoint = function checkpoint(state, input, context) {
  const result = resumeResolveRole(state, input, context);
  if (!result.ok) return { result, snapshot: null };
  if (!own(state, 'revision') || !Number.isSafeInteger(state.revision) || state.revision < 0) {
    return { result: refusal(state, 'state.revision'), snapshot: null };
  }
  const { plan, pair } = context;
  const durable = {
    pair: Object.fromEntries(pairFields.map(key => [key, pair[key]])),
    plan: { key: plan.key, seed: plan.seed, version: plan.version, bindings: plan.bindings }
  };
  for (const key of ['mode', 'permissions']) {
    if (own(context, key)) durable[key] = context[key];
  }
  const snapshot = JSON.parse(JSON.stringify({
    committedVersion: state.revision, state, input, context: durable
  }));
  return { result, snapshot };
};
