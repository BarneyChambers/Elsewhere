import { namingStyle, languages, labelled } from './languages.js';
import {
  add,
  normal,
  unit,
  dot,
  sub,
  nearest,
  segDist2,
  dir,
  lerp,
  random,
  noise,
  roll,
  hash,
  dist,
  length,
  along,
  intersection,
  hits,
  area,
  contains,
  pad,
  bounds,
  rectangle,
  ringsIntersect,
  polygon,
  Grid,
  line,
  point,
  smooth,
  simplify
} from './math.js';
import { coastRay, shoreMarginAt, coastalWater } from './geography.js';
import { coastAlignment } from './alignment.js';
import { avenueNumbering } from './addresses.js';
import { segments } from './topology.js';
import { roadGraph } from './path.js';
import { rightOfWay, corridorIndex, clearOfCorridors, develop } from './blocks.js';
import { passHeight } from './relief.js';
import { placeName, streetName, distinctName } from './names.js';
import { ringExterior, booleanRings, insetRing } from './geometry.js';
import { sheets, land, contour, contourAreas } from './terrain.js';

// Use only the coastline to shape the settlement. An isolated pond touching
// its rim should reserve its own site, without changing blocks kilometres
// away. The street and building checks still use the fine pond contours.
export function trimShore(w, ps, center) {
  const water = sheets(w, pad(bounds(ps), 65), 14, 'sea').filter(f => f.surface === 'sea' || f.coastalLake);
  if (!water.length) return ps;
  const dry = booleanRings([ps], water.map(ringExterior), 'subtract');
  const choices = dry.filter(f => f[0].length >= 3).sort((a, b) => Math.abs(area(b[0])) - Math.abs(area(a[0])));
  const chosen = choices.find(f => contains(center, f[0])) || choices[0];
  if (!chosen) return [];
  let ring = chosen[0];
  if (area(ring) < 0) ring = ring.reverse();
  return simplify(ring, 2.45);
}
// Clip curved lines to a sampled shore. A small setback keeps ordinary streets
// off the high-water line. Piers and breakwaters bypass this function.
export function dryParts(w, ps, threshold = 0.0015, step = 72, preserve = false) {
  const sample = Math.abs(threshold) <= 0.085 ? shoreMarginAt : (world, p) => land(world, ...p);
  return drySections(ps, p => sample(w, p) <= threshold, step, preserve);
}
// The predicate can also describe a buffered river channel. Preserve all
// original junctions in a retained section and refine only its new ends.
export function drySections(ps, submerged, step, preserve = true) {
  const out = [];
  let current = [];
  const complete = () => {
    if (current.length >= 2) out.push(preserve ? current : simplify(current, 1.15));
    current = [];
  };
  let last = ps[0],
    wet = submerged(last);
  if (!wet) current.push(last);
  for (let i = 1; i < ps.length; i++) {
    const a = ps[i - 1],
      q = ps[i],
      n = Math.ceil(dist(a, q) / step);
    for (let k = 1; k <= n; k++) {
      const p = k === n ? q : lerp(a, q, k / n);
      const adjacent = submerged(p);
      if (adjacent !== wet) {
        let l = last,
          r = p;
        for (let j = 0; j < 12; j++) {
          const mid = lerp(l, r, 0.5);
          if (submerged(mid) === wet) l = mid;
          else r = mid;
        }
        current.push(wet ? r : l);
        if (adjacent) complete();
      }
      if (!adjacent && (k === n || (!preserve && k === 1))) current.push(p);
      wet = adjacent;
      last = p;
    }
  }
  complete();
  return out;
}
// On a developed frontage the setback can cut a dry street into two
// disconnected pieces. Keep the original bend only when both verges and
// the whole centreline fit on land, even at the narrowest part.
function dryFrontage(w, ps, halfWidth = 5) {
  for (let i = 1; i < ps.length; i++) {
    const a = ps[i - 1],
      b = ps[i],
      n = Math.max(1, Math.ceil(dist(a, b) / 4)),
      v = normal(unit(sub(b, a)));
    for (let j = 0; j <= n; j++) {
      const q = lerp(a, b, j / n);
      if (
        shoreMarginAt(w, q) < 0.00033 ||
        shoreMarginAt(w, add(q, v, halfWidth)) <= 0 ||
        shoreMarginAt(w, add(q, v, -halfWidth)) <= 0
      )
        return false;
    }
  }
  return true;
}
// A harbour approach starts at the town centre. A short dry setback can
// remove that junction as well as a section in the middle of the road.
// Resolve it before subdivision so the full roadway reserves its own lots.
function dryHarbourAccess(w, f, parts) {
  if (!parts.length || f.p.length !== 2) return false;
  if (!f.id.endsWith('/waterfront/access') && !f.id.includes('/harbour/')) return false;
  const [a, b] = f.p;
  if (parts.length === 1 && parts[0][0] === a && parts[0].at(-1) === b) return false;
  if (
    dist(a, parts[0][0]) > 42 ||
    dist(parts.at(-1).at(-1), b) > 42 ||
    parts.some((ps, i) => i && dist(parts[i - 1].at(-1), ps[0]) > 42)
  )
    return false;
  const width = rightOfWay(f);
  if (!dryFrontage(w, f.p, width)) return false;
  const strip = rectangle(lerp(a, b, 0.5), unit(sub(b, a)), dist(a, b), 2 * width);
  const water = sheets(w, bounds(strip), 14, 'sea');
  return !water.length || !booleanRings([strip], water.map(ringExterior), 'intersect').length;
}
const laneSetback = 0.00065;
export function dryCorridors(w, fs, step = 86, preserve = false, threshold = laneSetback, frontage = false) {
  const out = [];
  for (const f of fs) {
    if (f.kind !== 'line' || f.tags.man_made || f.tags.route) {
      out.push(f);
      continue;
    }
    const parts = dryParts(w, f.p, threshold, step, preserve);
    if ((frontage && parts.length > 1 && dryFrontage(w, f.p)) || dryHarbourAccess(w, f, parts)) {
      out.push(f);
      continue;
    }
    parts.forEach((p, i) => out.push({ ...f, p, box: bounds(p), id: f.id + (i ? '_shore' + i : '') }));
  }
  return out;
}
function coastClear(w, ps) {
  if (land(w, ...ps[0]) < 0.00105) return false;
  for (let i = 1; i < ps.length; i++) {
    const a = ps[i - 1],
      b = ps[i],
      n = Math.ceil(dist(a, b) / 32);
    for (let j = 1; j <= n; j++) if (land(w, ...lerp(a, b, j / n)) < 0.00105) return false;
  }
  return true;
}
function beyondShore(ps, d) {
  let s = 0;
  for (let i = 1; i < ps.length; i++) {
    s += dist(ps[i - 1], ps[i]);
    if (s > d + 0.01) return [along(ps, d), ...ps.slice(i)];
  }
}
// Set back both ends before fitting a continuous route round the bay.
// Round the transitions to the surviving avenue, then verify the bends
// against the analytical shoreline before the street network cuts faces.
function bayDetour(w, a, b, seed, crossingCost) {
  const before = a.slice().reverse(),
    gap = dist(before[0], b[0]);
  const l = length(a),
    r = length(b);
  for (const scale of [1, 1.65, 2.5]) {
    const reach = (720 + gap * 0.16) * scale;
    const left = Math.min(l * 0.36, reach),
      right = Math.min(r * 0.36, reach);
    const route = coastAlignment(w, along(before, left), along(b, right), seed, crossingCost);
    if (!route) continue;
    const prefix = beyondShore(before, left + 170),
      suffix = beyondShore(b, right + 170);
    if (!prefix || !suffix) continue;
    const curve = simplify(smooth([prefix[0], ...route, suffix[0]], 2), 3);
    if (!coastClear(w, curve)) continue;
    return [...prefix.slice(1).reverse(), ...curve, ...suffix.slice(1)];
  }
}
// On a long outer approach, look for a public road serving the next village
// or headland before cutting kilometres back to the last intersection.
function coastConnection(w, ps, roads, junction, excess) {
  if (excess < 1200) return;
  const tip = ps.at(-1),
    radius = Math.min(6300, excess * 0.9),
    back = ps.slice().reverse();
  const candidates = [];
  for (const g of roads.query(pad(bounds([tip]), radius))) {
    const p = nearest(tip, g.a, g.b),
      d = dist(p, tip);
    if (d > radius || dist(p, junction) < 520 || land(w, ...p) < 0.00105) continue;
    candidates.push({ p, d, g });
  }
  for (const { p, d, g } of candidates.sort((a, b) => a.d - b.d).slice(0, 16)) {
    const lead = Math.min(excess * 0.81, Math.max(650, d * 1.24));
    const prefix = beyondShore(back, lead);
    if (!prefix) continue;
    const heading = unit(sub(tip, prefix[0])),
      approach = unit(sub(p, prefix[0]));
    const turn = along(back, lead - Math.min(lead * 0.42, dist(prefix[0], p) * 0.38));
    if (dot(heading, approach) < 0.12 || Math.abs(dot(unit(sub(p, turn)), unit(sub(g.b, g.a)))) > 0.9) continue;
    const path = smooth([prefix[0], turn, p], 3);
    if (!coastClear(w, path)) continue;
    return [...prefix.slice(1).reverse(), ...path];
  }
}
// A road with no opposite bank ends at its last public junction. Docks and
// promenades participate on the same terms as collectors and through roads.
function coastTerminus(w, ps, roads) {
  let excess = 0;
  for (let i = ps.length - 1; i > 0; i--) {
    const a = ps[i - 1],
      b = ps[i],
      box = bounds([a, b]);
    let last;
    for (const edge of roads.query(box)) {
      if (!hits(box, edge.box)) continue;
      const hit = intersection(a, b, edge.a, edge.b);
      if (!hit || (last && hit.t <= last.t) || land(w, ...hit.p) <= 0.001) continue;
      last = hit;
    }
    if (last) {
      const continuation = coastConnection(w, ps, roads, last.p, excess + dist(b, last.p));
      if (continuation) return continuation;
      const kept = ps.slice(0, i);
      if (dist(kept.at(-1), last.p) > 0.01) kept.push(last.p);
      if (kept.length >= 2) return kept;
    }
    excess += dist(a, b);
  }
}
export function coastalArteries(w, t, network) {
  // Crossing a surface railway is expensive. Where a crossing cannot be
  // avoided, favour a short, near-perpendicular intersection and discourage
  // paths which repeatedly weave across the same line.
  let rail;
  function crossingCost(a, b) {
    rail ??= segments(
      network.filter(f => f.tags.railway === 'rail'),
      500
    ).grid;
    let cost = 0;
    for (const g of rail.query(pad(bounds([a, b]), 115))) {
      if (intersection(a, b, g.a, g.b)) cost += 2200 + 3300 * dot(unit(sub(b, a)), unit(sub(g.b, g.a))) ** 4;
      else if (segDist2(b, g.a, g.b) < 115 ** 2) cost += 220;
    }
    return cost;
  }
  const groups = new Map();
  for (const f of network)
    if (f.id.includes('/artery')) {
      const stem = f.id.split('_shore')[0];
      if (!groups.has(stem)) groups.set(stem, []);
      groups.get(stem).push(f);
    }
  const replaced = new Map(),
    pending = [];
  const fixed = network.filter(f => f.tags.highway && f.tags.access !== 'private' && !f.id.includes('/artery'));
  for (const [stem, roads] of groups) {
    // Ignore tiny detached slivers when selecting anchors for the search.
    const parts = roads.filter(
      f => length(f.p) > 1100 || land(w, ...f.p[0]) > 0.001 || land(w, ...f.p.at(-1)) > 0.001
    );
    const runs = [];
    for (const f of parts) {
      const prior = runs.at(-1);
      const path = prior && bayDetour(w, prior.p, f.p, hash(f.id, t.s), crossingCost);
      if (path) prior.p = path;
      else runs.push({ ...f });
    }
    for (const [i, f] of runs.entries()) {
      f.id = stem + (i ? '_shore' + i : '');
      f.box = bounds(f.p);
      if (land(w, ...f.p[0]) < 0.00105 || land(w, ...f.p.at(-1)) < 0.00105) pending.push(f);
      else fixed.push(f);
    }
    for (const f of roads) replaced.set(f, f === roads[0] ? runs : []);
  }
  if (pending.length) {
    const grid = segments(fixed, 460).grid;
    for (const f of pending) {
      if (land(w, ...f.p.at(-1)) < 0.00105) f.p = coastTerminus(w, f.p, grid);
      if (f.p && land(w, ...f.p[0]) < 0.00105) f.p = coastTerminus(w, f.p.slice().reverse(), grid)?.reverse();
      if (!f.p) continue;
      f.box = bounds(f.p);
      for (const edge of segments([f], 460).all) grid.add(edge.box, edge);
    }
  }
  return network.flatMap(f => {
    const runs = replaced.get(f);
    if (!runs) return [f];
    if (runs.length === 1 && runs[0].p && runs[0].p !== f.p) runs[0].numbering = avenueNumbering(runs[0].p, t.p);
    return runs.filter(q => q.p);
  });
}
// Only compare the straight public port access with the town's own avenues.
// Do this after trimming the last junctions, since a residential tail may
// cover the last few metres of an approach. Keep each shared strip on the
// avenue and show that same strip at z11 before other local streets load.
function shareApproach(plan, waterfront) {
  const shore = [],
    preview = [];
  for (const road of waterfront) {
    if (!road.id.includes('/waterfront/access') || road.p.length !== 2) {
      shore.push(road);
      continue;
    }
    const [a, b] = road.p,
      axis = unit(sub(b, a)),
      side = normal(axis),
      span = dist(a, b);
    const covered = [];
    for (const f of plan) {
      if (!f.id.includes('/spine/') || !f.tags.highway || f.bank) continue;
      if (!f.p.every(p => Math.abs(dot(sub(p, a), side)) < 0.001)) continue;
      const start = dot(sub(f.p[0], a), axis),
        end = dot(sub(f.p.at(-1), a), axis);
      const lo = Math.max(0, Math.min(start, end)),
        hi = Math.min(span, Math.max(start, end));
      if (hi - lo < 0.001) continue;
      covered.push([lo, hi]);
      const segment = [add(a, axis, lo), add(a, axis, hi)];
      if (start > end) segment.reverse();
      preview.push({ ...f, p: segment, box: bounds(segment) });
      // Preserve existing junctions even for a collinear pier walk.
      for (const q of [a, b]) {
        const i = f.p.findIndex(
          (p, k) =>
            k > 0 &&
            dist(p, q) > 0.001 &&
            dist(f.p[k - 1], q) > 0.001 &&
            dist(nearest(q, f.p[k - 1], p), q) < 0.001
        );
        if (i > 0) f.p.splice(i, 0, q);
      }
    }
    if (!covered.length) {
      shore.push(road);
      continue;
    }
    let cursor = 0,
      part = 0;
    function gap(until) {
      if (until - cursor < 0.001) return;
      const p = [add(a, axis, cursor), add(a, axis, until)];
      shore.push({ ...road, id: road.id + (part ? '/part' + part : ''), p, box: bounds(p) });
      part++;
    }
    for (const [lo, hi] of covered.sort((x, y) => x[0] - y[0])) {
      gap(lo);
      cursor = Math.max(cursor, hi);
    }
    gap(span);
  }
  return { plan, shore, preview };
}
export function coastalStreets(w, streets, approaches, shore) {
  const dry = dryCorridors(w, streets, 38, true);
  // A cove can split a promenade into several dry streets. Only the
  // established approaches and inner roads can seed the connected network.
  const promenades = new Set(shore.filter(f => f.id.includes('/promenade')).map(f => f.id));
  if (!promenades.size && !dry.some(f => f.id.includes('_shore'))) return shareApproach(dry, shore);
  const graph = roadGraph([...dry, ...approaches], { mode: 'walk' });
  const linked = new Set(approaches.map(f => f.id).filter(id => !promenades.has(id)));
  const stack = graph.edges.filter(e => linked.has(e.way)).map(e => e.a);
  if (!stack.length) return shareApproach(dry, shore);
  const seen = new Set();
  while (stack.length) {
    const i = stack.pop();
    if (seen.has(i)) continue;
    seen.add(i);
    for (const [j, , way] of graph.nodes[i].next) {
      linked.add(way);
      if (!seen.has(j)) stack.push(j);
    }
  }
  const plan = dry.filter(f => linked.has(f.id) || f.tags.access === 'private');
  const retained = shore.filter(f => !promenades.has(f.id) || linked.has(f.id));
  if (retained.length !== shore.length) {
    // A pier walk may have landed on a discarded fragment. Join the
    // remaining network before the plot pass reserves the walkway.
    const lost = shore.filter(f => promenades.has(f.id) && !linked.has(f.id));
    const paths = [...plan, ...approaches.filter(f => linked.has(f.id))];
    for (const [i, f] of retained.entries()) {
      if (!f.id.includes('/landing')) continue;
      if (!lost.some(g => g.p.some((p, k) => k && dist(nearest(f.p[0], g.p[k - 1], p), f.p[0]) < 0.01))) continue;
      const root = f.p.at(-1),
        target = landingTarget(w, root, paths);
      if (target) retained[i] = line(f.id, [target, root], f.tags);
    }
  }
  return shareApproach(plan, retained);
}
// The original subdivision retains references to roads that may since
// have vanished into a cove. Judge frontage against the final physical
// segments, including a street retained under a new shoreline suffix.
export function leaveCovesOpen(blocks, roads, limit, extra) {
  const streets = roads.filter(f => {
    const t = f.tags;
    return (
      !t.bridge &&
      !t.tunnel &&
      t.vehicle !== 'no' &&
      t.motor_vehicle !== 'no' &&
      !['no', 'private', 'customers'].includes(t.access) &&
      [
        'residential',
        'living_street',
        'service',
        'unclassified',
        'tertiary',
        'secondary',
        'primary',
        'trunk'
      ].includes(t.highway)
    );
  });
  const retained = new Set(streets);
  let grid;
  for (const b of blocks) {
    if (b.kind !== 'residential' || b.roadOffset || b.roads.some(f => retained.has(f))) continue;
    grid ??= segments(streets, 155, limit).grid;
    const edge = pad(b.box, 5);
    const near = grid.test(edge, g => {
      if (!hits(edge, g.box)) return false;
      return b.ps.some((p, i) => {
        const q = b.ps.at(i - 1);
        return (
          intersection(p, q, g.a, g.b) ||
          segDist2(p, g.a, g.b) < 25 ||
          segDist2(g.a, p, q) < 25 ||
          segDist2(g.b, p, q) < 25
        );
      });
    });
    if (!near) {
      b.kind = 'open';
      const label = extra.findIndex(f => f.id === b.id + '/district');
      if (label !== -1) extra.splice(label, 1);
    }
  }
}
// A shoreline setback can remove the last few metres of two streets
// leading to the same corner. Look only at ends created by that cut.
// Keep the motor detour and use the original public land for a short walk.
export function shoreWalks(w, original, plan, approaches, blocks, waters, extra) {
  const before = new Map(original.map(f => [f.id, f])),
    tips = new Grid(16),
    pairs = [];
  for (const road of plan) {
    const t = road.tags;
    if (
      !['residential', 'living_street'].includes(t.highway) ||
      t.tunnel ||
      t.bridge ||
      t.foot === 'no' ||
      (t.access && !['yes', 'public', 'permissive'].includes(t.access))
    )
      continue;
    const source = before.get(road.id.replace(/_shore\d+$/, ''));
    if (!source) continue;
    for (const [end, p] of [
      [0, road.p[0]],
      [1, road.p.at(-1)]
    ]) {
      if (p === source.p[0] || p === source.p.at(-1) || Math.abs(shoreMarginAt(w, p) - laneSetback) > 0.00002)
        continue;
      const tip = { p, road, source, id: road.id + '/' + end, inward: end ? road.p.at(-2) : road.p[1] };
      for (const other of tips.query(pad(bounds([p]), 16))) {
        const d = dist(p, other.p);
        if (other.source !== source && d > 2 && d <= 16) pairs.push({ a: other, b: tip, d });
      }
      tips.add(bounds([p]), tip);
    }
  }
  if (!pairs.length) return;
  const used = new Set(),
    roads = [...plan, ...approaches, ...waters, ...extra];
  for (const { a, b, d } of pairs.sort((x, y) => x.d - y.d)) {
    if (used.has(a) || used.has(b)) continue;
    const p = a.p,
      q = b.p;
    // Never double back across the two carriageways. They often already
    // meet at the base of a small triangle left by the clipping pass.
    if (dot(sub(p, a.inward), sub(q, p)) <= 0 || dot(sub(q, b.inward), sub(p, q)) <= 0) continue;
    if (!dryFrontage(w, [p, q], 1.1)) continue;
    const strip = rectangle(lerp(p, q, 0.5), unit(sub(q, p)), d, 2.2),
      box = bounds(strip);
    // Enclose the whole strip in the two original public reservations,
    // with half a sampling step to spare between tested cross sections.
    const count = Math.ceil(d * 2);
    let valid = true,
      last;
    for (let i = 0; i <= count; i++) {
      const x = lerp(p, q, i / count);
      if (
        ![a.source, b.source].some(f =>
          f.p.slice(1).some((y, j) => segDist2(x, f.p[j], y) < (rightOfWay(f) - 1.35) ** 2)
        )
      ) {
        valid = false;
        break;
      }
      const height = passHeight(w, x, true, true);
      if (height < 0 || (i && Math.abs(height - last) > (0.12 * d) / count)) {
        valid = false;
        break;
      }
      last = height;
    }
    if (!valid) continue;
    // A school, private parcel or fenced compound can remove the
    // former right of way. Ordinary frontage keeps its own setbacks.
    if (
      blocks.some(
        g =>
          hits(box, g.box) &&
          g.kind !== 'open' &&
          ringsIntersect(strip, g.ps) &&
          (!['residential', 'commercial', 'retail'].includes(g.kind) ||
            !g.roads.some(f => f === a.source || f === b.source))
      )
    )
      continue;
    const nearby = pad(box, 120);
    const obstacles = roads.filter(f => f !== a.road && f !== b.road && hits(f.box, nearby) && !f.tags.tunnel);
    if (
      obstacles.some(
        f =>
          hits(f.box, box) &&
          ((f.kind === 'area' && ringsIntersect(strip, f.p)) ||
            (f.kind === 'line' &&
              (f.tags.barrier || f.tags.waterway) &&
              f.p.slice(1).some((v, i) => ringsIntersect(strip, [f.p[i], v]))) ||
            (f.kind === 'point' && f.tags.barrier))
      )
    )
      continue;
    if (
      !clearOfCorridors(
        strip,
        box,
        corridorIndex(
          obstacles.filter(f => f.kind === 'line'),
          nearby
        )
      )
    )
      continue;
    const wet = sheets(w, box, 14, 'sea');
    if (wet.length && booleanRings([strip], wet.map(ringExterior), 'intersect').length) continue;
    const path = line(a.id + '/shore-walk/' + b.id, [p, q], {
      highway: 'footway',
      foot: 'yes',
      vehicle: 'no',
      surface: 'paved',
      width: '1.8'
    });
    plan.push(path);
    roads.push(path);
    used.add(a);
    used.add(b);
  }
}

