import { refuseCompileRegions } from './refuse.js';

// Measure the decoded exchange only after the native contract accepts it.
// Never coerce a coordinate or slice a list to make it fit. In particular,
// the repeated closing point belongs to the ring's encoded point count.
function measure(input) {
  let west = Infinity, north = Infinity, east = -Infinity, south = -Infinity;
  const points = [];
  for (const ring of input.borders) {
    points.push(ring.length);
    for (const [x, z] of ring) {
      west = Math.min(west, x);
      north = Math.min(north, z);
      east = Math.max(east, x);
      south = Math.max(south, z);
    }
  }
  return {
    bounds: [west, north, east, south],
    points,
    settlements: input.settlements.length,
    functions: input.functions.length,
    terrain: input.terrain.length,
    coverage: input.coverage.length
  };
}

/**
 * Return the accepted reservation and its exact input extents. These are
 * county bounds, not a clipping window for native expansion or public access.
 * The previous owner retains validation order, role allocation, recovery and
 * saved identity. A refusal has no partial measurements or new effects.
 */
export function limitsCompileRegions(state, input, context) {
  const result = refuseCompileRegions(state, input, context);
  if (!result.ok) return result;
  return { ...result, limits: measure(result.input) };
}
