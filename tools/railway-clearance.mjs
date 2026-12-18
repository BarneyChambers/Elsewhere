// Compare surveyed bores with structures returned by the map in this
// window. Everything uses the absolute elevation datum of World.groundAt.
import { bounds, Grid, hits, pad } from '../src/math.js';
import { boreConflict, stationVolumes } from '../src/railway-survey.js';
import { formLocal } from '../src/landform-math.js';
import { vaultFaces, vaultRelief } from '../src/rock-volume.js';

function* structures(w, f) {
  const { id, tags: t, transit: tr, p, structure } = f;
  if (f.underworld?.kind === 'station') yield* stationVolumes(f.underworld);
  if (tr?.kind === 'lift') {
    const levels = tr.levels.map(l => l.y);
    yield { id, kind: 'shaft', a: p[0], b: p[0], radius: 1.7,
      floor: Math.min(...levels) - 0.45, roof: Math.max(...levels) + 3.4 };
  } else if (t.man_made === 'bridge_pier') {
    const roof = w.groundAt(...p[0]);
    yield { id, kind: 'footing', a: p[0], b: p[0], radius: 1.25, floor: roof - 2, roof, estimated: true };
  } else if (f.kind === 'area' && t.building) {
    // Use the lowest corner and the split-level foundation where present.
    // For buildings without a foundation survey, reserve a metre below
    // the lowest bearing and 3.2 m for each declared basement storey.
    const levels = p.map(q => w.groundAt(...q));
    if (f.split) levels.push(f.split.front, f.split.rear);
    if (structure?.start != null) levels.push(structure.start);
    const basements = Number(t['building:levels:underground']) || (t.location === 'underground' && !structure ? 1 : 0);
    const floor = Math.min(...levels) - 1 - basements * 3.2;
    yield { id, kind: basements || t.location === 'underground' ? 'basement' : 'footing',
      ring: p, holes: f.holes, floor, roof: Math.max(...levels), estimated: true };
  } else if (f.kind === 'line') {
    const utility = t.location === 'underground' && (t.man_made === 'pipeline' || t.power === 'cable');
    const cave = f.karst?.kind === 'conduit';
    const gallery = tr?.kind === 'arcade' || tr?.kind === 'cross';
    if (!utility && !cave && !gallery) return;
    const radius = (Number(t.width) || (utility ? 1.2 : 4)) / 2 + 0.25;
    for (let i = 1; i < p.length; i++) {
      const a = p[i - 1], b = p[i];
      const base = structure?.heights?.slice(i - 1, i + 1) ?? [structure?.start];
      if (utility) {
        // A utility-yard profile often gives the yard datum alone. Enclose
        // the trench up to ground and include any deeper surveyed pipe.
        const ground = [w.groundAt(...a), w.groundAt(...b)];
        const bed = Math.min(...ground) - (Number(t.depth) || 3);
        yield { id, kind: 'utility', a, b, radius, estimated: true,
          floor: Math.min(bed, ...base.filter(Number.isFinite)) - radius, roof: Math.max(...ground) };
      } else if (base.every(Number.isFinite)) {
        yield { id, kind: cave ? 'cave' : 'basement', a, b, radius,
          floor: Math.min(...base) - (cave ? 1 : 0.25), roof: Math.max(...base) + (cave ? 4 : 3.8) };
      }
    }
  }
}

// The centreline of a gallery misses a bore that clips only a side vault.
// Use the actual roof mesh, including openings and the wider chambers.
function* voids(s, box) {
  const floors = new Map();
  function floorAt(p) {
    const key = p.join(',');
    if (!floors.has(key)) floors.set(key, vaultRelief(s, ...formLocal(s, ...p)).level);
    return floors.get(key);
  }
  for (const face of vaultFaces(s, box)) {
    if (face.part !== 'soffit') continue;
    const vertices = [face.a, face.b, face.c];
    const ring = vertices.map(([x, , z]) => [x, z]);
    const floor = Math.min(...ring.map(floorAt)), roof = Math.max(...vertices.map(q => q[1]));
    if (roof > floor) yield { id: s.id, kind: 'cave', ring, floor, roof };
  }
}

export function railwayClearance(w, features, box) {
  const index = new Grid(64), counted = new Set(), found = new Set();
  const report = { spans: 0, checked: {}, contacts: [] };
  for (const f of features) {
    if (f.underworld?.kind !== 'tunnel') continue;
    for (let i = 1; i < f.p.length; i++) {
      const span = pad(bounds([f.p[i - 1], f.p[i]]), 6.2);
      if (!hits(span, box)) continue;
      index.add(span, { f, i, span });
      report.spans++;
    }
  }
  if (!report.spans) return report;
  function inspect(volume) {
    const area = pad(bounds(volume.ring ?? [volume.a, volume.b]), volume.radius || 0);
    const key = volume.kind + '/' + volume.id;
    for (const { f, i, span } of index.query(area)) {
      if (!hits(area, span)) continue;
      if (!counted.has(key)) {
        counted.add(key);
        report.checked[volume.kind] = (report.checked[volume.kind] || 0) + 1;
      }
      const pair = f.id + '/' + key;
      if (found.has(pair) || !boreConflict(f, i, volume)) continue;
      found.add(pair);
      report.contacts.push({ bore: f.id, span: i, id: volume.id, kind: volume.kind, estimated: !!volume.estimated });
    }
  }
  for (const f of features) {
    if (f.underworld?.kind === 'tunnel' || !hits(box, f.box)) continue;
    // Ignore long regional roads and land-use polygons before consulting
    // the metre-scale index. Their bounding boxes can span an entire city.
    if (f.underworld?.kind !== 'station' && !f.tags.building && !f.transit && !f.karst &&
        f.tags.man_made !== 'bridge_pier' && f.tags.location !== 'underground') continue;
    if (!index.test(pad(f.box, 5), () => true)) continue;
    for (const volume of structures(w, f)) inspect(volume);
  }
  for (const s of w.formationsIn(box)) if (s.volume && index.test(s.box, () => true))
    for (const volume of voids(s, box)) inspect(volume);
  return report;
}