// A clipped coastal road can disappear together with its detached streets.
// Give an occupied campus a dry approach from a surviving public street.
// Reserve it before frontage, so no neighbouring lot can block it.
export function reconnectSchools(w, plan, approaches, blocks, water) {
  let grid;
  for (const b of blocks) {
    if (b.kind !== 'school') continue;
    let n = 0,
      gate;
    b.roads.forEach(({ tags }, i) => {
      if (!tags.highway || tags.highway.startsWith('motorway')) return;
      const a = b.ps[i],
        z = b.ps[(i + 1) % b.ps.length],
        span = dist(a, z);
      if (span > n) {
        n = span;
        gate = lerp(a, z, 0.5);
      }
    });
    if (!gate) continue;
    grid ??= segments([...plan, ...approaches], 130).grid;
    const edges = grid.query(pad(bounds([gate]), 100));
    let target,
      best = 90;
    for (const g of edges) {
      const t = g.f.tags;
      if (
        !t.highway ||
        t.highway.startsWith('motorway') ||
        t.tunnel ||
        t.bridge ||
        t.foot === 'no' ||
        ['private', 'no', 'customers'].includes(t.access)
      )
        continue;
      const p = nearest(gate, g.a, g.b),
        d = dist(gate, p);
      if (d >= best) continue;
      if (d < 0.05) {
        target = null;
        break;
      }
      if (!dryFrontage(w, [p, gate], 1.35)) continue;
      if (
        edges.some(
          h =>
            (h.f.tags.railway || h.f.tags.highway?.startsWith('motorway')) &&
            !h.f.tags.tunnel &&
            !h.f.tags.bridge &&
            intersection(gate, p, h.a, h.b)
        )
      )
        continue;
      const strip = rectangle(lerp(gate, p, 0.5), unit(sub(p, gate)), d, 2.7);
      const box = bounds(strip);
      const wet = sheets(w, box, 14, 'sea').concat(
        water.filter(f => f.tags.natural === 'water' && hits(box, f.box))
      );
      if (wet.length && booleanRings([strip], wet.map(ringExterior), 'intersect').length) continue;
      target = p;
      best = d;
    }
    if (target)
      plan.push(
        line(b.id + '/approach', [target, gate], {
          highway: 'footway',
          surface: 'paving_stones'
        })
      );
  }
}
function coastalPlace(w, id, hit, r, t, k, s, port, cityName) {
  const p = add(hit.shore, hit.u, -Math.min(420, r * 0.218)),
    l = namingStyle(w, p, k),
    name = cityName || placeName(l, s);
  const a = Math.atan2(hit.u[1], hit.u[0]) + Math.PI / 2,
    u = normal(hit.u);
  const population = Math.round(r * r * 0.0086);
  const tags = { place: t === 0 ? 'city' : 'town', name, population: String(population) };
  tags['name:' + languages[l].code] = name;
  const rim = [add(p, u, -r * 0.128), p, add(p, u, r * 0.15)];
  return {
    id,
    s,
    t,
    k,
    l,
    r,
    p,
    tags,
    name,
    angle: a,
    rotation: a,
    rim,
    stop: add(p, hit.u, -r * 0.31),
    interchange: add(p, hit.u, -r * 1.23),
    population,
    coast: hit,
    form: port ? 'harbour' : 'seaside',
    port,
    head: true
  };
}
export function coastalPlaces(w) {
  if (w._littoral) return w._littoral;
  const e = w.earth,
    places = [],
    head = e.head,
    k = 2;
  const addSite = (hit, i, r, port) => {
    if (!hit) return;
    const s = hash('shore' + i, w.s);
    const a = coastalPlace(w, 'cape/' + i, hit, r, 1, k, s, port);
    if (places.some(q => dist(q.p, a.p) < 1.38 * (q.r + a.r))) return;
    places.push(a);
  };
  for (let i = 0; i < 3; i++) {
    const x = -(2 - i) * 3860 - 720;
    addSite(coastRay(w, head.at(x, 0), add([0, 0], head.v, -1), 11900, 100), i, [935, 1030, 1640][i], i === 2);
  }
  for (let i = 0; i < 4; i++) {
    const n = dir(head.angle + [-0.52, 0.38, 1.34, 2.01][i]);
    addSite(coastRay(w, head.p, n, 9200, 100), 3 + i, [896, 1060, 1550, 842][i], i === 2);
  }
  const b = e.bay,
    ray = coastRay(w, b.at(0, -1800), b.v, 12500, 120),
    s = hash('tidal', w.s);
  if (ray) {
    const city = coastalPlace(w, 'bay', ray, 3490, 0, 6, s, true);
    city.head = false;
    city.p = add(ray.shore, ray.u, -2950);
    city.stop = add(city.p, b.u, 580);
    city.interchange = add(city.p, b.v, -4890);
    city.rim = [add(city.p, b.u, -910), city.p, add(city.p, b.u, 1170)];
    city.metro = true;
    city.form = 'bay';
    city.extent = 35500;
    city.population = Math.round(10600000 + roll(s, 15) * 4900000);
    city.tags.population = String(city.population);
    places.push(city);
  }
  const names = new Set();
  for (const a of places) {
    a.name = distinctName(a.l, a.s, names);
    a.tags.name = a.tags['name:' + languages[a.l].code] = a.name;
  }
  w._littoral = places;
  return places;
}
// A coastal belt has a through route and rail line behind several distinct
// town centres. Each waterfront has its own noise-shaped foreshore.
export function coastBelt(w) {
  if (w._belt) return w._belt;
  const sites = coastalPlaces(w).filter(t => t.head);
  const out = [];
  for (let i = 1; i < sites.length; i++) {
    const a = sites[i - 1],
      b = sites[i],
      id = 'foreshore/' + i,
      r = random(a.s);
    const via = add(lerp(a.p, b.p, 0.5), unit(add(a.coast.u, b.coast.u)), -r(180, 645));
    const ps = smooth([a.p, add(a.p, a.coast.u, -194), via, add(b.p, b.coast.u, -210), b.p], 3);
    out.push(
      line(id + '/road', ps, {
        highway: 'secondary',
        ref: 'A' + (120 + Math.floor(roll(w.s, 59) * 731)),
        surface: 'asphalt',
        name: streetName(b.l, b.s + 18, true, b.name),
        lanes: '2',
        maxspeed: '50'
      })
    );
    const track = smooth([a.stop, add(via, unit(add(a.coast.u, b.coast.u)), -720), b.stop], 3);
    out.push(
      line(id + '/rail', track, {
        railway: 'rail',
        usage: 'branch',
        name: labelled(sites[0].l, 'railway', sites[0].name),
        gauge: '1435'
      })
    );
  }
  for (const a of sites)
    out.push(
      point(a.id + '/halt', a.stop, {
        railway: 'station',
        name: a.name,
        train: 'yes',
        public_transport: 'station'
      })
    );
  w._belt = dryCorridors(w, out, 45);
  return w._belt;
}
function landingTarget(w, root, roads) {
  let end,
    best = Infinity;
  for (const road of roads) {
    if (
      !road.tags.highway ||
      road.tags.access === 'private' ||
      ['motorway', 'motorway_link'].includes(road.tags.highway)
    )
      continue;
    for (let i = 1; i < road.p.length; i++) {
      const q = nearest(root, road.p[i - 1], road.p[i]);
      const d = dist(q, root);
      if (d >= best || [0.25, 0.5, 0.75].some(t => land(w, ...lerp(q, root, t)) < 0)) continue;
      best = d;
      end = q;
    }
  }
  return end;
}
// A ray cast uses the terrain function whereas the detailed map and
// exports use the same fixed sea contours. Move only their final few
// metres onto the deck. Keep the original ray hit as a deck vertex.
function pierJoint(w, end, root) {
  const length = dist(end, root);
  if (length < 0.2) return root;
  const start = lerp(root, end, Math.min(12, length - 0.1) / length);
  const sea = sheets(w, bounds([start, root]), 14, 'sea');
  const wet = p => sea.some(f => contains(p, f.p) && !f.holes?.some(h => contains(p, h)));
  if (!wet(root) || wet(start)) return root;
  let dry = start,
    water = root;
  for (let i = 0; i < 16; i++) {
    const mid = lerp(dry, water, 0.5);
    if (wet(mid)) water = mid;
    else dry = mid;
  }
  return dist(dry, root) > 0.001 ? dry : root;
}
// Short berths and some open yards need just the central access road.
// On a working berth the service lane sits behind its loading positions.
function berthEquipment(w, deck, road, u, width) {
  const [, root, tip] = road.p,
    run = dist(root, tip),
    r = random(hash(deck.id, w.s));
  if (run < 275 || r() < 0.2) return [];
  const sign = r() < 0.5 ? -1 : 1,
    side = normal(u).map(c => c * sign);
  const edge = width / 2 - r(11, 16),
    lane = edge - r(13, 19);
  const start = Math.max(105, width * 0.77),
    finish = run - 24,
    span = finish - start;
  const count = Math.max(1, Math.min(5, Math.floor(span / r(95, 132))));
  const at = (s, d = 0) => add(add(root, u, s), side, d);
  const type = count === 1 ? 'floor-mounted_crane' : 'portal_crane';
  const cranes = [];
  for (let i = 0; i < count; i++) {
    const station = start + ((i + 0.5) * span) / count;
    cranes.push(
      point(
        deck.id + '/crane' + i,
        at(station, edge),
        {
          man_made: 'crane',
          'crane:type': type,
          'crane:mobile': 'no',
          access: 'private',
          height: String(Math.round(r(22, 44)))
        },
        { detail: 14, quay: deck.id }
      )
    );
  }
  const ps =
    count === 1
      ? [at(start + span / 2), at(start + span / 2, lane)]
      : [
          at(start),
          at(start, lane - 8),
          at(start + 8, lane),
          at(finish - 8, lane),
          at(finish, lane - 8),
          at(finish)
        ];
  // Test the entire lane in the actual trimmed deck. On a narrow inlet,
  // even a pair of interior vertices can straddle an exposed gap.
  const safe = insetRing(deck.p, 7);
  if (
    !safe ||
    !cranes.every(f => contains(f.p[0], safe)) ||
    ps.some(
      (p, i) => !contains(p, safe) || (i && safe.some((q, j) => intersection(ps[i - 1], p, safe.at(j - 1), q)))
    )
  )
    return [];
  road.p.splice(2, 0, ...(count === 1 ? [ps[0]] : [ps[0], ps.at(-1)]));
  return [
    line(
      road.id + '/loading',
      ps,
      { highway: 'service', access: 'private', surface: 'concrete' },
      { quay: deck.id, detail: 14 }
    ),
    ...cranes
  ];
}
// A long freight pier can span several sea tiles. Clipping against each
// tile in isolation leaves millimetre gaps at their shared edges. Build
// one dry mask first, then retain the connected deck at the shore.
function freightQuay(w, id, suffix, shore, u, width, depth, approaches) {
  const base = rectangle(add(shore, u, depth * 0.5 - 52), normal(u), width, depth + 110);
  const sea = sheets(w, pad(bounds(base), 15), 14, 'sea').filter(f => f.surface === 'sea');
  if (!sea.length) return [];
  const dry = booleanRings([base], sea.map(ringExterior), 'subtract');
  if (!dry.length) return [];
  const from = add(shore, u, -115),
    to = add(shore, u, depth + 12);
  const decks = booleanRings([base], dry, 'subtract');
  for (const [ring, ...holes] of decks) {
    if (holes.length || Math.abs(area(ring)) < width * 90) continue;
    const cuts = [];
    for (let i = 0; i < ring.length; i++) {
      const hit = intersection(from, to, ring.at(i - 1), ring[i]);
      if (hit) cuts.push({ ...hit, i });
    }
    cuts.sort((a, b) => a.t - b.t);
    const first = cuts.find(c => dist(c.p, shore) < 24);
    if (!first) continue;
    const last = cuts.find(c => c.t > first.t && dist(c.p, first.p) > 0.02);
    if (!last || dist(first.p, last.p) < 100) continue;
    const root = first.p;
    const street = landingTarget(w, root, approaches);
    if (!street || dist(street, root) > 185) continue;
    const tip = add(last.p, u, -Math.min(88, dist(first.p, last.p) * 0.2));
    if (!contains(tip, ring)) continue;
    if (Math.min(dist(root, ring[first.i]), dist(root, ring.at(first.i - 1))) > 0.02)
      ring.splice(first.i, 0, root);
    const deck = polygon(id + '/quay' + suffix, ring, { man_made: 'pier', surface: 'concrete' });
    const road = line(
      id + '/quay-access' + suffix,
      [street, root, tip],
      {
        highway: 'service',
        access: 'private',
        surface: 'asphalt'
      },
      { quay: deck.id }
    );
    return [deck, road, ...berthEquipment(w, deck, road, u, width)];
  }
  return [];
}
// The street map interpolates between coastal samples 50 m apart. A small
// spit between them can be land in the game but water on the chart. Only
// near a conflict, trace the local shore again and retain the part of the
// basin in open water under both descriptions of the coast.
function navigableBasin(w, ring, centre) {
  const [x0, y0, x1, y1] = pad(bounds(ring), 12);
  let dry = ring.some((b, i) => {
    const a = ring.at(i - 1),
      n = Math.max(1, Math.ceil(dist(a, b) / 5));
    for (let j = 0; j < n; j++) if (land(w, ...lerp(a, b, j / n)) >= 0) return true;
    return false;
  });
  for (let y = y0 + 13; !dry && y < y1; y += 16)
    for (let x = x0 + 13; x < x1; x += 16)
      if (contains([x, y], ring) && land(w, x, y) >= 0) {
        dry = true;
        break;
      }
  if (!dry) return ring;

  const n = Math.ceil(Math.max(x1 - x0, y1 - y0) / 5);
  const coast = contour(0, 0, n, 5, (x, y) => -land(w, x + x0, y + y0));
  const water = contourAreas(coast, 'berth', 0.15, {}, 'sea');
  for (const f of water) {
    if (!contains([centre[0] - x0, centre[1] - y0], f.p)) continue;
    const p = insetRing(f.p, 1.5);
    if (!p) continue;
    const mask = [p, ...(f.holes || []).map(h => insetRing(h, -1.5) || h)].map(r =>
      r.map(([x, y]) => [x + x0, y + y0])
    );
    const cut = booleanRings([ring], [mask], 'intersect').find(
      r => r.length === 1 && contains(centre, r[0]) && Math.abs(area(r[0])) > Math.abs(area(ring)) * 0.65
    );
    if (cut) return cut[0];
  }
}

