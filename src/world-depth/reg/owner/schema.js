import { compileRegions, countyFunctions, requiredRoles } from '../contract.js';

// The exchange is closed. Every property is an own, non-null value.
// Keep the code sets shared with the allocator and preserve its error order.
const id = Object.freeze({
  type: 'Id', minLength: 1, maxLength: 96, pattern: '^[A-Za-z0-9_.:/-]+$'
});
const surfaces = Object.freeze(['ground', 'terrace', 'deck']);

function codes(type, values, complete) {
  return Object.freeze({
    type, values, unique: true, complete,
    minItems: complete ? values.length : 1, maxItems: values.length
  });
}

const fields = Object.freeze({
  county: id,
  functions: codes('Code[]', countyFunctions, true),
  terrain: codes('Code[]', surfaces, false),
  language: Object.freeze({
    type: 'Code', minLength: 1, maxLength: 64, trimmed: true,
    lineBreaks: false, source: 'world.languageAt(roundedHome).code'
  }),
  settlements: Object.freeze({
    type: 'Id[]', items: id, minItems: 1, maxItems: requiredRoles.length,
    unique: true, nativeRoots: 'local settlement inside county borders'
  }),
  borders: Object.freeze({
    type: 'Ring[]', minItems: 1, maxItems: 8,
    ring: Object.freeze({
      minItems: 4, maxItems: 129, closed: true, simple: true,
      point: Object.freeze({ axes: 'xz', unit: 'm', integer: true, min: -16777216, max: 16777216 })
    }),
    exterior: 'contains rounded home datum', holes: 'strictly inside, disjoint and unnested'
  }),
  coverage: codes('Role[]', requiredRoles, true)
});

/**
 * Synchronous read of a regional reservation. The contract checks saved
 * identity before the seven required keys, then validates domains before
 * surveying the native world. Pass the original record through intact so
 * unknown keys, missing properties and invalid list positions stay visible.
 * Neither a reservation nor a refusal replaces the saved transaction receipt.
 */
export function schemaCompileRegions(state, input, context) {
  return compileRegions(state, input, context);
}

Object.defineProperty(schemaCompileRegions, 'fields', { value: fields, enumerable: true });
