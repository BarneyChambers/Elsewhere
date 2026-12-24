import { add, bounds, centerBox, cross, dist, dist2, dot, hits, intersection, lerp, normal, sub, unit } from './math.js';
import { staysDry } from './alignment.js';
import { rivers } from './drainage.js';
import { segments } from './topology.js';
import { shireWetCut } from './shires.js';

// For example, two radial connections out of Glenford cross the same
// stream only 16 metres apart. Use one two-way road out of the village.
// Fork on firm ground beyond the abutment, preserving both destinations.
// Only join approaches at their own village. Never join through traffic,
// parallel carriageways, railway bridges or two unrelated road networks.
const shireJunctions = new WeakMap();

// Regional facilities score candidate entrances by the original survey
// station. Inserting a few bends at the village end must never re-roll
// every gate kilometres along an unchanged road. Keep the original
// points by identity, without serialising this index with map features.
const approachSurveys = new WeakMap();

export function retainSurvey(path, original) {
  if (path !== original) approachSurveys.set(path, approachSurveys.get(original) ||
    new Map(original.map((p, i) => [p, i])));
  return path;
}

export function entranceStation(path, j) {
  const survey = approachSurveys.get(path);
  if (!survey) return j;
  const i = survey.get(path[j]);
  // Do not place a campus gate on a new bend or an abutment.
  return i > 0 && survey.get(path[j - 1]) === i - 1 ? i : null;
}

function firstShireCrossing(town, road, wet, radius) {
  const inward = road.to === town.id;
  const ps = inward ? road.p.slice().reverse() : road.p;
  if (dist2(ps[0], town.p) > 1 || road.tags.oneway || road.tags.bridge || road.tags.tunnel || road.pass) return;
  let d = 0;
  for (let i = 1; i < ps.length && d < radius; i++) {
    const a = ps[i - 1], b = ps[i], run = dist(a, b);
    const box = bounds([a, b]);
    let first;
    for (const g of wet.query(box)) {
      if (!hits(g.box, box)) continue;
      const hit = intersection(a, b, g.a, g.b);
      if (!hit || (first && first.t <= hit.t)) continue;
      first = { ...hit, g };
    }
    if (first) {
      const { g, p, t } = first;
      const width = g.f.widths?.[g.i] ?? g.f.width;
      const flow = unit(sub(g.b, g.a)), direction = unit(sub(b, a));
      const aim = Math.abs(cross(direction, flow));
      const distance = d + run * t;
      if (!(width > 0 && width <= 39) || distance > radius || distance < 58) return;
      return { id: road.id, stream: g.f.id, p, ps, inward, i, width, aim, flow, direction };
    }
    d += run;
  }
}

function shireArc(a, c, z, b) {
  const arc = [a];
  for (const t of [0.12, 0.27, 0.45, 0.66, 0.84]) {
    const e = lerp(c, z, t);
    arc.push(lerp(lerp(lerp(a, c, t), e, t), lerp(e, lerp(z, b, t), t), t));
  }
  arc.push(b);
  return arc;
}

// A skew road in an open valley can follow the bank for longer than it
// crosses water. Straighten just the deck and ease both approaches into
// it on land. Leave tight bends, other branches and compound spans alone.
function straightenShireLane(w, lane, roads, wet, water) {
  const { ps, i, width, p, direction, flow, aim } = lane;
  if (aim >= 0.55 || aim < 0.19 || width > 30) return;
  const span = Math.max(77, (width * 0.5 + 17) / aim + 42);
  let lo = i - 1, hi = i;
  while (lo > 0 && dist(ps[lo], p) < span) lo--;
  while (hi + 1 < ps.length && dist(ps[hi], p) < span) hi++;
  if (lo === 0 || hi === ps.length - 1 || dist(ps[lo], ps[hi]) > 533) return;
  const sense = dot(direction, flow) < 0 ? -1 : 1;
  const toward = dot(direction, normal(flow)) < 0 ? -1 : 1;
  const across = add([flow[0] * 0.48 * sense, flow[1] * 0.48 * sense], normal(flow), toward * Math.sqrt(1 - 0.48 ** 2));
  const half = (width * 0.5 + 18) / 0.877;
  const a = add(p, across, -half), b = add(p, across, half);
  const start = unit(sub(ps[lo], ps[lo - 1])), end = unit(sub(ps[hi + 1], ps[hi]));
  const l = dist(ps[lo], a), r = dist(ps[hi], b);
  if (Math.min(l, r) < 42 || dot(start, direction) < 0.79 || dot(end, direction) < 0.79) return;
  const enter = shireArc(ps[lo], add(ps[lo], start, l * 0.32), add(a, across, -l * 0.193), a);
  const exit = shireArc(b, add(b, across, r * 0.193), add(ps[hi], end, -r * 0.32), ps[hi]);
  if (shireWetCut(enter, wet) || shireWetCut(exit, wet)) return;
  const shape = enter.concat(exit), box = bounds(shape);
  if (water.some(f => f.surface === 'basin' && hits(f.box, box)) || !staysDry(w, shape)) return;
  if (wet.query(bounds([a, b])).some(g => g.f.id !== lane.stream && intersection(a, b, g.a, g.b))) return;
  if (roads.some(f => f.id !== lane.id && hits(f.box, box) && f.p.some((q, j) => j &&
      shape.some((u, k) => k && intersection(f.p[j - 1], q, shape[k - 1], u))))) return;
  return { reverse: lane.inward, cut: hi + 1, arc: ps.slice(0, lo).concat(shape) };
}

