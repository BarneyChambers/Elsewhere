import {
  add, bounds, centerBox, cross, dist, dist2, dot, hits, inside, intersection, lerp, normal,
  pad, segDist2, sub, unit
} from './math.js';
import { staysDry } from './alignment.js';
import { sections, splitBridges } from './topology.js';

export function shireArc(a, c, z, b, steps = [0.12, 0.27, 0.45, 0.66, 0.84]) {
  const arc = [a];
  for (const t of steps) {
    const e = lerp(c, z, t);
    arc.push(lerp(lerp(lerp(a, c, t), e, t), lerp(e, lerp(z, b, t), t), t));
  }
  arc.push(b);
  return arc;
}

// Locate a point on either side by distance along the original route.
// Some survey legs run for hundreds of metres without another station.
export function shireAnchor(lane, step, run) {
  const { ps, i } = lane;
  let a = lane.p;
  for (let j = step < 0 ? i - 1 : i; ps[j]; j += step) {
    const b = ps[j], gap = dist(a, b);
    if (gap >= run) {
      // Avoid leaving a sliver where an arc almost reaches a station.
      const p = gap - run < 10 ? b : lerp(a, b, run / gap);
      const next = p === b ? j + step : j;
      if (ps[next]) return { p, next, u: unit(sub(p, ps[next])) };
      return;
    }
    run -= gap;
    a = b;
  }
}

// Measuring only from the endpoints misses a bend alongside the lane.
// A replacement junction must stay entirely clear of the flood channel.
export function dryShireTurn(w, arc, env, main, side) {
  const { wet, water, roads, survey } = env;
  const box = bounds(arc);
  if (arc.some(p => !inside(p, survey)) || water.some(f => f.surface === 'basin' && hits(f.box, box)))
    return false;
  for (let i = 1; i < arc.length; i++) {
    const a = arc[i - 1], b = arc[i];
    if (wet.test(pad(bounds([a, b]), 144), g => {
      const bank = (g.f.widths?.[g.i] ?? g.f.width ?? 8) * 0.5 + (i === 1 || i === arc.length - 1 ? 14 : 7);
      return intersection(a, b, g.a, g.b) ||
        Math.min(segDist2(a, g.a, g.b), segDist2(b, g.a, g.b),
          segDist2(g.a, a, b), segDist2(g.b, a, b)) < bank * bank;
    })) return false;
    for (const f of roads) {
      if (f.id === side.id || !hits(f.box, box)) continue;
      for (let j = 1; j < f.p.length; j++) {
        const q = intersection(a, b, f.p[j - 1], f.p[j]);
        if (q && (i > 1 || f.id !== main.id || q.t > 1e-6)) return false;
      }
    }
  }
  return staysDry(w, arc);
}

// Exit at right angles to the through road, turning gradually onto the
// old course. Sample close to the junction even where the two surveys
// run almost parallel. Opposite banks are searched independently.
const bankSteps = [0.035, 0.08, 0.15, 0.25, 0.38, 0.53, 0.68, 0.8, 0.91];
function shireBankTurn(w, main, side, step, env) {
  const setback = (main.width / 2 + 5) / main.aim + 26;
  for (const extra of [0, 12, 27, 46, 72, 108]) {
    const run = setback + extra;
    const a = shireAnchor(main, step, run);
    if (!a || main.structures?.some(f => f.p.some((p, i) =>
      i && segDist2(a.p, f.p[i - 1], p) < 18 ** 2))) continue;
    // A fork on the span itself or at another junction is never an option.
    if (env.roads.some(f => f.id !== main.id && f.id !== side.id &&
        f.p.some((p, i) => i && segDist2(a.p, f.p[i - 1], p) < 18 ** 2))) continue;
    const n = normal(a.u);
    for (const ahead of [29, 48, 71, 100, 138, 186, 230]) {
      const b = shireAnchor(side, step, run + ahead);
      if (!b || (step < 0 && dist2(side.ps[0], b.p) < 24 ** 2)) break;
      const delta = sub(b.p, a.p), l = dist(a.p, b.p), offset = dot(delta, n);
      if (Math.abs(offset) < 17 || l > 250 || dot(delta, b.u) > -0.45 * l) continue;
      const c = add(a.p, n, Math.sign(offset) * Math.min(Math.abs(offset) * 0.8, l * 0.43));
      const z = add(b.p, b.u, l * 0.38);
      const arc = shireArc(a.p, c, z, b.p, bankSteps);
      if (Math.abs(dot(a.u, unit(sub(arc[1], a.p)))) > 0.4 ||
          arc.some((p, i) => i && i + 1 < arc.length &&
            dot(unit(sub(p, arc[i - 1])), unit(sub(arc[i + 1], p))) < 0.88)) continue;
      if (dryShireTurn(w, arc, env, main, side)) return { reverse: side.inward, cut: b.next, arc };
    }
  }
}

