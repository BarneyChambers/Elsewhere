import {
  TAU,
  add,
  sub,
  dir,
  normal,
  random,
  dist2,
  dot,
  smooth,
  noise,
  contains,
  segDist2,
  clamp
} from './math.js';
import { land, contour, contourAreas } from './terrain.js';

// Settlement influence is computed independently of streets. This lets towns
// reserve only the actual planning area of a nearby city before roads exist.
export function metroGround(w, t) {
  return w.formations.get(t.id, () => buildGround(w, t));
}
function buildGround(w, t) {
  const r = random(t.s + 8603),
    bay = t.form === 'bay',
    a = bay ? w.earth.bay.angle : r(0, TAU);
  const axis = dir(a),
    n = normal(axis);
  const loc = (x, y) => add(add(t.p, axis, x), n, y);
  const w0 = r(20700, 23400),
    h0 = bay ? r(19300, 22800) : r(14600, 18200),
    lobes = [];
  // Vary the relative strength and alignment of former independent market towns.
  for (let j = 0; j < 13; j++) {
    const theta = (TAU * j) / 13 + r(-0.22, 0.22);
    let x = w0 * r(0.53, 1.22) * Math.cos(theta),
      y = h0 * r(0.56, 1.46) * Math.sin(theta);
    if (bay && y > 0) y -= r(1800, 12500);
    const p = loc(x, y);
    if (land(w, ...p) > 0.004) lobes.push({ p, r: r(3550, 7670) });
  }
  const score = p => {
    const d = sub(p, t.p),
      x = dot(d, axis),
      y = dot(d, n);
    let cost = Math.sqrt((x / w0) ** 2 + ((y + (bay ? 5700 : 0)) / h0) ** 2);
    for (const l of lobes) {
      const v = dist2(p, l.p);
      if (v > l.r * l.r * 2.6) continue;
      cost = Math.min(cost, 0.56 + (0.44 * Math.sqrt(v)) / l.r);
    }
    return (
      cost +
      0.098 * noise(t.s + 41, p[0] / 4760, p[1] / 4760) +
      0.065 * noise(t.s + 52, p[0] / 1490, p[1] / 1490) +
      0.046 * noise(t.s + 61, p[0] / 662, p[1] / 662)
    );
  };
  // Locate the outermost developable land in each direction. This envelope
  // bounds subdivision work only. It is never painted as a city boundary.
  const outer = [];
  for (let i = 0; i < 288; i++) {
    const u = dir(a + (i / 288) * TAU);
    let end = 8000;
    for (let d = 8300; d < t.extent - 500; d += 405) if (score(add(t.p, u, d)) < 1.023) end = d;
    // The working boundary is outside the last high-demand blocks. Streets
    // and estates tail off over several kilometres well inside this envelope.
    outer.push(add(t.p, u, Math.min(t.extent - 115, end + 1970 + 580 * noise(t.s + 37, u[0] * 3, u[1] * 3))));
  }
  const planning = smooth(outer, 1, true);
  return { axis, n, loc, w0, h0, planning, score, lobes, a };
}

export function metroOverlap(w, t, p, r) {
  const d = dist2(p, t.p);
  if (d > (t.extent + r * 1.54) ** 2) return false;
  if (d < (9000 + r) ** 2) return true;
  const ring = metroGround(w, t).planning;
  if (contains(p, ring)) return true;
  const buffer = (r * 1.55 + 75) ** 2;
  return ring.some((a, i) => segDist2(p, a, ring[(i + 1) % ring.length]) < buffer);
}
export function fringeValue(s, x, y, value, access = 0) {
  const local =
    0.107 * noise(s + 744, x / 1320, y / 1320) +
    0.077 * noise(s + 747, x / 487, y / 487) +
    0.042 * noise(s + 751, x / 201, y / 201);
  return clamp((value - 0.585 + local - access) / 0.531);
}

// Use the same occupancy function for individual blocks and for the contour
// shown at regional zoom. At coarse resolution the lot-level jitter averages out.
export function buildingDemand(s, x, y, fringe, lot = 0) {
  const vacant = 0.181 * fringe + fringe ** 2.35 * 0.932;
  const patch = 0.53 + 0.43 * noise(s + 122, x / 562, y / 562) + 0.21 * noise(s + 123, x / 239, y / 239) + lot;
  return fringe >= 0.995 ? -0.8 : patch - vacant;
}
export function settlementCover(w, t, ground, model, z) {
  const n = z < 8 ? 40 : z < 10 ? 124 : 254,
    step = 72000 / n;
  return w.urbanCover.get(t.id + '/' + n, () => {
    const left = t.p[0] - 36000,
      top = t.p[1] - 36000,
      stride = n + 1;
    const access = new Float32Array(stride * stride);
    // Paint short-range accessibility into a temporary grid. Sample near each
    // actual route, never every road at every point in the region.
    function influence(a, b, width, strength) {
      const x0 = Math.max(0, Math.ceil((Math.min(a[0], b[0]) - width - left) / step));
      const x1 = Math.min(n, Math.floor((Math.max(a[0], b[0]) + width - left) / step));
      const y0 = Math.max(0, Math.ceil((Math.min(a[1], b[1]) - width - top) / step));
      const y1 = Math.min(n, Math.floor((Math.max(a[1], b[1]) + width - top) / step));
      for (let j = y0; j <= y1; j++)
        for (let i = x0; i <= x1; i++) {
          const offset = j * stride + i;
          const q = segDist2([left + i * step, top + j * step], a, b) / (width * width);
          if (q < 1) access[offset] = Math.max(access[offset], strength * (1 - q));
        }
    }
    if (model) {
      for (const f of model.network)
        if (f.tags.highway) {
          const width = (f.tier === 1 ? 327 : 271) + step * 0.24;
          for (let k = 1; k < f.p.length; k++) influence(f.p[k - 1], f.p[k], width, 0.157);
        }
      for (const a of model.hubs) if (a.level <= 2) influence(a.p, a.p, 1050, 0.126);
    }
    let offset = 0;
    const rings = contour(left / (n * step), top / (n * step), n, step, (x, y) => {
      const bonus = access[offset++],
        score = ground.score([x, y]);
      if (score < 0.45) return 0.55;
      if (score > 1.261) return -0.85;
      if (z < 8) return 0.916 - score;
      const fringe = fringeValue(t.s, x, y, score, bonus);
      return buildingDemand(t.s, x, y, fringe);
    });
    return contourAreas(
      rings,
      t.id + '/built/' + n,
      step * 0.1,
      { landuse: 'residential' },
      'metro',
      step * step * 1.37
    );
  });
}
