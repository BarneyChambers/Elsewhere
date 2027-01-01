// Links are tested only after the buildings, old farm tracks and every
// holding have won their plots. A failed connection never removes a place.
import {
  add, bounds, centerBox, dist, dist2, dot, Grid, hash, hits, lerp, line, nearest,
  normal, pad, rectangle, ringsIntersect, roll, segDist2, sub, unit
} from './math.js';

const holdingReach = 238;
// A crop touching one end can need a second plot, its offset gate,
// a swept bend and the entire width of an intervening claim.
export const trailScope = holdingReach + 92;

function trailStreetEnd(site, corridors, approachWays) {
  let target, best = holdingReach ** 2;
  for (const g of corridors.query(centerBox(site.p, holdingReach))) {
    const street = g.f, t = street?.tags;
    if (!approachWays.has(t?.highway) || t.bridge || t.tunnel || t.access === 'private' ||
        t.junction || t.oneway === 'yes' || t.motorroad === 'yes' || street.pass || street.site ||
        (t.highway === 'primary' && +t.maxspeed >= 70)) continue;
    const p = nearest(site.p, g.a, g.b), d = dist2(site.p, p);
    if (d > best || d === best && target && street.id >= target.street.id) continue;
    const grade = corridors.gradeAccess;
    if (grade?.changed.has(street.id) && !grade.parts.test(centerBox(p, 2),
      x => x.f && (x.f.parent ?? x.f.source ?? x.f.id) === street.id && segDist2(p, x.a, x.b) < 0.04)) continue;
    target = { p, street };
    best = d;
  }
  return target;
}

// Exit along the actual gate axis. A street behind the house needs a
// dogleg around a side wall, not a straight chord through the footprint.
function trailExit(site, target) {
  const { p, q, u, w, d, end } = site;
  const a = sub(target, p), x = dot(a, u), z = dot(a, normal(u));
  const side = (x < 0 ? -1 : 1) * (w / 2 + 6);
  const points = [end, q(0, -d / 2 - 6)];
  if (z > -d / 2 - 4) points.push(q(side, -d / 2 - 6));
  if (z > d / 2 && Math.abs(x) < w / 2 + 6) points.push(q(side, d / 2 + 6));
  return points;
}

function trailShape(a, b, key) {
  const left = trailExit(a, b.p), right = b.street ? [b.p] : trailExit(b, a.p).reverse();
  const start = left.at(-1), end = right[0], span = dist(start, end);
  if (span < 8) return;
  const points = left, seed = hash(key);
  if (span > 36) {
    const v = normal(unit(sub(end, start))), sway = Math.min(span * 0.087, 9.1);
    for (let i = 1; i <= 2; i++) {
      const along = (i + roll(seed, i) * 0.34 - 0.17) / 3;
      points.push(add(lerp(start, end, along), v, (roll(seed, 12 + i) * 2 - 1) * sway));
    }
  }
  points.push(...right);
  // Round the bends in metres. This also preserves the exact end points
  // used to join a road or a second footpath in the travel graph.
  const result = [points[0]];
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i], l = points[i - 1], r = points[i + 1];
    const before = lerp(p, l, Math.min(0.29, 4.1 / dist(l, p)));
    const after = lerp(p, r, Math.min(0.29, 4.1 / dist(r, p)));
    result.push(before, lerp(p, lerp(before, after, 0.5), 0.5), after);
  }
  result.push(points.at(-1));
  return result;
}

// Check a swept strip, not just centre samples. Water, hedges, building
// plans, embankments, rail, old farmland and other gated drives all count.
function holdingClearance(w, ps, a, b, claims, free, foot) {
  const width = foot ? 3.6 : 6.4, last = ps.length - 1;
  for (let i = 1; i <= last; i++) {
    const p = ps[i - 1], r = ps[i], d = dist(p, r);
    const strip = rectangle(lerp(p, r, 0.5), unit(sub(r, p)), d + 0.28, width);
    const box = bounds(strip);
    if (claims.test(box, x => x.plan !== a && x.plan !== b && hits(x.box, box) &&
        ringsIntersect(strip, x.ring))) return false;
    if (i > 2 && ringsIntersect(strip, a.claim)) return false;
    if (!b.street && i < last - 1 && ringsIntersect(strip, b.claim)) return false;
    if (!free(strip, b.street && i >= last - 2 ? b : null)) return false;
  }
  let y = w.groundAt(...ps[0]);
  for (let i = 1; i <= last; i++) {
    const p = ps[i - 1], r = ps[i], d = dist(p, r), n = Math.ceil(d / 8);
    const rise = d / n * (foot ? 0.19 : 0.126);
    for (let j = 1; j <= n; j++) {
      const h = w.groundAt(...lerp(p, r, j / n));
      if (h < 3 || Math.abs(h - y) > rise) return false;
      y = h;
    }
  }
  return true;
}

const footHoldings = new Set(['ruin', 'camp', 'well']);

export function holdingTrails(w, accepted, corridors, crop, free, approachWays, result) {
  if (!accepted.some(plan => !plan.gate)) return;
  const claims = new Grid(110), plots = new Grid(160);
  for (const plan of accepted) {
    if (!plan.gate) plots.add(bounds([plan.p]), plan);
    for (const ring of [plan.claim, plan.lane]) if (ring) {
      const box = bounds(ring);
      claims.add(box, { box, ring, plan });
    }
  }
  function link(a, b) {
    const id = a.id + '/trail' + (b.street ? '' : '/' + b.id);
    const ps = trailShape(a, b, id);
    if (!ps || !hits(crop, bounds(ps))) return;
    const foot = !b.street || footHoldings.has(a.kind);
    if (!holdingClearance(w, ps, a, b, claims, free, foot)) return;
    const tags = foot ? { highway: 'path', surface: 'dirt', width: '1.5' } : {
      highway: 'service', service: 'driveway', width: '3.3', surface: 'compacted',
      access: 'destination', maxspeed: '15'
    };
    result.push(line(id, ps, tags, {
      fringe: { part: 'trail', id: a.id, kind: a.kind, to: b.id, road: b.street?.id }
    }));
  }
  for (const a of accepted) {
    if (a.gate || !hits(centerBox(a.p, holdingReach + 38), crop)) continue;
    const road = trailStreetEnd(a, corridors, approachWays);
    if (road) link(a, road);
    for (const b of plots.query(centerBox(a.p, holdingReach))) {
      if (b.id <= a.id) continue;
      const d = dist(a.p, b.p);
      if (d > holdingReach) continue;
      const mid = lerp(a.p, b.p, 0.5);
      // Relative neighbourhood graph. Prefer two shorter walks via the
      // intervening homestead to another diagonal across the same ground.
      if (plots.test(centerBox(mid, d), c => c !== a && c !== b &&
        dist2(a.p, c.p) < d * d && dist2(b.p, c.p) < d * d)) continue;
      link(a, b);
    }
  }
}
