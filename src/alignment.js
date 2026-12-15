import { basinTerrain } from './drainage.js';
// Resolve difficult links inside a finite strip around their endpoints.
// Fixed station spacing and a seed-local offset keep adjacent queries in sync.
import { add, sub, normal, unit, lerp, dist, simplify, smooth, clamp, noise, dot, length } from './math.js';
import { climbRoad } from './climbs.js';
import { shoreMarginAt } from './geography.js';
import { climatePoint, passHeight } from './relief.js';

function assessLine(w, points, slopes) {
  let previous = points[0],
    shore = shoreMarginAt(w, previous);
  if (shore <= 0) return null;
  let shoreMargin = shore,
    reach = 0,
    bad = 0,
    start = previous,
    alt = slopes ? climatePoint(w, ...previous, null) : 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i],
      n = Math.ceil(dist(a, b) / 340);
    for (let j = 1; j <= n; j++) {
      const p = j === n ? b : lerp(a, b, j / n),
        next = shoreMarginAt(w, p);
      if (next <= 0.00012) return null;
      const length = dist(p, previous);
      if (Math.min(shore, next) < 0.035) {
        const steps = Math.ceil(length / 39);
        for (let h = 1; h < steps; h++) if (shoreMarginAt(w, lerp(previous, p, h / steps)) < 0.00033) return null;
      }
      shoreMargin = Math.min(shoreMargin, next);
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
  return { reach, bad, shoreMargin };
}
export function staysDry(w, ps) {
  return !!assessLine(w, ps, false);
}

