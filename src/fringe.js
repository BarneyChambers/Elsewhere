import {
  add,
  sub,
  dot,
  dir,
  unit,
  normal,
  dist,
  dist2,
  hash,
  roll,
  random,
  noise,
  pad,
  contains,
  inside,
  bounds,
  hits,
  rectangle,
  overlaps,
  length,
  along,
  segDist2,
  intersection,
  line,
  point,
  Grid
} from './math.js';
import { clearOfCorridors, corridorIndex } from './blocks.js';
import { segments } from './topology.js';
import { land } from './terrain.js';
import { metroOverlap } from './growth.js';
import { streetName } from './names.js';

// Each block records the street that bounds each of its edges. Retain only
// lengths which serve a block or connect a side street to an occupied block.
function occupiedSpans(plan, blocks) {
  const local = new Map(),
    spans = new Map();
  for (const f of plan) local.set(f.id, f);
  function mark(f, p) {
    f = local.get(f.id);
    if (!f) return;
    let nearest = Infinity,
      d = 0,
      at = 0;
    for (let i = 1; i < f.p.length; i++) {
      const a = f.p[i - 1],
        b = f.p[i],
        len = dist(a, b),
        delta = segDist2(p, a, b);
      if (delta < nearest) {
        nearest = delta;
        at = d + Math.max(0, Math.min(len, dot(sub(p, a), unit(sub(b, a)))));
      }
      d += len;
    }
    if (nearest > 0.05) return;
    let span = spans.get(f);
    if (!span) {
      span = { lo: at, hi: at, len: d };
      spans.set(f, span);
    }
    span.lo = Math.min(span.lo, at);
    span.hi = Math.max(span.hi, at);
  }
  for (const b of blocks) {
    if (b.kind === 'open' || b.kind === 'meadow') continue;
    b.roads.forEach((f, i) => {
      if (!local.has(f.id)) return;
      mark(f, b.ps[i]);
      mark(f, b.ps[(i + 1) % b.ps.length]);
    });
  }
  return spans;
}
function frontagePath(path, lo, hi) {
  const ps = [along(path, lo)];
  let covered = 0;
  for (let i = 1; i < path.length - 1; i++) {
    covered += dist(path[i - 1], path[i]);
    if (covered > lo + 0.25 && covered < hi - 0.25) ps.push(path[i]);
  }
  ps.push(along(path, hi));
  return ps;
}
export function trimLocalStreets(plan, blocks, extra) {
  const spans = occupiedSpans(plan, blocks);
  // Emitted roads come from recursive cuts in a street face. A span wholly
  // inside an empty patch must reach one parent street before it can be used.
  const result = [];
  for (const f of plan) {
    const span = spans.get(f);
    if (!span) continue;
    let { lo, hi, len } = span;
    if (lo < 85) lo = 0;
    if (len - hi < 85) hi = len;
    if (lo > 0 && hi < len) {
      if (lo < len - hi) lo = 0;
      else hi = len;
    }
    if (lo === 0 && hi === len) {
      result.push(f);
      continue;
    }
    const ps = frontagePath(f.p, lo, hi);
    const tags = { ...f.tags };
    if (tags.highway === 'tertiary') tags.highway = 'residential';
    result.push({ ...f, tags, p: ps, box: bounds(ps) });
    if (tags.highway === 'residential' && roll(hash(f.id), 4) < 0.55)
      extra.push(point(f.id + '/end', lo ? ps[0] : ps.at(-1), { highway: 'turning_circle' }, { detail: 15 }));
  }
  return result;
}