// The landward tip of a pier is fixed to the promenade. Stop a projecting
// deck short of the next shore, with a gap for passing boats.
function wetBerth(w, wet, root, target) {
  const l = dist(root, target);
  let first = 0;
  for (let i = 1, n = Math.ceil(l); i <= n; i++) {
    const p = lerp(root, target, i / n);
    if (land(w, ...p) < 0 && wet(p)) {
      if (!first) first = i;
    } else if (first) {
      if (i - first < 15) return;
      return lerp(root, target, (i - 5) / n);
    } else if (i >= 25) return;
  }
  return first && l - first >= 10 ? target : undefined;
}

// A coastline sample tells us where a pier begins, but a cove can have a
// second shore within the span of a full-sized harbour. Fit the outer walls,
// opening and passenger approach together, in the detailed sea contour.
function marinaPlan(w, t, size) {
  const { shore, u: outward } = t.coast;
  const sea = sheets(w, pad(bounds([shore]), size * 396), 14, 'sea').filter(f => f.surface === 'sea');
  if (!sea.length) return;
  const wet = p => sea.some(f => contains(p, f.p) && !f.holes?.some(h => contains(p, h)));
  const navigable = p => wet(p) && land(w, ...p) < 0;
  function clear(path) {
    if (path.some(p => !navigable(p))) return false;
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1],
        b = path[i],
        n = Math.ceil(dist(a, b) / 3);
      for (let j = 1; j < n; j++) if (!navigable(lerp(a, b, j / n))) return false;
    }
    return true;
  }
  const bearing = Math.atan2(outward[1], outward[0]);
  const masks = sea.map(ringExterior);
  for (const fraction of [1, 0.78, 0.58, 0.43, 0.32, 0.24]) {
    const scale = size * fraction;
    if (scale < 0.35) break;
    for (const turn of [0, 0.32, -0.32, 0.63, -0.63]) {
      const u = turn ? dir(bearing + turn) : outward,
        v = normal(u);
      const at = (a, b) => add(add(shore, v, a * scale), u, b * scale);
      const outer = [at(-145, 220), at(-62, 335), at(103, 352)],
        wall = [at(162, 211), at(101, 259)];
      if (!clear([...outer, wall[1], wall[0]])) {
        // Bend the long arm around a small offshore rock before moving
        // established berths and their dry promenade connections.
        outer[1] = at(-62, 290);
        if (!clear([...outer, wall[1], wall[0]])) continue;
      }
      const basin = [at(-94, 58), at(124, 56), at(125, 223), at(-47, 283), at(-97, 217)];
      // A diagonal beach can cut the inshore corners. Keep only the part
      // continuous with the berth, including across sea sheet boundaries.
      const [ring] =
        booleanRings([basin], masks, 'intersect').find(
          r => r.length === 1 && contains(at(0, 135), r[0]) && Math.abs(area(r[0])) > 0.56 * Math.abs(area(basin))
        ) || [];
      if (!ring) continue;
      const channel = [10, -10]
        .map(offset => [at(offset, 32), at(offset, 228), at(42, 294), at(102, 303), at(187, 303)])
        .find(path => clear([at(0, 10), ...path]));
      if (!channel) continue;
      function landing(a) {
        const hit =
          a === 0
            ? t.coast
            : coastRay(w, at(a, -280), u, 395 * scale, 9 * scale) ||
              coastRay(w, t.p, unit(sub(at(a, 210), t.p)), t.r + 1400, 13) ||
              t.coast;
        return add(hit.shore, hit.u, -0.04);
      }
      // Follow each arm back from open water. On a curved promontory its
      // nominal landing can be beyond a headland or on a different beach.
      function arm(a, tip) {
        for (const shift of [0, -12, 12, -24, 24, -40, 40]) {
          const root = landing(a + shift),
            n = Math.ceil(dist(root, tip));
          let chartEdge = 0;
          for (let j = 1; j <= n; j++) {
            const p = lerp(tip, root, j / n);
            if (land(w, ...p) > 0) {
              if (!chartEdge || j - chartEdge <= 8) return p;
              break;
            }
            if (!chartEdge && !wet(p)) chartEdge = j;
          }
        }
      }
      const longArm = arm(-125, outer[0]),
        shortArm = arm(158, wall[0]);
      if (!longArm || !shortArm) continue;
      outer.unshift(longArm);
      wall.unshift(shortArm);
      const water = navigableBasin(w, ring, at(0, 135));
      if (!water) continue;
      return { at, landing, outer, wall, basin: water, channel, wet };
    }
  }
}
// Test the whole walk on both coasts. On a folded coast a short
// straight line can jump a narrow creek or start on a different island.
function pierAccess(w, root, approaches, wet, reach) {
  const end = landingTarget(w, root, approaches);
  if (!end || dist(end, root) > reach || dist(end, root) < 0.1) return;
  const joint = pierJoint(w, end, root);
  const run = dist(end, joint);
  if (run < 0.1) return;
  const n = Math.ceil(run);
  for (let j = 0; j <= n; j++) {
    const p = lerp(end, joint, j / n);
    if (land(w, ...p) < 0 || wet(p)) return;
  }
  return { root, end, joint };
}