function forkVillageLane(w, main, side, wet, water) {
  const setback = (main.width / 2 + 5) / main.aim + 25;
  // Use a real route vertex, also present in the low-detail graph. There
  // is no coincident section of road or duplicate deck on the far bank.
  for (let i = main.i; i < main.ps.length - 1; i++) {
    const a = main.ps[i], d = dist(a, main.p);
    if (d < setback) continue;
    if (d > setback + 103) break;
    const along = unit(sub(main.ps[i + 1], main.ps[i - 1])), across = normal(along);
    for (let j = side.i; j < side.ps.length - 1; j++) {
      const b = side.ps[j], offset = sub(b, a);
      const forward = dot(offset, along), lateral = dot(offset, across);
      if (forward < 36) continue;
      if (forward > 141) break;
      if (Math.abs(lateral) < 17 || Math.abs(lateral) > 103) continue;
      // Tangent to the old approach at the far end, square at the
      // junction. A bowed lane allows a dry turn even on a close fork.
      const u = unit(sub(side.ps[j + 1], b));
      if (dot(u, along) < 0.38) continue;
      const c = add(a, across, lateral * 0.84), z = add(b, u, -forward * 0.48);
      const arc = shireArc(a, c, z, b);
      if (arc.some((p, k) => k && k + 1 < arc.length &&
          dot(unit(sub(p, arc[k - 1])), unit(sub(arc[k + 1], p))) < 0.64)) continue;
      if (main.ps.some((p, k) => k && arc.some((q, r) => r &&
          (r > 1 || (k !== i && k !== i + 1)) && intersection(p, main.ps[k - 1], q, arc[r - 1])))) continue;
      const box = bounds(arc);
      if (water.some(f => f.surface === 'basin' && hits(f.box, box)) ||
          shireWetCut(arc, wet) || !staysDry(w, arc)) continue;
      return { reverse: side.inward, cut: j + 1, arc };
    }
  }
}

function sharedShireBridges(w, town, arms) {
  const result = new Map();
  const radius = town.r * 1.4 + 123, box = centerBox(town.p, radius + 348);
  const water = rivers(w, box, 14);
  const streams = water.filter(f => f.tags.waterway);
  if (!streams.length) return result;
  const wet = segments(streams, 136, box).grid;
  const roads = arms();
  const lanes = roads.map(road => firstShireCrossing(town, road, wet, radius)).filter(Boolean);
  lanes.sort((a, b) => b.aim - a.aim || (a.id < b.id ? -1 : 1));
  const used = new Set();
  for (const lane of lanes) {
    if (used.has(lane.id) || lane.aim < 0.55) continue;
    for (const other of lanes) {
      if (lane === other || used.has(other.id) || lane.stream !== other.stream ||
          dist2(lane.p, other.p) > 37 ** 2 ||
          dot(unit(sub(lane.p, town.p)), unit(sub(other.p, town.p))) < 0.94) continue;
      const branch = forkVillageLane(w, lane, other, wet, water);
      if (!branch) continue;
      result.set(other.id, branch);
      used.add(lane.id);
      used.add(other.id);
      break;
    }
  }
  for (const lane of lanes) if (!used.has(lane.id)) {
    const approach = straightenShireLane(w, lane, roads, wet, water);
    if (approach) result.set(lane.id, approach);
  }
  return result;
}

// Survey both ends independently, even on a crop kilometres from the
// fork. No request can shorten the cached original road. The replacement
// uses only its first few stations and keeps its far endpoint unchanged.
export function villageApproach(w, town, road, arms) {
  let plan = shireJunctions.get(town);
  if (!plan) {
    plan = sharedShireBridges(w, town, arms);
    shireJunctions.set(town, plan);
  }
  const edit = plan.get(road.id);
  if (!edit) return road;
  const { reverse, cut, arc } = edit;
  const p = reverse ? road.p.slice(0, -cut).concat(arc.slice().reverse()) : arc.concat(road.p.slice(cut));
  return { ...road, p: retainSurvey(p, road.p), box: bounds(p) };
}
