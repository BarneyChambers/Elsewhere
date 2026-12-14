import { dist2 } from '../src/math.js';
import { booleanRings } from '../src/geometry.js';

// A neighbour on the same row may have a different garden depth or be
// divided into flats. Check the independent survey and footprint rings.
// Point contact, a touching fence or a shared tag alone is insufficient.
function edge(ring, a, b) {
  return ring.some((q, i) => dist2(ring.at(i - 1), a) < 1e-12 && dist2(q, b) < 1e-12);
}

export function sharesPartyWall(left, right, buildings) {
  if (!left.blockId || left.blockId !== right.blockId || left.buildingId === right.buildingId) return false;
  const a = buildings.get(left.buildingId),
    b = buildings.get(right.buildingId);
  const row = f => f?.tags.house === 'terraced' || f?.tags.building === 'apartments';
  if (!row(a) || !row(b)) return false;
  const shared = a.p.some((q, i) => {
    const p = a.p.at(i - 1);
    return dist2(p, q) >= 9 && edge(b.p, q, p) && edge(left.p, p, q) && edge(right.p, q, p);
  });
  if (!shared) return false;
  return (
    !booleanRings([a.p], [[b.p]], 'intersect').length && !booleanRings([left.p], [[right.p]], 'intersect').length
  );
}
