import { add, bounds, contains, dist, dot, hits, intersection, lerp, line, nearest, pad, segDist2, sub, unit } from './math.js';
import { roadGraph, pathfind } from './path.js';
import { corridorIndex, rightOfWay } from './blocks.js';
import { dryHarbourLane } from './harbour-blocks.js';
import { shireKey } from './shires.js';

function shireFrontage(f) {
  const t = f?.tags;
  return t && !f.reserved && !f.pass && !t.tunnel && !t.bridge && !t.layer && t.foot !== 'no' &&
    !['private', 'no', 'customers'].includes(t.access) &&
    ['secondary', 'tertiary', 'unclassified', 'residential', 'living_street'].includes(t.highway);
}

const shireJunctionIndex = (f, p) => f.p.findIndex((q, j) => j && segDist2(p, f.p[j - 1], q) < 1e-6);

function bankStubs(p, omitted, waters) {
  const sides = [];
  for (const old of omitted.values()) {
    const i = shireJunctionIndex(old, p);
    if (i < 1) continue;
    const crosses = f => f.p.some((b, k) => k && old.p.some((d, j) =>
      j && intersection(f.p[k - 1], b, old.p[j - 1], d)));
    if (!waters.some(f => f.tags.waterway && hits(f.box, old.box) && crosses(f))) continue;
    for (const side of [old.p.slice(0, i).reverse(), old.p.slice(i)]) {
      if (dist(p, side[0]) < 0.01) side.shift();
      if (side.length) sides.push([p, ...side]);
    }
  }
  return sides;
}

// A wide river can retire an entire surveyed street, leaving a cul-de-sac
// on the dry side with neither a road nor a walk out. The block edges
// retain the survey with empty tags. Recover only the stretch from the
// stranded junction to a public road, never the missing crossing.
function reconnectBankLanes(w, town, blocks, plan, streets, waters) {
  if (!plan.some(f => f.turningHead) || !waters.some(f => f.tags.waterway)) return;
  const omitted = new Map();
  for (const block of blocks) for (const f of block.roads) {
    if (f?.tier === 3 && !f.tags.highway && f.id.startsWith(town.id + '/b') && f.id.endsWith('/s'))
      omitted.set(f.id, f);
  }
  if (!omitted.size) return;
  let graph;
  for (const lane of plan) {
    // The vehicle entrance is always the first endpoint on a turning lane.
    if (!lane.turningHead || !shireFrontage(lane)) continue;
    const p = lane.p[0];
    for (const ps of bankStubs(p, omitted, waters)) {
      graph ??= roadGraph(streets, { mode: 'drive' });
      if (pathfind(graph, town.p, p, { maxSnap: 0.22 })) break;
      const q = ps.at(-1);
      const road = streets.find(f => f !== lane && shireFrontage(f) && shireJunctionIndex(f, q) > 0);
      if (!road || !pathfind(graph, town.p, q, { maxSnap: 0.22 })) continue;
      const exclusion = corridorIndex(waters.concat(streets.filter(f => f !== lane && f !== road)), pad(bounds(ps), 12));
      const clearance = { width: rightOfWay(lane), grade: 0.114, setback: 0.00065 };
      if (!ps.every((b, j) => !j || dryHarbourLane(w, ps[j - 1], b, exclusion, clearance))) continue;
      const link = line(lane.id + '/bank-link', ps, { ...lane.tags }, { tier: 3, layout: lane.layout });
      const trial = roadGraph([...streets, link], { mode: 'drive' });
      const route = pathfind(trial, town.p, p, { maxSnap: 0.22 });
      if (!route?.ways.includes(link.id)) continue;
      plan.push(link);
      streets.push(link);
      graph = trial;
      break;
    }
  }
}

// A through road can cut off a whole row of cottages on the back of
// the same village block. Reserve a public passage before dividing the
// gardens. It can never be used to make a new vehicular junction.
function crossingOptions(from, to, ring) {
  const options = [];
  // Keep entrances a few metres from the corner of each frontage.
  for (const a of from) for (const b of to) {
    for (const [e, f] of [[a, b], [b, a]]) for (const t of [0.5, 0.25, 0.75]) {
      const p = lerp(e.a, e.b, t), q = nearest(p, f.a, f.b);
      const k = unit(sub(q, p)), d = dist(p, q);
      if (d < 22 || d > 192 || Math.abs(dot(e.u, k)) > 0.69 || Math.abs(dot(f.u, k)) > 0.69) continue;
      if (Math.min(dist(q, f.a), dist(q, f.b)) < 6 || !contains(lerp(p, q, 0.5), ring)) continue;
      options.push({ p, q, k, d });
    }
  }
  return options.sort((a, b) => a.d - b.d);
}

export function shirePassages(w, town, blocks, plan, approaches, waters) {
  const streets = approaches.concat(plan);
  reconnectBankLanes(w, town, blocks, plan, streets, waters);
  const through = new Set(approaches.filter(f => f.from && f.to && f.from !== town.id && f.to !== town.id &&
    shireFrontage(f)).map(f => f.id));
  if (!through.size) return;
  let graph;
  for (const b of blocks) {
    if (b.kind !== 'residential' || !b.roads.some(f => through.has(f?.id))) continue;
    const from = [], to = [];
    for (let j = 0; j < b.ps.length; j++) {
      const road = b.roads[j];
      if (!shireFrontage(road)) continue;
      const a = b.ps[j], end = b.ps[(j + 1) % b.ps.length];
      if (dist(a, end) < 25) continue;
      const mid = lerp(a, end, 0.5);
      graph ??= roadGraph(streets, { mode: 'walk' });
      const walk = pathfind(graph, town.p, mid, { maxSnap: 0.22 });
      const direct = walk && walk.metres < Math.max(530, 3.8 * dist(town.p, mid));
      if (!direct && !through.has(road.id)) continue;
      (direct ? from : to).push({ a, b: end, u: unit(sub(end, a)), mid });
    }
    if (!to.length || !from.length) continue;
    let exclusion;
    for (const { p, q, k } of crossingOptions(from, to, b.ps)) {
      const check = pad(bounds(b.ps), 24);
      exclusion ??= corridorIndex(waters.concat(streets.filter(f => hits(f.box, check) &&
        (f.tags.railway || f.tags.highway && !shireFrontage(f)))), check);
      if (!dryHarbourLane(w, add(p, k, 2), add(q, k, -2), exclusion, {
        width: 1.88, grade: 0.114, setback: 0.00065, boundary: b.ps
      })) continue;
      const path = line(b.id + '/passage', [p, q], {
        highway: 'footway', foot: 'yes', vehicle: 'no', surface: 'compacted', width: '1.9', [shireKey]: 'english'
      }, { tier: 3 });
      const trial = roadGraph([...streets, path], { mode: 'walk' });
      const link = pathfind(trial, town.p, to[0].mid, { maxSnap: 0.22 });
      if (!link || link.metres > 530 || !link.ways.includes(path.id)) continue;
      plan.push(path);
      streets.push(path);
      graph = trial;
      break;
    }
  }
}
