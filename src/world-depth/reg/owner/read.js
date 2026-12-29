import { schemaCompileRegions } from './schema.js';

// Keep validation and native surveys in the existing owner. Copy only the
// accepted exchange, after validation, so malformed keys and coordinates
// retain the contract's original refusal order and field paths.
function copyInput(input) {
  return {
    county: input.county,
    functions: [...input.functions],
    terrain: [...input.terrain],
    language: input.language,
    settlements: [...input.settlements],
    borders: input.borders.map(ring => ring.map(([x, z]) => [x, z])),
    coverage: [...input.coverage]
  };
}

/**
 * Read the seven regional values and their surveyed reservation together.
 * The input record owns all its arrays. No world, tile, sampler or resolver
 * enters it. The contract retains ownership of saved state and receipts.
 */
export function readCompileRegions(state, input, context) {
  const result = schemaCompileRegions(state, input, context);
  if (!result.ok) return result;
  return { ...result, input: copyInput(input) };
}
