import {
  contains,
  lerp,
  sub,
  dist,
  dist2,
  dot,
  normal,
  unit,
  area,
  intersection,
  pad,
  bounds,
  hits,
  Grid,
  key,
  line,
  point,
  along,
  segDist2
} from './math.js';

export function segments(fs, step = 130, limit = null) {
  const grid = new Grid(step),
    all = [];
  for (const f of fs) {
    let d = 0;
    for (let i = 1; i < f.p.length; i++) {
      const a = f.p[i - 1],
        b = f.p[i],
        size = dist(a, b);
      if (size > 0.00001) {
        const box = bounds([a, b]);
        if (!limit || hits(box, limit)) {
          const item = { a, b, box, d, size, i, f };
          all.push(item);
          grid.add(box, item);
        }
      }
      d += size;
    }
  }
  return { grid, all };
}
// The generated subway references identify independent tunnel services.
// Clipped sections and station nodes retain the same service reference.
export function subwayService(f) {
  const t = f.tags;
  if (!((t.railway === 'subway' && t.tunnel === 'yes') || (t.railway === 'station' && t.station === 'subway')))
    return '';
  return 'subway/' + (t.layer || '-2') + '/' + (t.ref || f.parent || f.id.split(/[:#]|\/stop/)[0]);
}
function crosses(f, g) {
  if ((f.tags.tunnel === 'yes' || g.tags.tunnel === 'yes') && (f.tags.layer || '0') !== (g.tags.layer || '0'))
    return false;
  if (f.tags.aeroway || g.tags.aeroway) return !!(f.tags.aeroway && g.tags.aeroway);
  if (f.tags.waterway || g.tags.waterway) return !!(f.tags.waterway && g.tags.waterway);
  if (f.tags.highway === 'motorway_link' || g.tags.highway === 'motorway_link') return false;
  if (f.tags.railway || g.tags.railway) return true;
  if (f.tags.highway === 'motorway' || g.tags.highway === 'motorway') {
    return f.tags.highway === 'motorway' && g.tags.highway === 'motorway';
  }
  return true;
}
// At a slip tip the incoming and outgoing bearings must agree on the
// direction of travel. Ordinary junctions support turns in either direction.
export function motorwayConflict(a, b, c, from, to) {
  if (!from || !to) return false;
  if (from === 'motorway' && to === 'motorway') return a === c;
  return (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]) < 0;
}
// Node a set of lines without changing their direction, identities or input arrays.
export function nodeLines(lines, { planar = false, limit = null, spacers = [] } = {}) {
  const splits = new Map(),
    crossings = new Map(),
    grid = new Grid(planar ? 230 : 83);
  function push(s, t, p) {
    if (t < 1e-8 || t > 1 - 1e-8) return;
    let buckets = splits.get(s.f);
    if (!buckets) {
      buckets = [];
      splits.set(s.f, buckets);
    }
    (buckets[s.i] ??= []).push([t, p]);
  }
  for (const f of lines) {
    for (let i = 1; i < f.p.length; i++) {
      const a = f.p[i - 1],
        b = f.p[i],
        box = bounds([a, b]);
      if ((limit && !hits(box, limit)) || dist2(a, b) < 1e-11) continue;
      const s = { a, b, box, f, i };
      for (const g of grid.query(box)) {
        if ((f === g.f && i - g.i <= 1) || !hits(g.box, box)) continue;
        const hit = intersection(a, b, g.a, g.b);
        if (!hit) continue;
        const { t, u, p } = hit;
        if (!planar) {
          if (
            (f.tags.railway === 'subway' || g.f.tags.railway === 'subway') &&
            subwayService(f) !== subwayService(g.f)
          )
            continue;
          // A slip road can end on an existing avenue between two vertices.
          // Interior crossings along it never create extra turns.
          const terminal = (s, v) =>
            s.f.tags.highway === 'motorway_link' &&
            ((s.i === 1 && v < 1e-7) || (s.i === s.f.p.length - 1 && v > 1 - 1e-7));
          const ramp = (terminal(s, t) && g.f.tags.highway) || (terminal(g, u) && f.tags.highway);
          if (!ramp && !crosses(f, g.f)) continue;
          const endpoint = t < 1e-7 || t > 1 - 1e-7 || u < 1e-7 || u > 1 - 1e-7;
          if (!endpoint && (f.tags.layer || '0') !== (g.f.tags.layer || '0')) continue;
          if ((f.tags.highway && g.f.tags.railway) || (g.f.tags.highway && f.tags.railway)) {
            // A bridge endpoint may meet the next stretch of road at grade,
            // but it must not create a crossing with a track underneath.
            if (
              (f.tags.layer || '0') !== (g.f.tags.layer || '0') ||
              [f, g.f].some(h => h.tags.bridge === 'yes' || h.tags.tunnel === 'yes')
            )
              continue;
            const road = f.tags.highway ? f.tags : g.f.tags;
            const nonMotor =
              ['path', 'footway', 'cycleway', 'pedestrian', 'steps'].includes(road.highway) ||
              road.motor_vehicle === 'no' ||
              road.vehicle === 'no';
            const id = 'crossing/' + key(p);
            // Adjoining ways and rail vertices can meet more than once.
            // A shared carriageway takes precedence over a joining path.
            if (!crossings.has(id) || !nonMotor)
              crossings.set(id, point(id, p, { railway: nonMotor ? 'crossing' : 'level_crossing' }));
          }
        }
        push(s, t, p);
        push(g, u, p);
      }
      grid.add(box, s);
    }
  }
  for (const marker of spacers) {
    const p = marker.p ? marker.p[0] : marker;
    for (const s of grid.query(pad(bounds([p]), 0.02)))
      if (segDist2(p, s.a, s.b) < 0.0001) {
        if (marker.tags?.railway === 'switch') {
          if (!s.f.tags.railway || (marker.tags.layer || '0') !== (s.f.tags.layer || '0')) continue;
        } else if (marker.tags && subwayService(marker) !== subwayService(s.f)) continue;
        const t = dist(s.a, p) / dist(s.a, s.b);
        push(s, t, p);
      }
  }
  const noded = lines.map(f => {
    const s = splits.get(f);
    if (!s) return f;
    const ps = [f.p[0]];
    for (let i = 1; i < f.p.length; i++) {
      if (s[i]) for (const [, p] of s[i].sort((a, b) => a[0] - b[0])) if (dist2(p, ps.at(-1)) > 1e-7) ps.push(p);
      if (dist2(f.p[i], ps.at(-1)) > 1e-7) ps.push(f.p[i]);
    }
    return { ...f, p: ps };
  });
  return { lines: noded, crossings: [...crossings.values()] };
}
// Half-edge walk. A bounded face has positive area in screen coordinates.
export function faces(lines, limit) {
  const split = nodeLines(lines, { planar: true, limit }).lines;
  const vertices = new Map(),
    edges = [],
    seen = new Set();
  const vertex = p => {
    const id = key(p, 100);
    if (!vertices.has(id)) vertices.set(id, { id, p, out: [] });
    return vertices.get(id);
  };
  for (const f of split)
    for (let i = 1; i < f.p.length; i++) {
      const p = f.p[i - 1],
        q = f.p[i];
      if (limit && !hits(bounds([p, q]), limit)) continue;
      const a = vertex(p),
        b = vertex(q),
        k = a.id < b.id ? a.id + '|' + b.id : b.id + '|' + a.id;
      if (a === b || seen.has(k)) continue;
      seen.add(k);
      const fw = { a, b, f },
        bw = { a: b, b: a, f };
      fw.rev = bw;
      bw.rev = fw;
      a.out.push(fw);
      b.out.push(bw);
      edges.push(fw, bw);
    }
  // Prune spurs before walking so an unconnected branch cannot make a slit.
  const open = Array.from(vertices.values()).filter(v => v.out.length === 1);
  for (const a of open) {
    if (a.out.length !== 1) continue;
    const e = a.out.pop();
    e.done = e.rev.done = true;
    const b = e.b;
    b.out.splice(b.out.indexOf(e.rev), 1);
    if (b.out.length === 1) open.push(b);
  }
  for (const a of vertices.values()) {
    for (const e of a.out) e.angle = Math.atan2(e.b.p[1] - a.p[1], e.b.p[0] - a.p[0]);
    a.out
      .sort((a, b) => a.angle - b.angle)
      .forEach((e, i) => {
        e.index = i;
      });
  }
  const out = [];
  for (const start of edges)
    if (!start.done) {
      let cur = start;
      const ps = [],
        roads = [];
      do {
        cur.done = true;
        ps.push(cur.a.p);
        roads.push(cur.f);
        const choices = cur.b.out;
        cur = choices[(cur.rev.index + choices.length - 1) % choices.length];
      } while (!cur.done);
      if (cur === start && ps.length >= 3 && area(ps) > 50) out.push({ ps, roads });
    }
  return out;
}
function subpath(ps, cum, a, b) {
  const path = [along(ps, a)];
  for (let k = 1; k < ps.length; k++) if (cum[k] > a + 0.0001 && cum[k] < b - 0.0001) path.push(ps[k]);
  path.push(along(ps, b));
  return path;
}
// Intersect a polyline with the actual shoreline. Distances are measured
// along the road, so a winding route may cross the same lake several times.
function lakeSpans(f, basins) {
  const spans = [];
  for (const basin of basins) {
    if (!hits(f.box, basin.box)) continue;
    const ring = basin.p;
    let d = 0;
    for (let i = 1; i < f.p.length; i++) {
      const a = f.p[i - 1],
        b = f.p[i],
        length = dist(a, b);
      if (hits(bounds([a, b]), basin.box)) {
        const at = [0, 1];
        for (let j = 0; j < ring.length; j++) {
          const q = intersection(a, b, ring[j], ring[(j + 1) % ring.length]);
          if (q) at.push(q.t);
        }
        at.sort((a, b) => a - b);
        for (let j = 1; j < at.length; j++) {
          const lo = at[j - 1],
            hi = at[j];
          if (hi - lo > 1e-8 && contains(lerp(a, b, (lo + hi) / 2), ring))
            spans.push([d + lo * length - 8, d + hi * length + 8]);
        }
      }
      d += length;
    }
  }
  // Adjacent wet segments form one continuous span. Trimming just the
  // first segment can leave a road endpoint in the middle of a lake.
  const merged = [];
  for (const span of spans.sort((a, b) => a[0] - b[0])) {
    const last = merged.at(-1);
    if (last && span[0] <= last[1]) last[1] = Math.max(last[1], span[1]);
    else merged.push(span);
  }
  return merged;
}
export function lakesideStreets(streets, basins) {
  if (!basins.length) return streets;
  const out = [];
  for (const f of streets) {
    const local = ['residential', 'service', 'living_street', 'track', 'path', 'footway', 'cycleway'].includes(
      f.tags.highway
    );
    const cuts = lakeSpans(f, basins);
    if (!cuts.length) {
      out.push(f);
      continue;
    }
    const cum = [0];
    for (let i = 1; i < f.p.length; i++) cum.push(cum[i - 1] + dist(f.p[i - 1], f.p[i]));
    let previous = 0;
    function emit(end) {
      if (end - previous < 9) return;
      const p = subpath(f.p, cum, previous, end);
      const part = { ...f, id: f.id + '/lake/' + Math.round(previous * 1000), p, box: bounds(p) };
      if (f.works) {
        const k = cum.findIndex(s => s > previous + 0.0001);
        part.works = [null, ...f.works.slice(k, k + p.length - 1)];
        delete part.railBed;
      }
      out.push(part);
    }
    // A through-road can cross a lake. A cul-de-sac that would end over
    // open water must finish on the dry side of the shoreline instead.
    for (const [a, b] of cuts) {
      if (!local && a > 0 && b < cum.at(-1)) continue;
      emit(a);
      previous = Math.max(previous, b);
    }
    if (previous === 0) {
      out.push(f);
      continue;
    }
    emit(cum.at(-1));
  }
  return out;
}
function spanRanges(roads, rivers, limit, motorways) {
  const basins = rivers.filter(f => f.surface === 'basin');
  const barriers = rivers
    .filter(f => f.tags.waterway)
    .concat(motorways || roads.filter(f => f.tags.highway === 'motorway'));
  const spans = new Map(),
    hydro = segments(barriers, 195, limit);
  for (const f of roads) {
    if (f.tags.tunnel === 'yes' || f.tags.bridge === 'yes') continue;
    let d = 0;
    const ranges = basins.length ? lakeSpans(f, basins) : [];
    for (let i = 1; i < f.p.length; i++) {
      const a = f.p[i - 1],
        b = f.p[i],
        box = bounds([a, b]),
        l = dist(a, b);
      if (!limit || hits(limit, box))
        for (const s of hydro.grid.query(box)) {
          if (!hits(s.box, box) || s.f === f) continue;
          const hit = intersection(a, b, s.a, s.b);
          if (!hit) continue;
          const motorway = !!s.f.tags.highway;
          if (
            motorway &&
            (f.tags.highway === 'motorway' || dist(hit.p, f.p[0]) < 1 || dist(hit.p, f.p.at(-1)) < 1)
          )
            continue;
          const width = motorway ? 24 : s.f.widths ? s.f.widths[s.i] : Number(s.f.tags.width || 8);
          const sin = Math.max(0.17, Math.abs(dot(normal(unit(sub(a, b))), unit(sub(s.a, s.b)))));
          const half = (width * 0.5 + 5) / sin + 4,
            m = d + hit.t * l;
          ranges.push([m - half, m + half]);
        }
      d += l;
    }
    if (!ranges.length) continue;
    const merged = [];
    for (const [a, b] of ranges.sort((p, q) => p[0] - q[0])) {
      const last = merged.at(-1);
      if (last && a < last[1] + 7) last[1] = Math.max(last[1], Math.min(b, d));
      else merged.push([Math.max(a, 0), Math.min(b, d)]);
    }
    spans.set(f, merged);
  }
  return spans;
}
// Keep a single physical way in the source. Split just the deck for the
// bridge overlay or a topology export, preserving the two shared approaches.
export function splitBridges(roads, rivers, limit = null, motorways = null) {
  const spans = spanRanges(roads, rivers, limit, motorways),
    out = [];
  for (const f of roads) {
    if (!spans.has(f)) {
      out.push(f);
      continue;
    }
    const parts = spans.get(f),
      cum = [0];
    for (let i = 1; i < f.p.length; i++) cum.push(cum[i - 1] + dist(f.p[i - 1], f.p[i]));
    let prev = 0;
    const emit = (a, b, deck) => {
      if (b - a < 0.003) return;
      const extra = deck ? { bridge: 'yes', layer: '1' } : {};
      const id = f.id + (deck ? '/bridge/' : '/part/') + Math.round(a * 1000);
      const tags = { ...f.tags, ...extra };
      if (deck && tags.railway) {
        delete tags.cutting;
        delete tags.embankment;
      }
      out.push(line(id, subpath(f.p, cum, a, b), tags, { source: f.id, tier: f.tier }));
    };
    for (const [a, b] of parts) {
      emit(prev, a, false);
      emit(a, b, true);
      prev = b;
    }
    emit(prev, cum.at(-1), false);
  }
  return out;
}
