import { driveable } from './traffic-rules.js';
import { structureAt } from './grade.js';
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

// Paving ends at the kerb. The passenger's walk continues across the
// parking lane to a specific point on the host street. Use the full walk
// for routing, export and clearance without painting over the street.
export function walkConnection(f) {
  if (!f.roadAnchor || dist2(f.p.at(-1), f.roadAnchor) < 1e-8) return f;
  const p = [...f.p, f.roadAnchor];
  return { ...f, p, box: bounds(p) };
}

// Split long corridors on fixed world vertices before detecting spans. A bridge
// anywhere on a section is then visible to every query touching that section.
export function sections(f) {
  if (!f.works && f.box[2] - f.box[0] < 5350 && f.box[3] - f.box[1] < 5350) return [f];
  const out = [];
  // Vertical profiles belong to the original chain. Export the structures
  // as regular connected ways before bridge clipping inserts more vertices.
  const base = f.works ? { tier: f.tier, from: f.from, to: f.to, kind: f.kind } : f;
  let start = 0,
    d = 0;
  for (let i = 1; i < f.p.length; i++) {
    d += dist(f.p[i - 1], f.p[i]);
    const work = f.works?.[i];
    if (d >= 4050 || i === f.p.length - 1 || (f.works && work !== f.works[i + 1])) {
      const ps = f.p.slice(start, i + 1);
      const tags = work ? { ...f.tags, [work]: 'yes' } : f.tags;
      if (work === 'tunnel') tags.layer = '-1';
      if (work === 'bridge') tags.layer = '1';
      out.push({ ...base, tags, id: f.id + ':' + start, p: ps, box: bounds(ps), parent: f.id });
      start = i;
      d = 0;
    }
  }
  return out;
}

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
// Mainline alignments retain a complete height profile between stations.
// Several may use the exact same approach before they diverge. Represent
// that span once in the map and keep each railway line as a member.
export function physicalMainlines(lines) {
  const groups = new Map();
  for (const f of lines) {
    const t = f.tags;
    if (t.railway !== 'rail' || t.usage !== 'main') continue;
    const last = f.p.length - 1;
    for (const i of last === 1 ? [1] : [1, last]) {
      const a = key(f.p[i - 1]),
        b = key(f.p[i]);
      const signature = [
        a < b ? a : b,
        a < b ? b : a,
        t.gauge,
        t.layer || 0,
        t.bridge,
        t.tunnel,
        t.cutting,
        t.embankment,
        f.works?.[i]
      ].join('/');
      if (!groups.has(signature)) groups.set(signature, []);
      groups.get(signature).push({ f, i });
    }
  }
  const cut = new Map(),
    shared = [];
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    // A pair of entirely coincident short sections has both ends in
    // common. The first endpoint may already have consumed this section.
    const matches = group.filter(({ f, i }) => !cut.has(f) || (cut.get(f)[0] < i && i <= cut.get(f)[1]));
    if (matches.length < 2) continue;
    matches.sort((a, b) => (a.f.id === b.f.id ? 0 : a.f.id < b.f.id ? -1 : 1));
    const { f, i } = matches[0],
      tags = { ...f.tags };
    delete tags.name;
    // On high ground the height profile samples one approach several
    // times. Keep all coincident samples up to the actual divergence.
    let count = 1;
    const step = ({ i, f }, n) => (i === 1 ? n : f.p.length - 1 - n);
    while (
      matches.every(m => {
        const j = step(m, count + 1),
          k = step(matches[0], count + 1);
        return (
          m.f.p[j] &&
          f.p[k] &&
          key(m.f.p[j]) === key(f.p[k]) &&
          (m.f.works?.[Math.max(j, step(m, count))] || null) ===
            (f.works?.[Math.max(k, step(matches[0], count))] || null)
        );
      })
    )
      count++;
    const railwayLines = matches.map(({ f, i }) => {
      const range = cut.get(f) || [0, f.p.length - 1];
      if (i === 1) range[0] = count;
      else range[1] = i - count;
      cut.set(f, range);
      return {
        id: f.parent || f.id,
        name: f.tags.name,
        // sections() numbers each grade section by its first vertex.
        section: f.parent ? Number(f.id.slice(f.parent.length + 1)) : 0,
        start: i === 1,
        reverse: key(f.p[i - 1]) !== key(matches[0].f.p[matches[0].i - 1])
      };
    });
    const start = i === 1 ? 0 : i - count;
    const lead = line(f.id + '/shared/' + i, f.p.slice(start, start + count + 1), tags, {
      tier: f.tier,
      railwayLines
    });
    if (f.railBed) lead.railBed = f.railBed.slice(start, start + count + 1);
    if (f.works) lead.works = [null, ...f.works.slice(start + 1, start + count + 1)];
    shared.push(lead);
  }
  if (!shared.length) return lines;
  const out = [];
  for (const f of lines) {
    if (!cut.has(f)) {
      out.push(f);
      continue;
    }
    const [a, b] = cut.get(f);
    if (a >= b) continue;
    const p = f.p.slice(a, b + 1),
      branch = { ...f, p, box: bounds(p) };
    if (f.railBed) branch.railBed = f.railBed.slice(a, b + 1);
    if (f.works) branch.works = [null, ...f.works.slice(a + 1, b + 1)];
    out.push(branch);
  }
  return out.concat(shared);
}