// A sheltered creek may have room for a few timber fingers even when the
// basin, lighthouse and harbour entrance would all run onto the other shore.
// Fit the docks between both coast models and leave the channel unblocked.
function creekPiers(w, t, approaches) {
  const { shore, u } = t.coast,
    v = normal(u);
  const water = sheets(w, pad(bounds([shore]), 260), 14, 'sea').filter(f => f.surface === 'sea');
  const wet = p => water.some(f => contains(p, f.p) && !f.holes?.some(h => contains(p, h)));
  const tried = new Map();
  function dock(offset) {
    if (tried.has(offset)) return tried.get(offset);
    tried.set(offset, null);
    const ray = coastRay(w, add(add(shore, v, offset), u, -86), u, 174, 3);
    if (!ray) return;
    const root = add(ray.shore, u, -0.04);
    const access = pierAccess(w, root, approaches, wet, 190);
    if (!access) return;
    let depth = 0,
      run = 0;
    for (let d = 1; d <= 64; d++) {
      const p = add(root, u, d);
      if (land(w, ...p) > 0) break;
      if (!wet(p)) {
        if (run || d >= 12) break;
        continue;
      }
      run++;
      depth = d;
    }
    if (run < 24) return;
    const tip = add(root, u, depth - Math.max(8, run * 0.26));
    const result = { ...access, tip };
    tried.set(offset, result);
    return result;
  }
  for (const spacing of [30, 18, 12])
    for (const side of [0, -1, 1, -2, 2]) {
      const group = [-1, 0, 1].map(n => dock((n + side) * spacing));
      if (group.every(Boolean)) return group;
    }
  return [];
}

