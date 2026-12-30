import { evaluateCompileRegions } from './evaluate.js';
import { schemaCompileRegions } from './schema.js';

// The allocator owns physical feasibility, scarcity and the named REG draws.
// Only the exchange's unordered lists are candidates for canonicalisation.
// Ring positions, parent indices and the order of reserved roles are semantic.
const { functions, terrain, coverage, settlements } = schemaCompileRegions.fields;
const idPattern = /^[A-Za-z0-9_.:/-]+$/u;

function compareId(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

function uniqueList(list, rule, accepts) {
  if (!Array.isArray(list) || list.length < rule.minItems || list.length > rule.maxItems) return false;
  for (let i = 0; i < list.length; i++) {
    if (!accepts(list[i]) || list.indexOf(list[i]) !== i) return false;
  }
  return true;
}

function validId(value) {
  const { minLength, maxLength } = settlements.items;
  return typeof value === 'string' && value.length >= minLength && value.length <= maxLength &&
    value.trim() === value && idPattern.test(value);
}

function codes(list, rule) {
  return uniqueList(list, rule, value => rule.values.includes(value));
}

function byPriority(rule) {
  return (a, b) => rule.values.indexOf(a) - rule.values.indexOf(b) || compareId(a, b);
}

// Native roots require a locality check inside the contract. Keep the original
// request available for indexed refusals if a native root fails that check.
function candidates(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  for (const name of Object.keys(schemaCompileRegions.fields)) {
    if (!Object.hasOwn(input, name)) return null;
  }
  if (!codes(input.functions, functions) || !codes(input.terrain, terrain) ||
      !codes(input.coverage, coverage) || !uniqueList(input.settlements, settlements, validId)) return null;
  return {
    ...input,
    functions: [...input.functions].sort(byPriority(functions)),
    terrain: [...input.terrain].sort(byPriority(terrain)),
    coverage: [...input.coverage].sort(compareId),
    settlements: [...input.settlements].sort(compareId)
  };
}

/**
 * Read one reservation in the caller's World. Surface priority is ground,
 * terrace, deck. Local settlement keys have equal priority and compare as
 * UTF-16 strings. The evaluator checks every approach before claiming it,
 * connects expansion plots and allocates scarce roles before common ones.
 * Preserve its actual receipt, including unbuilt terrain obligations.
 */
export function orderCompileRegions(state, input, context) {
  const ordered = candidates(input);
  if (!ordered) return evaluateCompileRegions(state, input, context);
  const result = evaluateCompileRegions(state, ordered, context);
  if (!result.ok && typeof result.receipt?.field === 'string' &&
      result.receipt.field.startsWith('input.settlements[') &&
      ordered.settlements.some((id, i) => id !== input.settlements[i])) {
    // Several roots can be non-local. Report the first invalid original
    // position, which need not be the first invalid key in sorted order.
    return evaluateCompileRegions(state, input, context);
  }
  return result;
}