// Work from physical rails *after* grading and bridge cuts. Only a shared
// approach with distinct continuations of its own services can be a turnout.
// Neither a crossing nor multiple route memberships on one track suffice.
export function mainlineTurnouts(ways) {
  const ends = new Map();
  for (const f of ways) {
    const t = f.tags;
    if (t.railway !== 'rail' || t.usage !== 'main' || t.bridge || t.tunnel || Number(t.layer || 0)) continue;
    const lines = f.railwayLines?.map(l => l.id) || [f.parent || (f.source || f.id).split(':')[0]];
    for (const [p, next] of [[f.p[0], f.p[1]], [f.p.at(-1), f.p.at(-2)]]) {
      if (!next || key(p) === key(next)) continue;
      const id = key(p) + '/' + (t.gauge || '1435');
      if (!ends.has(id)) ends.set(id, []);
      ends.get(id).push({ p, lines, to: key(next), next });
    }
  }
  const markers = [];
  for (const [id, arms] of ends) {
    if (arms.length < 3) continue;
    for (const lead of arms) {
      const members = new Set(lead.lines);
      if (members.size < 2) continue;
      const exits = arms.filter(a => a.to !== lead.to && a.lines.some(l => members.has(l)));
      if (new Set(exits.map(a => a.to)).size < 2) continue;
      const lines = [...new Set(exits.flatMap(a => a.lines).filter(l => members.has(l)))].sort();
      if (lines.length < 2) continue;
      const approach = unit(sub(lead.next, lead.p));
      markers.push(point('rail/switch/' + id, lead.p, { railway: 'switch' }, { mainline: lines, approach }));
      break;
    }
  }
  return markers;
}

function passStructure(f) {
  return f?.pass && !f.pass.section && f.structure?.path && (f.tags.tunnel || f.tags.bridge);
}

// Only the actual abutments and tunnel mouths meet the surface. An end
// introduced by the fixed-length survey sections can still be mid-span.
function passEnd(f, p) {
  const path = f.structure.path;
  return (f.pass.entrance && dist2(path[0], p) < 1e-8) || (f.pass.exit && dist2(path.at(-1), p) < 1e-8);
}

// The generated subway references identify independent tunnel services.
// Clipped sections and station nodes retain the same service reference.
// A layer orders paint. Only a deliberately surveyed level separates
// coincident vertices. Ordinary bridges still join their approach roads.
export function levelAt(f, p) {
  // Survey sections can end in the middle of a long structure. Keep the
  // actual portals and abutments at street level, and join the rest only
  // at the same surveyed height, even at an exact shared XY vertex.
  if (passStructure(f)) {
    if (passEnd(f, p)) return 0;
    return Math.round(100 * structureAt(f.structure, p));
  }
  if (!f?.stratum) return 0;
  // Island profiles can turn above themselves. Key junctions by surveyed
  // altitude and leave the cartographic layer available for route snapping.
  if (f.isle && f.structure) return Math.round(100 * structureAt(f.structure, p));
  if (f.stratum.street?.some(q => dist2(q, p) < 1e-8)) return 0;
  return f.stratum.level;
}

