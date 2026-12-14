import { namingStyle } from './languages.js';
import { naturalCovers, coverScores } from './habitat.js';
import { climatePoint } from './relief.js';
import { continentalField } from './geography.js';
import {
  roll,
  noise,
  sub,
  add,
  dot,
  dist,
  dist2,
  area,
  contains,
  gridHash,
  bounds,
  hits,
  pad,
  inside,
  lerp,
  eachCell,
  point,
  line,
  polygon,
  simplify
} from './math.js';
import { placeName } from './names.js';

const REGION = 178000;
export function climate(world, i, j) {
  const s = gridHash(world.s ^ 4129, i, j);
  return {
    id: 'zone/' + i + '/' + j,
    s,
    k: Math.floor(roll(s, 2) * 6),
    p: [(i + 0.66 * (roll(s, 3) - 0.5)) * REGION, (j + 0.66 * (roll(s, 4) - 0.5)) * REGION]
  };
}
export function regionAt(w, p) {
  const x = p[0],
    y = p[1],
    i = Math.round(x / REGION),
    j = Math.round(y / REGION);
  let d = Infinity,
    nearest;
  for (let r = i - 1; r <= i + 1; r++)
    for (let c = j - 1; c <= j + 1; c++) {
      const a = climate(w, r, c),
        cost = dist2(p, a.p);
      if (cost < d) {
        d = cost;
        nearest = a;
      }
    }
  return nearest;
}
// Analytical coastline. The opening settlement has a broad inland catchment.
export const land = continentalField;
// Trace a signed scalar field on a fixed triangulation. The edge keys are local
// grid indexes, so neighbouring sheets use exactly the same interpolated vertices.
export function contour(ix, iy, N, step, value) {
  const stride = N + 1,
    v = [],
    xy = [],
    paths = new Map(),
    edge = new Map();
  for (let j = 0; j <= N; j++)
    for (let i = 0; i <= N; i++) {
      const x = (ix * N + i) * step,
        y = (iy * N + j) * step;
      v.push(value(x, y));
      xy.push([x, y]);
    }
  let all = true,
    none = true;
  for (const a of v) {
    if (a >= 0) none = false;
    else all = false;
  }
  if (none) return [];
  if (all) return [[xy[0], xy[N], xy.at(-1), xy[stride * N]]];
  const cut = (a, b) => {
    const lo = Math.min(a, b),
      hi = Math.max(a, b),
      id = (lo + 1) * v.length + hi;
    if (!edge.has(id)) edge.set(id, lerp(xy[lo], xy[hi], v[lo] / (v[lo] - v[hi])));
    return id;
  };
  const tri = (a, b, c) => {
    const A = v[a] >= 0,
      B = v[b] >= 0,
      C = v[c] >= 0;
    if (A === B && A === C) return;
    if (A !== B && B !== C) A ? paths.set(cut(a, b), cut(b, c)) : paths.set(cut(b, c), cut(a, b));
    else if (B !== C && C !== A) B ? paths.set(cut(b, c), cut(c, a)) : paths.set(cut(c, a), cut(b, c));
    else C ? paths.set(cut(c, a), cut(a, b)) : paths.set(cut(a, b), cut(c, a));
  };
  const rim = (a, b) => {
    const A = v[a] >= 0,
      B = v[b] >= 0;
    if (A && B) paths.set(a, b);
    else if (A) paths.set(a, cut(a, b));
    else if (B) paths.set(cut(a, b), b);
  };
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const a = j * stride + i,
        b = a + 1,
        c = b + stride,
        d = a + stride;
      if ((i + j) % 2) {
        tri(a, b, c);
        tri(a, c, d);
      } else {
        tri(a, b, d);
        tri(b, c, d);
      }
    }
    rim(j, j + 1);
    rim((j + 1) * stride - 1, (j + 2) * stride - 1);
    rim(stride * N + j + 1, stride * N + j);
    rim((j + 1) * stride, j * stride);
  }
  const rings = [];
  while (paths.size) {
    const start = paths.keys().next().value,
      ps = [];
    let t = start;
    do {
      ps.push(xy[t] || edge.get(t));
      const next = paths.get(t);
      paths.delete(t);
      t = next;
    } while (t !== start && t !== undefined);
    if (t === start && ps.length >= 3 && Math.abs(area(ps)) > 0.0005 * step * step) rings.push(ps);
  }
  return rings;
}
function fieldSheet(w, x, y, step, type) {
  const id = type + '/' + step + '/' + x + '/' + y;
  if (type === 'sea') {
    const rings = contour(x, y, 32, step, (a, b) => -land(w, a, b));
    return contourAreas(rings, id, step * 0.015, { natural: 'water', water: 'sea' }, 'sea');
  }
  const N = 32,
    total = (N + 1) ** 2;
  const layers = naturalCovers.map(() => new Float32Array(total)),
    active = new Set(),
    out = [];
  const climate = {},
    scores = [];
  // Sample every climate value once. Winner minus runner-up is positive for
  // exactly one cover and changes sign along the common boundary.
  let cursor = 0;
  for (let j = 0; j <= N; j++)
    for (let i = 0; i <= N; i++) {
      const a = (x * N + i) * step,
        b = (y * N + j) * step;
      coverScores(w, a, b, climatePoint(w, a, b, climate), scores);
      let high = 0,
        next = 0,
        winner = -1;
      for (let k = 0; k < scores.length; k++) {
        if (scores[k] > high) {
          next = high;
          high = scores[k];
          winner = k;
        } else if (scores[k] > next) next = scores[k];
      }
      if (winner !== -1) active.add(winner);
      for (let k = 0; k < layers.length; k++) layers[k][cursor] = scores[k] - (k === winner ? next : high);
      cursor++;
    }
  for (const k of active) {
    const natural = naturalCovers[k],
      values = layers[k],
      tags = { natural };
    if (natural === 'wood') {
      const q = climatePoint(w, (x + 0.5) * step * N, (y + 0.5) * step * N, {});
      tags.leaf_type = q.heat < 0.31 ? 'needleleaved' : q.heat > 0.67 ? 'broadleaved' : 'mixed';
    }
    if (natural === 'wetland') tags.wetland = 'marsh';
    cursor = 0;
    const rings = contour(x, y, N, step, () => values[cursor++]);
    out.push(...contourAreas(rings, id + '/' + natural, step * 0.018, tags, 'cover'));
  }
  return out;
}
// Keep islands and interior clearings associated with the smallest containing
// outer ring. The same rule applies to water, vegetation and built-up areas.
export function contourAreas(rings, id, tolerance, tags, surface, minArea = 0) {
  const out = [],
    holes = [];
  for (const ring of rings) {
    const a = area(ring);
    if (Math.abs(a) < minArea) continue;
    if (a < 0) {
      holes.push(ring);
      continue;
    }
    let p = simplify(ring, tolerance);
    if (p.length < 3) p = ring;
    out.push(polygon(id + '/' + out.length, p, tags, { surface }));
  }
  for (const ring of holes) {
    const parent = out
      .filter(f => inside(ring[0], f.box) && contains(ring[0], f.p))
      .sort((a, b) => area(a.p) - area(b.p))[0];
    if (parent) {
      parent.holes ??= [];
      parent.holes.push(ring);
    }
  }
  return out;
}
export function sheets(w, b, z, only = null) {
  let step =
    z >= 14
      ? 50
      : z >= 12
        ? 100
        : z >= 10
          ? 400
          : z >= 9
            ? 800
            : z >= 8
              ? 1600
              : z >= 7
                ? 3200
                : z >= 6
                  ? 5800
                  : z >= 5
                    ? 10300
                    : 20000;
  const out = [];
  eachCell(b, step * 32, (x, y) => {
    for (const t of only ? [only] : ['sea', 'cover']) {
      const list = w.sheets.get(t + x + '/' + y + '/' + step, () => fieldSheet(w, x, y, step, t));
      for (const f of list) if (hits(f.box, b)) out.push(f);
    }
  });
  return out;
}
// Stable Voronoi borders. Both sides use the same endpoints and undulation.
export function borders(w, b, z) {
  const out = [];
  eachCell(pad(b, 1.35 * REGION), REGION, (i, j) => {
    const a = climate(w, i, j);
    if (inside(a.p, b) && land(w, ...a.p) > 0)
      out.push(point(a.id, a.p, { place: 'state', name: placeName(namingStyle(w, a.p, a.k), a.s) }));
    let ring = [
      [-2, -2],
      [2, -2],
      [2, 2],
      [-2, 2]
    ].map(p => add(a.p, p, REGION));
    const others = [];
    for (let x = -2; x <= 2; x++)
      for (let y = -2; y <= 2; y++)
        if (x || y) {
          const f = climate(w, i + x, j + y);
          others.push(f);
          const n = sub(f.p, a.p),
            mid = lerp(a.p, f.p, 0.5),
            clipped = [];
          for (let k = 0; k < ring.length; k++) {
            const p = ring[k],
              q = ring[(k + 1) % ring.length],
              s = dot(sub(p, mid), n),
              t = dot(sub(q, mid), n);
            if (s <= 0) clipped.push(p);
            if (s <= 0 !== t <= 0) clipped.push(lerp(p, q, s / (s - t)));
          }
          ring = clipped;
        }
    ring.forEach((p, e) => {
      const q = ring[(e + 1) % ring.length],
        m = lerp(p, q, 0.5);
      const f = others.find(r => Math.abs(dist(m, r.p) - dist(m, a.p)) < 0.01);
      if (!f || f.id < a.id || !hits(pad(bounds([p, q]), 23000), b)) return;
      const warp = ([x, y]) => {
        const offsets = [54000, 18600, 5200, 1470, 437, 110];
        return offsets.reduce(
          (p, v, l) => add(p, [noise(w.s + 481 + l, x / v, y / v), noise(w.s + 581 + l, x / v, y / v)], 0.205 * v),
          [x, y]
        );
      };
      const n = Math.ceil(dist(p, q) / (z < 8 ? 1800 : z < 10 ? 680 : z < 12 ? 260 : 100));
      const ps = Array.from({ length: n + 1 }, (_, j) => warp(lerp(p, q, j / n)));
      out.push(
        line(
          a.id + '-' + f.id,
          ps,
          { boundary: 'administrative', admin_level: a.k === f.k ? '4' : '2' },
          { surface: 'border' }
        )
      );
    });
  });
  return out;
}
