import {
  add,
  sub,
  dot,
  dir,
  unit,
  normal,
  dist,
  dist2,
  key,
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
import { Heap } from './path.js';
import { nodeLines, segments } from './topology.js';
import { land } from './terrain.js';
import { metroOverlap } from './growth.js';
import { streetName } from './names.js';

function positionOnCut(f, p) {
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
  return { at, len: d };
}
// Each block records the street that bounds each of its edges. Retain only
// lengths which serve a block or connect a side street to an occupied block.
function occupiedSpans(plan, blocks) {
  const local = new Map(),
    spans = new Map();
  for (const f of plan) local.set(f.id, f);
  function mark(f, p) {
    f = local.get(f.id);
    if (!f) return;
    const pos = positionOnCut(f, p);
    if (!pos) return;
    const { at, len: d } = pos;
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
// Join the ends of the original cuts to their parent streets. Construction
// costs only the metres removed by the frontage pass. A least-cost path to
// a real boundary street restores just the access needed by each group.
function retainAccess(parents, spans, usable) {
  // Collapse streets that are already connected. Most developed wards
  // need no new construction and never allocate a pathfinding graph.
  const outside = {},
    gaps = new Map();
  function root(a) {
    let x = a;
    while (x.parent) x = x.parent;
    if (a !== x) a.parent = x;
    return x;
  }
  function mark(f, d, v) {
    let marks = gaps.get(f);
    if (!marks) {
      marks = [];
      gaps.set(f, marks);
      const s = spans.get(f);
      if (s) marks.push([s.lo, s], [s.hi, s]);
    }
    marks.push([d, v]);
  }
  for (const [f, ends] of parents) {
    if (f.tags.highway === 'footway') continue;
    const span = spans.get(f);
    for (let j = 0; j < 2; j++) {
      const parent = ends[j];
      if (!parent || parent.tags.access === 'private') continue;
      let junction = outside;
      if (parents.has(parent)) {
        const p = spans.get(parent);
        junction = p;
        if (!p || p.lo > 0 || p.hi < p.len) {
          const pos = positionOnCut(parent, j ? f.p.at(-1) : f.p[0]);
          if (!pos) continue;
          if (!p || pos.at < p.lo - 0.01 || pos.at > p.hi + 0.01) {
            junction = {};
            mark(parent, pos.at, junction);
          }
        }
      }
      if (span && (j ? span.hi === span.len : !span.lo)) {
        const a = root(span),
          b = root(junction);
        if (a !== b) {
          if (a === outside) b.parent = a;
          else a.parent = b;
        }
      } else mark(f, j ? (span?.len ?? length(f.p)) : 0, junction);
    }
  }
  const destinations = new Set();
  for (const [f, span] of spans) if (f.tags.highway !== 'footway') destinations.add(root(span));
  destinations.delete(outside);
  if (!destinations.size) return;
  for (const [f, marks] of gaps) {
    if (marks.length < 2) continue;
    marks.sort((a, b) => a[0] - b[0]);
    for (let i = 1; i < marks.length; i++) {
      const [lo, a] = marks[i - 1],
        [hi, b] = marks[i],
        start = root(a),
        end = root(b);
      if (start === end) continue;
      const edge = { f, lo, hi };
      (start.next ??= []).push([end, edge]);
      (end.next ??= []).push([start, edge]);
    }
  }
  // Search outwards from each isolated group. Reaching any previously
  // restored link is enough. Most searches end at the first junction.
  outside.connected = true;
  for (const start of destinations) {
    if (start.connected) continue;
    const best = new Map([[start, 0]]);
    const queue = new Heap();
    queue.put({ at: start, cost: 0 }, 0);
    while (queue.items.length) {
      const visit = queue.pop(),
        { at, cost } = visit;
      if (best.get(at) !== cost) continue;
      if (at.connected) {
        for (let step = visit; step.via; step = step.prev) {
          const { f, lo, hi } = step.via;
          step.prev.at.connected = true;
          if (hi - lo <= 0.01) continue;
          const span = spans.get(f) || { lo, hi, len: length(f.p) };
          span.lo = Math.min(span.lo, lo);
          span.hi = Math.max(span.hi, hi);
          span.access = true;
          spans.set(f, span);
        }
        break;
      }
      for (const [to, edge] of at.next || []) {
        const next = cost + (edge.hi - edge.lo);
        if (next >= (best.get(to) ?? Infinity)) continue;
        if (edge.hi - edge.lo > 0.01 && !usable(edge.f, edge.lo, edge.hi)) continue;
        best.set(to, next);
        queue.put({ at: to, cost: next, prev: visit, via: edge }, next);
      }
    }
  }
}
export function trimLocalStreets(plan, blocks, extra, parents, usable) {
  const spans = occupiedSpans(plan, blocks);
  if (!spans.size) return [];
  let clipped = spans.size < plan.length;
  for (const span of spans.values()) {
    let { lo, hi, len } = span;
    if (lo < 85) lo = 0;
    if (len - hi < 85) hi = len;
    if (lo > 0 && hi < len) {
      if (lo < len - hi) lo = 0;
      else hi = len;
    }
    span.lo = lo;
    span.hi = hi;
    if (lo > 0 || hi < len) clipped = true;
  }
  if (clipped) retainAccess(parents, spans, (f, lo, hi) => usable(f, frontagePath(f.p, lo, hi)));
  const result = [];
  for (const f of plan) {
    const span = spans.get(f);
    if (!span) continue;
    const { lo, hi, len } = span;
    if (lo === 0 && hi === len) {
      if (span.access && f.tags.oneway) {
        const tags = { ...f.tags };
        delete tags.oneway;
        result.push({ ...f, tags });
      } else result.push(f);
      continue;
    }
    const ps = frontagePath(f.p, lo, hi);
    const tags = { ...f.tags };
    if (tags.highway === 'tertiary') tags.highway = 'residential';
    result.push({ ...f, tags, p: ps, box: bounds(ps) });
    delete tags.oneway;
    if (!span.access && tags.highway === 'residential' && roll(hash(f.id), 4) < 0.55)
      extra.push(point(f.id + '/end', lo ? ps[0] : ps.at(-1), { highway: 'turning_circle' }, { detail: 15 }));
  }
  return result;
}

// A collector can survive the frontage pass purely because of its road
// class, and retain a whole loop around empty fields. Consider connected
// groups of such cuts together. A developed side street always protects
// its parent, even when the parent has no front doors of its own.
export function pruneVacantStreets(streets, blocks, parents) {
  const vacant = new Set(
    streets.filter(f => parents.has(f) && !f.turningHead && !f.tags.bridge && !f.tags.tunnel)
  );
  for (const b of blocks) {
    if (b.kind === 'open' || b.kind === 'meadow') continue;
    for (const f of b.roads) vacant.delete(f);
  }
  if (!vacant.size) return streets;
  const children = new Map();
  for (const f of streets)
    for (const parent of parents.get(f) || []) {
      if (!vacant.has(parent)) continue;
      if (!children.has(parent)) children.set(parent, []);
      children.get(parent).push(f);
    }
  const remove = new Set(),
    seen = new Set();
  for (const start of vacant) {
    if (seen.has(start)) continue;
    const group = [start],
      edges = new Set();
    seen.add(start);
    let required = false;
    const visit = g => {
      if (seen.has(g)) return;
      seen.add(g);
      group.push(g);
    };
    for (const f of group) {
      for (const child of children.get(f) || []) {
        if (vacant.has(child)) visit(child);
        else required = true;
      }
      for (const parent of parents.get(f)) {
        if (!parent) continue;
        if (vacant.has(parent)) visit(parent);
        else if (parent.tags.oneway || parent.tags.access === 'private') required = true;
        else edges.add(parent);
      }
    }
    if (required) continue;
    // Keep through links between different avenues. Only remove a return
    // loop when the remaining two-way streets already meet directly.
    const roads = [...edges];
    if (roads.length > 1 && !roads.some(h => roads.every(g => h === g || parents.get(g)?.includes(h)))) continue;
    for (const f of group) remove.add(f);
  }
  return remove.size ? streets.filter(f => !remove.has(f)) : streets;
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

// One-way choices are made when a block is first divided. Later frontage,
// river and shoreline cuts can remove the street that supplied an exit.
// Resolve the final public ends on the complete plan, before any view clip.
export function balanceStreetEnds(plan, approaches) {
  const usable = f => {
    const t = f.tags;
    return (
      t.highway &&
      !['path', 'footway', 'cycleway', 'steps', 'pedestrian', 'track', 'motorway', 'motorway_link'].includes(
        t.highway
      ) &&
      !['private', 'customers', 'no'].includes(t.access) &&
      t.motor_vehicle !== 'no' &&
      t.vehicle !== 'no'
    );
  };
  const choices = plan.filter(
    f =>
      (f.tags.oneway === 'yes' || (f.turningHead && length(f.p) < 15)) &&
      ['residential', 'living_street'].includes(f.tags.highway) &&
      usable(f)
  );
  if (!choices.length) return;
  const limit = pad(bounds(choices.flatMap(f => [f.p[0], f.p.at(-1)])), 0.01);
  const grid = segments([...plan, ...approaches].filter(usable), 180, limit).grid;
  function connected(f, p, departure) {
    return grid.test(pad(bounds([p]), 0.01), g => {
      const road = g.f;
      if (road === f || road.id === f.id || segDist2(p, g.a, g.b) > 0.000001) return false;
      if (
        (road.tags.layer || '0') !== (f.tags.layer || '0') &&
        dist2(p, g.a) > 0.000001 &&
        dist2(p, g.b) > 0.000001
      )
        return false;
      if (road.tags.oneway !== 'yes') return true;
      return dist2(p, departure ? g.b : g.a) > 0.000001;
    });
  }
  // A shore cut can leave less than a turning circle's diameter between
  // two footpaths. Check the entire stub for an intervening vehicle junction.
  for (const f of choices) {
    if (!f.turningHead || length(f.p) >= 15) continue;
    const joined = f.p.some(
      (b, i) =>
        i &&
        grid.test(pad(bounds([f.p[i - 1], b]), 0.01), g => {
          if (g.f.id === f.id || (g.f.tags.layer || '0') !== (f.tags.layer || '0')) return false;
          const a = f.p[i - 1];
          return intersection(a, b, g.a, g.b) || segDist2(a, g.a, g.b) < 1e-6 || segDist2(b, g.a, g.b) < 1e-6;
        })
    );
    if (joined) continue;
    f.tags = { highway: 'footway', surface: f.tags.surface, ...(f.tags.name && { name: f.tags.name }) };
    delete f.turningHead;
  }
  // The first repair also supplies the missing direction for the other
  // arms. Prefer the shortest local street and retain every valid one-way.
  for (const f of choices.sort((a, b) => length(a.p) - length(b.p))) {
    if (f.tags.oneway !== 'yes') continue;
    if (connected(f, f.p[0], false) && connected(f, f.p.at(-1), true)) continue;
    f.tags = { ...f.tags };
    delete f.tags.oneway;
  }
}

// A zoning edge can leave a turning head in the woods, or two empty streets
// running out to an acute point and doubling back. Prune the unserved ends
// on the real junction graph. Never trade an inhabited frontage, footpath
// or necessary through connection for a cleaner-looking outline.
export function retireEmptyEnds(plan, blocks, approaches, limit, hill) {
  const rural = new Set(),
    front = new Set();
  for (const b of blocks) {
    const owners = b.kind === 'open' || b.kind === 'meadow' ? rural : front;
    for (const f of b.roads) owners.add(f.id);
  }
  const candidates = plan.filter(
    f =>
      rural.has(f.id) &&
      !f.bank &&
      !f.tags.bridge &&
      !f.tags.tunnel &&
      !f.tags.access &&
      (f.id.endsWith('/s') || f.id.includes('/spine/')) &&
      ['residential', 'living_street', 'tertiary', 'secondary', 'service'].includes(f.tags.highway)
  );
  if (!candidates.length) return plan;
  const spans = occupiedSpans(candidates, blocks),
    trim = new Map();
  for (const f of candidates) {
    const reach = spans.get(f),
      len = reach?.len ?? length(f.p);
    // A coast cut can leave only part of an occupied side. When its
    // original corners no longer identify a span, keep the dry fragment.
    if (front.has(f.id) && (!reach || reach.hi - reach.lo < 1)) continue;
    if (!reach || reach.lo > 1 || reach.hi < len - 1) trim.set(f, { lo: 0, hi: len, len, reach });
  }
  if (!trim.size) return plan;
  // Only streets touching an unserved end can prevent its removal.
  // Include nearby blocks for the alternative-route check. A missing
  // long detour conservatively leaves the original corner in place.
  const edge = new Grid(160);
  function include(box) {
    const reach = pad(box, 112);
    edge.add(reach, reach);
  }
  for (const [f, { reach, len }] of trim) {
    if (!reach) include(f.box);
    else {
      if (reach.lo > 1) include(bounds(frontagePath(f.p, 0, reach.lo)));
      if (reach.hi < len - 1) include(bounds(frontagePath(f.p, reach.hi, len)));
    }
  }
  const junctions = new Map();
  function vertex(p) {
    const id = key(p, 100);
    if (!junctions.has(id)) junctions.set(id, { p, arms: new Set() });
    return junctions.get(id);
  }
  const streets = [...plan, ...approaches].filter(
    f => f.tags.highway && f.kind === 'line' && hits(f.box, limit) && edge.test(f.box, box => hits(box, f.box))
  );
  const { lines } = nodeLines(streets, { limit });
  for (let k = 0; k < lines.length; k++) {
    const f = streets[k],
      points = lines[k].p,
      span = trim.get(f),
      t = f.tags;
    const through =
      !t.oneway &&
      !t.access &&
      !t.bridge &&
      !t.tunnel &&
      !t.motorroad &&
      !t.vehicle &&
      !t.motor_vehicle &&
      !t.foot &&
      !t.bicycle &&
      ['residential', 'living_street', 'unclassified', 'tertiary', 'secondary', 'primary', 'service'].includes(
        t.highway
      );
    let a = vertex(points[0]),
      lo = 0;
    for (let i = 1; i < points.length; i++) {
      const b = vertex(points[i]),
        hi = lo + dist(points[i - 1], points[i]);
      if (a !== b) {
        const empty = span && (!span.reach || hi <= span.reach.lo + 0.02 || lo >= span.reach.hi - 0.02);
        const e = { a, b, lo, hi, span: empty ? span : null, through };
        a.arms.add(e);
        b.arms.add(e);
      }
      a = b;
      lo = hi;
    }
  }
  const opposite = (e, v) => (e.a === v ? e.b : e.a);
  const bareEnd = (e, v) => e.span && (v === e.a ? e.lo <= e.span.lo + 0.02 : e.hi >= e.span.hi - 0.02);
  // At an acute return, follow each empty arm to its next junction or
  // frontage. Otherwise every bend shortens the return and counts against
  // the alternative. Keep the local comparison for ordinary corners and
  // hillside switchbacks, where a shorter route may be much steeper.
  function follow(v, edge, sharp) {
    let end = opposite(edge, v),
      metres = edge.hi - edge.lo;
    while (sharp && !hill && end.arms.size === 2 && inside(end.p, limit)) {
      const [a, b] = end.arms,
        next = a === edge ? b : a;
      if (next.span !== edge.span) break;
      metres += next.hi - next.lo;
      edge = next;
      end = opposite(edge, end);
    }
    return { end, edge, metres };
  }
  // Preserve both directions if this is the only way around a barrier.
  // Shortcuts to bypass a one-way or restricted road also stay in place.
  function alternative(v, a, b, sharp) {
    const left = follow(v, a, sharp),
      right = follow(v, b, sharp),
      route = left.metres + right.metres;
    // Keep ordinary grid corners unless there is a shorter public route
    // between the two arms. Acute returns warrant a small detour.
    const max = Math.min(4300, sharp ? route * 1.4 + 60 : route * 0.98);
    const heap = new Heap(),
      best = new Map([[left.end, 0]]);
    heap.put(left.end, 0);
    while (heap.items.length) {
      const n = heap.pop();
      if (n === right.end) return true;
      for (const e of n.arms) {
        if (!e.through || e === left.edge || e === right.edge) continue;
        const next = opposite(e, n),
          d = best.get(n) + e.hi - e.lo;
        if (d > max || d >= (best.get(next) ?? Infinity)) continue;
        best.set(next, d);
        heap.put(next, d);
      }
    }
    return false;
  }
  const ends = [];
  const check = v => {
    if (v.arms.size > 0 && v.arms.size <= 2 && inside(v.p, limit)) ends.push(v);
  };
  for (const v of junctions.values()) check(v);
  let changed = false;
  for (const v of ends) {
    const [a, b] = v.arms;
    if (!a || !bareEnd(a, v)) continue;
    if (b) {
      if (!bareEnd(b, v) || a.span === b.span || !a.through || !b.through) continue;
      const u = unit(sub(opposite(a, v).p, v.p)),
        w = unit(sub(opposite(b, v).p, v.p));
      const bend = dot(u, w);
      if (bend < -0.04 || !alternative(v, a, b, bend > 0.78)) continue;
    }
    for (const edge of v.arms) {
      if (edge.a === v) edge.span.lo = edge.hi;
      else edge.span.hi = edge.lo;
      const other = opposite(edge, v);
      other.arms.delete(edge);
      check(other);
    }
    v.arms.clear();
    changed = true;
  }
  if (!changed) return plan;
  const result = [];
  for (const f of plan) {
    const span = trim.get(f);
    // A millimetre of overshoot can straddle two routing keys.
    if (!span || (span.lo === 0 && span.hi === span.len)) {
      result.push(f);
      continue;
    }
    if (span.hi - span.lo < 0.05) continue;
    const p = frontagePath(f.p, span.lo, span.hi);
    const part = { ...f, p, box: bounds(p) };
    if (part.turningHead && span.hi < span.len - 0.02) delete part.turningHead;
    result.push(part);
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