function planStrip(w, start, end, seed, t, coast, crossingCost) {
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
    let low = 0;
    for (let k = -spread; k <= spread; k++) {
      const off = i === n ? 0 : (k + 0.31 * noise(seed + 509, i * 0.863, k * 0.419)) * delta;
      const p = i === n ? end : add(mid, v, off);
      const shore = coast ? shoreMarginAt(w, p) : 1;
      if (shore <= 0.00012) continue;
      const h = climatePoint(w, ...p, null);
      let parent = null,
        cost = Infinity,
        bend = 0;
      // Rows are sorted and may have gaps where a site fell in the sea.
      // Only the five slots centred on this one can lead to it.
      while (low < prev.length && prev[low].k < k - 2) low++;
      for (let at = low; at < prev.length; at++) {
        const q = prev[at];
        if (q.k > k + 2) break;
        const length = dist(p, q.p),
          rise = Math.abs(h - q.h);
        const slope = rise / length;
        const turn = ((k - q.k) * delta) / step;
        let score =
          q.cost +
          length +
          rise * 0.85 +
          length * (slope <= 0.065 ? 0 : slope >= 0.22 ? 4 : Math.min(4, 77 * (slope - 0.065) ** 1.55)) +
          Math.abs(turn - q.bend) * step * 0.078 +
          (Math.abs(off) / width) * step * 0.025;
        if (score >= cost) continue;
        if (coast && shoreMarginAt(w, lerp(q.p, p, 0.5)) <= 0.00033) continue;
        if (crossingCost) {
          score += crossingCost(q.p, p);
          if (score >= cost) continue;
        }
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
// A clipped urban artery already has two landward anchors. Even a direct
// chord just above sea level can cut the edge of a cove, so keep the shore
// penalty active throughout this search.
export function coastAlignment(w, a, b, seed, crossingCost) {
  return planStrip(w, a, b, seed, 1, true, crossingCost)?.points;
}
// Keep a lead on each side of a mountain pass. The anchor is on the old
// tangent, past any sharp bend from a town access or an interchange.
function lead(points, direction, reserve) {
  const a = points[0];
  for (let i = 1; i < points.length - 1; i++) {
    const x = points[i - 1],
      y = points[i],
      t = unit(sub(y, x));
    if (dot(t, direction) < 0.58 || dist(a, y) < reserve) continue;
    const d = Math.min(dist(x, y), Math.max(55, reserve - dist(a, x)));
    const at = add(x, t, d);
    return { at, t, prefix: points.slice(0, i) };
  }
}
// Use the same perpendicular axis at every station. Monotonically increasing
// distance along that axis prevents a pass from folding back over itself.
// A coarse path chooses a valley. A second, narrower strip resolves individual
// spurs on either side of it before rounding curves back onto the approach.
function passOffsets(w, start, end, v, n, guide, initial, final, coast, arterial, rail) {
  const step = dist(start, end) / n,
    inc = step * (guide ? (arterial ? 0.41 : 0.367) : 0.38);
  const slots = guide ? (arterial ? 4 : 5) : Math.min(arterial ? 8 : 12, Math.floor(n * 0.44));
  // Regional roads can follow tighter bends than motorway approaches.
  const maxTurn = rail ? 0.86 : arterial ? 1.26 : 0.98,
    gradeCost = rail ? 265 : arterial ? 160 : 128,
    bendCost = rail ? 3.4 : arterial ? 0.8 : 1.5;
  const firstHeight = climatePoint(w, start[0], start[1], null),
    checkBroad = arterial && !!guide;
  const entryHeight = rail ? passHeight(w, start, true, coast, firstHeight) : 0;
  const exitHeight = rail ? passHeight(w, end, true, coast) : 0;
  let prev = [
    {
      cost: 0,
      h: passHeight(w, start, !!guide, coast, firstHeight),
      raw: firstHeight,
      off: 0,
      k: 0,
      bend: initial,
      parent: null
    }
  ];
  for (let i = 1; i <= n; i++) {
    const mid = lerp(start, end, i / n);
    const floor = rail ? Math.max(entryHeight - step * i * 0.038, exitHeight - step * (n - i) * 0.038) : 0;
    const ceiling = rail ? Math.min(entryHeight + step * i * 0.038, exitHeight + step * (n - i) * 0.038) : 0;
    const base = guide ? guide[i] : 0,
      spread = Math.min(slots, 2 * i, 2 * (n - i)),
      row = [];
    // Interpolate only the slow regional field between probes. The fine
    // strip still evaluates gullies at each slot, and the rounded candidate
    // is checked a second time against the full terrain before acceptance.
    const stride = guide ? spread || 1 : 2;
    let low = 0,
      left,
      right;
    for (let k = -spread; k <= spread; k++) {
      const off = base + inc * k;
      const p = add(mid, v, off);
      let raw;
      if (arterial) {
        const at = (k + spread) % stride;
        if (!at) {
          left = right ?? climatePoint(w, p[0], p[1], null);
          const next = base + inc * (k + stride);
          right = k === spread ? left : climatePoint(w, mid[0] + v[0] * next, mid[1] + v[1] * next, null);
        }
        raw = left + ((right - left) * at) / stride;
      } else raw = climatePoint(w, p[0], p[1], null);
      const h = guide || coast ? passHeight(w, p, !!guide, coast, raw) : raw;
      if (h < 0) continue;
      let best = Infinity,
        parent,
        bend;
      while (low < prev.length && prev[low].k < k - 2) low++;
      for (let index = low; index < prev.length; index++) {
        const q = prev[index];
        if (q.k > k + 2) break;
        const turn = (off - q.off) / step;
        if (Math.abs(turn) > maxTurn) continue;
        const d = step * Math.sqrt(1 + turn * turn);
        const dh = Math.abs(q.h - h);
        const excess = Math.max(0, dh / d - (rail ? 0.028 : 0.046));
        // A nearby gully can hide a sustained climb up the hillside.
        const hillside = checkBroad ? Math.max(0, Math.abs(q.raw - raw) / d - 0.062) : 0;
        const cost =
          q.cost +
          d * (1 + gradeCost * excess * excess + 300 * hillside * hillside) +
          dh * 1.85 +
          step * ((turn - q.bend) ** 2 + (i === n ? (final - turn) ** 2 : 0)) * bendCost;
        if (cost >= best) continue;
        best = cost;
        parent = q;
        bend = turn;
      }
      if (!parent) continue;
      const profile = rail ? (Math.max(0, floor - h) / 90) ** 2 + (Math.max(0, h - ceiling) / 210) ** 2 : 0;
      const penalty = step * (Math.max(0, h - 500) * 0.00024 + Math.abs(k) * 0.002 + profile);
      row.push({ cost: best + penalty, h, raw, off, k, bend, parent });
    }
    if (!row.length) return;
    prev = row;
  }
  const curve = [];
  for (let q = prev[0]; q; q = q.parent) curve.push(q.off);
  return curve.reverse();
}

// Score both complete, rounded alignments at the same ground resolution.
// Advancing a segment cursor keeps this linear even on very long routes.
function surfaceCost(w, ps, coast) {
  const d = length(ps),
    n = Math.ceil(d / 215),
    step = d / n;
  let h = passHeight(w, ps[0], true, coast),
    cost = d,
    peak = 0;
  let j = 1,
    s = 0,
    segment = dist(ps[0], ps[1]);
  for (let i = 1; i <= n; i++) {
    const at = i * step;
    while (at > s + segment && j < ps.length - 1) {
      s += segment;
      j++;
      segment = dist(ps[j - 1], ps[j]);
    }
    const p = lerp(ps[j - 1], ps[j], clamp((at - s) / segment));
    const next = passHeight(w, p, true, coast),
      dh = Math.abs(h - next);
    peak = Math.max(peak, dh / step);
    cost += dh * 1.85 + 128 * step * Math.max(0, dh / step - 0.055) ** 2;
    h = next;
  }
  return { cost: cost + peak ** 2 * 31000, peak };
}

function alpineLink(w, points) {
  for (let i = 1; i < points.length; i += 5) if (climatePoint(w, ...points[i], null) > 881) return true;
  return false;
}
function alignPass(w, points, first, last, margin, arterial = false, rail = false) {
  const begin = points[0],
    finish = points.at(-1),
    direction = unit(sub(finish, begin));
  const minimum = arterial ? 3900 : 6500;
  if (dist(begin, finish) < minimum) return points;
  if (!rail && !alpineLink(w, points)) return points;
  const a = lead(points, direction, first);
  const b = lead(
    [...points].reverse(),
    direction.map(k => -k),
    last
  );
  if (!a || !b || a.prefix.length + b.prefix.length >= points.length - 2) return points;
  const start = a.at,
    end = b.at,
    d = dist(start, end),
    u = unit(sub(end, start)),
    v = normal(u);
  if (d < minimum - 500 || dot(a.t, u) < 0.55 || dot(b.t, u) > -0.55) return points;
  const initial = dot(a.t, v) / dot(a.t, u),
    final = dot(b.t, v) / dot(b.t, u);
  const coast = rail || margin < 0.085;
  const baseline = surfaceCost(w, points, coast);
  if (baseline.cost < d * 1.29) return points;
  function candidate(scale) {
    const n = Math.ceil(d / scale);
    const broad = passOffsets(w, start, end, v, n, null, initial, final, coast, arterial, rail);
    if (!broad) return;
    const guide = [0];
    for (let i = 1; i < n * 3; i++) {
      const at = i / 3,
        k = Math.floor(at);
      const v = at - k;
      const base = broad[k] * (1 - v) + broad[k + 1] * v;
      guide.push(i % 3 ? base : 0.25 * (broad[k - 1] + 2 * base + broad[k + 1]));
    }
    guide.push(0);
    const fine = passOffsets(w, start, end, v, n * 3, guide, initial, final, coast, arterial, rail);
    if (!fine) return;
    const step = d / (fine.length - 1),
      path = [start, add(start, a.t, step * 0.8)];
    for (let i = 2; i < fine.length - 2; i++) {
      let offset = fine[i];
      const j = fine.length - 1 - i;
      if (i === 2) offset = initial * step * 0.75 + offset * 0.625;
      if (j === 2) offset = -final * step * 0.75 + offset * 0.625;
      path.push(add(lerp(start, end, i / (fine.length - 1)), v, offset));
    }
    path.push(add(end, b.t, step * 0.8), end);
    const alternative = [
      ...a.prefix,
      ...simplify(smooth(path, rail ? 4 : 3), rail ? 1.6 : 3.1),
      ...[...b.prefix].reverse()
    ];
    if (length(alternative) > 1.22 * length(points)) return;
    const report = assessLine(w, alternative, false);
    if (!report) return;
    const score = surfaceCost(w, alternative, coast || report.shoreMargin < 0.046);
    return { ...score, points: alternative };
  }
  // A fixed city approach leaves less room to negotiate the hillside.
  // Use finer stations there to fit curves between the urban edge and ridge.
  const spacing = first > 208 || last > 208 ? 460 : 640;
  let best = candidate(rail ? 750 : arterial ? spacing : 690);
  if (!arterial && baseline.peak > 0.46 && (!best || best.peak > 0.44 || best.cost > baseline.cost * 0.85)) {
    const option = candidate(855);
    if (option && (!best || option.cost < best.cost)) best = option;
  }
  return best && best.cost < baseline.cost * 0.975 ? best.points : points;
}

// Leave the station leads in place while looking for sweeping passes.
// Keep a separate height profile for the track. Tunnels and viaducts follow
// the difference between that profile and the ground, not a random roll.
export function alignRail(w, points) {
  const report = assessLine(w, points, false);
  if (!report) return null;
  if (!alpineLink(w, points)) return { p: points };
  const path = alignPass(w, points, 620, 620, report.shoreMargin, false, true);
  const p = [path[0]],
    at = [0];
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1],
      b = path[i],
      d = dist(a, b),
      n = Math.ceil(d / 220);
    for (let j = 1; j <= n; j++) {
      p.push(j === n ? b : lerp(a, b, j / n));
      at.push(at.at(-1) + d / n);
    }
  }
  // Use actual valley and lake levels for the engineering pass. Short
  // variations in the ground should not cause a new portal every few metres.
  const ground = p.map(q => basinTerrain(w, ...q).elevation);
  const total = at.at(-1),
    end = p.length - 1;
  const surface = ground.map((h, i) => {
    if (i === 0 || i === end) return h;
    let sum = h,
      weight = 1;
    for (const step of [-1, 1]) {
      for (let j = i + step; j >= 0 && j <= end; j += step) {
        const factor = 1 - Math.abs(at[j] - at[i]) / 310;
        if (factor <= 0) break;
        sum += ground[j] * factor;
        weight += factor;
      }
    }
    return sum / weight;
  });
  // End stations constrain both directions. Average the two feasible
  // profiles so that reversing the journey does not change a summit.
  let grade = Math.max(0.035, Math.abs(ground[end] - ground[0]) / total);
  function trace(from, to, step) {
    const h = [];
    h[from] = ground[from];
    for (let i = from + step; i !== to + step; i += step) {
      const slope = Math.abs(at[i] - at[i - step]) * grade,
        reach = Math.abs(at[to] - at[i]) * grade;
      h[i] = clamp(
        surface[i],
        Math.max(h[i - step] - slope, ground[to] - reach),
        Math.min(h[i - step] + slope, ground[to] + reach)
      );
    }
    return h;
  }
  function profile() {
    const forward = trace(0, end, 1),
      backward = trace(end, 0, -1);
    return forward.map((h, i) => (h + backward[i]) * 0.5);
  }
  let bed = profile();
  // Allow a steeper mountain alignment when a gentle slope would force
  // prolonged elevated crossings high above the valley.
  if (grade < 0.052 && bed.some((v, i) => v - ground[i] > 85)) {
    grade = 0.052;
    bed = profile();
  }
  const works = [null];
  for (let i = 1; i <= end; i++) {
    const fill = (bed[i - 1] + bed[i] - surface[i - 1] - surface[i]) * 0.5;
    works.push(
      i === 1 || i === end
        ? null
        : fill > 26
          ? 'bridge'
          : fill < -26
            ? 'tunnel'
            : fill > 7
              ? 'embankment'
              : fill < -7
                ? 'cutting'
                : null
    );
  }
  return { p, railBed: bed, works, detour: path !== points };
}

export function alignRoad(w, points, seed, t, fast, first = 208, last = 208, validate) {
  const start = points[0],
    end = points.at(-1),
    d = dist(start, end);
  // Avoid the strip search entirely on ordinary lowland roads.
  const rugged =
    !fast && d > 920 && [0, 0.36, 0.68, 1].some(u => climatePoint(w, ...lerp(start, end, u), null) > 826);
  const arterial = rugged && t < 2 && d > 3900;
  const approach = arterial && (first > 208 || last > 208);
  let report = assessLine(w, points, rugged && (!arterial || approach));
  if (fast) return report ? alignPass(w, points, first, last, report.shoreMargin) : null;
  if (!report && d > 46000) return null;
  // Keep the initial town alignment on each approach. Replacing this
  // inside the built-up area would change every adjoining parcel.
  if (d >= 370 && (!report || (rugged && report.bad >= 12 + report.reach * 0.004))) {
    const alternative = planStrip(w, start, end, seed, t, !report);
    if (
      alternative &&
      (!report || alternative.report.bad + alternative.report.reach * 0.014 < report.bad + report.reach * 0.014)
    ) {
      points = alternative.points;
      report = alternative.report;
    }
  }
  if (!report) return null;
  if (t === 2 && validate) {
    const path = climbRoad(w, points, seed, first, last, report.shoreMargin < 0.09, validate);
    if (path !== points && staysDry(w, path)) return path;
  }
  return arterial ? alignPass(w, points, first, last, report.shoreMargin, true) : points;
}
