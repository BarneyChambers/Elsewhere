// Resolve difficult links inside a finite strip around their endpoints.
// Fixed station spacing and a seed-local offset keep adjacent queries in sync.
import { add, sub, normal, unit, lerp, dist, simplify, smooth, clamp, noise } from './math.js';
import { continentalField } from './geography.js';
import { climatePoint } from './relief.js';

function assessLine(w, points, slopes) {
  let previous = points[0],
    shore = continentalField(w, ...previous);
  if (shore <= 0) return null;
  let reach = 0,
    bad = 0,
    start = previous,
    alt = slopes ? climatePoint(w, ...previous, null) : 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i],
      n = Math.ceil(dist(a, b) / 340);
    for (let j = 1; j <= n; j++) {
      const p = j === n ? b : lerp(a, b, j / n),
        next = continentalField(w, ...p);
      if (next <= 0.00012) return null;
      const length = dist(p, previous);
      if (Math.min(shore, next) < 0.035) {
        const steps = Math.ceil(length / 39);
        for (let h = 1; h < steps; h++)
          if (continentalField(w, ...lerp(previous, p, h / steps)) < 0.00033) return null;
      }
      shore = next;
      previous = p;
      reach += length;
      if (slopes && (dist(start, p) > 245 || (i === points.length - 1 && j === n))) {
        const height = climatePoint(w, ...p, null);
        bad += Math.max(0, Math.abs(height - alt) - dist(start, p) * 0.082);
        alt = height;
        start = p;
      }
    }
  }
  return { reach, bad };
}
export function staysDry(w, ps) {
  return !!assessLine(w, ps, false);
}

function planStrip(w, start, end, seed, t, coast) {
  const distance = dist(start, end),
    v = normal(unit(sub(end, start)));
  const n = clamp(Math.ceil(distance / [1550, 680, 345][t]), 7, 56);
  const step = distance / n;
  const width = Math.min(distance * 0.34, [13300, 5930, 2040][t]);
  // The cross sections are staggered. Paths are penalised for sharp bends,
  // steep grades and proximity to water, then rounded and checked on land.
  const slots = clamp(Math.ceil(width / (step * 0.52)), 4, 10);
  const delta = width / slots;
  let prev = [{ p: start, k: 0, cost: 0, h: climatePoint(w, ...start, null), bend: 0 }];
  for (let i = 1; i <= n; i++) {
    const mid = lerp(start, end, i / n),
      row = [];
    const spread = Math.min(slots, 2 * i, 2 * (n - i));
    for (let k = -spread; k <= spread; k++) {
      const off = i === n ? 0 : (k + 0.31 * noise(seed + 509, i * 0.863, k * 0.419)) * delta;
      const p = i === n ? end : add(mid, v, off);
      const shore = coast ? continentalField(w, ...p) : 1;
      if (shore <= 0.00012) continue;
      const h = climatePoint(w, ...p, null);
      let parent = null,
        cost = Infinity,
        bend = 0;
      for (const q of prev) {
        if (Math.abs(k - q.k) > 2) continue;
        const length = dist(p, q.p),
          rise = Math.abs(h - q.h);
        const slope = rise / length;
        const turn = ((k - q.k) * delta) / step;
        let score =
          q.cost +
          length +
          rise * 0.85 +
          length * Math.min(4, 77 * Math.max(0, slope - 0.065) ** 1.55) +
          Math.abs(turn - q.bend) * step * 0.078 +
          (Math.abs(off) / width) * step * 0.025;
        if (score >= cost) continue;
        if (coast && continentalField(w, ...lerp(q.p, p, 0.5)) <= 0.00033) continue;
        cost = score;
        parent = q;
        bend = turn;
      }
      if (!parent) continue;
      const penalty = clamp((0.018 - shore) / 0.018) * 0.58;
      row.push({ p, h, k, cost: cost + penalty * step, bend, parent });
    }
    prev = row;
    if (!prev.length) return;
  }
  const line = [];
  for (let at = prev[0]; at; at = at.parent) line.push(at.p);
  line.reverse();
  for (const passes of coast ? [3, 1, 0] : [3]) {
    const points = simplify(smooth(line, passes), t === 0 ? 5 : 2.1);
    const report = assessLine(w, points, true);
    if (report && report.reach < distance * 1.57) return { points, report };
  }
}
export function alignRoad(w, points, seed, t, fast) {
  const start = points[0],
    end = points.at(-1),
    d = dist(start, end);
  // Avoid the strip search entirely on ordinary lowland roads.
  const rugged =
    !fast && d > 920 && [0, 0.36, 0.68, 1].some(u => climatePoint(w, ...lerp(start, end, u), null) > 826);
  const report = assessLine(w, points, rugged);
  if (report && (!rugged || report.bad < 12 + report.reach * 0.004)) return points;
  if (fast || d < 370 || (d > 46000 && !report)) return report ? points : null;
  const alternative = planStrip(w, start, end, seed, t, !report);
  if (
    alternative &&
    (!report || alternative.report.bad + alternative.report.reach * 0.014 < report.bad + report.reach * 0.014)
  )
    return alternative.points;
  return report ? points : null;
}
