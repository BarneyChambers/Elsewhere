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
import { rightOfWay } from './blocks.js';
const rank = {
  trunk: 5,
  primary: 4,
  secondary: 3,
  tertiary: 2,
  residential: 1,
  living_street: 1,
  unclassified: 1
};
export function streetDetails(w, roads, towns, box, z) {
  const out = [],
    grid = new Grid(120),
    seen = new Set();
  for (const f of roads) {
    const h = f.tags.highway;
    if (!rank[h] || f.tags.bridge || !hits(pad(f.box, 16), box)) continue;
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
      const side = normal(unit(sub(q, a)));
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
      if (z >= 18) {
        const n = Math.floor(l / 38);
        for (let j = 0; j < n; j++) {
          const p = lerp(a, q, (j + 0.5) / n),
            s = j % 2 ? -1 : 1;
          out.push(
            point(
              f.id + '/lamp/' + i + '/' + j,
              add(p, side, (rightOfWay(f) - 0.75) * s),
              { highway: 'street_lamp' },
              { detail: 18 }
            )
          );
          if (roll(hash(key(p)), i) < 0.46 && major)
            out.push(
              point(
                f.id + '/tree/' + i + '/' + j,
                add(p, side, -rightOfWay(f) * s),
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