// Two roads leaving the very same village need only one approach. This
// also handles sparse surveys with no road vertex near the landing.
export function forkOnBank(w, main, side, env) {
  return shireBankTurn(w, main, side, 1, env);
}

// A local lane and an existing two-way through road can cross each other
// directly above a river. Preserve the through road and both local ends.
// Only connect intersecting routes, never a pair of parallel carriageways,
// a railway or an unrelated flyover. Find both landings before editing.
export function joinThroughBridge(w, lane, through, env) {
  const search = centerBox(lane.p, 40);
  const stream = env.wet.query(search).filter(g => g.f.id === lane.stream && hits(g.box, search));
  for (const f of through) {
    const t = f.tags;
    if (!['primary', 'secondary', 'trunk'].includes(t.highway) || t.railway || t.bridge || t.tunnel ||
        t.oneway || t.motorroad || t.access || +t.layer || +t.lanes > 2 || f.works || f.structure ||
        !hits(f.box, search)) continue;
    for (let i = 1; i < f.p.length; i++) {
      const a = f.p[i - 1], b = f.p[i];
      if (segDist2(lane.p, a, b) > 40 ** 2) continue;
      for (const g of stream) {
        const q = intersection(a, b, g.a, g.b);
        if (!q || dist2(q.p, lane.p) >= 40 ** 2) continue;
        const flow = unit(sub(g.b, g.a)), sine = cross(unit(sub(b, a)), flow);
        const reverse = sine * cross(lane.direction, flow) < 0;
        const width = g.f.widths?.[g.i] ?? g.f.width;
        if (Math.abs(sine) < 0.54 || !(width > 0 && width <= 160)) continue;
        const reach = centerBox(q.p, width + 95);
        if (!lane.ps.some((p, j) => j && f.p.some((v, k) => {
          if (!k || !hits(reach, bounds([v, f.p[k - 1]]))) return false;
          const hit = intersection(lane.ps[j - 1], p, f.p[k - 1], v);
          return hit && inside(hit.p, reach);
        }))) continue;
        // The later vertical profile depends on these ground corridors.
        // Use fixed survey sections here, never recurse into that planner.
        const structures = splitBridges(sections(f), env.water, env.survey)
          .filter(s => s.tags.bridge || s.tags.tunnel || +s.tags.layer);
        const main = {
          id: f.id, ps: reverse ? f.p.slice().reverse() : f.p,
          i: reverse ? f.p.length - i : i, p: q.p, width, aim: Math.abs(sine), structures
        };
        const near = shireBankTurn(w, main, lane, -1, env);
        if (!near) continue;
        const far = shireBankTurn(w, main, lane, 1, env);
        if (!far) continue;
        const stub = lane.ps.slice(0, near.cut + 1).concat(near.arc.reverse());
        return { ...far, stub: lane.inward ? stub.reverse() : stub };
      }
    }
  }
}
