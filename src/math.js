// Coordinates are ground metres. East = +x. South = +y. Rings omit the closing point.
// Integers are mixed by value, never by request sequence. Each feature owns its own RNG.
export const TAU = 2 * Math.PI;
export const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
export const mix = (a, b, t) => a + (b - a) * t;
export const lerp = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t)];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
export const cross = (a, b) => a[0] * b[1] - a[1] * b[0];
export const add = (p, d, k = 1) => [p[0] + d[0] * k, p[1] + d[1] * k];
export const normal = v => [-v[1], v[0]];
export const dir = angle => [Math.cos(angle), Math.sin(angle)];
export const dist2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;
export const dist = (a, b) => Math.sqrt(dist2(a, b));
export const unit = v => {
  const k = 1 / (Math.sqrt(dot(v, v)) || 1);
  return [v[0] * k, v[1] * k];
};
export const centerBox = (p, r, ry = r) => [p[0] - r, p[1] - ry, p[0] + r, p[1] + ry];
export const pad = (b, r) => [b[0] - r, b[1] - r, b[2] + r, b[3] + r];
export const inside = (p, b) => p[0] >= b[0] && p[1] >= b[1] && p[0] <= b[2] && p[1] <= b[3];
export const hits = (a, b) => a[2] >= b[0] && b[2] >= a[0] && a[3] >= b[1] && b[3] >= a[1];
export const boxMid = b => [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
export const key = (p, scale = 1000) => Math.round(p[0] * scale) + ',' + Math.round(p[1] * scale);
export function bounds(ps) {
  let l = Infinity,
    t = l,
    r = -l,
    b = r;
  for (let i = 0; i < ps.length; i++) {
    const p = ps[i],
      x = p[0],
      y = p[1];
    if (x < l) l = x;
    if (x > r) r = x;
    if (y < t) t = y;
    if (y > b) b = y;
  }
  return [l, t, r, b];
}
export function hashInt(v) {
  v = Math.imul(v ^ (v >>> 16), 0x7feb352d);
  v = Math.imul(v ^ (v >>> 15), 0x846ca68b);
  return (v ^ (v >>> 16)) >>> 0;
}
export function hash(str, seed = 2166136261) {
  str = String(str);
  for (let i = 0; i < str.length; i++) seed = Math.imul(seed ^ str.charCodeAt(i), 16777619);
  return hashInt(seed);
}
export function gridHash(s, i, j) {
  return hashInt(
    s ^
      Math.imul(i, 0x9e3779b9) ^
      Math.imul(j, 0x85ebca6b) ^
      Math.imul(Math.floor(i / 4294967296), 0x1b873593) ^
      Math.imul(Math.floor(j / 4294967296), 0x27d4eb2d)
  );
}
export const roll = (s, n = 0) => hashInt(s + Math.imul(n, 0x9e3779b9)) / 4294967296;
export const pick = (a, s, n = 0) => a[Math.floor(roll(s, n) * a.length)];
export function random(s) {
  let i = 0;
  function r(a = 0, b = 1) {
    return mix(a, b, roll(s, ++i));
  }
  r.int = (a, b) => Math.floor(r(a, b + 1));
  r.pick = a => a[Math.floor(r() * a.length)];
  return r;
}
// Nearby samples of one field usually share the same four lattice values.
// Index by the field seed, then check the complete cell and seed on every hit.
// A collision or a different world can only evict an entry. No rounding is
// applied to the input coordinates, including on multi-billion metre pans.
const noiseCells = new Float64Array(256 * 8).fill(NaN);
function fillNoiseCell(k, s, i, j) {
  const a = s ^ Math.imul(i, 0x9e3779b9) ^ Math.imul(Math.floor(i / 4294967296), 0x1b873593);
  const b = s ^ Math.imul(i + 1, 0x9e3779b9) ^ Math.imul(Math.floor((i + 1) / 4294967296), 0x1b873593);
  const c = Math.imul(j, 0x85ebca6b) ^ Math.imul(Math.floor(j / 4294967296), 0x27d4eb2d);
  const d = Math.imul(j + 1, 0x85ebca6b) ^ Math.imul(Math.floor((j + 1) / 4294967296), 0x27d4eb2d);
  noiseCells[k] = s;
  noiseCells[k + 1] = i;
  noiseCells[k + 2] = j;
  noiseCells[k + 3] = hashInt(a ^ c);
  noiseCells[k + 4] = hashInt(b ^ c);
  noiseCells[k + 5] = hashInt(a ^ d);
  noiseCells[k + 6] = hashInt(b ^ d);
}
export function noise(s, x, y) {
  const i = Math.floor(x),
    j = Math.floor(y),
    k = (s & 255) << 3;
  if (noiseCells[k] !== s || noiseCells[k + 1] !== i || noiseCells[k + 2] !== j) fillNoiseCell(k, s, i, j);
  x -= i;
  y -= j;
  x = x * x * (3 - 2 * x);
  y = y * y * (3 - 2 * y);
  return (
    mix(mix(noiseCells[k + 3], noiseCells[k + 4], x), mix(noiseCells[k + 5], noiseCells[k + 6], x), y) /
      2147483648 -
    1
  );
}
export function area(ps) {
  let n = 0;
  const base = ps[0];
  for (let i = 2; i < ps.length; i++) n += cross(sub(ps[i - 1], base), sub(ps[i], base));
  return n / 2;
}
export function centroid(ps) {
  let sum = 0,
    x = 0,
    y = 0,
    o = ps[0];
  for (let i = 2; i < ps.length; i++) {
    const a = sub(ps[i - 1], o),
      b = sub(ps[i], o),
      k = cross(a, b);
    x += k * (a[0] + b[0]);
    y += k * (a[1] + b[1]);
    sum += k;
  }
  return sum ? [o[0] + x / (3 * sum), o[1] + y / (3 * sum)] : boxMid(bounds(ps));
}
export function contains(p, ps) {
  let yes = false;
  for (let i = 0, j = ps.length - 1; i < ps.length; j = i++) {
    const a = ps[j],
      b = ps[i];
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) yes = !yes;
  }
  return yes;
}
export function nearest(p, a, b) {
  const u = sub(b, a);
  return add(a, u, clamp(dot(sub(p, a), u) / (dot(u, u) || 1)));
}
export function segDist2(p, a, b) {
  const x = b[0] - a[0],
    y = b[1] - a[1],
    t = clamp(((p[0] - a[0]) * x + (p[1] - a[1]) * y) / (x * x + y * y || 1));
  return (a[0] + x * t - p[0]) ** 2 + (a[1] + y * t - p[1]) ** 2;
}
export function intersection(a, b, c, d, eps = 1e-8) {
  const x = b[0] - a[0],
    y = b[1] - a[1],
    u = d[0] - c[0],
    v = d[1] - c[1],
    det = x * v - y * u;
  if (Math.abs(det) < 1e-10) return null;
  const dx = c[0] - a[0],
    dy = c[1] - a[1],
    p = (dx * v - dy * u) / det,
    q = (dx * y - dy * x) / det;
  if (p < -eps || q < -eps || p > 1 + eps || q > 1 + eps) return null;
  return { t: clamp(p), u: clamp(q), p: lerp(a, b, clamp(p)) };
}
export function overlaps(a, b) {
  // Handles concave rings too.
  if (!hits(bounds(a), bounds(b))) return false;
  return ringsIntersect(a, b);
}
export function ringsIntersect(a, b) {
  for (let i = 0; i < a.length; i++)
    for (let j = 0; j < b.length; j++)
      if (intersection(a[i], a[(i + 1) % a.length], b[j], b[(j + 1) % b.length])) return true;
  return contains(a[0], b) || contains(b[0], a);
}
export function rectangle(o, u, w, h) {
  const n = normal(u);
  return [
    add(add(o, u, -w / 2), n, -h / 2),
    add(add(o, u, w / 2), n, -h / 2),
    add(add(o, u, w / 2), n, h / 2),
    add(add(o, u, -w / 2), n, h / 2)
  ];
}
export function length(ps) {
  let l = 0;
  for (let i = 1; i < ps.length; i++) l += dist(ps[i - 1], ps[i]);
  return l;
}
export function along(ps, d) {
  for (let i = 1; i < ps.length; i++) {
    const l = dist(ps[i - 1], ps[i]);
    if (d <= l) return lerp(ps[i - 1], ps[i], clamp(d / (l || 1)));
    d -= l;
  }
  return ps[ps.length - 1];
}
export function smooth(ps, n = 1, closed = false) {
  for (let j = 0; j < n; j++) {
    const out = closed ? [] : [ps[0]];
    for (let i = 0; i < ps.length - (closed ? 0 : 1); i++) {
      const a = ps[i],
        b = ps[(i + 1) % ps.length];
      out.push(lerp(a, b, 0.25), lerp(a, b, 0.75));
    }
    if (!closed) out.push(ps.at(-1));
    ps = out;
  }
  return ps;
}
export function offset(ps, w) {
  return ps.map((p, i) => {
    const l = unit(sub(p, ps[Math.max(0, i - 1)])),
      r = unit(sub(ps[Math.min(i + 1, ps.length - 1)], p));
    const v = normal(unit(add(l, r)));
    return add(
      p,
      v,
      (typeof w === 'function' ? w(i) : w) / Math.max(0.72, dot(v, normal(i < ps.length - 1 ? r : l)))
    );
  });
}
export function simplify(ps, tol) {
  if (ps.length < 3 || !tol) return ps;
  const out = [ps[0]];
  function visit(a, b) {
    let best = tol * tol,
      idx = -1;
    for (let i = a + 1; i < b; i++) {
      const d = segDist2(ps[i], ps[a], ps[b]);
      if (d > best) {
        best = d;
        idx = i;
      }
    }
    if (idx !== -1) {
      visit(a, idx);
      out.push(ps[idx]);
      visit(idx, b);
    }
  }
  visit(0, ps.length - 1);
  out.push(ps.at(-1));
  return out;
}
export class LRU {
  constructor(cap) {
    this.cap = cap;
    this.map = new Map();
  }
  clear() {
    this.map.clear();
  }
  get(id, build) {
    let v;
    if (this.map.has(id)) {
      v = this.map.get(id);
      this.map.delete(id);
    } else v = build();
    this.map.set(id, v);
    if (this.map.size > this.cap) this.map.delete(this.map.keys().next().value);
    return v;
  }
}
export class Grid {
  constructor(step) {
    this.step = step;
    this.cells = new Map();
  }
  each(b, fn, make = false) {
    const n = this.step;
    for (let x = Math.floor(b[0] / n); x <= Math.floor(b[2] / n); x++)
      for (let y = Math.floor(b[1] / n); y <= Math.floor(b[3] / n); y++) {
        const k = x + ':' + y;
        let cell = this.cells.get(k);
        if (!cell && make) {
          cell = [];
          this.cells.set(k, cell);
        }
        if (cell && fn(cell)) return true;
      }
    return false;
  }
  add(b, v) {
    this.each(
      b,
      cell => {
        cell.push(v);
      },
      true
    );
  }
  query(b) {
    const set = new Set();
    this.each(b, cell => {
      for (const v of cell) set.add(v);
    });
    return Array.from(set);
  }
  test(b, fn) {
    return this.each(b, cell => cell.some(fn));
  }
}
export function feature(id, kind, p, tags, extra) {
  return { id, kind, p, box: bounds(p), tags, ...extra };
}
export const point = (id, p, tags, extra) => feature(id, 'point', [p], tags, extra);
export const line = (id, p, tags, extra) => feature(id, 'line', p, tags, extra);
export const polygon = (id, p, tags, extra) => feature(id, 'area', p, tags, extra);
export function eachCell(box, size, fn) {
  for (let j = Math.floor(box[1] / size); j <= Math.floor(box[3] / size); j++)
    for (let i = Math.floor(box[0] / size); i <= Math.floor(box[2] / size); i++) fn(i, j);
}
