import { add, bounds, centerBox, cross, dist, dist2, dot, hits, inside, intersection, normal, sub, unit } from './math.js';
import { staysDry } from './alignment.js';
import { rivers } from './drainage.js';
import { dryShireTurn, forkOnBank, joinThroughBridge, shireAnchor, shireArc } from './shire-junctions.js';
import { segments } from './topology.js';
import { reserveShireSpan, shireRiverReach } from './shires.js';

// For example, two radial connections out of Glenford cross the same
// stream only 16 metres apart. Use one two-way road out of the village.
// Fork on firm ground beyond the abutment, preserving both destinations.
// When a regional road already carries that crossing, only redirect the
// village lane. Preserve its original ends on either side of the river.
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
      if (!(width > 0 && width <= 160) || distance > radius || distance < 58) return;
      return { id: road.id, stream: g.f.id, p, ps, inward, i, width, aim, flow, direction };
    }
    d += run;
  }
}

const rampSteps = Array.from({ length: 13 }, (_, i) => (i + 1) / 14);

// A skew road in an open valley can follow the bank for longer than it
// crosses water. Fit a straight deck and ease both approaches on land.
// A single meander grazed twice can instead be passed on the dry side.
function straightenShireLane(w, lane, env) {
  const { roads, water, wet, survey } = env;
  const { ps, width, p, direction, flow, aim } = lane;
  if (aim >= 0.55 || width > 39) return;
  const dry = arc => dryShireTurn(w, arc, env, lane, lane);
  const sense = dot(direction, flow) < 0 ? -1 : 1;
  const toward = dot(direction, normal(flow)) < 0 ? -1 : 1;
  const sine = Math.sqrt(1 - 0.48 ** 2);
  const across = add([flow[0] * 0.48 * sense, flow[1] * 0.48 * sense], normal(flow), toward * sine);
  const half = (width * 0.5 + 18) / sine;
  const a = add(p, across, -half), b = add(p, across, half);
  // Stay inside the river survey including the bank checks' 144 m
  // margin. Only a double crossing can need the longer return to land.
  for (const [before, after] of [[110, 110], [156, 156], [200, 200], [156, 360]]) {
    const start = shireAnchor(lane, -1, before), end = shireAnchor(lane, 1, after);
    if (!end || !inside(end.p, survey)) break;
    if (!start || dist2(ps[0], start.p) < 36 ** 2 ||
        dot(start.u, direction) < 0.79 || dot(end.u, direction) > -0.79) continue;
    const original = [];
    reserveShireSpan([start.p, ...ps.slice(start.next + 1, end.next), end.p], wet, original);
    if (!original.length || original.length > 2 ||
        original.some(s => s.id !== lane.stream || dist2(p, s.p) > 110 ** 2)) break;
    const meander = original.length === 2;
    let shape;
    if (meander) {
      if (dist2(original[0].p, original[1].p) < 1) break;
      const along = dist(start.p, end.p) * 0.3, bow = -toward * (width * 0.5 + 25);
      const c = add(add(start.p, start.u, along), normal(flow), bow);
      const z = add(add(end.p, end.u, along), normal(flow), bow);
      shape = shireArc(start.p, c, z, end.p, rampSteps);
      if (!dry(shape)) continue;
    } else {
      if (after > 200) break;
      // The bridge itself has exactly one stream and no junction.
      const deck = [a, b], box = bounds(deck), spans = [];
      reserveShireSpan(deck, wet, spans);
      if (spans.length !== 1 || spans[0].id !== lane.stream || !staysDry(w, deck) ||
          water.some(f => f.surface === 'basin' && hits(f.box, box)) ||
          roads.some(f => f.id !== lane.id && hits(f.box, box) &&
            f.p.some((q, j) => j && intersection(f.p[j - 1], q, a, b)))) break;
      const l = dist(start.p, a), r = dist(end.p, b);
      const enter = shireArc(start.p, add(start.p, start.u, l * 0.32), add(a, across, -l * 0.3), a, rampSteps);
      const exit = shireArc(b, add(b, across, r * 0.3), add(end.p, end.u, r * 0.32), end.p, rampSteps);
      if (!dry(enter) || !dry(exit)) continue;
      shape = enter.concat(exit);
    }
    if (shape.some((q, k) => k && (dot(sub(q, shape[k - 1]), direction) <= 0 ||
        (k + 1 < shape.length && dot(unit(sub(q, shape[k - 1])), unit(sub(shape[k + 1], q))) < 0.9)))) continue;
    return { reverse: lane.inward, cut: end.next, arc: ps.slice(0, start.next + 1).concat(shape) };
  }
}

function forkVillageLane(w, main, side, env) {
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
      if (!dryShireTurn(w, arc, env, main, side)) continue;
      return { reverse: side.inward, cut: j + 1, arc };
    }
  }
}

function sharedShireBridges(w, town, arms, regional) {
  const result = new Map();
  // A lane just beyond the outer gardens can still meet its neighbour
  // at the stream. Leave room for a bend and the whole wet grid lookup.
  const radius = shireRiverReach(town), box = centerBox(town.p, radius + 204 + 144);
  const water = rivers(w, box, 14);
  const streams = water.filter(f => f.tags.waterway);
  if (!streams.length) return result;
  const wet = segments(streams, 136, box).grid;
  const roads = arms();
  const lanes = roads.map(road => firstShireCrossing(town, road, wet, radius)).filter(Boolean);
  lanes.sort((a, b) => b.aim - a.aim || (a.id < b.id ? -1 : 1));
  if (!lanes.length) return result;
  const through = regional(box);
  const env = { wet, water, roads: roads.concat(through), survey: centerBox(town.p, radius + 204) };
  const used = new Set();
  for (const lane of lanes) {
    if (used.has(lane.id) || lane.aim < 0.55) continue;
    for (const other of lanes) {
      if (lane === other || used.has(other.id) || lane.stream !== other.stream ||
          dist2(lane.p, other.p) >= 40 ** 2 ||
          dot(unit(sub(lane.p, town.p)), unit(sub(other.p, town.p))) < 0.94) continue;
      const branch = forkVillageLane(w, lane, other, env) || forkOnBank(w, lane, other, env);
      if (!branch) continue;
      result.set(other.id, branch);
      used.add(lane.id);
      used.add(other.id);
      break;
    }
  }
  for (const lane of lanes) if (!used.has(lane.id)) {
    const approach = joinThroughBridge(w, lane, through, env) ||
      straightenShireLane(w, lane, env);
    if (approach) result.set(lane.id, approach);
  }
  return result;
}

// Survey both ends independently, even on a crop kilometres from the
// fork. No request can shorten the cached original road. The replacement
// uses only its first few stations and keeps its far endpoint unchanged.
export function villageApproach(w, town, road, arms, regional, addStub) {
  let plan = shireJunctions.get(town);
  if (!plan) {
    plan = sharedShireBridges(w, town, arms, regional);
    shireJunctions.set(town, plan);
  }
  const edit = plan.get(road.id);
  if (!edit) return road;
  const { reverse, cut, arc, stub } = edit;
  if (stub) {
    const id = road.id + '/approach/' + town.id;
    addStub({ ...road, id, p: retainSurvey(stub, road.p), box: bounds(stub) });
  }
  const p = reverse ? road.p.slice(0, -cut).concat(arc.slice().reverse()) : arc.concat(road.p.slice(cut));
  return { ...road, p: retainSurvey(p, road.p), box: bounds(p) };
}
