import { add, sub, dot, normal, unit, lerp, dist, dist2, segDist2, intersection, contains, bounds, rectangle } from './math.js';
import { clearOfCorridors, corridorIndex, rightOfWay } from './blocks.js';
import { shoreMarginAt } from './geography.js';
import { passHeight } from './relief.js';
import { sheets } from './terrain.js';
import { booleanRings, ringExterior } from './geometry.js';

// The school approach may be the only public way left after the cut.
// Reserve the grounds and this walk before choosing either the loop or
// the side streets. Both the original block and its gate keep their IDs.
export function harbourSchool({ plan, blocks }) {
  const walk = plan.find(f => f.id.endsWith('/approach'));
  if (!walk) return;
  const school = blocks.find(b => b.kind === 'school' && b.id + '/approach' === walk.id);
  if (!school) return;
  const reserve = corridorIndex([walk], walk.box);
  reserve.add(school.box, { area: school.ps, buffer: school.box });
  function clear(cut) {
    for (let j = 1; j < cut.length; j++) {
      const a = cut[j - 1],
        b = cut[j],
        strip = rectangle(lerp(a, b, 0.5), unit(sub(b, a)), dist(a, b) + 12, 12);
      if (!clearOfCorridors(strip, bounds(strip), reserve)) return false;
    }
    return true;
  }
  return { school, walk, clear, overlaps: b => !clearOfCorridors(b.ps, b.box, reserve) };
}

// A harbour loop needs street corners where it meets the quay. Apply
// the same clearance when cutting smaller streets along its sides.
export function clearHarbourTurns(ps, approaches, inner) {
  for (let j = 1; j < ps.length; j++) {
    const a = ps[j - 1],
      b = ps[j],
      u = unit(sub(b, a));
    for (const f of approaches) {
      for (let i = 1; i < f.p.length; i++) {
        const c = f.p[i - 1],
          d = f.p[i],
          same = Math.min(dist2(a, c), dist2(b, d)) < 1e-6,
          opposite = Math.min(dist2(a, d), dist2(b, c)) < 1e-6;
        if (!same && !opposite) {
          if (!intersection(a, b, c, d)) {
            // Keep room for the two carriageways and their pavements.
            const gap = Math.min(segDist2(c, a, b), segDist2(d, a, b), segDist2(a, c, d), segDist2(b, c, d));
            if (gap < (6 + rightOfWay(f)) ** 2) return false;
            continue;
          }
          if (f === inner) return false;
        }
        // A shared end can be a through street, including a collinear
        // continuation. An interior crossing needs room on both sides.
        const cosine = dot(u, unit(sub(d, c)));
        const turn = same ? cosine : opposite ? -cosine : Math.abs(cosine);
        if (turn > 0.84) return false;
      }
    }
  }
  return true;
}

// Check the same terrain, railway clearance and chart resolution for a
// new block and a walk considered for vehicle access. Width includes the
// verge on one side. The grade limit applies to every span along the way.
export function dryHarbourLane(w, a, b, exclusion, { width, grade, setback, margin = 0, boundary }) {
  const len = dist(a, b);
  if (len < 0.01) return false;
  const u = unit(sub(b, a)),
    v = normal(u),
    strip = rectangle(lerp(a, b, 0.5), u, len, 2 * width),
    box = bounds(strip);
  if (!clearOfCorridors(strip, box, exclusion)) return false;
  const n = Math.ceil(len / 4);
  let last;
  for (let i = 0; i <= n; i++) {
    const p = lerp(a, b, i / n);
    if (
      (boundary && !contains(p, boundary)) ||
      shoreMarginAt(w, p) < setback ||
      shoreMarginAt(w, add(p, v, width)) <= margin ||
      shoreMarginAt(w, add(p, v, -width)) <= margin
    )
      return false;
    const h = passHeight(w, p, true, true);
    if (h < 0 || (i && Math.abs(h - last) * n > len * grade)) return false;
    last = h;
  }
  const water = sheets(w, box, 14, 'sea');
  return !water.length || !booleanRings([strip], water.map(ringExterior), 'intersect').length;
}

