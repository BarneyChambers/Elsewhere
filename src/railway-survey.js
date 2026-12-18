// The survey uses integer millimetres. Composing neighbouring gradient limits
// in either direction then gives exactly the same level for a cold sector,
// a warm sector and an entire city, even on a closed orbital.
import {
  add, bounds, contains, dist, Grid, hash, hits, intersection, lerp, normal, pad,
  pick, rectangle, ringsIntersect, roll, segDist2, sub, unit
} from './math.js';

const deckGap = 12000;
const nominalCover = line => line.type === 'tram' ? 15500 : line.year < 1925 ? 18200 : 21600;

// Offset from the centreline and height above the bed, in metres. The game
// lofts these vertices, including the seeded crown of an exposed rock bore.
export function boreSection({ id, lining }) {
  if (lining === 'box') return [[-5,0], [-5,4.86], [5,4.86], [5,0]];
  if (lining === 'rock') return [
    [-5,0], [-5.3,2.3], [-4.6,4], [-2,5.2 + roll(hash(id),4)],
    [1,5.7], [3.6,5.1], [5.2,3.7], [5,0]
  ];
  const profile = [[-5,0]], brick = lining === 'brick';
  for (let i = 0; i <= 12; i++) {
    const a = i * Math.PI / 12;
    profile.push([-5 * Math.cos(a), (brick ? 2.8 : 1.94) + Math.sin(a) * (brick ? 2.3 : 3.43)]);
  }
  profile.push([5,0]);
  return profile;
}

const boreRoofs = new WeakMap();
function boreRoof(tunnel) {
  if (!boreRoofs.has(tunnel)) {
    const height = Math.max(...boreSection(tunnel).map(p => p[1]));
    boreRoofs.set(tunnel, Math.max(5.55, height + 0.18));
  }
  return boreRoofs.get(tunnel);
}

function boreNear(a, b, c, d, clearance) {
  const limit = clearance * clearance;
  return segDist2(a, c, d) <= limit || segDist2(b, c, d) <= limit ||
    segDist2(c, a, b) <= limit || segDist2(d, a, b) <= limit || !!intersection(a, b, c, d);
}

// Reserve the entire plan of a deep installation before grading any tracks.
// Use the same construction order on every cold query. The only penetration
// allowed is into the host segment through the two trackside doors.
export function railwayBranches(seed, { stations, tunnels }, index) {
  const occupied = new Grid(160), boxes = new Map();
  const prefixes = { bunker: 'B', power: 'P', lab: 'L', depot: 'D', drain: 'R', military: 'M' };
  const serial = new Map();
  function reserve(a, b, radius, f, i) {
    const box = pad(bounds([a, b]), radius);
    occupied.add(box, { box, a, b, radius, f, i });
  }
  // Include even the furthest possible entrance shaft and its access hall.
  for (const s of stations) reserve(s.centre, s.centre, 180);
  for (const f of tunnels)
    for (let i = 1; i < f.p.length; i++) reserve(f.p[i - 1], f.p[i], 6.2, f, i);
  for (const f of tunnels) {
    const id = f.id + '/branch', key = hash(id, seed);
    const firstSide = roll(key) < 0.5 ? 1 : -1;
    const spans = [];
    let length = 0;
    for (let i = 1; i < f.p.length; i++) {
      const d = dist(f.p[i - 1], f.p[i]);
      if (d >= 74) spans.push({ i, d, mid: length + d / 2 });
      length += d;
    }
    // Longer bores and the deeper tunnel standard leave more space for
    // secure installations. Keep their locations independent of tile order.
    const chance = 0.25 + 0.35 * Math.min(1, length / 4800) +
      (nominalCover(f.underworld.line) > 20000 ? 0.03 : 0);
    if (roll(key, 41) >= chance) continue;
    const target = length * (0.3 + 0.4 * roll(key, 1));
    spans.sort((a, b) => Math.abs(a.mid - target) - Math.abs(b.mid - target));
    search: for (const { i, d } of spans) {
      const a = f.p[i - 1], b = f.p[i], u = unit(sub(b, a));
      for (const side of [firstSide, -firstSide]) {
        // Relative to the first portal the occupied floor spans -17..69
        // along the tracks, 4..99 to the side. Allow an extra metre all round.
        const centre = add(lerp(a, b, 0.5), normal(u), side * 51.5);
        const ring = rectangle(centre, u, 88, 97), box = bounds(ring);
        const blocked = occupied.test(box, g => {
          if (!hits(g.box, box) || (g.f === f && g.i === i)) return false;
          if (g.ring) return ringsIntersect(g.ring, ring);
          return contains(g.a, ring) || contains(g.b, ring) ||
            ring.some((p, j) => boreNear(p, ring.at(j - 1), g.a, g.b, g.radius));
        });
        if (blocked) continue;
        const type = pick(Object.keys(prefixes), key, 2);
        const draw = roll(key, 4);
        const depth = draw < 0.30 ? 16 : draw < 0.65 ? 24 : draw < 0.88 ? 32 : 40;
        const n = (serial.get(type) || 0) + 1;
        serial.set(type, n);
        const code = prefixes[type] + '-' + String(n).padStart(2, '0');
        const portals = [0.5 - 26 / d, 0.5 + 26 / d].map(t => ({ p: lerp(a, b, t), t }));
        f.underworld.branch = { id, i, side, portals, type, depth, code };
        f.box = bounds([[f.box[0], f.box[1]], [f.box[2], f.box[3]], ...ring]);
        occupied.add(box, { ring, box });
        boxes.set(f, box);
        index.add(box, f);
        break search;
      }
    }
  }
  return boxes;
}

