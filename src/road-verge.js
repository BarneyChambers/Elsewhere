// Finished cross-sections of surveyed surface roads, in metres. A fixed
// shoulder and toe drain lead into a slope whose horizontal distance to
// daylight grows with the amount removed or added. The outer limit plus
// half the widest road fits inside the existing 48 m query margin.
import { bounds, centerBox, clamp, hits, mix, noise, pad } from './math.js';
import { structureAt } from './grade.js';
import { roadWidth } from './traffic-rules.js';

export const vergeReach = 37;
const vergeCell = 64;
const vergeEase = t => {
  t = clamp(t);
  return t * t * (3 - 2 * t);
};

export function roadBatter(seed, x, y, distance, edge, centre, ground) {
  const pavement = centre - 0.013 * Math.min(edge, distance);
  const delta = ground - pavement;
  const run = distance - edge;
  let height = pavement,
    exposure = 0,
    part = 'carriageway',
    disturbance = 0;
  if (run > 0) {
    const cut = delta > 0;
    const depth = Math.abs(delta);
    const bed = noise(seed + 8680, x * 0.037, y * 0.041);
    const loose = noise(seed + 8681, x * 0.193, y * 0.158);
    const width = Math.min(vergeReach, 6.8 + depth * (cut ? 2.05 : 2.61) + 0.85 * bed);
    if (run >= width) return { height: ground, depth: 0, exposure: 0, disturbance: 0, part: 'undisturbed' };
    const t = clamp((run - 1.05) / (width - 1.05));
    const shoulder = vergeEase(run / 1.36);
    const ramp = t * 0.28 + vergeEase(t) * 0.72;
    // A shallow swale at the foot of a cut intercepts runoff. The top
    // of the fill instead rolls over a compacted shoulder.
    const notch = shoulder * (1 - vergeEase((run - 1.18) / 2.37));
    const drain = (0.031 + 0.186 * vergeEase((delta + 0.16) / 1.42)) * (1 + 0.19 * bed);
    const skin = clamp(depth / 4.7);
    const weathering = (0.31 * bed + 0.101 * loose) * skin * 4 * ramp * (1 - ramp);
    height = mix(pavement, ground, ramp) - drain * notch + weathering;
    const lift = vergeEase((run + 0.55) / 2.55);
    disturbance = lift * vergeEase((1 - ramp) * 2.1);
    exposure = clamp((depth - 0.29) / 2.34) * disturbance * (0.85 + 0.1 * bed + 0.05 * loose);
    part = run < 0.53 ? 'shoulder' : run < 1.91 && cut ? 'toe drain' : cut ? 'cut slope' : 'fill slope';
  }
  return { height, depth: ground - height, exposure, disturbance, part };
}

// A temporary segment index for a profile, an inspection, or a distant
// view. Both knots and their heights come from the uncut atlas alignment.
// No context is retained by the world and no road is generated here.
export function earthworkSampler(seed, roads, window) {
  const bins = new Map();
  const cell = q => Math.floor(q / vergeCell);
  const key = (i, j) => i + '/' + j;
  for (const f of roads) {
    if (!f.pass || f.kind !== 'line' || !f.tags.highway || f.tags.tunnel || f.tags.bridge || !f.structure?.path)
      continue;
    const edge = Math.min(9, (roadWidth(f.tags) ?? 6.2) * 0.5) + 0.73;
    const radius = edge + vergeReach;
    if (!hits(pad(f.box, radius), window)) continue;
    const ys = f.p === f.structure.path ? f.structure.heights : f.p.map(p => structureAt(f.structure, p));
    for (let i = 1; i < f.p.length; i++) {
      const a = f.p[i - 1],
        b = f.p[i],
        dx = b[0] - a[0],
        dy = b[1] - a[1],
        len = dx * dx + dy * dy;
      if (len < 0.0004) continue;
      const z = pad(bounds([a, b]), radius);
      if (!hits(z, window)) continue;
      const entry = { a, dx, dy, len, edge, r2: radius * radius, lo: ys[i - 1], hi: ys[i], id: f.id };
      for (let v = cell(Math.max(z[1], window[1])); v <= cell(Math.min(z[3], window[3])); v++)
        for (let u = cell(Math.max(z[0], window[0])); u <= cell(Math.min(z[2], window[2])); u++) {
          const k = key(u, v);
          if (!bins.has(k)) bins.set(k, []);
          bins.get(k).push(entry);
        }
    }
  }
  if (!bins.size) return null;
  let lastI, lastJ, near;
  return (x, y, ground) => {
    const i = cell(x),
      j = cell(y);
    if (i !== lastI || j !== lastJ) {
      lastI = i;
      lastJ = j;
      near = bins.get(key(i, j));
    }
    if (!near) return null;
    let best = null,
      centre,
      closest = Infinity;
    for (const q of near) {
      const dx = x - q.a[0],
        dy = y - q.a[1];
      const t = clamp((dx * q.dx + dy * q.dy) / q.len);
      const d2 = (dx - t * q.dx) ** 2 + (dy - t * q.dy) ** 2;
      if (d2 >= q.r2 || d2 > closest || (d2 === closest && q.id >= best.id)) continue;
      best = q;
      closest = d2;
      centre = mix(q.lo, q.hi, t);
    }
    if (!best) return null;
    const distance = Math.sqrt(closest);
    const base = typeof ground === 'function' ? ground(x, y) : ground;
    const q = roadBatter(seed, x, y, distance, best.edge, centre, base);
    if (q.part === 'undisturbed') return null;
    return { ...q, id: best.id, ground: base, edge: best.edge, centre, distance };
  };
}

export function earthworkAt(w, x, y, roads) {
  if (!Number.isFinite(x) || !Number.isFinite(y)) throw new TypeError('Expected finite coordinates');
  const b = centerBox([x, y], 48);
  const at = earthworkSampler(w.s, roads ?? w.query(b, 17, { roadsOnly: true }), b);
  return at ? at(x, y, (x, y) => w.groundAt(x, y)) : null;
}
