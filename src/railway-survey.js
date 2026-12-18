// The survey uses integer millimetres. Composing neighbouring gradient limits
// in either direction then gives exactly the same level for a cold sector,
// a warm sector and an entire city, even on a closed orbital.
import { add, bounds, dist, Grid, hits, intersection, lerp, normal, pad, segDist2, sub, unit } from './math.js';

const deckGap = 12000;
function boreNear(a, b, c, d, clearance) {
  const limit = clearance * clearance;
  return segDist2(a, c, d) <= limit || segDist2(b, c, d) <= limit ||
    segDist2(c, a, b) <= limit || segDist2(d, a, b) <= limit || !!intersection(a, b, c, d);
}

// A bore above the ticket hall can still cross the vertical switchback.
// Use the city's index even when the street crop ends at the station pin.
// Both the 10 x 4 m shaft and its passage start one metre off the first lane.
export function clearRailwayAccess({ index, solver }, station, entry) {
  const u = unit(sub(station.centre, entry)), v = normal(u);
  const start = add(add(entry, u, -2), v, 1), landing = add(start, u, 10);
  const end = add(add(station.centre, u, -12), v, 1);
  const box = pad(bounds([start, end]), 8);
  // The concourse floor is 6.3 m above the top track. Allow 5.55 m for
  // the bore above its bed and 3.8 m for the enclosed passage below it.
  const low = station.y + 0.75, high = station.y + 10.1;
  for (const f of index.query(box)) {
    if (f.station || !hits(f.box, box)) continue;
    for (let i = 1; i < f.p.length; i++) {
      const a = f.p[i - 1], b = f.p[i];
      if (!boreNear(start, end, a, b, 8)) continue;
      const y = solver.tunnel(f).underworld.heights;
      const lo = Math.min(y[i - 1], y[i]), hi = Math.max(y[i - 1], y[i]);
      if (hi < low) continue;
      // Clip by elevation before testing distance. An uphill bore may
      // start safely under the stairs and rise hundreds of metres away.
      const [p, q] = y[i - 1] <= y[i] ? [a, b] : [b, a];
      const lower = lo < low ? lerp(p, q, (low - lo) / (hi - lo)) : p;
      if (boreNear(start, landing, lower, q, 8)) return false;
      if (lo > high) continue;
      const upper = hi > high ? lerp(p, q, (high - lo) / (hi - lo)) : q;
      if (boreNear(landing, end, lower, upper, 8)) return false;
    }
  }
  return true;
}