// Approach a port through its actual opening. All approaches and candidate
// bends are validated in world space, independently of the requested crop.
function passengerRoute(w, a, b, id) {
  const barriers = [];
  function mouth(t) {
    const port = waterfront(w, t);
    const terminal = port.find(f => f.tags.amenity === 'ferry_terminal');
    if (!terminal) return;
    for (const f of port) {
      if (f.tags.man_made !== 'breakwater' && f.tags.man_made !== 'pier') continue;
      for (let i = 1; i < f.p.length; i++) barriers.push([f.p[i - 1], f.p[i]]);
    }
    return [terminal.p[0], ...terminal.channel];
  }
  const from = mouth(a),
    to = mouth(b);
  if (!from || !to) return;
  function navigable(p, q, step) {
    const n = Math.ceil(dist(p, q) / step);
    if (!n) return true;
    for (const [x, y] of barriers) {
      const hit = intersection(p, q, x, y);
      if (hit && dist(hit.p, p) > 0.01) return false;
    }
    for (let j = 0; j <= n; j++) if (land(w, ...lerp(p, q, j / n)) >= -0.0003) return false;
    return true;
  }
  for (const entry of [from, to])
    for (let j = 1; j < entry.length; j++) if (!navigable(entry[j - 1], entry[j], 1.5)) return;
  const start = from.at(-1),
    end = to.at(-1);
  function service(bends) {
    const route = [...from, ...bends, ...to.slice().reverse()];
    return line(id, route, {
      route: 'ferry',
      foot: 'yes',
      bicycle: 'yes',
      motor_vehicle: 'no',
      from: a.name,
      to: b.name
    });
  }
  if (navigable(start, end, 1.5)) return service([]);
  // Route around a headland with up to two turns. Shortlist on coarse
  // samples, then check the entire winning passage at metre-scale spacing.
  function turns(origin) {
    const out = [origin];
    for (const d of [480, 1200, 2600, 4000])
      for (let i = 0; i < 20; i++) {
        const p = add(origin, dir((i * Math.PI) / 10), d);
        if (navigable(origin, p, 48)) out.push(p);
      }
    return out;
  }
  const candidates = [],
    ends = turns(end);
  for (const p of turns(start))
    for (const q of ends) {
      const d = dist(p, start) + dist(p, q) + dist(q, end);
      if (d < dist(start, end) * 1.35) candidates.push({ p, q, d });
    }
  candidates.sort((x, y) => x.d - y.d);
  for (const { p, q } of candidates) {
    if (!navigable(p, q, 260) || !navigable(start, p, 1.5) || !navigable(end, q, 1.5) || !navigable(p, q, 1.5))
      continue;
    return service([p === start ? null : p, q === end ? null : q].filter(Boolean));
  }
}