export function subwayService(f) {
  const t = f.tags;
  if (!((t.railway === 'subway' && t.tunnel === 'yes') || (t.railway === 'station' && t.station === 'subway')))
    return '';
  return 'subway/' + (t.layer || '-2') + '/' + (t.ref || f.parent || f.id.split(/[:#]|\/stop/)[0]);
}
function crosses(f, g) {
  if (f.isle && g.isle && f.tags.highway && g.tags.highway) return true;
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
        // An exact shared endpoint is already noded. Nearly collinear ways
        // can otherwise acquire a false cut through cancellation in the
        // intersection ratio, even several centimetres past the shared end.
        // Rail crossings still need their point marker below.
        if (
          f.tags?.highway &&
          g.f.tags?.highway &&
          (dist2(a, g.a) === 0 || dist2(a, g.b) === 0 || dist2(b, g.a) === 0 || dist2(b, g.b) === 0)
        )
          continue;
        const hit = intersection(a, b, g.a, g.b);
        if (!hit) continue;
        const { t, u, p } = hit;
        if (!planar) {
          if (levelAt(f, p) !== levelAt(g.f, p)) continue;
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
        if (levelAt(marker, p) !== levelAt(s.f, p)) continue;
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
// Disconnected rings can sit inside another bounded face, for example
// where several inlets interrupt a street grid. The outer walk then covers
// the whole inner district a second time. Cut the surrounding face into
// simple polygons with two untagged planning edges. They never enter the
// street network, and the existing interior streets still bound their lots.
function partitionEnclaves(out, exteriors) {
  const groups = new Map();
  for (const { ps, size } of exteriors) {
    const box = bounds(ps);
    let parent,
      best = Infinity;
    for (const f of out) {
      const b = bounds(f.ps);
      if (b[0] > box[0] || b[1] > box[1] || b[2] < box[2] || b[3] < box[3]) continue;
      const a = area(f.ps);
      if (a <= size + 0.001 || a >= best || !contains(ps[0], f.ps)) continue;
      parent = f;
      best = a;
    }
    if (parent) {
      if (!groups.has(parent)) groups.set(parent, []);
      groups.get(parent).push(ps);
    }
  }
  const cuts = [];
  for (const [parent, holes] of groups) {
    const [x, y, r, b] = bounds(parent.ps);
    const reach = Math.hypot(r - x, b - y) + 1;
    // Parallel rays cannot cross. Use a local street bearing, and start
    // at opposite support points so the cuts cannot enter their own ring.
    const first = holes[0];
    let longest = 0,
      u;
    for (const [i, p] of first.entries()) {
      const q = first.at(i - 1);
      if (dist2(q, p) <= longest) continue;
      longest = dist2(q, p);
      u = unit(sub(p, q));
    }
    for (const hole of holes) {
      for (const sign of [-1, 1]) {
        const start = hole.reduce((a, p) => (sign * dot(sub(p, a), u) > 0 ? p : a));
        const end = [start[0] + sign * reach * u[0], start[1] + sign * reach * u[1]];
        let hit;
        for (const ring of [parent.ps, ...holes]) {
          if (ring === hole) continue;
          for (const [i, p] of ring.entries()) {
            const h = intersection(start, end, ring.at(i - 1), p);
            if (h && h.t > 0 && (!hit || h.t < hit.t)) hit = h;
          }
        }
        if (hit) cuts.push(line(parent.roads[0].id + '/partition/' + cuts.length, [start, hit.p], {}));
      }
    }
  }
  return cuts;
}
// Half-edge walk. A bounded face has positive area in screen coordinates.
export function faces(lines, limit, partition = true) {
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
  const out = [],
    exteriors = [];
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
      if (cur !== start || ps.length < 3) continue;
      const a = area(ps);
      if (a > 50) out.push({ ps, roads });
      else if (partition && a < -50) exteriors.push({ ps, size: -a });
    }
  if (exteriors.length > 1) {
    const cuts = partitionEnclaves(out, exteriors);
    if (cuts.length) return faces([...lines, ...cuts], limit, false);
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
function waterSpans(f, basins, margin = 8) {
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
            spans.push([d + lo * length - margin, d + hi * length + margin]);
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
    const cuts = waterSpans(f, basins);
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
function spanRanges(roads, rivers, limit, motorways, surveyMotorway) {
  const basins = rivers.filter(f => f.surface === 'basin');
  const barriers = rivers
    .filter(f => f.tags.waterway)
    .concat(motorways || roads.filter(f => f.tags.highway === 'motorway'));
  const spans = new Map(),
    hydro = segments(barriers, 195, limit);
  // Keep the original horizontal alignment for distances and bridge IDs.
  // Only a real crossing needs the motorway's vertical profile. Its bore
  // or viaduct already separates the roads, even across a section seam.
  let structures;
  function separated(f, p) {
    if (!surveyMotorway) return passStructure(f) && !passEnd(f, p);
    structures ??= new Map();
    if (!structures.has(f)) structures.set(f, surveyMotorway(f).filter(passStructure));
    return structures.get(f).some(g => !passEnd(g, p) &&
      g.p.some((b, i) => i && segDist2(p, g.p[i - 1], b) < 1e-8));
  }
  for (const f of roads) {
    if (f.tags.tunnel === 'yes' || f.tags.bridge === 'yes') continue;
    let d = 0;
    const ranges = basins.length ? waterSpans(f, basins) : [];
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
            (f.tags.highway === 'motorway' || dist(hit.p, f.p[0]) < 1 || dist(hit.p, f.p.at(-1)) < 1 ||
              separated(s.f, hit.p))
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
export function splitBridges(roads, rivers, limit = null, motorways = null, surveyMotorway = null) {
  const spans = spanRanges(roads, rivers, limit, motorways, surveyMotorway),
    out = [];
  for (const f of roads) {
    if (!spans.has(f)) {
      out.push(f);
      continue;
    }
    bridgeParts(f, spans.get(f), out);
  }
  return sharedDecks(out);
}

// A radial link may begin on the middle vertex of a crossing, almost
// parallel to the street already on it. Reuse the longer through deck.
// Do this before noding so the map, both routers and XML have one way.
// Only a two-way spur with the same physical junction and a coincident
// landing qualifies. Separate carriageways and stacked roads stay distinct.
function sharedDecks(parts) {
  const anchors = new Map(),
    edits = new Map();
  for (const f of parts) {
    if (!f.source || !f.tags.bridge || !driveable(f.tags) || f.tags.oneway || f.tags.access || f.p.length < 3)
      continue;
    for (const i of new Set([1, f.p.length - 2])) {
      const k = key(f.p[i]);
      if (!anchors.has(k)) anchors.set(k, []);
      anchors.get(k).push({ f, i });
    }
  }
  if (!anchors.size) return parts;
  for (let j = 0; j < parts.length; j++) {
    const f = parts[j];
    if (!f.source || !f.tags.bridge || !driveable(f.tags) || f.tags.oneway || f.tags.access || f.p.length !== 2)
      continue;
    for (const end of [0, 1]) {
      const a = f.p[end],
        b = f.p[1 - end];
      const at = j + (end ? -1 : 1),
        approach = parts[at];
      if (approach?.source !== f.source || approach.tags.bridge || parts[j + (end ? 1 : -1)]?.source === f.source)
        continue;
      if (dist2(a, b) < 8 ** 2) continue;
      for (const { f: host, i } of anchors.get(key(a)) || []) {
        if (host.tags.layer !== f.tags.layer || host.source === f.source) continue;
        const landing = [0, host.p.length - 1].find(k => Math.abs(i - k) === 1 && dist2(b, host.p[k]) < 1);
        if (landing === undefined) continue;
        const p = (edits.get(at) || approach).p.slice();
        p[end ? p.length - 1 : 0] = host.p[landing];
        edits.set(at, { ...approach, p, box: bounds(p) });
        edits.set(j, null);
        break;
      }
      if (edits.has(j)) break;
    }
  }
  return edits.size ? parts.map((f, j) => (edits.has(j) ? edits.get(j) : f)).filter(Boolean) : parts;
}

// Park links run straight between a gate and the central path junction.
// Leave 1.5 m of deck on each bank and never land a deck in the street
// or on that junction. A long crossing needs a separate regional bridge.
export function parkCrossing(f, banks) {
  const parts = waterSpans(f, banks, 1.5);
  if (!parts.length) return [f];
  const span = dist(f.p[0], f.p[1]);
  if (parts.some(([a, b]) => a < 1 || b > span - 1 || b - a > 28)) return [];
  const out = [];
  bridgeParts(f, parts, out);
  return out;
}

function bridgeParts(f, parts, out) {
  const cum = [0];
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
    const piece = line(id, subpath(f.p, cum, a, b), tags, { source: f.id, tier: f.tier });
    if (f.pass)
      Object.assign(piece, { pass: f.pass, structure: f.structure, parent: f.parent, from: f.from, to: f.to });
    if (f.railwayLines) piece.railwayLines = f.railwayLines;
    out.push(piece);
  };
  for (const [a, b] of parts) {
    emit(prev, a, false);
    emit(a, b, true);
    prev = b;
  }
  emit(prev, cum.at(-1), false);
}
