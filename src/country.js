import { metroOverlap } from './growth.js';
import { namingStyle } from './languages.js';
import {
  lerp,
  add,
  sub,
  dir,
  normal,
  unit,
  dist,
  dist2,
  clamp,
  noise,
  random,
  roll,
  hash,
  gridHash,
  TAU,
  area,
  centroid,
  bounds,
  pad,
  hits,
  rectangle,
  eachCell,
  smooth,
  polygon,
  point,
  line
} from './math.js';
import { habitatAt } from './habitat.js';
import { regionAt, land } from './terrain.js';
import { profiles, placeName } from './names.js';
import { clearOfCorridors } from './blocks.js';

function fields(w, i, j) {
  const unitSize = 899;
  const vertex = (x, y) => {
    const dx = noise(w.s + 870, x * 0.37, y * 0.37) * 0.8 + 0.22 * noise(w.s + 871, x, y);
    const dy = noise(w.s + 885, x * 0.37, y * 0.37) * 0.8 + 0.22 * noise(w.s + 887, x, y);
    return [(x + dx) * unitSize, (y + dy) * unitSize];
  };
  const ps = [vertex(i, j), vertex(i + 1, j), vertex(i + 1, j + 1), vertex(i, j + 1)];
  const c = centroid(ps),
    k = regionAt(w, c).k,
    s = gridHash(w.s + 1013, i, j),
    r = random(s),
    id = 'field/' + i + '/' + j;
  if (land(w, ...c) < -0.087 || area(ps) < 110000) return [];
  const out = [],
    green = noise(w.s + 380, c[0] / 4100, c[1] / 4100) > 0.25;
  function split(p, depth, token) {
    const a = area(p);
    if (a < 0) return;
    if (a < r(31000, 112000) || depth > 5) {
      const m = centroid(p);
      const env = habitatAt(w, ...m);
      if (land(w, ...m) < 0.001 || env.fertile <= 0.012) return;
      // Cultivation forms contiguous patches in lowland, warmer terrain.
      const threshold =
        0.44 + 0.3 * noise(w.s + 907, m[0] / 1860, m[1] / 1860) + 0.22 * noise(w.s + 908, m[0] / 547, m[1] / 547);
      if (env.fertile < threshold) return;
      const f = r(),
        profile = profiles[k];
      let use =
        f < profile.orchard
          ? k === 3 && r() < 0.58
            ? 'vineyard'
            : 'orchard'
          : f < (green ? 0.52 : 0.21) + profile.orchard
            ? 'meadow'
            : 'farmland';
      if (env.fertile < 0.57 || env.height > 1340) use = 'meadow';
      else if (k === 4 && f < 0.17 && env.wet > 0.56) use = 'forest';
      const ratio = 1 - Math.min(0.1, r(1.8, 7) / Math.sqrt(a));
      const ring = p.map(q => lerp(m, q, ratio));
      out.push(polygon(id + token, ring, { landuse: use }, { surface: 'field' }));
      if (f > 0.938 && a > 15000)
        out.push(line(id + token + '/hedge', ring.slice(0, 2), { barrier: 'hedge' }, { detail: 15 }));
      return;
    }
    if (dist(p[0], p[1]) + dist(p[2], p[3]) < dist(p[1], p[2]) + dist(p[3], p[0])) p = [p[1], p[2], p[3], p[0]];
    const t = r(0.31, 0.69),
      a1 = lerp(p[0], p[1], t),
      b1 = lerp(p[3], p[2], clamp(t + r(-0.19, 0.19), 0.26, 0.74));
    split([p[0], a1, b1, p[3]], depth + 1, token + 'a');
    split([a1, p[1], p[2], b1], depth + 1, token + 'b');
  }
  split(ps, 0, '');
  if (out.length && roll(s, 617) < 0.34)
    out.push(
      line(
        id + '/track',
        ps.slice(0, 3),
        { highway: 'track', tracktype: 'grade3', surface: 'ground' },
        { detail: 13 }
      )
    );
  return out;
}
export function countryside(w, b, z, towns, roads, corridors, reserved) {
  const out = [];
  const inTown = (p, margin = 170) =>
    towns.some(t => (t.metro ? metroOverlap(w, t, p, margin) : dist2(p, t.p) < (t.r * 1.47 + 90) ** 2));
  if (z >= 12)
    eachCell(pad(b, 1040), 899, (i, j) => {
      const items = w.fields.get(i + '/' + j, () => fields(w, i, j));
      for (const f of items)
        if ((!f.detail || f.detail <= z) && hits(f.box, b)) {
          const c = centroid(f.p);
          if (towns.some(t => t.t < 2 && dist2(c, t.p) < (t.metro ? 9580 : t.r * 0.47) ** 2)) continue;
          if (
            f.kind === 'line' &&
            (reserved?.(f.p, f.box) || inTown(c) || !clearOfCorridors(f.p, f.box, corridors))
          )
            continue;
          out.push(f);
        }
    });
  // Isolated water bodies have their own island rings. Larger, more frequent
  // lakes are characteristic of the northern region.
  if (z >= 10)
    eachCell(pad(b, 1700), 3320, (i, j) => {
      const s = gridHash(w.s + 889, i, j),
        r = random(s);
      const c = [(i + r(0.1, 0.9)) * 3320, (j + r(0.1, 0.9)) * 3320],
        k = regionAt(w, c).k;
      const env = habitatAt(w, ...c);
      const water = clamp((env.wet - 0.155) * 2.48) * clamp((env.heat - 0.041) * 12);
      if (r() > (k === 4 ? 0.76 : 0.25) * water || land(w, ...c) < 0.062 || inTown(c)) return;
      const size = (k === 4 ? 690 : 389) * r(0.21, 1),
        aspect = r(0.19, 0.8),
        rot = r(0, TAU);
      const u = dir(rot),
        v = normal(u);
      const ps = smooth(
        Array.from({ length: 29 }, (_, j) => {
          const a = (j * TAU) / 29,
            t = r(0.62, 1.18);
          return add(add(c, u, Math.cos(a) * size * t), v, size * aspect * t * Math.sin(a));
        }),
        1,
        true
      );
      const box = bounds(ps);
      if (!hits(box, b) || reserved?.(ps, box) || !clearOfCorridors(ps, box, corridors)) return;
      const tags = { natural: 'water', water: size < 145 ? 'pond' : 'lake' };
      if (size > 235) tags.name = placeName(namingStyle(w, c, k), s);
      const extra =
        size > 320 && r() < 0.42
          ? { holes: [smooth(rectangle(add(c, u, size * 0.34), u, size * 0.23, size * aspect * 0.29), 2, true)] }
          : null;
      out.push(polygon('pond/' + i + '/' + j, ps, tags, extra));
    });
  if (z < 14) return out;
  for (const rd of roads) {
    if (rd.approach || rd.id.includes('/artery')) continue;
    if (!['unclassified', 'tertiary', 'secondary', 'primary'].includes(rd.tags.highway)) continue;
    let d = 0;
    for (let i = 1; i < rd.p.length; i++) {
      const a = rd.p[i - 1],
        q = rd.p[i],
        l = dist(a, q),
        s = hash(rd.id + '/' + i, w.s),
        r = random(s);
      d += l;
      if (r() > l / 522 || !hits(pad(bounds([a, q]), 146), b)) continue;
      const p = lerp(a, q, r(0.17, 0.83)),
        u = unit(sub(q, a)),
        n = normal(u),
        sign = r() < 0.5 ? 1 : -1,
        c = add(p, n, r(39, 70) * sign);
      if (inTown(c) || land(w, ...c) < 0.011 || inTown(p, 100) || habitatAt(w, ...c).fertile < 0.28) continue;
      const id = rd.id + '/farm' + i,
        yard = rectangle(c, u, 67, 48),
        box = bounds(yard);
      if (reserved?.(yard, box) || reserved?.([p, c], bounds([p, c])) || !clearOfCorridors(yard, box, corridors))
        continue;
      out.push(polygon(id, yard, { landuse: 'farmyard' }));
      out.push(
        polygon(id + '/house', rectangle(add(c, u, -17), u, 17, 12), {
          building: 'farm',
          'building:levels': '2',
          'addr:street': rd.tags.name,
          'addr:housenumber': String(Math.round(d / 16) + 1)
        })
      );
      out.push(polygon(id + '/barn', rectangle(add(c, u, 16), u, 21, 33), { building: 'barn' }));
      out.push(
        line(id + '/drive', [p, c], {
          highway: 'service',
          service: 'driveway',
          access: 'private',
          surface: 'gravel'
        })
      );
      if (z >= 16)
        for (let o = 0; o < 8; o++)
          out.push(point(id + '/t' + o, add(add(c, u, r(-32, 32)), n, 20 * sign), { natural: 'tree' }));
    }
  }
  return out;
}
