import { booleanRings, ringExterior, pieceFeature, subtractLand } from './geometry.js';
import { boxMid, hits, inside, lerp, dist2, area, segDist2, line, Grid, key } from './math.js';
import { levelAt, motorwayConflict, nodeLines, subwayService, walkConnection } from './topology.js';
import { VERSION } from './world.js';

export const ANCHOR = { lat: 50.63, lon: -30 };
const RAD = Math.PI / 180,
  R = 6378137;
export function projection(origin, anchor = ANCHOR) {
  const k = 1 / (R * Math.cos(anchor.lat * RAD)),
    phi = Math.asinh(Math.tan(anchor.lat * RAD));
  return p => [
    anchor.lon + ((p[0] - origin[0]) * k) / RAD,
    Math.atan(Math.sinh(phi - (p[1] - origin[1]) * k)) / RAD
  ];
}
// Liang-Barsky clips a line without fusing the two sides of a boundary.
function clipLine(ps, b) {
  const lines = [];
  let path = [];
  const done = () => {
    if (path.length >= 2) lines.push(path);
    path = [];
  };
  for (let j = 1; j < ps.length; j++) {
    const a = ps[j - 1],
      c = ps[j];
    let t0 = 0,
      t1 = 1;
    for (let i = 0; i < 2; i++) {
      const d = c[i] - a[i];
      if (d === 0) {
        if (a[i] < b[i] || a[i] > b[i + 2]) {
          t0 = 2;
          break;
        }
      } else {
        const x = (b[i] - a[i]) / d,
          y = (b[i + 2] - a[i]) / d;
        t0 = Math.max(t0, Math.min(x, y));
        t1 = Math.min(t1, Math.max(x, y));
      }
    }
    if (t1 <= t0) {
      done();
      continue;
    }
    const p = t0 ? lerp(a, c, t0) : a,
      q = t1 === 1 ? c : lerp(a, c, t1);
    if (path.length && dist2(p, path.at(-1)) > 1e-10) done();
    if (!path.length) path.push(p);
    path.push(q);
    if (t1 < 1) done();
  }
  done();
  return lines;
}
export function clipFeatures(features, b) {
  const out = [],
    rect = [
      [
        [b[0], b[1]],
        [b[2], b[1]],
        [b[2], b[3]],
        [b[0], b[3]],
        [b[0], b[1]]
      ]
    ];
  for (const f of features) {
    if (!hits(f.box, b)) continue;
    const contained = f.box[0] >= b[0] && f.box[1] >= b[1] && f.box[2] <= b[2] && f.box[3] <= b[3];
    if (f.kind === 'point') {
      // A station or waterfall can overlap the query with an extended
      // footprint even though the exported symbol lies outside the crop.
      if (inside(f.p[0], b)) out.push(f);
      continue;
    }
    if (f.kind === 'line') {
      if (contained) {
        out.push(f);
        continue;
      }
      clipLine(f.p, b).forEach((ps, i) => {
        const piece = line(f.id + (i ? '#' + i : ''), ps, f.tags, f.site ? { site: f.site } : undefined);
        if (f.airportId) piece.airportId = f.airportId;
        if (f.terminalId) piece.terminalId = f.terminalId;
        if (f.boardingPath) {
          const { gateId, standId, boardingId, headId, boardingPath } = f;
          Object.assign(piece, { gateId, standId, boardingId, headId, boardingPath });
        }
        if (f.railwayLines) piece.railwayLines = f.railwayLines;
        if (f.structure) piece.structure = f.structure;
        if (f.parish) piece.parish = f.parish;
        if (f.shire) piece.shire = f.shire;
        if (f.stratum) piece.stratum = f.stratum;
        if (f.transit) piece.transit = f.transit;
        if (f.port) piece.port = f.port;
        if (f.campus) piece.campus = f.campus;
        if (f.propertyId) piece.propertyId = f.propertyId;
        out.push(piece);
      });
    } else if (contained && !f.surface && f.p.length < 26) out.push(f);
    else {
      const clipped = booleanRings(ringExterior(f), [rect], 'intersect');
      clipped.forEach((rings, i) => {
        const a = pieceFeature(f, rings, i);
        if (a) out.push(a);
      });
    }
  }
  return out;
}
// Carto orders land cover by visible surface area. Clip underlying forest
// and fields so they cannot redraw through built-up land or waterways.
function eraseUnderlays(fs) {
  const mask = new Grid(400);
  for (const f of fs)
    if (
      f.kind === 'area' &&
      (f.aviation ||
        f.tags.aeroway === 'aerodrome' ||
        f.tags.landuse === 'military' ||
        f.tags.landuse === 'residential' ||
        f.tags.natural === 'water' ||
        f.tags.landuse === 'industrial' ||
        f.tags.landuse === 'commercial' ||
        f.tags.landuse === 'retail' ||
        f.tags.amenity ||
        f.tags.leisure === 'park' ||
        f.surface === 'estate')
    )
      mask.add(f.box, f);
  const result = [];
  for (const f of fs) {
    if (f.surface !== 'cover' && f.surface !== 'field') {
      result.push(f);
      continue;
    }
    const cover = mask.query(f.box).filter(e => hits(e.box, f.box));
    result.push(...subtractLand(f, cover));
  }
  return result;
}
function attachEntrances(fs) {
  const doors = new Map();
  for (const f of fs) {
    const id = f.tags.entrance
      ? (f.entranceFor ?? f.id.slice(0, -5))
      : f.tags.aeroway === 'gate'
        ? (f.terminalId ?? f.id.split('/gate')[0] + '/terminal')
        : null;
    if (!id) continue;
    if (!doors.has(id)) doors.set(id, []);
    doors.get(id).push(f.p[0]);
  }
  return fs.map(f => {
    const points = f.tags.building && doors.get(f.id);
    if (!points) return f;
    const ring = f.p.slice(),
      inserts = new Map();
    // At a crop boundary a door can be within rounding error of two edges.
    // Give it one owner. Snap the corner if the door is already at the vertex.
    for (const q of points) {
      let edge = -1,
        min = 0.0032 ** 2;
      for (let i = 0; i < ring.length; i++) {
        const d = segDist2(q, ring[i], ring[(i + 1) % ring.length]);
        if (d < min) {
          min = d;
          edge = i;
        }
      }
      if (edge < 0) continue;
      const next = (edge + 1) % ring.length;
      if (dist2(q, ring[edge]) < 0.005 ** 2) ring[edge] = q;
      else if (dist2(q, ring[next]) < 0.005 ** 2) ring[next] = q;
      else {
        if (!inserts.has(edge)) inserts.set(edge, []);
        inserts.get(edge).push(q);
      }
    }
    const p = [];
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i];
      p.push(a);
      if (inserts.has(i)) p.push(...inserts.get(i).sort((u, v) => dist2(a, u) - dist2(a, v)));
    }
    return { ...f, p };
  });
}
export function extract(world, b, { zoom = 19, anchor = ANCHOR, origin = boxMid(b) } = {}) {
  if (Math.abs(anchor.lon) > 179 || Math.abs(anchor.lat) > 83)
    throw new RangeError('Choose an anchor clear of the map edges');
  const clipped = eraseUnderlays(clipFeatures(world.query(b, zoom).map(walkConnection), b));
  const network = [],
    other = [];
  for (const f of clipped) {
    if (f.kind === 'line' && f.tags.railway !== 'platform_edge' &&
        (f.tags.highway || f.tags.railway || f.tags.waterway || f.tags.aeroway))
      network.push(f);
    else other.push(f);
  }
  const spacers = other.filter(
    f =>
      f.tags.railway === 'station' ||
      f.tags.railway === 'switch' ||
        f.tags.barrier === 'kerb' ||
      f.tags.highway === 'crossing' ||
      f.tags.highway === 'traffic_signals'
  );
  const { lines, crossings } = nodeLines(network, { spacers });
  const byId = new Map(attachEntrances(other).map(f => [f.id, f]));
  for (const f of lines.concat(crossings)) byId.set(f.id, f);
  const features = Array.from(byId.values()).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return {
    version: VERSION,
    generatorId: world.generatorId,
    seed: world.seed,
    bounds: b,
    origin,
    anchor,
    zoom,
    features
  };
}
// Both geographic formats use the same 10^-7 degree grid. Near the edge of
// an extract a valid polygon can fold back on itself after rounding. Clean
// integer rings before assigning OSM references or the GeoJSON winding order.
function geographicAreas(f, project) {
  const raw = [f.p, ...(f.holes || [])].map(ring =>
    ring.map(p => {
      const q = project(p);
      return [Math.round(q[0] * 1e7), Math.round(q[1] * 1e7)];
    })
  );
  const [ox, oy] = raw[0][0],
    parts = [];
  const decimal = ([x, y]) => [x / 1e7, y / 1e7];
  // Regular, fully contained lots are the common case. Clipping and boolean
  // land cover can generate small folds which require a full polygon union.
  const a = raw[0];
  if (raw.length === 1 && !f.surface && a.length <= 16 && simpleGridRing(a)) {
    if (area(a) < 0) a.reverse();
    return [[a.map(decimal)]];
  }
  const L = globalThis.ClipperLib,
    clipper = new L.Clipper(),
    tree = new L.PolyTree();
  clipper.StrictlySimple = true;
  clipper.PreserveCollinear = Boolean(f.tags.building);
  for (let i = 0; i < raw.length; i++) {
    const path = raw[i].map(([x, y]) => ({ X: x - ox, Y: y - oy }));
    if (!L.Clipper.Orientation(path)) path.reverse();
    if (!clipper.AddPath(path, i ? L.PolyType.ptClip : L.PolyType.ptSubject, true) && i === 0) return [];
  }
  if (
    !clipper.Execute(
      raw.length > 1 ? L.ClipType.ctDifference : L.ClipType.ctUnion,
      tree,
      L.PolyFillType.pftNonZero,
      L.PolyFillType.pftNonZero
    )
  )
    return [];
  for (const e of L.JS.PolyTreeToExPolygons(tree)) {
    const rings = [e.outer, ...e.holes].map((path, i) => {
      const points = path.map(p => decimal([p.X + ox, p.Y + oy]));
      if (area(points) > 0 !== (i === 0)) points.reverse();
      return points;
    });
    parts.push(rings);
  }
  return parts;
}
function simpleGridRing(p) {
  const n = p.length;
  if (n < 3 || Math.abs(area(p)) < 1) return false;
  const turn = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  for (let i = 0; i < n; i++) {
    const a = p[i],
      b = p[(i + 1) % n],
      c = p[(i + 2) % n];
    if (!turn(a, b, c) && (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]) <= 0) return false;
    for (let j = i + 2; j < n; j++) {
      if (!i && j === n - 1) continue;
      const x = p[j],
        y = p[(j + 1) % n];
      if (
        Math.max(x[0], y[0]) < Math.min(a[0], b[0]) ||
        Math.min(x[0], y[0]) > Math.max(a[0], b[0]) ||
        Math.max(x[1], y[1]) < Math.min(a[1], b[1]) ||
        Math.min(x[1], y[1]) > Math.max(a[1], b[1])
      )
        continue;
      if (turn(a, b, x) * turn(a, b, y) <= 0 && turn(x, y, a) * turn(x, y, b) <= 0) return false;
    }
  }
  return true;
}
function roundedCoord(project, p) {
  const [x, y] = project(p);
  return [Math.round(x * 1e7) / 1e7, Math.round(y * 1e7) / 1e7];
}
export function toGeoJSON(bundle) {
  const project = projection(bundle.origin, bundle.anchor);
  const map = p => roundedCoord(project, p),
    items = [];
  for (const f of bundle.features) {
    let type, coordinates;
    if (f.kind === 'point') {
      type = 'Point';
      coordinates = map(f.p[0]);
    } else if (f.kind === 'line') {
      type = 'LineString';
      coordinates = f.p.map(map).filter((p, i, list) => !i || dist2(p, list[i - 1]) > 0);
      if (coordinates.length < 2) continue;
    } else {
      const shapes = geographicAreas(f, project);
      if (!shapes.length) continue;
      for (const shape of shapes) for (const ring of shape) ring.push(ring[0]);
      type = shapes.length === 1 ? 'Polygon' : 'MultiPolygon';
      coordinates = shapes.length === 1 ? shapes[0] : shapes;
    }
    items.push({ type: 'Feature', id: f.id, properties: { ...f.tags }, geometry: { type, coordinates } });
  }
  return {
    type: 'FeatureCollection',
    generator: 'Elsewhere ' + bundle.version,
    generatorId: bundle.generatorId,
    synthetic: true,
    seed: bundle.seed,
    origin: bundle.origin,
    anchor: bundle.anchor,
    features: items
  };
}
function xmlEscape(s) {
  return String(s).replace(
    /[&<>"']/g,
    ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[ch]
  );
}
function xmlTags(tags) {
  let str = '';
  for (const [k, v] of Object.entries(tags))
    if (v !== null && v !== undefined && v !== '')
      str += '<tag k="' + xmlEscape(k) + '" v="' + xmlEscape(v) + '"/>';
  return str;
}
// IDs are positive, consecutive, local to this file, and ordered by object type.
// They never refer to real OSM objects. Do not merge or upload generated data.
export function toOSM(bundle) {
  const project = projection(bundle.origin, bundle.anchor);
  const nodes = [],
    ways = [],
    relations = [],
    lookup = new Map();
  // Different tunnels can have the same projected point, especially at a
  // crop edge. Share a node only within a service or at an explicit switch.
  const railRoutes = new Map(),
    switches = new Set(),
    slipTips = new Set();
  for (const f of bundle.features) {
    for (const route of f.railwayLines || []) {
      if (!railRoutes.has(route.id)) railRoutes.set(route.id, { name: route.name, parts: [] });
    }
    if (f.tags.railway === 'switch' && Number(f.tags.layer) < 0) switches.add(f.tags.layer + '/' + key(f.p[0]));
    if (f.kind === 'line' && f.tags.highway === 'motorway_link') {
      slipTips.add(key(f.p[0]));
      slipTips.add(key(f.p.at(-1)));
    }
  }
  function node(p, tags, projected = false, service = '', layer) {
    if (switches.size && (service || tags?.railway === 'switch') && switches.has(layer + '/' + key(p)))
      service = 'switch/' + layer;
    const coord = projected ? p : roundedCoord(project, p),
      x = coord[0].toFixed(7),
      y = coord[1].toFixed(7),
      k = (service ? service + '/' : '') + x + ',' + y;
    if (lookup.has(k)) {
      const id = lookup.get(k);
      if (tags) nodes[id - 1].tags = { ...nodes[id - 1].tags, ...tags };
      return id;
    }
    const id = nodes.length + 1;
    nodes.push({ x, y, tags, id });
    lookup.set(k, id);
    return id;
  }
  function way(refs, tags = {}) {
    const id = ways.length + 1;
    ways.push(
      '<way id="' +
        id +
        '" version="1">' +
        refs.map(i => '<nd ref="' + i + '"/>').join('') +
        xmlTags(tags) +
        '</way>'
    );
    return id;
  }
  function chain(refs, tags) {
    const members = [];
    for (let i = 0; i < refs.length - 1; i += 1999) members.push(way(refs.slice(i, i + 2000), tags));
    return members;
  }
  function refs(ps, closed, f) {
    const a = [];
    const service = f ? subwayService(f) : '';
    for (const p of ps) {
      const level = levelAt(f, p);
      const id = node(p, undefined, closed, level ? 'level/' + level : service, f?.tags.layer);
      if (id !== a.at(-1)) a.push(id);
    }
    if (closed) {
      if (a.length > 1 && a.at(-1) === a[0]) a.pop();
      if (a.length < 3 || new Set(a).size < 3) return [];
      a.push(a[0]);
    }
    return a;
  }
  // A turn relation refers to the actual way ending at its via node.
  // Split only at slip tips present in this crop and use the emitted
  // member nearest the tip even when a long way needed several chains.
  const approaches = new Map();
  function motorwayWays(f) {
    const kind = f.tags.highway,
      all = [];
    let first = 0;
    for (let i = 1; i < f.p.length; i++) {
      if (i !== f.p.length - 1 && !(kind === 'motorway' && slipTips.has(key(f.p[i])))) continue;
      const part = f.p.slice(first, i + 1);
      first = i;
      const ids = refs(part, false, f);
      if (ids.length < 2) continue;
      const pieces = chain(ids, f.tags);
      all.push(...pieces);
      const both = f.tags.oneway !== 'yes';
      for (const start of [true, false]) {
        const at = start ? part[0] : part.at(-1);
        if (!slipTips.has(key(at))) continue;
        const via = start ? ids[0] : ids.at(-1),
          way = start ? pieces[0] : pieces.at(-1);
        if (!approaches.has(via)) approaches.set(via, []);
        approaches
          .get(via)
          .push({ at, way, kind, q: start ? part[1] : part.at(-2), enter: both || !start, exit: both || start });
      }
    }
    return all;
  }
  const routeMembers = new Map();
  for (const f of bundle.features) {
    if (f.kind === 'point') {
      // A station describes the whole site. At a surface crossing, a
      // shared node would lose its railway tag to the street or track.
      // Underground stops still belong to their individual services.
      if (f.tags.railway === 'station' && f.tags.station !== 'subway')
        node(f.p[0], f.tags, false, 'station/' + f.id);
      else {
        const level = levelAt(f, f.p[0]);
        node(f.p[0], f.tags, false, level ? 'level/' + level : subwayService(f), f.tags.layer);
      }
      continue;
    }
    if (f.kind === 'line') {
      const kind = f.tags.highway;
      const members =
        slipTips.size && (kind === 'motorway' || kind === 'motorway_link')
          ? motorwayWays(f)
          : chain(refs(f.p, false, f), f.tags);
      if (!members.length) continue;
      if (railRoutes.size && f.tags.railway === 'rail' && f.tags.usage === 'main') {
        // Preserve named infrastructure lines even in crops which only
        // include their shared track. Order bridge and crop fragments along
        // the original alignment and include the same physical way once.
        const [base, crop = 0] = f.id.split('#'),
          [stem, offset = 0] = base.split(/\/(?:part|bridge)\//),
          [id, section = 0] = stem.split(':');
        for (const r of f.railwayLines || [{ id }]) {
          const track = railRoutes.get(r.id);
          if (!track) continue;
          const dir = r.reverse ? -1 : 1;
          track.parts.push({
            // Each grade section may have a shared start, its own
            // track and a shared end. A bridge can sit on any of them.
            index: f.railwayLines ? r.section * 3 + (r.start ? 0 : 2) : Number(section) * 3 + 1,
            offset: Number(offset) * dir,
            crop: Number(crop) * dir,
            members: r.reverse ? members.slice().reverse() : members
          });
        }
      }
      if (f.tags.highway && f.tags.ref) {
        const k = f.id.split('/part/')[0].split('/bridge/')[0].split('#')[0].split(':')[0];
        if (!routeMembers.has(k)) routeMembers.set(k, { ref: f.tags.ref, members: [] });
        routeMembers.get(k).members.push(...members);
      }
      continue;
    }
    const shapes = geographicAreas(f, project);
    if (!shapes.length) continue;
    if (shapes.length === 1 && shapes[0].length === 1 && shapes[0][0].length < 2000) {
      const outer = refs(shapes[0][0], true);
      if (outer.length) way(outer, f.tags);
      continue;
    }
    const members = [];
    for (const rings of shapes)
      for (let i = 0; i < rings.length; i++) {
        const ids = refs(rings[i], true);
        if (ids.length) members.push(...chain(ids).map(id => [id, i ? 'inner' : 'outer']));
      }
    if (members.length) relations.push({ tags: { type: 'multipolygon', ...f.tags }, members });
  }
  for (const [via, arms] of approaches) {
    if (!arms.some(h => h.kind === 'motorway')) continue;
    for (const a of arms)
      for (const b of arms) {
        if (a === b || !a.enter || !b.exit || !motorwayConflict(a.q, a.at, b.q, a.kind, b.kind)) continue;
        relations.push({
          tags: { type: 'restriction', restriction: 'no_u_turn' },
          members: [
            [a.way, 'from'],
            [via, 'via', 'node'],
            [b.way, 'to']
          ]
        });
      }
  }
  for (const { name, parts } of railRoutes.values()) {
    parts.sort((a, b) => a.index - b.index || a.offset - b.offset || a.crop - b.crop);
    if (parts.length)
      relations.push({
        tags: { type: 'route', route: 'railway', name },
        members: parts.flatMap(p => p.members.map(id => [id, '']))
      });
  }
  for (const r of routeMembers.values())
    if (r.members.length > 1)
      relations.push({ tags: { type: 'route', route: 'road', ref: r.ref }, members: r.members.map(i => [i, '']) });
  const [x1, y2] = project(bundle.bounds.slice(0, 2)),
    [x2, y1] = project(bundle.bounds.slice(2, 4));
  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<osm version="0.6" generator="Elsewhere ' +
      bundle.version +
      (bundle.generatorId ? ' build ' + xmlEscape(bundle.generatorId) : '') +
      ' synthetic game data" upload="never" download="never">',
    '<bounds minlat="' +
      y1.toFixed(7) +
      '" minlon="' +
      x1.toFixed(7) +
      '" maxlat="' +
      y2.toFixed(7) +
      '" maxlon="' +
      x2.toFixed(7) +
      '"/>'
  ];
  for (const n of nodes) {
    const tag = '<node id="' + n.id + '" version="1" lon="' + n.x + '" lat="' + n.y + '"';
    lines.push(n.tags ? tag + '>' + xmlTags(n.tags) + '</node>' : tag + '/>');
  }
  for (const s of ways) lines.push(s);
  relations.forEach((r, i) =>
    lines.push(
      '<relation id="' +
        (i + 1) +
        '" version="1">' +
        r.members
          .map(([id, role, type = 'way']) => '<member type="' + type + '" ref="' + id + '" role="' + role + '"/>')
          .join('') +
        xmlTags(r.tags) +
        '</relation>'
    )
  );
  lines.push('</osm>');
  return lines.join('\n');
}
