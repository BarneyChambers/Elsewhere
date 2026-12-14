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

// The transition from suburb to open countryside is not a larger disk.
// Follow a particular road away from the city, leave gaps, then populate
// narrow strips on either side. The resulting fronts use the usual lot rules.
export function roadSettlements(w, t, network, neighbours) {
  const taken = new Grid(255),
    blocks = [],
    streets = [];
  const empty = { id: 'unused', tags: {} };
  const roads = network.filter(f => f.approach || f.id.includes('/artery'));
  function strip(rd, origin, u, span, depth, id, s, density) {
    const n = normal(u),
      c = add(origin, n, depth * 0.5),
      ps = rectangle(c, u, span, depth),
      box = bounds(ps);
    if (taken.test(box, e => hits(box, e.box) && overlaps(ps, e.ps)) || land(w, ...c) < 0.01) return;
    const margin = Math.sqrt(span * span + depth * depth) * 0.54;
    if (metroOverlap(w, t, c, margin * 0.68) || neighbours.some(a => dist2(a.p, c) < (a.r * 1.57 + margin) ** 2))
      return;
    if (ps.some(p => land(w, ...p) < 0.001)) return;
    const block = {
      id,
      ps,
      roads: [rd, empty, empty, empty],
      box,
      c,
      A: span * depth,
      density,
      fringe: density - 0.25,
      kind: roll(s, 5) < 0.039 ? 'commercial' : 'residential',
      axis: u,
      s
    };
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