// Both the 10 × 4 m shaft and the tunnel to the hall run a metre off
// the first lane. A bore above the hall can still cut the switchback.
export function stationVolumes(station, entry = station.entry) {
  if (!entry) return [];
  const u = unit(sub(station.centre, entry)), v = normal(u);
  const start = add(add(entry, u, -2), v, 1), landing = add(start, u, 10);
  const end = add(add(station.centre, u, -12), v, 1);
  const floor = station.y + 6.3;
  return [
    { id: station.id, kind: 'shaft', a: start, b: landing, radius: 2, floor, roof: station.ground ?? Infinity },
    { id: station.id, kind: 'passage', a: landing, b: end, radius: 2, floor, roof: floor + 3.8 }
  ];
}

// Clip the graded span to the elevations that can strike the obstacle
// before testing the swept plan. A rising bore may be shallow at one end,
// yet still pass safely below the entire footprint at the opposite end.
export function boreConflict(f, i, volume) {
  const tunnel = f.underworld, y = tunnel.heights;
  const low = volume.floor - boreRoof(tunnel), high = volume.roof + 0.2;
  const lo = Math.min(y[i - 1], y[i]), hi = Math.max(y[i - 1], y[i]);
  if (hi < low || lo > high) return false;
  const [p, q] = y[i - 1] <= y[i] ? [f.p[i - 1], f.p[i]] : [f.p[i], f.p[i - 1]];
  const a = lo < low ? lerp(p, q, (low - lo) / (hi - lo)) : p;
  const b = hi > high ? lerp(p, q, (high - lo) / (hi - lo)) : q;
  const radius = 6.2 + (volume.radius || 0);
  if (!volume.ring) return boreNear(a, b, volume.a, volume.b, radius);
  const crosses = ring => ring.some((r, j) => boreNear(a, b, r, ring.at(j - 1), radius));
  if (crosses(volume.ring)) return true;
  if (!contains(a, volume.ring)) return false;
  return !volume.holes?.some(h => contains(a, h) && !crosses(h));
}

// Use the city's index even when the street crop ends at the station pin.
export function clearRailwayAccess({ index, solver }, station, entry) {
  const [shaft, passage] = stationVolumes(station, entry);
  const box = pad(bounds([shaft.a, passage.b]), 8.2);
  for (const f of index.query(box)) {
    if (f.station || !hits(f.box, box)) continue;
    for (let i = 1; i < f.p.length; i++) {
      if (!boreNear(shaft.a, passage.b, f.p[i - 1], f.p[i], 8.2)) continue;
      solver.tunnel(f);
      if (boreConflict(f, i, shaft) || boreConflict(f, i, passage)) return false;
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
    const cover = nominalCover(decks[0].line);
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
        const branch = f.underworld.branch;
        if (branch) {
          const i = branch.i;
          for (const portal of branch.portals)
            portal.y = heights[i - 1] + (heights[i] - heights[i - 1]) * portal.t;
        }
        f.structure = { path: f.p, heights };
      }
      return f;
    }
  };
}
