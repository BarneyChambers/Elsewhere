import { schemaCompileRegions } from './schema.js';
import { World } from '../../../world.js';
import { site, pitches } from '../../../network.js';
import { coastalPlaces } from '../../../coast.js';

const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const bound = 16777216;

// A point on any edge is outside the usable settlement area. The schema
// has already checked ring closure, simplicity, nesting and coordinate bounds.
function membership(ring, point) {
  const [x, z] = point;
  let inside = false;
  for (let i = 1; i < ring.length; i++) {
    const [a, b] = ring[i - 1], [c, d] = ring[i];
    const cross = (c - a) * (z - b) - (d - b) * (x - a);
    if (cross === 0 && x >= Math.min(a, c) && x <= Math.max(a, c) &&
        z >= Math.min(b, d) && z <= Math.max(b, d)) return -1;
    if ((b > z) !== (d > z) && (cross > 0) === (d > b)) inside = !inside;
  }
  return inside ? 1 : 0;
}

// Check native roots before the allocator starts a plot survey. Opaque
// settlement keys retain the contract's local-key semantics.
function legalSettlement(world, id, borders) {
  const grid = /^p([012])\/(-?\d+)\/(-?\d+)$/.exec(id);
  let town;
  if (grid) {
    const tier = Number(grid[1]), i = Number(grid[2]), j = Number(grid[3]);
    if (String(i) !== grid[2] || String(j) !== grid[3] ||
        Math.max(Math.abs(i), Math.abs(j)) > bound / pitches[tier] + 1) return false;
    town = site(world, tier, i, j);
  } else if (id === 'bay' || /^cape\/\d+$/.test(id)) {
    town = coastalPlaces(world).find(place => place.id === id);
  } else {
    return !/^(?:p[012]|cape|bay)\//.test(id);
  }
  return town?.id === id && borders.every((ring, i) => membership(ring, town.p) === (i ? 0 : 1));
}

// Host permissions and a matching active inventory row are both required.
// A neighbouring world's row cannot mask a valid row with the same id.
function allowed(policy, state, id) {
  return policy.permissions.includes(id) && policy.candidates.some(candidate =>
    record(candidate) && candidate.settlement === id &&
    candidate.planKey === state.planKey && candidate.mode === policy.mode &&
    candidate.revision === state.revision && candidate.permitted === true);
}

/**
 * Read-only regional eligibility. The host supplies context.eligibility.
 * State binds its mode and revision, and the native world binds its plan.
 * Only admissible roots enter the connected survey and scarce-role allocator.
 */
export function eligibleCompileRegions(state, input, context) {
  const refuse = (reason, field) => ({ ok: false, next: state, events: [], reason, receipt: { field } });
  if (!record(context)) return schemaCompileRegions(state, input, context);

  // Stop at the contract's world boundary to validate the entire exchange
  // in its original error order before filtering individual references.
  const checked = schemaCompileRegions(state, input, { ...context, world: null });
  if (checked.reason !== 'invalid_world' || checked.receipt.field !== 'context.world') return checked;
  const { world, pair, seed } = context;
  if (!(world instanceof World)) return refuse('invalid_world', 'context.world');
  if (world.seed !== seed) return refuse('version_conflict', 'context.world.seed');
  if (world.generatorId !== pair.generator) return refuse('version_conflict', 'context.pair.generator');
  if (typeof context.coastalCeiling !== 'function') return refuse('invalid_sampler', 'context.coastalCeiling');
  if (typeof context.resolveRole !== 'function') return refuse('invalid_resolver', 'context.resolveRole');

  const policy = context.eligibility;
  if (!Object.hasOwn(context, 'eligibility') || !record(policy)) {
    return refuse('invalid_context', 'context.eligibility');
  }
  if (typeof policy.mode !== 'string' || !policy.mode.length || policy.mode.trim() !== policy.mode ||
      policy.mode !== state.mode) return refuse('mode_conflict', 'context.eligibility.mode');
  if (!Number.isSafeInteger(state.revision)) return refuse('invalid_revision', 'state.revision');
  if (!Array.isArray(policy.permissions)) return refuse('invalid_context', 'context.eligibility.permissions');
  if (!Array.isArray(policy.candidates)) return refuse('invalid_context', 'context.eligibility.candidates');

  const permitted = input.settlements.filter(id => allowed(policy, state, id));
  if (!permitted.length) return refuse('no_eligible_settlement', 'context.eligibility.candidates');
  const settlements = permitted.filter(id => legalSettlement(world, id, input.borders));
  if (!settlements.length) {
    const index = input.settlements.indexOf(permitted[0]);
    return refuse('invalid_settlement', 'input.settlements[' + index + ']');
  }
  const request = settlements.length === input.settlements.length ? input : { ...input, settlements };
  return schemaCompileRegions(state, request, context);
}