export function passengerFerries(w, sites, box) {
  const ports = sites.filter(t => t.port && t.coast).sort((a, b) => (a.id < b.id ? -1 : 1));
  const out = [];
  for (let i = 0; i < ports.length; i++)
    for (let j = 0; j < i; j++) {
      const a = ports[j],
        b = ports[i];
      const p = a.coast.shore,
        q = b.coast.shore;
      const d = dist(p, q);
      if (d < 8500 || d > 48000 || !hits(pad(bounds([p, q]), 5200), box)) continue;
      const id = 'ferry/' + a.id + '~' + b.id;
      const f = w.ferries.get(id, () => {
        let dry = 0;
        for (let k = 1; k < 12; k++) if (land(w, ...lerp(p, q, k / 12)) > 0 && ++dry > 3) return null;
        const route = passengerRoute(w, a, b, id);
        // Restrict all accepted routes to the search horizon of both
        // terminals, including when only a bend appears in the query.
        if (!route || route.p.some(r => dist(r, a.p) > 55300 || dist(r, b.p) > 55300)) return null;
        return route;
      });
      if (f && hits(f.box, box)) out.push(f);
    }
  return out;
}
// Cut against the planning unit, not the current view. A beach can bend
// around a road or a pier landing without covering its dry approach.
function shoreCuts(box, ways) {
  const clips = [];
  for (const f of ways) {
    if (!hits(box, f.box) || f.tags.tunnel) continue;
    if (f.kind === 'area') {
      if (f.tags.leisure === 'marina' || f.quay) clips.push(ringExterior(f));
      continue;
    }
    if (f.kind !== 'line' || !(f.tags.highway || f.tags.railway || f.tags.man_made)) continue;
    const r = f.tags.man_made === 'breakwater' ? 6 : rightOfWay(f);
    for (let i = 1; i < f.p.length; i++) {
      const a = f.p[i - 1],
        b = f.p[i];
      if (!hits(box, bounds([a, b])) || dist(a, b) < 0.02) continue;
      clips.push([rectangle(lerp(a, b, 0.5), unit(sub(b, a)), dist(a, b) + 2 * r, 2 * r)]);
    }
  }
  return clips;
}
function shorePieces(f, pieces) {
  return pieces
    .filter(([p]) => Math.abs(area(p)) > Math.max(75, length(p) * 0.7))
    .sort(([a], [b]) => Math.abs(area(b)) - Math.abs(area(a)))
    .map(([p, ...holes], i) => polygon(f.id + (i ? '/piece' + i : ''), p, f.tags, holes.length ? { holes } : {}));
}
// Use the high-water observations before clipping dry sand to development.
// Fetch is measured across three rays. A sheltered, gently sloping shore
// can hold mud, while exposed steeper stretches stay open water.
function tidalGround(w, t, f, ways) {
  const { u } = t.coast,
    v = normal(u),
    shore = f.p.slice(0, f.p.length / 2),
    out = [];
  let banks = [],
    edge = [],
    kind = '',
    index = 0;
  function flush() {
    if (banks.length >= 3) {
      const tags =
        kind === 'mud'
          ? { natural: 'wetland', wetland: 'tidalflat', tidal: 'yes' }
          : { natural: 'sand', tidal: 'yes' };
      const candidate = polygon(f.id + '/tidal' + index++, [...banks, ...edge.reverse()], tags);
      const box = pad(candidate.box, 18);
      const sea = sheets(w, box, 14, 'sea').filter(g => g.surface === 'sea');
      const excluded = shoreCuts(box, ways).filter(([outer]) => ringsIntersect(candidate.p, outer));
      if (sea.length) {
        const water = booleanRings(ringExterior(candidate), sea.map(ringExterior), 'intersect');
        const clear = water.flatMap(rings => booleanRings(rings, excluded, 'subtract'));
        out.push(...shorePieces(candidate, clear));
      }
    }
    banks = [];
    edge = [];
  }
  for (const [i, p] of shore.entries()) {
    const a = shore[i - 1] || p,
      q = shore[i + 1] || p;
    const tangent = unit(sub(q, a)),
      n = normal(tangent);
    const sea = dot(n, u) > 0 ? n : [-n[0], -n[1]],
      alignment = dot(sea, u);
    const rise = land(w, ...add(p, sea, -65)) - land(w, ...add(p, sea, 65));
    if (alignment < 0.62 || rise <= 0 || rise > 0.022 || land(w, ...add(p, u, 24)) >= 0) {
      flush();
      continue;
    }
    let exposed = 0;
    for (const k of [-0.68, 0, 0.68]) {
      const ray = unit(add(sea, v, k));
      if ([200, 650, 1600].every(s => land(w, ...add(p, ray, s)) < 0)) exposed++;
    }
    if (exposed === 3 && rise > 0.0205) {
      flush();
      continue;
    }
    const bed = rise < 0.0045 || (rise < 0.011 && exposed < 2) ? 'mud' : 'sand';
    if (kind !== bed) flush();
    kind = bed;
    const breadth =
      (0.024 - rise) * 4800 * (1.21 - 0.09 * exposed + 0.29 * noise(t.s + 307, p[0] / 170, p[1] / 170));
    const width = Math.min(125, breadth) / alignment;
    banks.push(add(p, u, -5));
    edge.push(add(p, u, width));
  }
  flush();
  return out;
}
export function dryBeaches(w, shore, ways, blocks, town) {
  const occupied = new Map();
  return shore.flatMap(f => {
    if (f.tags.natural !== 'beach') return [f];
    const box = pad(f.box, 18),
      clips = shoreCuts(box, ways);
    for (const b of blocks) {
      if (b.kind === 'open' || b.kind === 'meadow' || !hits(box, b.box) || !ringsIntersect(f.p, b.ps)) continue;
      if (!['commercial', 'industrial', 'residential', 'retail'].includes(b.kind)) {
        clips.push([b.ps]);
        continue;
      }
      // A zoned block often extends all the way to the shore. Keep the
      // undeveloped part by reserving the actual frontage and accesses.
      if (!occupied.has(b)) {
        const near = pad(b.box, 65),
          water = sheets(w, near, 14, 'sea');
        const obstacles = ways.filter(g => g.kind === 'line' && hits(g.box, near));
        const grid = corridorIndex([...obstacles, ...water], near, 92, p => land(w, ...p) > 0);
        occupied.set(b, develop(b, town, grid, 17, w));
      }
      const features = occupied.get(b);
      clips.push(...shoreCuts(box, features));
      for (const g of features) if (g.kind === 'area' && hits(g.box, box)) clips.push([g.p]);
    }
    for (const g of sheets(w, box, 14, 'sea')) clips.push(ringExterior(g));
    const dry = shorePieces(
      f,
      booleanRings(
        ringExterior(f),
        clips.filter(([outer]) => ringsIntersect(f.p, outer)),
        'subtract'
      )
    );
    return [...dry, ...tidalGround(w, town, f, ways)];
  });
}
export function waterfront(w, t) {
  if (!t.coast) return [];
  return w.shorelines.get(t.id, () => {
    const { u, shore } = t.coast,
      v = normal(u),
      id = t.id + '/waterfront',
      r = random(t.s + 400);
    const port = t.port && coastalWater(w, ...add(shore, u, 170)) === 'ocean',
      scale = t.metro ? 2.65 : t.t === 0 ? 1.72 : 1;
    const roads = [],
      out = [],
      radius = Math.min(4200, t.r * 0.996),
      axis = t.metro ? 3800 : Math.min(t.r * 1.34, 3500);
    let shorePS = [],
      street = [],
      beach = [],
      seq = 0;
    function flush() {
      if (shorePS.length >= 4) {
        const n = seq++;
        if (street.length) {
          const p = simplify(street, 3);
          if (p.length >= 2)
            roads.push(
              line(id + '/promenade' + n, p, {
                highway: t.metro ? 'secondary' : 'tertiary',
                name: streetName(t.l, t.s + 739, true),
                lanes: '2',
                maxspeed: '40',
                surface: 'asphalt'
              })
            );
        }
        if (beach.length >= 4)
          out.push(
            polygon(id + '/sand' + n, [...shorePS, ...beach.reverse()], {
              natural: 'beach',
              surface: 'sand',
              name: labelled(t.l, 'beach', t.name)
            })
          );
      }
      shorePS = [];
      street = [];
      beach = [];
    }
    for (let m = -34; m <= 34; m++) {
      const p = add(add(shore, v, (m * radius) / 34), u, -axis);
      const h = coastRay(w, p, u, axis * 1.88, Math.max(26, axis / 33));
      if (!h || (shorePS.length && dist(shorePS.at(-1), h.shore) > Math.max(145, radius * 0.092))) flush();
      if (!h) continue;
      const front = h.shore,
        width = port ? 17 : r(23, 48),
        q = add(front, u, -(port ? 46 : 63));
      if (land(w, ...q) < 0) {
        flush();
        continue;
      }
      shorePS.push(front);
      street.push(q);
      beach.push(add(front, u, -width));
    }
    flush();
    const entry = add(shore, u, -72);
    roads.push(
      line(id + '/access', [t.p, entry], {
        highway: 'tertiary',
        name: streetName(t.l, t.s + 700),
        surface: 'asphalt'
      })
    );
    const approaches = dryCorridors(w, roads, 38);
    // A pier has a dry landing on the actual coast, a walk to the nearest
    // promenade and a separate over-water section. These walks reserve
    // building setbacks without creating new city blocks in the sea.
    function pier(suffix, { root, end, joint }, deck, tags) {
      out.push(line(id + '/landing' + suffix, [end, joint], { highway: 'footway', surface: 'paved' }));
      const points = joint === root ? [root, ...deck] : [joint, root, ...deck];
      out.push(line(id + '/pier' + suffix, points, { man_made: 'pier', highway: 'footway', ...tags }));
    }
    const harbour = port && marinaPlan(w, t, scale);
    const main = harbour && pierAccess(w, harbour.landing(0), approaches, harbour.wet, 490);
    if (main) {
      const { at, landing, outer, wall, basin, channel } = harbour;
      out.push(
        line(id + '/break', outer, {
          man_made: 'breakwater',
          material: 'concrete'
        })
      );
      out.push(
        line(id + '/wall', wall, {
          man_made: 'breakwater',
          material: 'stone'
        })
      );
      out.push(
        point(id + '/light', at(103, 352), {
          man_made: 'lighthouse',
          name: labelled(t.l, 'light', t.name),
          height: '19'
        })
      );
      out.push(polygon(id + '/basin', basin, { leisure: 'marina', name: labelled(t.l, 'marina', t.name) }));
      const ferry = at(0, 10);
      const fingers = [];
      // A cape may cut across a nominal berth. Slide that landing along the
      // frontage before giving up its deck. Keep the centre for the ferry.
      function fit(i, offset) {
        const a = i * 42 + offset;
        const access = i === 0 ? main : pierAccess(w, landing(a), approaches, harbour.wet, 490);
        if (!access) return;
        const { root } = access;
        const target = at(a, 119 + roll(t.s, i) * 103);
        const tip = wetBerth(w, harbour.wet, i === 0 ? ferry : root, target);
        if (!tip && i !== 0) return;
        const last = tip || ferry;
        if (fingers.some(f => dist(f.root, root) < 6 || intersection(f.root, f.last, root, last))) return;
        return { ...access, last, tip };
      }
      for (const i of [0, -1, 1, -2, 2]) {
        for (const offset of i === 0 ? [0] : [0, -7, 7, -14, 14, -23, 23, -35, 35, -52, 52, -70, 70]) {
          const dock = fit(i, offset);
          if (!dock) continue;
          fingers.push(dock);
          const deck = i === 0 ? [ferry] : [];
          if (dock.tip) deck.push(dock.tip);
          pier(i, dock, deck, { material: 'wood' });
          break;
        }
      }
      out.push(
        point(
          id + '/ferry',
          ferry,
          { amenity: 'ferry_terminal', name: labelled(t.l, 'harbour', t.name) },
          { channel }
        )
      );
      if (t.metro)
        for (const side of [-1, 1])
          for (let j = 0; j < 3; j++) {
            const q = add(shore, v, side * (608 + j * 312));
            const depth = r(300, 920),
              width = r(120, 194);
            // On an uneven headland, shift inside the berth's own slot
            // before giving up on a direct dry approach.
            for (const shift of [0, 42, -42]) {
              const h = coastRay(w, add(add(q, v, shift), u, -3000), u, 5700, 90);
              if (!h) continue;
              const dock = freightQuay(w, id, side + '/' + j, h.shore, u, width, depth, approaches);
              if (dock.length) {
                out.push(...dock);
                break;
              }
            }
          }
    } else {
      const docks = port && creekPiers(w, t, approaches);
      if (docks?.length) docks.forEach((dock, i) => pier(i - 1, dock, [dock.tip], { material: 'wood' }));
      else {
        const root = add(shore, u, -0.04);
        const sea = sheets(w, pad(bounds([shore]), 150), 14, 'sea').filter(f => f.surface === 'sea');
        const wet = p => sea.some(f => contains(p, f.p) && !f.holes?.some(h => contains(p, h)));
        const access = pierAccess(w, root, approaches, wet, 490);
        const tip = access && wetBerth(w, wet, root, add(shore, u, 116));
        if (tip) pier('', access, [tip], { name: labelled(t.l, 'pier', t.name) });
      }
    }
    return [...approaches, ...out];
  });
}
