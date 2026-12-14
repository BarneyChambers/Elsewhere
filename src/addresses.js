import { clamp, dist, dot, normal, segDist2, sub, unit } from './math.js';

// Project a frontage onto a way in driving order. Measuring along the
// centreline also works on a curving avenue that turns back on itself.
function measureFrontage(p, path, side) {
  let best = Infinity,
    along = 0,
    d = 0,
    left = false;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1],
      b = path[i],
      l = dist(a, b);
    if (!l) continue;
    const distance = segDist2(p, a, b);
    if (distance < best) {
      best = distance;
      const u = unit(sub(b, a));
      along = d + clamp(dot(sub(p, a), u), 0, l);
      left = !!side && dot(normal(u), side) < 0;
    }
    d += l;
  }
  return { along, left, length: d };
}

// The nearest point to the founding centre is a fixed datum. Keep the
// original line so a shoreline cut or a bridge cannot restart numbering.
export function avenueNumbering(path, centre) {
  return { path, zero: measureFrontage(centre, path).along };
}

export function frontageAddress(p, road, side, town) {
  const datum = road.numbering;
  let metres,
    left,
    through = false;
  if (datum?.u) {
    metres = dot(sub(p, datum.origin), datum.u);
    left = dot(normal(datum.u), side) < 0;
  } else {
    const at = measureFrontage(p, datum?.path ?? road.p, side);
    metres = at.along - (datum?.zero ?? 0);
    left = at.left;
    if (!datum && town && road.from && road.to) {
      // The address belongs to the settlement, even when the way starts
      // in another city. Count outwards from the matching end of the road.
      if (road.to === town.id) {
        metres = at.length - at.along;
        left = !left;
      } else if (road.from !== town.id) {
        // A through road can pass a smaller town between its endpoints.
        const centre = measureFrontage(town.p, road.p).along;
        metres = at.along - centre;
        through = true;
      }
    }
  }
  // The narrowest supported frontage is 5.9 m. In a grid the true ends
  // can be many wards away. Reserve one odd/even pair in each group of
  // four for each arm, counting away from the same district origin.
  const pair = Math.floor(Math.abs(metres) / 5.75),
    parity = left ? 2 : 1;
  if (datum?.u || through) return String(pair * 4 + (metres < 0 ? 2 : 0) + parity);
  return String(pair * 2 + parity) + (metres < 0 ? 'A' : '');
}