// A face may end at the artificial town outline. Keep the last junction
// and every occupied frontage, drop bare extensions into open country.
// A walking link may serve a civic site even when no houses face the path.
export function trimTownEnds(streets, blocks, approaches, rim, limit) {
  const edge = segments([rim], 160, limit).grid;
  const onEdge = p => edge.test(pad(bounds([p]), 0.2), e => segDist2(p, e.a, e.b) < 0.01);
  const ends = new Map();
  for (const f of streets) {
    if (f.tags.bridge || (!f.bank && !f.id.includes('/b'))) continue;
    const start = onEdge(f.p[0]),
      end = onEdge(f.p.at(-1));
    if (start || end) ends.set(f, { start, end });
  }
  if (!ends.size) return streets;
  const civic = new Set();
  for (const b of blocks)
    if (['landmark', 'park', 'school', 'pitch', 'hospital', 'church'].includes(b.kind))
      for (const f of b.roads) civic.add(f.id);
  const fronts = occupiedSpans(ends.keys(), blocks);
  const junctions = segments(
    [...streets, ...approaches].filter(f => f.tags.highway && !f.tags.bridge && !f.tags.tunnel),
    160,
    limit
  ).grid;
  const out = [];
  for (const f of streets) {
    const end = ends.get(f);
    if (!end) {
      out.push(f);
      continue;
    }
    const served = f.tags.highway === 'footway' && !civic.has(f.id) ? null : fronts.get(f);
    const len = length(f.p);
    let lo = end.start ? (served?.lo ?? len) : 0,
      hi = end.end ? (served?.hi ?? 0) : len;
    if (lo > 0.1 || hi < len - 0.1) {
      let covered = 0;
      for (let i = 1; i < f.p.length; i++) {
        const a = f.p[i - 1],
          b = f.p[i],
          size = dist(a, b);
        for (const g of junctions.query(bounds([a, b]))) {
          if (g.f === f) continue;
          const joint = intersection(a, b, g.a, g.b);
          if (!joint) continue;
          const at = covered + size * joint.t;
          lo = Math.min(lo, at);
          hi = Math.max(hi, at);
        }
        covered += size;
      }
    }
    if (hi - lo < 0.1) continue;
    if (lo < 0.1 && hi > len - 0.1) {
      out.push(f);
      continue;
    }
    const p = frontagePath(f.p, lo, hi);
    out.push({ ...f, p, box: bounds(p) });
  }
  return out;
}

// A town outline closes faces for the parcel cutter. Its intersections are
// not junctions. Keep the collector between genuine connections and only
// retain a local dead end where an occupied frontage or footpath needs it.
export function finishSpines(plan, blocks, approaches, limit, extra) {
  const spines = plan.filter(
    f =>
      f.id.includes('/spine/') &&
      !f.bank &&
      ['secondary', 'tertiary'].includes(f.tags.highway) &&
      dist2(f.p[0], f.p.at(-1)) > 0.01
  );
  if (!spines.length) return plan;
  const served = occupiedSpans(spines, blocks);
  const joins = new Map(spines.map(f => [f, { first: Infinity, last: -Infinity }]));
  const grid = segments(spines, 210, limit).grid;
  for (const f of [...plan, ...approaches]) {
    const { highway, bridge, tunnel } = f.tags;
    if (!highway || bridge || tunnel || ['motorway', 'motorway_link'].includes(highway)) continue;
    const minor = ['footway', 'cycleway', 'path', 'service', 'track'].includes(highway);
    for (let i = 1; i < f.p.length; i++) {
      const a = f.p[i - 1],
        b = f.p[i],
        box = bounds([a, b]);
      if (!hits(box, limit)) continue;
      for (const g of grid.query(box)) {
        if (g.f === f || !hits(box, g.box)) continue;
        const hit = intersection(g.a, g.b, a, b);
        if (!hit) continue;
        const d = g.d + g.size * hit.t;
        if (minor) {
          const span = served.get(g.f) || { lo: d, hi: d };
          span.lo = Math.min(span.lo, d);
          span.hi = Math.max(span.hi, d);
          served.set(g.f, span);
        } else {
          const junction = joins.get(g.f);
          junction.first = Math.min(junction.first, d);
          junction.last = Math.max(junction.last, d);
        }
      }
    }
  }
  const result = [];
  for (const f of plan) {
    if (!joins.has(f)) {
      result.push(f);
      continue;
    }
    const { first, last } = joins.get(f),
      span = served.get(f);
    const tags = { ...f.tags, highway: 'residential', maxspeed: '30' };
    delete tags.lanes;
    function tail(lo, hi, reverse) {
      if (hi - lo < 0.25) return;
      const p = frontagePath(f.p, lo, hi);
      if (reverse) p.reverse();
      const part = line(f.id + (reverse ? '/tail-a' : '/tail-b'), p, { ...tags }, { tier: 3 });
      if (hi - lo >= 15) part.turningHead = p.at(-1);
      result.push(part);
    }
    if (!Number.isFinite(first)) {
      if (span && span.hi - span.lo > 15) {
        tail(span.lo, span.hi, false);
        extra.push(point(f.id + '/turn-a', along(f.p, span.lo), { highway: 'turning_circle' }, { detail: 14 }));
      }
      continue;
    }
    if (last - first > 0.25) {
      const p = frontagePath(f.p, first, last);
      result.push({ ...f, p, box: bounds(p) });
    }
    // Block frontages retain the continuous parent for address numbering.
    if (span) {
      tail(span.lo, first, true);
      tail(last, span.hi, false);
    }
  }
  return result;
}

// Reserve the first edge for lots fronting the real, uncut street.
// Green space behind the gardens is not another frontage.
const gardenEdge = { id: 'unused', tags: {} };
function frontageStrip(rd, origin, u, span, depth, id, s, density) {
  const c = add(origin, normal(u), depth * 0.5);
  const ps = rectangle(c, u, span, depth);
  return {
    id,
    ps,
    roads: [rd, gardenEdge, gardenEdge, gardenEdge],
    box: bounds(ps),
    c,
    A: span * depth,
    density,
    fringe: density - 0.25,
    kind: roll(s, 5) < 0.039 ? 'commercial' : 'residential',
    axis: u,
    s
  };
}