// A harbour on an island can lack a regional through road. At a deeply
// indented shore the cuts at the waterline can then leave the inner street
// and the landing with no way into the buildable part of the settlement.
// Close a block on the actual inner street before subdividing the land.
export function harbourBlock(w, town, shape, ring, regional, waters, campus) {
  const inner = ring.find(f => f.p.some(p => dist2(p, town.p) < 1));
  if (!town.coast) return;
  const atGrade = regional.filter(f => !f.tags.bridge && !f.tags.tunnel);
  const rails = atGrade.filter(f => f.tags.railway === 'rail');
  const exclusion = corridorIndex([...waters, ...rails], shape.box);
  const approaches = [...ring, ...atGrade.filter(f => f.tags.highway)];
  function clear(a, b, link = false) {
    return (
      (!campus || campus.clear([a, b])) &&
      clearHarbourTurns([a, b], approaches, inner) &&
      dryHarbourLane(w, a, b, exclusion, {
        width: 6,
        grade: 0.12,
        setback: link ? 0.00033 : 0.00065,
        margin: 0.0001,
        boundary: shape.p
      })
    );
  }

  const access = regional.find(f => f.id === town.id + '/waterfront/access');
  const options = [];
  // Rank the dry alternatives by enclosed area. Prefer perpendicular
  // streets inland of the historic centre. A long landing road can also
  // carry both junctions when the original high street is too short.
  function frontage(points, preference) {
    for (let i = 0; i < points.length; i++) {
      const a = points[i];
      for (let j = i + 1; j < points.length; j++) {
        const b = points[j],
          width = dist(a, b);
        if (width < 75 || width > 900) continue;
        const side = unit(sub(b, a)),
          axis = normal(side),
          reach = Math.min(town.r * 0.88, width * 2.4, 1320);
        for (const sign of [-1, 1]) {
          const away = [axis[0] * sign, axis[1] * sign];
          const weight = dot(away, town.coast.u) <= 0 ? 1 : 0.1;
          for (const skew of [0, -0.24, 0.24]) {
            const along = unit(add(away, side, skew));
            for (let depth = reach; depth > 68; depth *= 0.77) {
              const c = add(b, along, depth),
                d = add(a, along, depth);
              if (!contains(c, shape.p) || !contains(d, shape.p)) continue;
              const score = width * depth * (1 - Math.abs(skew) / 2) * weight * preference;
              options.push({ a, b, c, d, score });
            }
          }
        }
      }
    }
  }
  const joins = [];
  if (inner) frontage(inner.p, 1);
  else if (access) {
    // A clipped high street sometimes ends just short of the quay.
    // Reuse that edge only if its missing end is dry across both verges.
    const start = access.p[0];
    for (const f of ring) {
      const points = f.p.slice();
      if (dist2(start, points[0]) > dist2(start, points.at(-1))) points.reverse();
      if (dist(start, points[0]) > 110 || !clear(start, points[0], true)) continue;
      joins.push([start, points[0]]);
      approaches.push({ p: joins[0], tags: { highway: 'tertiary' } });
      frontage([start, ...points], 1);
      break;
    }
  }
  if (access?.p.length === 2 && dist(...access.p) >= 180) {
    const [a, b] = access.p;
    frontage([0.2, 0.5, 0.8].map(t => lerp(a, b, t)), 0.05);
  }
  for (const { a, b, c, d } of options.sort((x, y) => y.score - x.score)) {
    if (clear(a, d) && clear(b, c) && clear(c, d)) return [[a, d], [d, c], [c, b], ...joins];
  }
  // A deeply cut bay can leave only the short street to the landing.
  // Extend it to a cross street on the first terrace large enough for
  // a block, keeping both arms away from the existing shore approaches.
  if (!access) return;
  const start = access.p[0],
    side = normal(town.coast.u);
  for (const lead of [66, 115, 185, 264]) {
    for (const turn of [0, -0.42, 0.42, -0.82, 0.82]) {
      const inland = unit(add([-town.coast.u[0], -town.coast.u[1]], side, turn)),
        v = normal(inland),
        end = add(start, inland, lead);
      if (!clear(start, end, true)) continue;
      for (const size of [266, 164, 96, 70]) {
        const a = add(end, v, -size / 2),
          b = add(end, v, size / 2),
          c = add(b, inland, size),
          d = add(a, inland, size);
        if (clear(a, b) && clear(b, c) && clear(c, d) && clear(d, a))
          return [[start, end], [a, b], [b, c], [c, d], [d, a], ...joins];
      }
    }
  }
}
