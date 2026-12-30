import { commitCompileRegions } from './commit.js';

const pairKeys = ['game', 'atlas', 'pin', 'generator'];
const snapshotKeys = ['schema', 'planKey', 'committedVersion', 'pair', 'mode', 'seed', 'lakeStage', 'surface', 'input'];
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);

function refuse(state, field, reason = 'version_conflict') {
  return { ok: false, next: state, events: [], reason, receipt: Object.freeze({ field }) };
}

function matches(pair, saved) {
  return record(pair) && record(saved) && pairKeys.every(key =>
    Object.hasOwn(pair, key) && Object.hasOwn(saved, key) && saved[key] === pair[key]);
}

// A pending survey is a request for another read. Only the live eligibility
// owner may select settlements, and only the live allocator may issue cells.
export function resumeCompileRegions(state, input, context) {
  if (record(context)) {
    if (Object.hasOwn(context, 'committedVersion')) {
      const version = context.committedVersion;
      if (!Number.isSafeInteger(version) || version < 0 || !record(state) ||
          !Object.hasOwn(state, 'revision') || state.revision !== version) {
        return refuse(state, 'context.committedVersion');
      }
    }
    if (Object.hasOwn(context, 'savedPair') && !matches(context.pair, context.savedPair)) {
      return refuse(state, 'context.savedPair');
    }
  }
  return commitCompileRegions(state, input, context);
}

function freeze(value) {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
}

// Keep the original request including any candidates filtered on this read.
// The save owner supplies its own state on restart. Permissions, the survey,
// tile caches, the previous receipt and the World never become authority here.
resumeCompileRegions.checkpoint = function checkpoint(state, input, context) {
  const result = resumeCompileRegions(state, input, context);
  if (!result.ok) return { result, snapshot: null };
  if (!Object.hasOwn(state, 'revision')) {
    return { result: refuse(state, 'state.revision', 'invalid_revision'), snapshot: null };
  }
  const pair = Object.fromEntries(pairKeys.map(key => [key, context.pair[key]]));
  const request = {
    county: input.county, language: input.language, functions: [...input.functions],
    terrain: [...input.terrain], settlements: [...input.settlements], coverage: [...input.coverage],
    borders: input.borders.map(ring => ring.map(([x, z]) => [x, z]))
  };
  const snapshot = freeze({
    schema: 1, planKey: state.planKey, committedVersion: state.revision,
    mode: state.mode, pair, seed: context.seed, lakeStage: context.world.lakeStage,
    surface: Object.hasOwn(context, 'accessSurvey') ? 'scene' : 'atlas', input: request
  });
  return { result, snapshot };
};

resumeCompileRegions.restore = function restore(state, saved, context) {
  if (!record(saved) || Object.keys(saved).length !== snapshotKeys.length ||
      snapshotKeys.some(k => !Object.hasOwn(saved, k))) return refuse(state, 'snapshot', 'invalid_checkpoint');
  if (saved.schema !== 1) return refuse(state, 'snapshot.schema');
  if (!record(state) || state.planKey !== saved.planKey) return refuse(state, 'snapshot.planKey');
  if (!Number.isSafeInteger(saved.committedVersion) || saved.committedVersion < 0 ||
      !Object.hasOwn(state, 'revision') || state.revision !== saved.committedVersion) {
    return refuse(state, 'snapshot.committedVersion');
  }
  if (state.mode !== saved.mode) return refuse(state, 'snapshot.mode', 'mode_conflict');
  if (!record(context) || context.seed !== saved.seed) return refuse(state, 'snapshot.seed');
  if (!matches(context.pair, saved.pair)) return refuse(state, 'snapshot.pair');
  if (!context.world || context.world.lakeStage !== saved.lakeStage) return refuse(state, 'snapshot.lakeStage');
  if (saved.surface !== 'scene' && saved.surface !== 'atlas') {
    return refuse(state, 'snapshot.surface', 'invalid_checkpoint');
  }
  // Never silently fall back to an atlas-only survey when the scene is absent.
  if (saved.surface === 'scene' && !Object.hasOwn(context, 'accessSurvey')) {
    return refuse(state, 'context.accessSurvey', 'invalid_sampler');
  }
  return resumeCompileRegions(state, saved.input, context);
};