// Crossings refer only to an older survey. The dependency graph therefore
// cannot contain a cycle of mutually incompatible vertical constraints.
export function railwaySurvey(w, routes) {
  const occupation = new Grid(128), paths = new Map();
  for (const { decks, bores } of routes) {
    const volumes = [];
    function volume(a, b, first, last, r) {
      const box = pad(bounds([a, b]), r);
      for (const prior of occupation.query(box)) {
        if (!hits(box, prior.box) || !boreNear(a, b, prior.a, prior.b, r + prior.r)) continue;
        prior.first.crossing = prior.last.crossing = true;
        for (const x of [first, last]) {
          x.over.add(prior.first);
          x.over.add(prior.last);
        }
      }
      volumes.push({ a, b, first, last, box, r });
    }
    const cover = decks[0].line.type === 'tram' ? 15500 : decks[0].line.year < 1925 ? 18200 : 21600;
    const knot = (p, sample) => ({ p, sample, over: new Set(), low: sample ? -cover : Infinity, cover });
    const stops = decks.map(deck => {
      const k = knot(deck.centre, true);
      volume(k.p, k.p, k, k, 40);
      paths.set(deck, [k]);
      return k;
    });
    const ordered = [];
    for (const [i, f] of bores.entries()) {
      const nodes = [stops[i]];
      ordered.push(stops[i]);
      let d = 0;
      for (let j = 1; j < f.p.length; j++) {
        const a = f.p[j - 1], b = f.p[j], span = dist(a, b);
        d += span;
        const start = nodes.at(-1);
        const end = j === f.p.length - 1 ? stops[(i + 1) % stops.length] : knot(b, d >= 260);
        if (end.sample) d = 0;
        nodes.push(end);
        if (j !== f.p.length - 1) ordered.push(end);
        start.next = end;
        end.prev = start;
        start.cost = Math.floor(39 * span);
        volume(a, b, start, end, 6.2);
      }
      paths.set(f, nodes);
    }
    if (bores.length < decks.length) ordered.push(stops.at(-1));
    for (const v of volumes) occupation.add(v.box, v);
    // A lower bound lets us discard the whole remainder of a direction
    // once even a sea-level valley there could no longer affect this point.
    for (const k of ordered) for (const upper of k.over) k.low = Math.min(k.low, upper.low - deckGap);
    for (let lap = 0; lap < (stops[0].prev ? 2 : 1); lap++) {
      for (const k of ordered) if (k.next) k.next.low = Math.min(k.next.low, k.low + k.cost);
      for (let i = ordered.length - 1; i >= 0; i--) {
        const k = ordered[i];
        if (k.prev) k.prev.low = Math.min(k.prev.low, k.low + k.prev.cost);
      }
    }
  }

  // The maximum feasible grade is the lower envelope of each anchor's
  // permitted rise. Evaluate just the part that could change this sector.
  function constrain(k, ceiling) {
    if (k.y != null) return Math.min(ceiling, k.y);
    if (k.sample) {
      if (k.limit == null) {
        const h = Math.max(0, w.groundAt(...k.p));
        k.limit = Math.floor(h * 1000) - k.cover;
      }
      ceiling = Math.min(ceiling, k.limit);
    }
    for (const upper of k.over) if (upper.low - deckGap < ceiling) {
      ceiling = Math.min(ceiling, solve(upper, ceiling + deckGap) - deckGap);
    }
    return ceiling;
  }
  function solve(k, cap = Infinity) {
    if (k.y != null) return k.y;
    let best = constrain(k, cap);
    for (const direction of ['next', 'prev']) {
      let cost = 0, a = k;
      while (a[direction] && a[direction] !== k) {
        cost += direction === 'next' ? a.cost : a.prev.cost;
        a = a[direction];
        if (a.low + cost >= best) break;
        best = cost + constrain(a, best - cost);
        if (a.y != null) break;
      }
    }
    k.low = best;
    // If the older line cannot constrain this crossing, the cutoff is
    // only a tighter lower bound, not its actual height.
    if (best < cap) k.y = best;
    return best;
  }
  return {
    station(s) {
      if (s.y == null) {
        for (const deck of s.platforms) deck.y = solve(paths.get(deck)[0]) / 1000;
        s.y = s.platforms[0].y;
      }
      return s;
    },
    tunnel(f) {
      if (!f.structure) {
        // The upper envelope bounds possible slopes. Following it at every
        // bend builds an artificial crest between two surveyed elevations.
        // Keep station beds and BOTH sides of each crossing fixed, then
        // interpolate intermediate bends by actual chainage.
        const nodes = paths.get(f), heights = [solve(nodes[0]) / 1000];
        const chain = [0];
        let start = 0;
        for (let i = 1; i < nodes.length; i++) {
          chain.push(chain[i - 1] + dist(f.p[i - 1], f.p[i]));
          const k = nodes[i];
          if (!k.sample && !k.crossing && !k.over.size) continue;
          heights[i] = solve(k) / 1000;
          for (let j = start + 1; j < i; j++) {
            const t = (chain[j] - chain[start]) / (chain[i] - chain[start]);
            heights[j] = heights[start] + (heights[i] - heights[start]) * t;
          }
          start = i;
        }
        f.underworld.heights = heights;
        f.structure = { path: f.p, heights };
      }
      return f;
    }
  };
}