// Continue a few frontages beyond the last enclosed block. The maximum
// reach includes the garden depth and fits the margin used by townPlan.
// The last dwelling remains inside the zone already excluded from farms.
export const townMargin = 600;
const approachTypes = new Set(['primary', 'secondary', 'tertiary', 'unclassified']);
export function townOutskirts(w, town, shape, transport, waters) {
  const blocks = [],
    taken = new Grid(190),
    limit = pad(shape.box, townMargin);
  const hazards = waters.filter(f => (f.surface === 'basin' || f.tags.waterway) && hits(limit, f.box));
  const obstacles = corridorIndex(hazards, limit, 140);
  const radius = (town.r * 1.47) ** 2;
  const streets = [];
  let crossings;
  const verge = 2.5;
  function clearPlot({ ps, box }) {
    return (
      !ps.some(p => !inside(p, limit) || dist2(p, town.p) > radius || land(w, ...p) < 0.004) &&
      !overlaps(ps, shape.p) &&
      !taken.test(box, e => overlaps(ps, e.ps)) &&
      clearOfCorridors(ps, box, obstacles)
    );
  }
  function gardens(road, origin, u, span, depth, id, s, progress) {
    const block = frontageStrip(
      road,
      add(origin, normal(u), verge),
      u,
      span,
      depth,
      id,
      s,
      0.81 + 0.36 * progress
    );
    block.layout = 'garden';
    block.roadOffset = verge;
    if (progress > 0.42 || road.tags.highway === 'unclassified' || road.tags.highway === 'residential')
      block.kind = 'residential';
    return block;
  }
  // A former track can grow a pair of short frontages of its own. Reserve
  // the whole lane before adding either row so it cannot divide other plots.
  function sideStreet(road, origin, u, span, id, s, progress) {
    const axis = unit(add(normal(u), u, (roll(s, 32) - 0.5) * 0.31));
    const len = 113 + roll(s, 33) * 112,
      width = Math.min(span - 4, 119);
    const mid = add(origin, axis, len * 0.5 + 8);
    const ps = rectangle(mid, axis, len - 6, width);
    const box = bounds(ps);
    if (!clearPlot({ ps, box })) return false;
    crossings ??= corridorIndex(
      transport.filter(f => f.from && f.to && hits(limit, f.box)),
      limit,
      140
    );
    if (!clearOfCorridors(ps, box, crossings)) return false;
    const end = add(origin, axis, len);
    let name = streetName(town.l, s);
    if (road.tags.name === name) name = streetName(town.l, s + 17);
    const lane = line(
      id + '/lane',
      [origin, end],
      { highway: 'residential', surface: 'asphalt', maxspeed: '30', name },
      { turningHead: end }
    );
    for (const side of [1, -1]) {
      const dir = side === 1 ? axis : [-axis[0], -axis[1]];
      const key = id + '/garden/' + side;
      blocks.push(gardens(lane, mid, dir, len - 11, width * 0.5 - verge, key, hash(key, s), progress * 0.7));
    }
    taken.add(box, { ps, box });
    streets.push(lane);
    return true;
  }
  for (const road of transport) {
    if (
      !(road.from === town.id || road.to === town.id) ||
      !approachTypes.has(road.tags.highway) ||
      road.tags.bridge ||
      road.tags.tunnel ||
      !hits(road.box, shape.box)
    )
      continue;
    const path = road.from === town.id ? road.p : road.p.slice().reverse();
    const prefix = town.id + '/outskirt/' + road.id;
    const seed = hash(prefix, town.s);
    const rural = road.tags.highway === 'unclassified';
    const reach = Math.min(townMargin - 80, town.r * (0.32 + 0.33 * roll(seed, 1)) * (rural ? 0.83 : 1));
    let fromEdge = null;
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1],
        b = path[i],
        len = dist(a, b);
      let start = 0;
      if (fromEdge === null) {
        if (contains(b, shape.p)) continue;
        for (let j = 0; j < shape.p.length; j++) {
          const hit = intersection(a, b, shape.p[j], shape.p[(j + 1) % shape.p.length]);
          if (hit) start = Math.max(start, len * hit.t);
        }
        if (!start) break;
        fromEdge = 0;
      }
      if (fromEdge >= reach || dist2(a, town.p) > radius) break;
      const along = unit(sub(b, a)),
        last = Math.min(len, start + reach - fromEdge);
      if (last - start > 54) {
        for (const side of [1, -1]) {
          const u = side === 1 ? along : [-along[0], -along[1]];
          const id = prefix + '/' + i + '/' + side;
          const rnd = random(hash(id, town.s));
          let left = start + rnd(3, 14);
          for (let k = 0; left + 48 <= last; k++) {
            const end = last - left < 173 ? last - rnd(1, 4) : left + rnd(84, 128);
            const span = end - left;
            const distance = fromEdge + (end + left) * 0.5 - start;
            const progress = distance / reach;
            const origin = add(a, along, left + span * 0.5);
            left = end + rnd(3, 23);
            if (rnd() < (rural ? 0.11 : 0.03) + progress * 0.48) continue;
            const key = id + '/' + k,
              s = hash(key, town.s);
            if (
              span > 95 &&
              progress < 0.81 &&
              roll(s, 31) < 0.32 &&
              sideStreet(road, origin, u, span, key, s, progress)
            )
              continue;
            const block = gardens(road, origin, u, span, rnd(45, 72), key, s, progress);
            if (!clearPlot(block)) continue;
            const { box } = block;
            taken.add(box, block);
            blocks.push(block);
          }
        }
      }
      fromEdge += len - start;
    }
  }
  return { blocks, streets };
}

