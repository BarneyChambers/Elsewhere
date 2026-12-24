import { dist2, area, polygon } from './math.js';
import '../vendor/clipper.js';
// Boolean operations use a local integer grid to avoid near-coincident
// street edges and to keep precision independent of distance from the origin.
export function booleanRings(subject, clips, op) {
  const L = globalThis.ClipperLib,
    clipper = new L.Clipper(),
    tree = new L.PolyTree();
  clipper.StrictlySimple = true;
  const origin = subject[0][0],
    factor = 1000;
  function pack(rings) {
    return rings.map((ps, i) => {
      const path = ps.map(p => ({
        X: Math.round((p[0] - origin[0]) * factor),
        Y: Math.round((p[1] - origin[1]) * factor)
      }));
      if (L.Clipper.Orientation(path) !== (i === 0)) path.reverse();
      return path;
    });
  }
  const unpack = path => path.map(p => [p.X / factor + origin[0], p.Y / factor + origin[1]]);
  clipper.AddPaths(pack(subject), L.PolyType.ptSubject, true);
  if (op === 'intersect') for (const f of clips) clipper.AddPaths(pack(f), L.PolyType.ptClip, true);
  else {
    // A half-metre clearance removes the hairline slivers left by split blocks.
    const expander = new L.ClipperOffset(2, 0.25 * factor);
    for (const f of clips) expander.AddPaths(pack(f), L.JoinType.jtMiter, L.EndType.etClosedPolygon);
    const expanded = new L.Paths();
    // Two separately clipped rings round independently on the local
    // millimetre grid, then again on the seven-decimal OSM grid. Reserve
    // two centimetres to keep their rounded edges on the correct side.
    expander.Execute(expanded, (op === 'cut' ? 0.02 : 0.55) * factor);
    clipper.AddPaths(expanded, L.PolyType.ptClip, true);
  }
  const ok = clipper.Execute(
    op === 'intersect' ? L.ClipType.ctIntersection : L.ClipType.ctDifference,
    tree,
    L.PolyFillType.pftNonZero,
    L.PolyFillType.pftNonZero
  );
  if (!ok) return [];
  if (op === 'subtract') {
    // Two road reservations can leave hairline strips of land cover. Erode
    // them before projection so they cannot fold on the OSM coordinate grid.
    const inset = new L.ClipperOffset(2, 0.07 * factor);
    inset.AddPaths(L.Clipper.PolyTreeToPaths(tree), L.JoinType.jtMiter, L.EndType.etClosedPolygon);
    const small = new L.Paths();
    inset.Execute(small, -0.074 * factor);
    tree.Clear();
    clipper.Clear();
    if (!small.length) return [];
    clipper.AddPaths(small, L.PolyType.ptSubject, true);
    clipper.Execute(L.ClipType.ctUnion, tree, L.PolyFillType.pftNonZero, L.PolyFillType.pftNonZero);
  }
  return L.JS.PolyTreeToExPolygons(tree).map(poly => [unpack(poly.outer), ...poly.holes.map(unpack)]);
}
export function ringExterior(f) {
  const p = f.p;
  return [p, ...(f.holes || [])].map(p => p.concat([p[0]]));
}
// Scaling a concave plot towards its centroid can put land on the opposite
// side of a road. Offset along the edges, retaining the largest usable ring.
export function insetRing(ps, metres) {
  const L = globalThis.ClipperLib,
    [x, y] = ps[0];
  const path = ps.map(p => ({ X: Math.round((p[0] - x) * 1000), Y: Math.round((p[1] - y) * 1000) }));
  if (!L.Clipper.Orientation(path)) path.reverse();
  const offset = new L.ClipperOffset(2, 100);
  offset.AddPath(path, L.JoinType.jtMiter, L.EndType.etClosedPolygon);
  const rings = new L.Paths();
  offset.Execute(rings, -metres * 1000);
  const ring = rings.sort((a, b) => Math.abs(L.Clipper.Area(b)) - Math.abs(L.Clipper.Area(a)))[0];
  return ring?.map(p => [x + p.X / 1000, y + p.Y / 1000]);
}

function cleanRing(ps) {
  const out = [];
  for (const p of ps) if (!out.length || dist2(p, out.at(-1)) > 0.000004) out.push(p);
  if (out.length > 1 && dist2(out[0], out.at(-1)) < 0.000004) out.pop();
  return out;
}
export function pieceFeature(f, rings, i) {
  const [p, ...holes] = rings.map(cleanRing);
  if (p.length < 3 || Math.abs(area(p)) < 0.18) return;
  const extra = holes.length ? { holes: holes.filter(h => h.length > 2 && Math.abs(area(h)) > 0.18) } : {};
  if (f.surface) extra.surface = f.surface;
  if (f.airportId) extra.airportId = f.airportId;
  if (f.terminalId) extra.terminalId = f.terminalId;
  if (f.aviation) extra.aviation = f.aviation;
  if (f.landmark) Object.assign(extra, { landmark: f.landmark, focus: f.focus, city: f.city, design: f.design });
  if (f.site) extra.site = f.site;
  if (f.parish) extra.parish = f.parish;
  if (f.shire) extra.shire = f.shire;
  if (f.split) extra.split = f.split;
  if (f.structure) extra.structure = f.structure;
  if (f.stratum) extra.stratum = f.stratum;
  if (f.transit) extra.transit = f.transit;
  if (f.port) extra.port = f.port;
  if (f.campus) extra.campus = f.campus;
  if (f.propertyId) extra.propertyId = f.propertyId;
  return polygon(f.id + (i ? '#' + i : ''), p, f.tags, extra);
}

// Adjacent layers share a surveyed edge. Road reservations expand and
// erode by design, which would shrink an ice-covered island or erase a
// narrow strip of trees. Here the only margin is for grid rounding.
export function cutCover(f, masks) {
  if (!masks.length) return [f];
  return booleanRings(ringExterior(f), masks.map(ringExterior), 'cut')
    .map((rings, i) => pieceFeature(f, rings, i))
    .filter(Boolean);
}

export function subtractLand(f, cover, forProjection = true) {
  if (!cover.length) return [f];
  const pieces = [];
  // Keep surveyed field corners exact for track access until export.
  const rings = booleanRings(ringExterior(f), cover.map(ringExterior), forProjection ? 'subtract' : 'difference');
  rings.forEach((p, i) => {
    const piece = pieceFeature(f, p, 0);
    if (piece && Math.abs(area(piece.p)) > 12) {
      piece.id = f.id + '~' + i;
      pieces.push(piece);
    }
  });
  return pieces;
}
