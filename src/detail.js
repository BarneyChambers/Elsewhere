// Road furniture at the pedestrian scale. Derive it from the actual network
// and retain exact intersection coordinates for the node/way exporter.
import {
  add,
  sub,
  dist,
  dist2,
  lerp,
  normal,
  unit,
  hash,
  roll,
  key,
  contains,
  segDist2,
  inside,
  hits,
  pad,
  bounds,
  Grid,
  intersection,
  offset,
  point,
  line
} from './math.js';
import { corridorIndex, rightOfWay } from './blocks.js';
const rank = {
  trunk: 5,
  primary: 4,
  secondary: 3,
  tertiary: 2,
  residential: 1,
  living_street: 1,
  unclassified: 1
};
// Buildings are set back from these same corridors. Keep public fixtures
// within that reserved strip while checking every crossing street, waterway
// and surface railway, including those just outside the visible window.
function clearVerge(p, corridors) {
  return !corridors.test([p[0], p[1], p[0], p[1]], g => {
    if (!inside(p, g.buffer)) return false;
    if (g.area) return contains(p, g.area) && !g.holes?.some(h => contains(p, h));
    const tags = g.f?.tags;
    if (tags?.bridge || ['footway', 'path', 'cycleway'].includes(tags?.highway)) return false;
    const clearance = tags?.highway ? Math.max(1.65, g.w - 1.35) : g.w;
    return segDist2(p, g.a, g.b) < clearance ** 2;
  });
}
function vergePoint(corridors, f, a, q, t, side, setback, shifts, paths) {
  const d = dist(a, q);
  if (d < 1) return;
  const offset = normal(unit(sub(q, a)));
  const edge = side * Math.max(1.8, rightOfWay(f) - setback);
  for (const delta of shifts) {
    const at = t + delta / d;
    if (at <= 0 || at >= 1) continue;
    const p = add(lerp(a, q, at), offset, edge);
    if (!clearVerge(p, corridors)) continue;
    if (
      paths?.test(
        [p[0], p[1], p[0], p[1]],
        g => segDist2(p, g.a, g.b) < (g.f?.tags.highway === 'service' ? 1.5 : 0.5) ** 2
      )
    )
      continue;
    return p;
  }
}
const platformShifts = [0, -5, 5, -11, 11, -17, 17];
export function busPlatforms(w, f, towns, box, corridors, append) {
  if (!['primary', 'secondary', 'tertiary'].includes(f.tags.highway) || f.tags.bridge || f.tags.tunnel) return;
  const near = pad(box, 8);
  if (!hits(f.box, near)) return;
  for (let i = 1; i < f.p.length; i++) {
    const a = f.p[i - 1],
      q = f.p[i];
    if (!hits(bounds([a, q]), near)) continue;
    const s = hash(key(a) + 'bus', w.s);
    if (roll(s, 1) > Math.min(0.54, dist(a, q) / 633)) continue;
    const p =
      vergePoint(corridors, f, a, q, 0.45, 1, 0.25, platformShifts) ||
      vergePoint(corridors, f, a, q, 0.45, -1, 0.25, platformShifts);
    if (!p || !towns.some(t => dist2(t.p, p) < (t.metro ? 22700 : t.r * 0.93) ** 2)) continue;
    append(
      point('stop/' + key(p), p, {
        highway: 'bus_stop',
        public_transport: 'platform',
        bus: 'yes',
        name: f.tags.name || f.tags.ref || 'Bus'
      })
    );
  }
}
const fixtureShifts = [0, -4, 4, -8, 8];
export function streetDetails(w, roads, towns, box, z, fixtures) {
  const out = [],
    verges = [],
    grid = new Grid(120),
    seen = new Set();
  for (const f of roads) {
    const h = f.tags.highway;
    if (!rank[h] || f.tags.bridge || !hits(pad(f.box, fixtures ? 30 : 16), box)) continue;
    const k = hash(f.id, w.s),
      major = rank[h] >= 2;
    const town = towns.find(t => hits(f.box, pad([t.p[0], t.p[1], t.p[0], t.p[1]], t.metro ? 28000 : t.r * 1.1)));
    if (!town) continue;
    if (z >= 16 && major && town.t < 2) {
      // Explicit pavements on urban stretches only. Avoid fragments approaching
      // the water, and don't create lanes on the motorway itself.
      for (const side of [-1, 1])
        if (roll(k, 73 + side) < 0.77) {
          const cycle = side > 0 && roll(k, 71) < 0.22;
          const d = (rightOfWay(f) - 1.45) * side,
            ps = offset(f.p, d);
          let path = [],
            start = 0;
          const finish = () => {
            if (path.length > 1)
              out.push(
                line(
                  f.id + '/pavement' + side + '/' + start,
                  path,
                  cycle
                    ? { highway: 'cycleway', surface: 'asphalt', oneway: 'no' }
                    : { highway: 'footway', footway: 'sidewalk', surface: 'paving_stones' },
                  { detail: 16 }
                )
              );
            path = [];
          };
          for (let j = 1; j < ps.length; j++) {
            const a = ps[j - 1],
              b = ps[j];
            if (towns.some(t => t.t < 2 && dist2(t.p, lerp(a, b, 0.5)) < (t.metro ? 25400 : 0.9 * t.r) ** 2)) {
              if (!path.length) {
                start = j;
                path.push(a);
              }
              path.push(b);
            } else finish();
          }
          finish();
        }
    }
    for (let i = 1; i < f.p.length; i++) {
      const a = f.p[i - 1],
        q = f.p[i],
        b = bounds([a, q]),
        l = dist(a, q);
      if (!hits(pad(b, 11), box) || l < 1) continue;
      for (const g of grid.query(b)) {
        if (g.f === f || (!major && rank[g.f.tags.highway] < 2) || !hits(g.b, b)) continue;
        const hit = intersection(a, q, g.a, g.q);
        if (!hit || !inside(hit.p, box)) continue;
        const id = key(hit.p, 20),
          seed = hash(id, w.s);
        if (seen.has(id)) continue;
        seen.add(id);
        const other = rank[g.f.tags.highway],
          priority = rank[h] + other;
        if (priority >= 6 || (priority >= 4 && roll(seed, 51) < 0.38)) {
          out.push(point('light/' + id, hit.p, { highway: 'traffic_signals' }, { detail: 16 }));
        }
      }
      grid.add(b, { f, b, a, q });
      if (z < 17 || !towns.some(t => dist2(t.p, lerp(a, q, 0.5)) < (t.metro ? 25400 : 0.99 * t.r) ** 2)) continue;
      if (l > 82 && major && roll(k, i) < 0.43) {
        const p = lerp(a, q, 0.5);
        out.push(
          point(
            'walk/' + key(p),
            p,
            { highway: 'crossing', crossing: 'uncontrolled', 'crossing:markings': 'zebra', tactile_paving: 'yes' },
            { angle: Math.atan2(q[1] - a[1], q[0] - a[0]), detail: 17 }
          )
        );
      }
      if (fixtures && l >= 38) verges.push({ f, a, q, i, major, n: Math.floor(l / 38) });
    }
  }
  if (fixtures && verges.length) {
    // Sidewalks on the last road in the query can cross the first. Resolve
    // lights only after all driveways and pedestrian links are known.
    for (const f of out) if (f.kind === 'line') fixtures.paths.push(f);
    for (const f of roads)
      if (['path', 'cycleway', 'footway'].includes(f.tags.highway) && !f.tags.bridge) fixtures.paths.push(f);
    const paths = corridorIndex(fixtures.paths, fixtures.box, 36);
    for (const { f, a, q, i, major, n } of verges) {
      for (let j = 0; j < n; j++) {
        const t = (j + 0.5) / n,
          s = j % 2 ? -1 : 1;
        const lamp = vergePoint(fixtures.corridors, f, a, q, t, s, 0.75, fixtureShifts, paths);
        if (lamp) out.push(point(f.id + '/lamp/' + i + '/' + j, lamp, { highway: 'street_lamp' }, { detail: 18 }));
        if (major && roll(hash(key(lerp(a, q, t))), i) < 0.46) {
          const tree = vergePoint(fixtures.corridors, f, a, q, t, -s, 0.18, fixtureShifts, paths);
          if (tree)
            out.push(
              point(
                f.id + '/tree/' + i + '/' + j,
                tree,
                { natural: 'tree', leaf_type: 'broadleaved' },
                { detail: 18 }
              )
            );
        }
      }
    }
  }
  return out;
}