// The transition from suburb to open countryside is not a larger disk.
// Follow a particular road away from the city, leave gaps, then populate
// narrow strips on either side. The resulting fronts use the usual lot rules.
export function roadSettlements(w, t, network, neighbours) {
  const taken = new Grid(255),
    blocks = [],
    streets = [];
  const roads = network.filter(f => f.approach || f.id.includes('/artery'));
  function strip(rd, origin, u, span, depth, id, s, density) {
    const block = frontageStrip(rd, origin, u, span, depth, id, s, density);
    const { ps, c, box } = block;
    if (taken.test(box, e => hits(box, e.box) && overlaps(ps, e.ps)) || land(w, ...c) < 0.01) return;
    const margin = Math.sqrt(span * span + depth * depth) * 0.54;
    if (metroOverlap(w, t, c, margin * 0.68) || neighbours.some(a => dist2(a.p, c) < (a.r * 1.57 + margin) ** 2))
      return;
    if (ps.some(p => land(w, ...p) < 0.001)) return;
    taken.add(box, block);
    blocks.push(block);
  }
  for (const rd of roads) {
    const id = rd.id + '/strip',
      d = length(rd.p);
    for (let j = 0; j < Math.ceil(d / 172); j++) {
      const seed = hash(id + '/' + j, t.s),
        r = random(seed);
      const a = j * 172 + r(2, 20),
        b = Math.min(d - 4, a + r(90, 151));
      if (b - a < 55) continue;
      const left = along(rd.p, a),
        right = along(rd.p, b),
        m = along(rd.p, (a + b) * 0.5);
      if (dist2(m, t.p) < 12900 ** 2 || land(w, ...m) < 0.013) continue;
      const strength =
        noise(t.s + 582, m[0] / 790, m[1] / 790) * 0.49 + noise(t.s + 583, m[0] / 283, m[1] / 283) * 0.16;
      if (strength < (rd.approach ? -0.1 : 0.045) || metroOverlap(w, t, m, 65)) continue;
      const u = unit(sub(right, left));
      for (const sign of [1, -1]) {
        if (r() > 0.625 + strength) continue;
        const dir = sign === 1 ? u : [-u[0], -u[1]];
        const origin = add(m, normal(dir), 7.4);
        strip(rd, origin, dir, b - a, r(43, 70), id + '/' + j + '/' + sign, hash(id + sign, seed), r(0.76, 1.04));
      }
      // A local lane off the through road serves an older cottage cluster.
      if (r() > 0.153 || strength < 0.08) continue;
      const direction = Math.atan2(u[1], u[0]) + r.pick([-1, 1]) * r(1.16, 1.98),
        axis = dir(direction);
      const depth = r(113, 268),
        end = add(m, axis, depth),
        mid = add(m, axis, depth * 0.56);
      if (land(w, ...end) < 0.014 || metroOverlap(w, t, mid, depth * 0.55)) continue;
      const side = id + '/' + j + '/lane',
        count = blocks.length;
      const lane = line(side, [m, end], {
        highway: 'residential',
        name: streetName(t.l, seed),
        surface: 'asphalt',
        maxspeed: '30'
      });
      for (const sign of [1, -1]) {
        const u = sign === 1 ? axis : [-axis[0], -axis[1]];
        strip(
          lane,
          add(mid, normal(u), 5),
          u,
          depth * 0.72,
          49,
          side + '/' + sign,
          hash(side + sign, seed),
          0.797
        );
      }
      if (blocks.length > count) streets.push(lane);
    }
  }
  return { blocks, streets };
}
