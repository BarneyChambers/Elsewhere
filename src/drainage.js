import { islandSample, islandTerrain } from './isles.js';
import { braidProfile } from './floodplain.js';
import { surveyedTerrain } from './waterscapes.js';
import { distributaryAt, distributaryProfile, sedimentCoast, depositAt } from './sediment.js';
import { karstProfile, karstWater, karstHeight, karstAt } from './karst.js';
import { canyonAt, canyonHeight, canyonSample } from './canyons.js';
import { damForReach, damAt, impoundProfile, impoundTerrain, poolWater } from './hydropower.js';
import { polderTerrain, polderWater } from './lowlands.js';
// A directed catchment graph in a rotated, perturbed lattice. Each junction
// first chooses a lower neighbour. Wet mountain basins can overflow.
// The world has no global extent to flood-fill,
// so upstream contributions are integrated over a bounded drainage distance.
import {
  centerBox,
  TAU,
  gridHash,
  hashInt,
  roll,
  noise,
  clamp,
  mix,
  lerp,
  sub,
  add,
  dir,
  dot,
  normal,
  unit,
  dist,
  dist2,
  segDist2,
  contains,
  inside,
  cross,
  intersection,
  offset,
  bounds,
  pad,
  hits,
  line,
  polygon,
  smooth
} from './math.js';
import { basinField, coastalWater } from './geography.js';
import { climatePoint, naturalTerrain } from './relief.js';
import { languageAt, bisectRegion } from './languages.js';
import { placeName } from './names.js';

import { highlandIsolation } from './habitat.js';
import { fallNames, fallSection, plungeBasin, fallGrade } from './falls.js';
import { makeTributaries, tributaryRadius, indexTributaries, visitTributaries } from './headwaters.js';
const reachSize = 17100;
const channelKey = (i, j) =>
  Math.abs(i) < 33554432 && Math.abs(j) < 33554432 ? (i + 33554432) * 67108864 + j + 33554432 : i + '/' + j;

// Retain the seeded metropolitan waterfront in the starting river valley.
function valley(s, move, t) {
  const seed = hashInt(s);
  const warp = (j, len, amplitude) => {
    const off = roll(seed, j) * 77;
    return amplitude * (noise(seed + j, t / len + off, 1.618) - noise(seed + j, off, 1.618));
  };
  return (
    move +
    warp(12, 93000, 12890) +
    warp(13, 31000, 6420) +
    warp(14, 9900, 2400) +
    warp(15, 2950, 1020) +
    warp(16, 980, 360) +
    warp(17, 420, 87) +
    warp(18, 155, 23) +
    warp(19, 66, 4)
  );
}
export function makeBasin(w) {
  const axis = dir(TAU * roll(w.s, 401)),
    side = normal(axis),
    move = roll(w.s, 408) * 530 + 200;
  const levels = [0, ...[-2, -1, 0, 1, 2].map(j => valley(w.s, move, j * reachSize)), 0];
  return { axis, side, move, levels };
}
function station(w, i, j, s) {
  const { axis, side, levels } = w.basin;
  const centre = !i && Math.abs(j) <= 2;
  const amount = clamp((Math.abs(i) + Math.abs(j) - 3) / 5);
  const t = centre ? j : j + 0.49 * (roll(s, 1) - 0.5) + amount * 0.49 * noise(w.s + 5830, i / 5.7, j / 5.3);
  const row = clamp(t + 3, 0, 5.999999);
  const shift = Math.abs(t) < 3 ? mix(levels[Math.floor(row)], levels[Math.floor(row) + 1], row % 1) : 0;
  const u =
    (centre ? 0 : i + 0.49 * (roll(s, 2) - 0.5) + amount * 0.52 * noise(w.s + 5831, i / 5.4, j / 5.6)) *
      reachSize +
    shift * clamp(1 - Math.abs(i) / 5);
  return [side[0] * u + axis[0] * t * reachSize, side[1] * u + axis[1] * t * reachSize];
}
const catchmentSeed = (w, i, j) => gridHash(w.s + 5827, i, j);
// Find the first reachable coast downstream of the founding settlement. Mark
// only the centreline. All surrounding runoff joins it by the normal flow rule.
function outlet(w) {
  if (w.basin.channel) return w.basin.channel;
  const fixed = new Map(),
    at = (i, j) => station(w, i, j, catchmentSeed(w, i, j));
  const path = [-2, -1, 0, 1, 2].map(j => [0, j]);
  let best = Infinity,
    target;
  for (let r = 1; r <= 32 && r <= best; r++) {
    for (let a = -r; a <= r; a++)
      for (const b of Math.abs(a) === r ? Array.from({ length: r + 1 }, (_, k) => k) : [r]) {
        const cost = Math.hypot(a, b) + Math.abs(a) * 0.18;
        if (cost >= best) continue;
        const p = at(a, 2 + b);
        if (basinField(w, ...p) < -0.028) {
          target = [a, 2 + b];
          best = cost;
        }
      }
  }
  if (target) {
    let i = 0,
      j = 2;
    while (i !== target[0] || j !== target[1]) {
      const candidates = [];
      for (const di of [0, Math.sign(target[0] - i)])
        for (const dj of [0, Math.sign(target[1] - j)]) {
          if (!di && !dj) continue;
          const p = at(i + di, j + dj);
          const contour = climatePoint(w, ...p, null);
          const cost = dist(p, at(...target)) + Math.hypot(di, dj) * 14300 + contour * 8;
          candidates.push({ i: i + di, j: j + dj, p, cost });
        }
      if (!candidates.length) break;
      const next = candidates.sort((a, b) => a.cost - b.cost)[0];
      i = next.i;
      j = next.j;
      path.push([i, j]);
      if (basinField(w, ...next.p) < 0) break;
    }
  }
  for (let k = 0; k < path.length; k++) {
    const [i, j] = path[k];
    fixed.set(channelKey(i, j), { order: k, to: path[k + 1] });
  }
  w.basin.trunk = path;
  return (w.basin.channel = fixed);
}

function junction(w, i, j) {
  const key = channelKey(i, j),
    cache = w.drainage;
  const existing = cache.map.get(key);
  if (existing) return existing;
  return cache.get(key, () => {
    const s = catchmentSeed(w, i, j),
      p = station(w, i, j, s),
      [x, y] = p;
    const shore = basinField(w, x, y);
    const stem = Math.abs(i) <= 32 && j >= -2 && j <= 34 ? outlet(w).get(key) : undefined;
    if (shore < 0) return { i, j, key, p, s, shore, head: -1e7, runoff: 0, stem, to: null };
    const a = climatePoint(w, x, y, {});
    const gradient =
      738 * noise(w.s + 5913, x / 580000, y / 729000) +
      326 * noise(w.s + 5914, (x - 0.41 * y) / 241000, (y + 0.41 * x) / 318000);
    // Hydraulic head is smoother than the relief drawn at street level.
    // A low coastal shelf and mountain belts steer entire catchments.
    const level =
      78 * noise(w.s + 5915, x / 64800, y / 76100) +
      1420 +
      gradient +
      0.29 * a.height +
      361 * clamp(shore * 6) +
      318 * clamp(shore * 1.35);
    const head = stem ? -5000 - stem.order : level;
    const source = clamp((a.wet - 0.142) * 1.48) * clamp((a.heat - 0.014) * 11);
    let runoff = source * (0.24 + 1.16 * roll(s, 5)) * (1 + clamp((a.height - 900) / 1380) * 0.42);
    if (stem?.order === 0) runoff += 16;
    const forest = !stem && a.heat > 0.018 && highlandIsolation(w, x, y, a) > 0.57;
    return { i, j, key, p, s, shore, head, level, height: a.height, wet: a.wet, heat: a.heat, runoff, stem, forest };
  });
}
// Both sides of a quadrilateral agree on its diagonal, including the
// protected course through the starting valley. Favour the shorter crossing.
function diagonal(w, i, j) {
  const a = junction(w, i, j);
  if (a.diag !== undefined) return a.diag;
  const b = junction(w, i + 1, j),
    c = junction(w, i + 1, j + 1),
    d = junction(w, i, j + 1);
  const joins = (a, b) => a.stem?.to?.[0] === b.i && a.stem.to[1] === b.j;
  if (joins(a, c) || joins(c, a)) return (a.diag = 0);
  if (joins(b, d) || joins(d, b)) return (a.diag = 1);
  const opposite = (a, b, p, q) => cross(sub(b.p, a.p), sub(p.p, a.p)) * cross(sub(b.p, a.p), sub(q.p, a.p)) < 0;
  if (!opposite(a, c, b, d)) return (a.diag = 1);
  if (!opposite(b, d, a, c)) return (a.diag = 0);
  return (a.diag = dist2(a.p, c.p) < dist2(b.p, d.p) ? 0 : 1);
}
function adjacent(w, n, visit) {
  const { i, j } = n;
  visit(junction(w, i - 1, j));
  visit(junction(w, i + 1, j));
  visit(junction(w, i, j - 1));
  visit(junction(w, i, j + 1));
  for (const x of [-1, 1])
    for (const y of [-1, 1]) {
      const alternate = diagonal(w, i + (x < 0 ? -1 : 0), j + (y < 0 ? -1 : 0));
      if (alternate === (x === y ? 0 : 1)) visit(junction(w, i + x, j + y));
    }
}
function descent(w, n) {
  if (n.dropTo !== undefined) return n.dropTo;
  if (n.shore < 0 || n.stem) return null;
  let to = null,
    drop = 0;
  adjacent(w, n, a => {
    if (a.head >= n.head) return;
    const target = a.stem && a.shore >= 0 ? a.level - 59 : a.head;
    const slope = (n.head - target) / dist(a.p, n.p);
    if (slope > drop) {
      to = a;
      drop = slope;
    }
  });
  return (n.dropTo = to);
}

// Classify against the original forest of steepest descent, independently
// of any spill already resolved for a neighbouring basin or an earlier crop.
function lowPoint(w, n) {
  if (n.low) return n.low;
  const next = descent(w, n);
  return (n.low = next ? lowPoint(w, next) : n);
}

// The regional head is a routing potential, not metres of water. Search
// upstream in increasing head order for the lowest affordable saddle on
// the boundary of this catchment. Warm wet catchments can fill farther.
// The founding trunk and the sea are fixed receivers.
function overflow(w, root) {
  if (root.escape !== undefined) return root.escape;
  if (root.stem || root.shore < 0 || root.wet < 0.5 || root.heat < 0.025 || root.height < 400)
    return (root.escape = null);
  // The same head field weights mountain relief at 0.29. Keep the
  // overtopping allowance in that scale and limit it to damp uplands.
  const ceiling = root.head + 0.29 * Math.min(root.height, 1450) * clamp((root.wet - 0.4) / 0.4);
  // A low regional head can hide a mountain divide. Test the rock
  // between junctions at the scale of the valley we can cut. Even
  // the deepest lake can incise at most 300 m on a new outlet.
  const top = root.height + Math.min(300, root.height * 0.2);
  const front = [root];
  let rim, exit, cost = ceiling;
  for (let k = 0; k < 96 && front.length; k++) {
    let index = 0;
    for (let j = 1; j < front.length; j++) if (front[j].head < front[index].head) index = j;
    const n = front[index];
    front[index] = front.at(-1);
    front.pop();
    if (n.head >= cost) break;
    adjacent(w, n, a => {
      const crest = Math.max(n.head, a.head);
      if (crest >= cost || (a.shore >= 0 && a.height > top)) return;
      const count = Math.ceil(dist(n.p, a.p) / valleyMargin);
      for (let i = 1; i < count; i++) {
        const p = lerp(n.p, a.p, i / count);
        // Offshore relief cannot form a barrier beyond the mouth.
        if (a.shore < 0 && basinField(w, ...p) < 0) break;
        if (climatePoint(w, ...p, null) > top) return;
      }
      if (descent(w, a)?.key === n.key) {
        front.push(a);
        return;
      }
      if (lowPoint(w, a).head >= root.head) return;
      cost = crest;
      rim = n;
      exit = a;
    });
  }
  if (front.some(a => a.head < cost)) {
    root.unresolved = true;
    return (root.escape = null);
  }
  if (!exit) return (root.escape = null);

  // Reverse the single path from this pass to the pool. The rest of the
  // tree still enters that path. Every edge between trees goes to a
  // strictly lower original root, so no sequence of spills can cycle.
  const links = new Map();
  for (let a = rim, next = exit; a; next = a, a = descent(w, a)) links.set(a.key, next);
  return (root.escape = { links, rim, exit, cost });
}
function downstream(w, n) {
  if (n.to !== undefined) return n.to;
  if (n.stem) return (n.to = n.stem.to ? junction(w, ...n.stem.to) : null);
  const root = lowPoint(w, n);
  const spill = overflow(w, root);
  if (spill && n.key === root.key) n.spill = spill;
  return (n.to = spill?.links.get(n.key) ?? descent(w, n));
}
function inflow(w, n) {
  if (n.from) return n.from;
  const from = [];
  adjacent(w, n, a => {
    if (downstream(w, a)?.key === n.key) from.push(a);
  });
  if (n.stem?.order) {
    const prev = junction(w, ...w.basin.trunk[n.stem.order - 1]);
    if (!from.some(a => a.key === prev.key)) from.push(prev);
  }
  return (n.from = from);
}
function volume(w, n) {
  if (n.flux !== undefined) return n.flux;
  let total = 0;
  function collect(a, depth, scale) {
    total += a.runoff * scale;
    if (depth < 14) for (const b of inflow(w, a)) collect(b, depth + 1, scale * 0.942);
  }
  collect(n, 0, 1);
  return (n.flux = n.stem ? Math.max(16, total) : total);
}
// A visible channel must not disappear downstream just because its oldest
// tributary left the integration window or it entered a dry climate belt.
function riverRank(w, n) {
  if (n.rank !== undefined) return n.rank;
  const q = volume(w, n);
  let rank = q >= 7.4 ? 6 : q >= 3.2 ? 7 : q >= 1.61 ? 8 : q >= 0.81 ? 9 : q >= 0.315 ? 10 : Infinity;
  if (rank > 6)
    for (const a of inflow(w, n)) {
      rank = Math.min(rank, riverRank(w, a));
      if (rank === 6) break;
    }
  return (n.rank = rank);
}
function parentStream(w, n) {
  if (n.primary !== undefined) return n.primary;
  let best = null,
    q = 0;
  for (const a of inflow(w, n)) {
    if (a.stem) return (n.primary = a);
    const v = volume(w, a);
    if (v > q) {
      best = a;
      q = v;
    }
  }
  return (n.primary = best);
}
function streamName(w, n) {
  if (n.name) return n.name;
  if (n.stem) return (n.name = placeName(languageAt(w, [0, 0]), hashInt(w.s + 730)));
  const source = parentStream(w, n);
  if (source && volume(w, source) > 0.58) return (n.name = streamName(w, source));
  return (n.name = placeName(languageAt(w, n.p), n.s));
}
function valleyWidth(w, t) {
  const s = hashInt(w.s + 730);
  return (49 + roll(s, 13) * 70) * (1 + 0.26 * noise(s + 4, t / 2100, 1.5) + 0.11 * noise(s + 6, t / 425, 1.3));
}
function widthAt(w, n) {
  if (n.stem && n.stem.order <= 4) return valleyWidth(w, n.j * reachSize);
  const volumeWidth = 2.3 + 7.65 * volume(w, n) ** 0.787;
  return clamp(n.stem ? Math.max(volumeWidth, valleyWidth(w, 2 * reachSize)) : volumeWidth, 2.3, 132);
}
function flowAxis(w, n) {
  if (n.axis) return n.axis;
  const { axis, side, move } = w.basin;
  if (n.stem && n.stem.order <= 4) {
    const t = n.j * reachSize;
    return (n.axis = unit(add(axis, side, (valley(w.s, move, t + 8) - valley(w.s, move, t - 8)) / 16)));
  }
  const a = parentStream(w, n),
    b = downstream(w, n);
  const start = a ? unit(sub(n.p, a.p)) : null,
    end = b ? unit(sub(b.p, n.p)) : null;
  return (n.axis = start && end ? unit(add(start, end)) : start || end || axis);
}
function watercourse(w, n) {
  if (n.course) return n.course;
  const q = downstream(w, n);
  const old = n.stem && n.stem.order < 4,
    s = n.s;
  const length = dist(n.p, q.p),
    axis = unit(sub(q.p, n.p)),
    side = normal(axis);
  const terminal = q.shore < 0 || parentStream(w, q)?.key !== n.key;
  const from = flowAxis(w, n),
    to = terminal ? axis : flowAxis(w, q);
  const aWidth = widthAt(w, n),
    bWidth = terminal ? aWidth : widthAt(w, q);
  // Each triangle is divided between its edges at the incenter. Meanders
  // taper inside that wedge, so tributaries meet only at their shared node.
  const limits = [null, null];
  if (!old) {
    const common = new Set();
    adjacent(w, q, b => common.add(b.key));
    adjacent(w, n, c => {
      if (!common.has(c.key)) return;
      const d = dist(c.p, n.p),
        e = dist(c.p, q.p);
      const u = 0.5 * (length + d - e),
        h = (dot(side, sub(c.p, n.p)) * length) / (d + e + length);
      limits[h > 0 ? 1 : 0] = { left: Math.abs(h) / Math.max(1, u), right: Math.abs(h) / Math.max(1, length - u) };
    });
  }
  const slope = a => clamp(dot(a, side) / Math.max(0.48, dot(a, axis)), -1.32, 1.32);
  const first = slope(from),
    last = slope(to);
  const rough = 0.56 + 0.61 * roll(s, 11);
  const { axis: u, side: v, move } = w.basin;
  const lateral = !old && Math.abs(n.i) <= 1 && Math.abs(n.j) <= 3 && n.i * q.i >= 0;
  function pos(t) {
    if (t === 0) return n.p;
    if (t === 1) return q.p;
    if (old) {
      const y = (n.j + t) * reachSize;
      return add(add([0, 0], u, y), v, valley(w.s, move, y));
    }
    const l = t * length,
      f = 1 - t;
    const taper = clamp(t * f * 12);
    const bend =
      rough *
      taper *
      taper *
      (0.074 * length * noise(s + 6, t * 3.3, 1.231) +
        534 * noise(s + 7, l / 2170, 3.434) +
        151 * noise(s + 8, l / 638, 5.22) +
        43 * noise(s + 9, l / 256, 1.65) +
        6 * noise(s + 10, l / 93, 2.34));
    let off = length * t * f * (first * f ** 6 - last * t ** 6) + bend;
    const guide = limits[off > 0 ? 1 : 0];
    if (guide) {
      const span = Math.min(l * guide.left, (length - l) * guide.right) * 0.973;
      if (span > 0.001) off = span * Math.tanh(off / span);
      else off = 0;
    }
    const point = add(add(n.p, axis, l), side, off);
    // The original centreline has its own fine meanders. Preserve the side
    // of its valley for all lateral tributaries approaching that course.
    if (lateral) {
      const north = dot(point, u),
        bank = Math.sign(n.i + q.i);
      if (bank && Math.abs(north) < 2 * reachSize) {
        const min = Math.min(295, t * length * 0.21, f * length * 0.21);
        const diff = (dot(point, v) - valley(w.s, move, north)) * bank;
        if (diff < min) return add(point, v, bank * (min - diff));
      }
    }
    return point;
  }
  function width(t) {
    if (old) return valleyWidth(w, (n.j + t) * reachSize);
    const taper = clamp(t * (1 - t) * 12);
    return (
      mix(aWidth, bWidth, t) * (1 + taper * (0.21 * noise(s + 21, t * 6, 11) + 0.084 * noise(s + 27, t * 26, 3.1)))
    );
  }
  let end = 1;
  if (
    Math.min(n.shore, q.shore) < 0.265 ||
    Math.min(dist2(n.p, w.earth.head.p), dist2(n.p, w.earth.bay.p)) < 71000 ** 2
  ) {
    // Densify on tidal flats. The last dry sample and the first wet one
    // bracket the same mouth whether a caller requests an atlas or a street.
    const steps = Math.ceil(length / 8);
    let k = 0,
      shore = n.shore;
    while (k < steps) {
      const prev = k;
      k = Math.min(steps, k + (shore < 0.016 ? 1 : shore < 0.035 ? 4 : shore < 0.102 ? 15 : 39));
      shore = basinField(w, ...pos(k / steps));
      if (shore >= 0) continue;
      let lo = prev / steps,
        hi = k / steps;
      for (let j = 0; j < 15; j++) {
        const mid = (lo + hi) / 2;
        if (basinField(w, ...pos(mid)) < 0) hi = mid;
        else lo = mid;
      }
      end = hi;
      break;
    }
  }
  const direction = end === 1 ? to : unit(sub(pos(end), pos(Math.max(0, end - 15 / length))));
  const project = old ? p => dot(p, u) / reachSize - n.j : p => dot(sub(p, n.p), axis) / length;
  return (n.course = { length, pos, width, from, to: direction, end, project, lateral });
}
export function riverEdge(f, side, setback = 0) {
  const width = i => side * (f.widths[i] / 2 + setback),
    ps = offset(f.p, width);
  if (f.ends) {
    const n = ps.length - 1;
    // Adjacent reaches share a cross section. At an acute junction it can
    // point backwards relative to one reach. Keep both end vertices but
    // attach each bank to the vertex on its own side of the channel.
    const start = cross(sub(f.p[1], f.p[0]), f.ends[0]) < 0 ? -1 : 1;
    const end = cross(sub(f.p[n], f.p[n - 1]), f.ends[1]) < 0 ? -1 : 1;
    ps[0] = add(f.p[0], f.ends[0], start * width(0));
    // A mouth can be shorter than half its width. Carry the upstream
    // section to the coast before the two end caps can cross each other.
    if (n === 1 && !f.drainsTo && dist(f.p[0], f.p[1]) < Math.abs(width(0)) + Math.abs(width(n)))
      ps[n] = add(f.p[n], f.ends[0], start * width(n));
    else ps[n] = add(f.p[n], f.ends[1], end * width(n));
  }
  // On the inside of a tight meander an offset segment can double back.
  // Replace the fold with its true corner, leaving the centreline untouched.
  for (let i = ps.length - 3; i > 0; i--) {
    const a = ps[i],
      b = ps[i + 1],
      u = f.p[i],
      v = f.p[i + 1];
    if ((b[0] - a[0]) * (v[0] - u[0]) + (b[1] - a[1]) * (v[1] - u[1]) >= 0) continue;
    const hit = intersection(ps[i - 1], a, b, ps[i + 2], -1e-8);
    if (hit) ps.splice(i, 2, hit.p);
  }
  return ps;
}
function seasonalFlow(n, lake, discharge) {
  return lake ? n.wet < 0.25 : n.wet < 0.255 && discharge < 1.43;
}
// These describe the result of the bounded survey. Only the explicit
// closed-water formations describe a geological loss mechanism.
function poolDrainage(n) {
  if (n.spill) return 'overflow';
  if (n.stem || n.unresolved) return 'survey-limit';
  if (n.height < 400) return 'lowland';
  if (n.heat < 0.025) return 'cold';
  if (n.wet < 0.5) return 'dry';
  return 'enclosed';
}
function stillWater(w, n, q) {
  const s = n.s,
    size = clamp(80 + Math.sqrt(q) * 146, 120, 1380);
  const u = dir(roll(s, 43) * TAU),
    v = normal(u),
    ratio = 0.19 + 0.54 * roll(s, 44);
  const p = smooth(
    Array.from({ length: 39 }, (_, k) => {
      const t = (k * TAU) / 39,
        x = Math.cos(t),
        y = Math.sin(t);
      const r = size * (1 + 0.22 * noise(s + 38, x * 2, y * 2) + 0.15 * noise(s + 48, x * 5, y * 5));
      return add(add(n.p, u, x * r), v, y * ratio * r);
    }),
    2,
    true
  );
  const tags = { natural: 'water', water: 'lake', name: placeName(languageAt(w, n.p), s + 85) };
  if (seasonalFlow(n, true, q)) tags.intermittent = 'yes';
  return polygon('basin/' + n.i + '/' + n.j, p, tags, { surface: 'basin', centre: n.p, radius: size * 1.37, drainage: poolDrainage(n), ...(n.spill && { drainsTo: reachId(n) }) });
}
// The regional basin ends at the bedrock shore. Its sediment apron is
// downstream of that survey and must never move the contributing nodes.
export function* riverOutlets(w) {
  outlet(w);
  function mouth(n) {
    if (n.shore < 0 || n.shore > 0.3) return;
    const dest = downstream(w, n);
    if (!dest || dest.shore >= 0) return;
    const flux = volume(w, n);
    if (flux < 2.4 || seasonalFlow(n, false, flux)) return;
    const course = watercourse(w, n);
    // Meanders can meet a headland before a nominal tributary reaches
    // this node. Require an actual perennial supply from the interior.
    if (course.end * course.length < 140 || !incomingReaches(w, n).length) return;
    const p = course.pos(course.end);
    if (dist(p, w.earth.bay.p) < 57700 || dist(p, w.earth.head.p) < 35800) return;
    const from = course.pos(course.end - 119 / course.length);
    return {
      p,
      u: unit(sub(p, from)),
      width: course.width(course.end),
      rank: riverRank(w, n),
      runoff: flux,
      id: 'river/' + n.i + '/' + n.j,
      name: streamName(w, n),
      seed: n.s
    };
  }
  for (const ij of w.basin.trunk) {
    const f = mouth(junction(w, ...ij));
    if (f) yield f;
  }
  // Many rivers end in narrow inlets. Try real outflows into wider
  // shelves in the surrounding region, favouring greater discharge.
  for (let d = 3; d <= 44; d++) {
    const candidates = [];
    for (let a = -d; a <= d; a++)
      for (const b of Math.abs(a) === d ? Array.from({ length: 2 * d + 1 }, (_, k) => k - d) : [-d, d]) {
        const n = junction(w, a, b);
        if (n.stem) continue;
        const f = mouth(n);
        if (f) candidates.push(f);
      }
    yield* candidates.sort((a, b) => b.runoff - a.runoff);
  }
}
// The pool is still present after overflow. Locate the first intersection
// of its actual shoreline with the continuous course, before choosing a
// rendering interval. Preserve that exact point in every sampled line.
function spillway(w, n, course) {
  if (!n.spill) return null;
  if (course.outlet !== undefined) return course.outlet;
  const lake = (n.lake ??= stillWater(w, n, volume(w, n)));
  const step = 12 / course.length;
  let a = 0;
  while (a < course.end) {
    let b = Math.min(course.end, a + step);
    if (contains(course.pos(b), lake.p)) {
      a = b;
      continue;
    }
    for (let k = 0; k < 28; k++) {
      const mid = (a + b) / 2;
      if (contains(course.pos(mid), lake.p)) a = mid;
      else b = mid;
    }
    return (course.outlet = { lake: lake.id, t: b, p: course.pos(b), elevation: waterLevel(w, n) });
  }
  return (course.outlet = null);
}
function reach(w, n, step) {
  const q = volume(w, n),
    sink = !downstream(w, n);
  if (sink) return [(n.lake ??= stillWater(w, n, q))];
  const course = watercourse(w, n);
  const { length, pos, width, from, to, end } = course;
  if (end * length < 0.012) return [];
  const outlet = spillway(w, n, course);
  const count = Math.max(!outlet && length * end < 28 ? 1 : 4, Math.ceil((length * end) / step));
  const spill = outlet && {
    lake: outlet.lake, elevation: outlet.elevation, p: outlet.p.slice(),
    index: clamp(Math.round(count * outlet.t / end), 1, count - 1)
  };
  const p = [],
    ws = [];
  for (let i = 0; i <= count; i++) {
    const t = i === spill?.index ? outlet.t : (i / count) * end;
    p.push(pos(t));
    ws.push(width(t));
  }
  const id = 'river/' + n.i + '/' + n.j,
    mainWidth = width(0.5 * end);
  const waterway = mainWidth < 10 ? 'stream' : 'river';
  const tags = { waterway, width: String(Math.max(1, Math.round(mainWidth))) };
  if (mainWidth >= 13 || roll(n.s, 744) < 0.34) tags.name = streamName(w, n);
  if (seasonalFlow(n, false, q)) tags.intermittent = 'yes';
  const next = downstream(w, n);
  const drainsTo =
    end < 1 || next.shore < 0 ? null : (downstream(w, next) ? 'river/' : 'basin/') + next.i + '/' + next.j;
  const fan = !drainsTo ? sedimentCoast(w) : null;
  const river = line(id, p, tags, {
    width: mainWidth,
    widths: ws,
    ends: [normal(from), normal(to)],
    ...(spill && { spill }),
    drainsTo: fan?.source === id ? fan.main.id : drainsTo,
    ...(fan?.source === id && { distributaries: fan.arms.map(f => f.id) }),
    runoff: q
  });
  const pool = spill ? [{ ...n.lake, spill: { ...spill, p: spill.p.slice() } }] : [];
  if (step > 90 || tags.intermittent) return [river, ...pool];
  const banks = riverEdge(river, -1).concat(riverEdge(river, 1).reverse());
  const water = { natural: 'water', water: 'river' };
  if (tags.name) water.name = tags.name;
  return [river, polygon(id + '/banks', banks, water, { surface: 'river' }), ...pool];
}
// Atlas channels reuse the z6 curves. Follow a small, anchored sample
// downstream from each region, then choose the longest real headwater
// feeding it. The fixed search distance also bounds the query padding.
const atlasSpan = 32;
function atlasChannel(w, i, j, minimum) {
  let stem = junction(w, i, j);
  if (stem.shore < 0) return [];
  for (let k = 0; k < 10; k++) {
    const q = downstream(w, stem);
    if (!q || q.shore < 0) break;
    stem = q;
  }
  if (riverRank(w, stem) > 6) return [];
  function upstream(n, left) {
    let best = [];
    if (left)
      for (const a of inflow(w, n)) {
        if (riverRank(w, a) > 6) continue;
        const path = upstream(a, left - 1);
        if (path.length > best.length) best = path;
      }
    best.push(n);
    return best;
  }
  const nodes = upstream(stem, atlasSpan);
  for (let k = 0; k < atlasSpan; k++) {
    const q = downstream(w, nodes.at(-1));
    if (!q || q.shore < 0) break;
    nodes.push(q);
  }
  if (nodes.length < minimum) return [];
  const lines = [], pools = [];
  for (const n of nodes) {
    const [f, pool] = w.hydro.get(n.i + '/' + n.j + '/1750', () => reach(w, n, 1750));
    if (!f || (lines.length && lines.at(-1).drainsTo !== f.id)) break;
    if (pool?.surface === 'basin') pools.push(pool);
    lines.push(f);
    if (f.distributaries) {
      lines.push(sedimentCoast(w).main);
      break;
    }
    if (!f.drainsTo) break;
  }
  // Never cut a visible channel at the search limit or at a missing
  // tributary. Its last reach ends on the coast or at a real lake.
  return lines.length >= minimum && !lines.at(-1).drainsTo ? lines.concat(pools) : [];
}
function atlasRivers(w, b, z, box) {
  const found = new Map(),
    stride = 32,
    halo = atlasSpan + 14;
  const ext = pad(
    box.map(c => c / reachSize),
    halo
  );
  const { side, axis } = w.basin;
  const search = pad(b, (halo + stride / 2) * reachSize * Math.SQRT2);
  const sparse = z < 5;
  for (let j = Math.floor(ext[1] / stride); j <= Math.floor(ext[3] / stride); j++) {
    for (let i = Math.floor(ext[0] / stride); i <= Math.floor(ext[2] / stride); i++) {
      const p = add(add([0, 0], side, reachSize * stride * (i + 0.5)), axis, reachSize * stride * (j + 0.5));
      if (!inside(p, search)) continue;
      const list = w.atlasChannels.get((sparse ? 4 : 5) + '/' + i + '/' + j, () => {
        const local = new Map(),
          s = catchmentSeed(w, i, j);
        // One sample at z4. Add four more at z5, always in different
        // subcells. Keep the founding valley in the sample at both scales.
        for (let k = !i && !j ? -1 : 0; k < (sparse ? 1 : 5); k++) {
          const cell = (Math.floor(roll(s, 6013) * 8) + k * 5) % 8;
          const x = k < 0 ? 0 : i * stride + (cell % 4) * 8 + Math.floor(roll(s, k * 2 + 6014) * 8);
          const y = k < 0 ? 0 : j * stride + Math.floor(cell / 4) * 16 + Math.floor(roll(s, k * 2 + 6015) * 16);
          const run = atlasChannel(w, x, y, sparse ? 16 : 10);
          for (const f of run) local.set(f.id, f);
        }
        return [...local.values()];
      });
      for (const f of list) if (hits(f.box, b)) found.set(f.id, f);
    }
  }
  return [...found.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

function tributaryDomain(w, n) {
  if (n.territory) return n.territory;
  const [x, y] = n.p,
    r = tributaryRadius;
  let ring = [
    [x - r, y - r],
    [x + r, y - r],
    [x + r, y + r],
    [x - r, y + r]
  ];
  const peers = [];
  for (let j = n.j - 3; j <= n.j + 3; j++)
    for (let i = n.i - 3; i <= n.i + 3; i++) {
      if (i === n.i && j === n.j) continue;
      const other = junction(w, i, j);
      if (dist2(other.p, n.p) > (r * 2) ** 2) continue;
      peers.push(other);
      ring = bisectRegion(ring, n.p, other.p);
    }
  // The line remains inside the convex cell except for its short join
  // from the last mesh point onto the true surface of the trunk river.
  return (n.territory = { box: pad(bounds(ring), 430), peers });
}

// Survey mountain catchments only in the belt where settlement is sparse.
function tributaryPlan(w, n) {
  if (!n.forest) return null;
  return w.brooks.get(n.key, () => {
    const { box, peers } = tributaryDomain(w, n);
    const streams = mainRivers(w, pad(box, 200), 12);
    const sources = streams
      .filter(f => f.kind === 'line' && !f.tags.intermittent)
      .map(f => naturalProfile(w, f.id));
    if (!sources.length) return indexTributaries([]);
    return indexTributaries(
      makeTributaries(
        w,
        n,
        peers,
        sources,
        streams.filter(f => f.surface === 'basin')
      )
    );
  });
}

function tributaryList(w, b) {
  const { axis, side } = w.basin;
  const corners = [
    [b[0], b[1]],
    [b[0], b[3]],
    [b[2], b[1]],
    [b[2], b[3]]
  ];
  const range = bounds(corners.map(p => [dot(p, side) / reachSize, dot(p, axis) / reachSize]));
  const box = pad(b, tributaryRadius + 1000),
    out = [];
  for (let j = Math.ceil(range[1] - 2.1); j <= Math.floor(range[3] + 2.1); j++) {
    for (let i = Math.ceil(range[0] - 2.1); i <= Math.floor(range[2] + 2.1); i++) {
      const n = junction(w, i, j);
      if (!n.forest || !inside(n.p, box) || !hits(tributaryDomain(w, n).box, b)) continue;
      for (const record of tributaryPlan(w, n).records) if (hits(b, record.f.box)) out.push(record);
    }
  }
  return out;
}
export function waterfalls(w, b, z) {
  if (z < 11) return [];
  const falls = [];
  for (const { waterfall } of tributaryList(w, pad(b, 12))) {
    if (!waterfall || waterfall.detail > z || !hits(waterfall.box, b)) continue;
    const pool = plungeBasin(waterfall);
    if (hits(pool.box, b)) falls.push(pool);
    falls.push(waterfall);
  }
  return falls;
}

// Survey only wet mountain junctions and stop as soon as there is a live
// example of each form. A tour never alters the underlying drainage plan.
export function waterfallDestinations(w) {
  const rows = new Map(),
    types = Object.keys(fallNames);
  let surveyed = 0;
  for (let k = 0; k < 60000 && surveyed < 90 && rows.size < types.length; k++) {
    const s = gridHash(w.s + 12335, k, 9);
    const n = junction(w, Math.round((roll(s, 6) - 0.5) * 2250), Math.round((roll(s, 8) - 0.5) * 2250));
    if (!n.forest || n.wet < 0.59 || n.heat < 0.074) continue;
    surveyed++;
    for (const { waterfall: feature } of tributaryPlan(w, n).records) {
      if (!feature) continue;
      const { type, rock, lip } = feature.fall;
      if (rows.has(type)) continue;
      rows.set(type, {
        group: 'Waterfalls',
        name: feature.tags.name,
        icon: 'water',
        feature,
        p: lip,
        z: 18,
        description: fallNames[type] + ' · ' + feature.tags.height + ' m over ' + rock
      });
    }
  }
  return types.map(t => rows.get(t)).filter(Boolean);
}
// Reintroduce metre-scale ledges after grading the landscape on a 16 m
// spline. Test one padded cell at a time, never resurvey per grid vertex.
export function fallGround(w, x, y, h) {
  const i = Math.floor(x / 512),
    j = Math.floor(y / 512);
  const falls = w.fallCells.get(i + '/' + j, () => {
    const box = centerBox([i * 512 + 256, j * 512 + 256], 256 + 14);
    return tributaryList(w, pad(box, 12))
      .filter(r => r.waterfall && hits(r.waterfall.box, box))
      .map(r => r.waterfall.fall);
  });
  for (const fall of falls) {
    const s = fallSection(fall, x, y);
    if (!s) continue;
    return fallGrade(s, h);
  }
  return h;
}
export function rivers(w, b, z) {
  const out = mainRivers(w, b, z);
  if (z >= 6) {
    const fan = sedimentCoast(w);
    if (fan && hits(fan.box, b) && z >= fan.rank) {
      for (const arm of fan.arms) if (arm.detail <= z && hits(arm.box, b)) out.push(arm);
    }
  }
  if (z >= 11) for (const { f } of tributaryList(w, pad(b, 100))) if (f.detail <= z) out.push(f);
  return out;
}

function mainRivers(w, b, z) {
  const { axis, side } = w.basin;
  const box = bounds(
    [
      [b[0], b[1]],
      [b[2], b[1]],
      [b[0], b[3]],
      [b[2], b[3]]
    ].map(p => [dot(p, side), dot(p, axis)])
  );
  if (z < 6) return atlasRivers(w, b, z, box);
  // From z11 a branch may meet any surveyed vertex. The banks appear at z12.
  const step = z >= 11 ? 30 : z >= 10 ? 150 : z >= 9 ? 380 : z >= 8 ? 850 : 1750,
    out = [];
  const near =
    Math.abs(box[0] + box[2]) < box[2] - box[0] + 240000 && Math.abs(box[1] + box[3]) < box[3] - box[1] + 211000;
  const d = (near ? 3.38 : 2.59) * reachSize,
    search = pad(b, d);
  for (let j = Math.ceil((box[1] - d) / reachSize); j <= Math.floor((box[3] + d) / reachSize); j++) {
    for (let i = Math.ceil((box[0] - d) / reachSize); i <= Math.floor((box[2] + d) / reachSize); i++) {
      const n = junction(w, i, j);
      if (n.shore < 0 || !inside(n.p, search)) continue;
      const dest = downstream(w, n);
      if (dest && !hits(pad(bounds([n.p, dest.p]), 6120), b)) continue;
      if (!dest && !inside(n.p, pad(b, 2100))) continue;
      if (riverRank(w, n) > z) continue;
      const fs = w.hydro.get(i + '/' + j + '/' + step, () => reach(w, n, step));
      for (const f of fs) if ((z >= 12 || f.surface !== 'river') && hits(pad(f.box, 120), b)) out.push(f);
    }
  }
  return out;
}
function nearbyChannels(w, p, visit, extra = 0, visitBrooks = null) {
  const { axis, side } = w.basin;
  const x = dot(p, side) / reachSize,
    y = dot(p, axis) / reachSize;
  const span = Math.abs(y) < 3.5 && Math.abs(x) < 6 ? 2.78 : 2.29;
  for (let j = Math.ceil(y - span); j <= Math.floor(y + span); j++)
    for (let i = Math.ceil(x - span); i <= Math.floor(x + span); i++) {
      const n = junction(w, i, j);
      if (
        visitBrooks &&
        n.forest &&
        dist2(p, n.p) < (tributaryRadius + 520 + extra) ** 2 &&
        inside(p, pad(tributaryDomain(w, n).box, extra || 180))
      )
        visitBrooks(tributaryPlan(w, n));
      if (n.shore < 0) continue;
      const q = downstream(w, n);
      if (!q || n.spill) {
        const gap = dist(p, n.p);
        if (gap < 3500 + extra && riverRank(w, n) <= 10) visit(n, null, null);
        if (!q) continue;
      }
      if (segDist2(p, n.p, q.p) > (5550 + extra) ** 2 && !n.stem) continue;
      if (riverRank(w, n) > 10) continue;
      visit(n, q, watercourse(w, n));
    }
}
export function riverProximity(w, p, kind = null) {
  let best = Infinity;
  nearbyChannels(w, p, (n, q, f) => {
    if (!q) {
      if (kind === 'river') return;
      best = Math.min(best, dist(p, n.p) - clamp(80 + Math.sqrt(volume(w, n)) * 146, 120, 1380) * 1.37);
      return;
    }
    if (kind === 'lake') return;
    const count = Math.max(1, Math.ceil((f.length * f.end) / 167));
    const path = (f.sample ??= Array.from({ length: count + 1 }, (_, k) => f.pos((f.end * k) / count)));
    for (let k = 1; k < path.length; k++) best = Math.min(best, Math.sqrt(segDist2(p, path[k - 1], path[k])));
  });
  return Math.max(0, best);
}

// Junctions carry one water level shared by every tributary. Limit the
// upstream search to 64 reaches (about 1,100 km). A headwater beyond the
// horizon implies a very long trunk at base level. The same bound applies
// farther downstream, so that fallback cannot introduce an uphill step.
function stageAt(w, n, remaining = 64) {
  if (n.shore < 0) return { level: 0, depth: 0 };
  if (remaining <= 0) return null;
  if (n.stage) return n.stage.depth <= remaining ? n.stage : null;
  const shore = clamp(n.shore / 0.043);
  let level = (climatePoint(w, ...n.p, null) - 1.5) * shore * shore * (3 - 2 * shore);
  let depth = 1;
  // A coastal fragment can meet a sea cliff within a few hundred metres.
  // Limit the resulting short reach before propagating its level downstream.
  const outgoing = downstream(w, n);
  if (outgoing) {
    const channel = watercourse(w, n);
    if (channel.end < 1 || outgoing.shore < 0) level = Math.min(level, channel.length * channel.end * 0.16);
  }
  for (const source of inflow(w, n)) {
    if (riverRank(w, source) > 10) continue;
    const course = watercourse(w, source);
    if (course.end < 1) continue;
    const above = stageAt(w, source, remaining - 1);
    if (!above) return null;
    depth = Math.max(depth, above.depth + 1);
    // Leave a small fall along shallow plains. In mountains a lower
    // downstream valley already supplies a larger elevation change.
    const fall = Math.min(above.level * 0.085, course.length * 0.00015);
    level = Math.min(level, above.level - fall);
  }
  return (n.stage = { level: Math.max(0, level), depth });
}
function waterLevel(w, n) {
  return stageAt(w, n)?.level ?? 0;
}

function channelHeight(w, n, q, course, fraction) {
  if (!course.profile) {
    const high = waterLevel(w, n);
    const low = course.end < 1 || q.shore < 0 ? 0 : waterLevel(w, q);
    const count = Math.max(2, Math.ceil((course.length * course.end) / 650));
    const values = new Float64Array(count + 1);
    // Apportion the drop along the valley. Steeper downslope runs
    // carry more of it. A bounded positive weight leaves a small grade
    // through hollows without forcing the remaining fall into the last bend.
    let weight = 0,
      previous = climatePoint(w, ...n.p, null);
    const scale = Math.max(1, ((course.length * course.end) / count) * 0.034);
    for (let i = 1; i <= count; i++) {
      const h = climatePoint(w, ...course.pos((i / count) * course.end), null);
      const drop = previous - h;
      weight += 1 + (0.78 * drop) / (scale + Math.abs(drop));
      values[i] = weight;
      previous = h;
    }
    let last = 0;
    for (let i = 1; i < count; i++) {
      const t = i / count;
      const smoothed = (last + 2 * values[i] + values[i + 1]) * 0.25;
      last = values[i];
      values[i] = mix(high, low, mix(t, smoothed / weight, 0.84));
    }
    values[0] = high;
    values[count] = low;
    course.profile = values;
  }
  const values = course.profile;
  if (fraction >= 1) return values[values.length - 1];
  const outlet = spillway(w, n, course);
  if (outlet) {
    const start = outlet.t / flowingFraction(w, q, course);
    if (fraction <= start) return values[0];
    fraction = (fraction - start) / (1 - start);
  }
  const t = clamp(fraction) * (values.length - 1);
  const i = Math.min(values.length - 2, Math.floor(t));
  return mix(values[i], values[i + 1], t - i);
}

// Use the same parametric course at every scale. The rendering vertices
// are samples along it, so snapping only to a coarsened drawing would put
// the level of a tight bend on the opposite bank at another zoom.
function closeToCourse(p, course, t, best) {
  const { length, end, pos } = course;
  const d = length * end;
  if (best <= 1e-8) return { t, gap: 0 };
  // The projected distance bounds how far the closest point can lie
  // along the axis. Test nearby segments before refining that interval.
  const radius = Math.min(520, Math.sqrt(best) + 2);
  const steps = Math.max(4, Math.ceil(d / 30));
  const at = (t / end) * steps;
  // Near the protected central valley a lateral tributary can be
  // displaced along its axis to keep it on the right bank. Its centre
  // cannot be recovered by projection alone.
  const span = course.lateral ? steps : Math.ceil((radius / d) * steps) + 1;
  const first = Math.max(0, Math.floor(at) - span),
    last = Math.min(steps, Math.ceil(at) + span);
  const points = (course.detailed ??= []);
  // A displaced tributary needs a search over the complete reach. Cache
  // consecutive segment bounds on the same evictable course. They include
  // both end points, and follow source order to preserve ties at bends.
  const blocks = course.lateral ? (course.bounds ??= []) : null;
  const x = p[0], y = p[1];
  for (let i = first; i < last; ) {
    const stop = blocks ? Math.min(last, i + 24) : last;
    if (blocks) {
      let box = blocks[i / 24];
      if (!box) {
        let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
        for (let k = i; k <= stop; k++) {
          const q = (points[k] ??= pos((k / steps) * end));
          left = Math.min(left, q[0]);
          top = Math.min(top, q[1]);
          right = Math.max(right, q[0]);
          bottom = Math.max(bottom, q[1]);
        }
        box = blocks[i / 24] = [left, top, right, bottom];
      }
      const dx = Math.max(0, box[0] - x, x - box[2]);
      const dy = Math.max(0, box[1] - y, y - box[3]);
      if (dx * dx + dy * dy > best + 1e-5) {
        i = stop;
        continue;
      }
    }
    let a = (points[i] ??= pos((i / steps) * end));
    while (i < stop) {
      const k = ++i;
      const b = (points[k] ??= pos((k / steps) * end));
      const dx = b[0] - a[0], dy = b[1] - a[1];
      const u = clamp(((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1));
      const d2 = (x - (a[0] + dx * u)) ** 2 + (y - (a[1] + dy * u)) ** 2;
      if (d2 < best) {
        best = d2;
        t = ((k - 1 + u) / steps) * end;
      }
      a = b;
    }
  }
  return { t, gap: Math.sqrt(best) };
}

// Hold the end of an incoming channel at lake level. Heights refer
// to the water surface, not water depth or the underlying river bed.
function flowingFraction(w, q, course) {
  if (course.end < 1 || q.shore < 0 || (downstream(w, q) && !q.spill)) return course.end;
  const lake = (q.lake ??= stillWater(w, q, volume(w, q)));
  return Math.max(0.55, 1 - (lake.radius * 1.3) / course.length);
}

function brookRecord(w, id) {
  const match = /^(brook\/(-?\d{1,8})\/(-?\d{1,8})\/\d{1,6})(\/fall)?$/.exec(id);
  if (!match) return null;
  const record = tributaryPlan(w, junction(w, +match[2], +match[3]))?.byId.get(match[1]);
  return record && (!match[4] || record.waterfall) ? record : null;
}

function brookProfile(w, id) {
  const record = brookRecord(w, id);
  if (!record) return null;
  const { f, elevations } = record;
  let metres = 0;
  const points = f.p.map((p, i) => {
    if (i) metres += dist(p, f.p[i - 1]);
    const sample = { p: p.slice(), metres, elevation: elevations[i], width: f.widths[i] };
    if (f.cataract && (record.lip === i || record.lip + f.cataract.steps.length - 1 === i))
      sample.waterfall = record.waterfall.id;
    return sample;
  });
  return {
    id: f.id,
    water: 'stream',
    name: f.tags.name,
    intermittent: false,
    drainsTo: f.drainsTo,
    joinIndex: f.joinIndex,
    metres,
    fall: elevations[0] - elevations.at(-1),
    points
  };
}

// Tributary planning, road alignment and dam surveys must all start with
// the same unmodified catchment, in any query order.
export function naturalProfile(w, id) {
  if (typeof id === 'string' && id.startsWith('floodplain/')) return braidProfile(w, id);
  if (typeof id === 'string' && id.startsWith('delta/')) return distributaryProfile(w, id);
  if (typeof id === 'string' && id.startsWith('karst/')) return karstProfile(w, id);
  if (typeof id === 'string' && id.startsWith('brook/')) return brookProfile(w, id);
  const match = typeof id === 'string' && /^river\/(-?\d{1,8})\/(-?\d{1,8})(?:\/banks)?$/.exec(id);
  if (!match) return null;
  const i = Number(match[1]),
    j = Number(match[2]);
  const n = junction(w, i, j),
    q = downstream(w, n);
  if (!q || riverRank(w, n) > 10) return null;
  const [river] = w.hydro.get(i + '/' + j + '/30', () => reach(w, n, 30));
  if (!river) return null;
  const course = watercourse(w, n),
    stop = flowingFraction(w, q, course);
  let metres = 0;
  const points = river.p.map((p, k, path) => {
    if (k) metres += dist(p, path[k - 1]);
    if (k === river.spill?.index)
      return { p: p.slice(), metres, elevation: river.spill.elevation, width: river.widths[k], spill: river.spill.lake };
    const t = (k / (path.length - 1)) * course.end;
    return { p: p.slice(), metres, elevation: channelHeight(w, n, q, course, t / stop), width: river.widths[k] };
  });
  return {
    id: river.id,
    water: river.tags.waterway,
    name: river.tags.name,
    intermittent: !!river.tags.intermittent,
    ...(river.spill && { spill: { ...river.spill, p: river.spill.p.slice() } }),
    ...(q.spill && course.end === 1 && {
      receivingLake: { id: q.lake.id, elevation: waterLevel(w, q) }
    }),
    drainsTo: river.drainsTo,
    ...(river.distributaries && { distributaries: river.distributaries.slice() }),
    metres,
    fall: points[0].elevation - points.at(-1).elevation,
    points
  };
}
// Reject low-gradient reaches before constructing their fine bank survey.
// This path also serves single-reach profile requests outside the viewport.
export function candidateReach(w, id) {
  const key = typeof id === 'string' && /^river\/(-?\d{1,8})\/(-?\d{1,8})$/.exec(id);
  if (!key) return;
  const n = junction(w, Number(key[1]), Number(key[2]));
  if (n.stem || n.shore < 0) return;
  const q = downstream(w, n);
  // A mapped lake remains a break in the free-flowing valley, even
  // when it spills. Do not back a second pool up to either shoreline.
  if (!q || q.shore < 0 || !downstream(w, q) || n.spill || q.spill) return;
  const runoff = volume(w, n);
  if (runoff < 1 || seasonalFlow(n, false, runoff)) return;
  const course = watercourse(w, n);
  if (course.end < 1) return;
  const drop = waterLevel(w, n) - waterLevel(w, q);
  if (drop < course.length * 0.003 || drop > course.length * 0.124) return;
  return { runoff, name: streamName(w, n), seed: n.s };
}
export function riverProfile(w, id) {
  const profile = naturalProfile(w, id);
  if (!profile || !profile.id.startsWith('river/')) return profile;
  const dam = damForReach(w, profile.id, profile);
  return dam ? impoundProfile(dam, profile) : profile;
}
// Physical routing is over complete reaches. A tributary may have met
// the coast before arriving at its nominal neighbour in the catchment grid.
function incomingReaches(w, node) {
  return inflow(w, node)
    .filter(a => {
      if (a.shore < 0 || riverRank(w, a) > 10) return false;
      const course = watercourse(w, a);
      return course.end === 1 && course.length >= 0.012;
    })
    .sort((a, b) => volume(w, b) - volume(w, a) || a.i - b.i || a.j - b.j);
}
const reachId = n => 'river/' + n.i + '/' + n.j;

// Fine branches meet other branches at a junction, or meet a surveyed
// vertex partway down a larger river. Preserve that entry on the itinerary.
function traceState(w, id) {
  if (id.startsWith('floodplain/')) {
    const { drainsTo } = braidProfile(w, id);
    return { upstream: [drainsTo], runoff: traceState(w, drainsTo).runoff };
  }
  if (id.startsWith('delta/')) {
    const arm = distributaryProfile(w, id);
    return { upstream: arm.upstream, runoff: arm.runoff };
  }
  if (id.startsWith('karst/')) return { upstream: karstProfile(w, id).upstream, runoff: 1 };
  if (id.startsWith('brook/')) {
    const { feeders, f } = brookRecord(w, id);
    return { upstream: feeders, runoff: f.runoff };
  }
  const [, i, j] = id.split('/');
  const node = junction(w, +i, +j);
  return { upstream: incomingReaches(w, node).map(reachId), runoff: volume(w, node) };
}

// Start-of-reach tributaries retain their original contract. A lateral
// feeder joins a specific vertex farther along the river. Return these
// separately, excluding everything upriver of the chosen entry point.
function sideChannels(w, current, entry, previous) {
  if (current.intermittent || !current.id.startsWith('river/')) return [];
  const inlets = [];
  for (const { f } of tributaryList(w, bounds(current.points.map(q => q.p)))) {
    if (f.drainsTo !== current.id || f.id === previous?.id || f.joinIndex < entry) continue;
    inlets.push({
      id: f.id,
      index: f.joinIndex,
      metres: current.points[f.joinIndex].metres - current.points[entry].metres
    });
  }
  return inlets.sort((a, b) => a.index - b.index);
}

// The headwater follows the largest mapped contribution upstream of the
// selected reach. Downstream we follow the exported drainsTo chain exactly.
// Omit spacing for a compact itinerary. A sampled trace includes both
// endpoints and every confluence, irrespective of the sampling interval.
export function traceRiver(w, id, { limit = 128, spacing = 0 } = {}) {
  if (spacing !== 0 && (!Number.isFinite(spacing) || spacing < 30 || spacing > 50000))
    throw new RangeError('Expected a sample interval of 30 to 50,000 metres');
  if (!Number.isInteger(limit) || limit < 1 || limit > 256) throw new RangeError('Expected 1 to 256 reaches');
  const selected = riverProfile(w, id);
  if (!selected) return null;
  let source = selected.id;
  let head = traceState(w, source);
  for (let i = 1; i < limit && head.upstream.length; i++) {
    source = head.upstream[0];
    head = traceState(w, source);
  }
  const headwater = !head.upstream.length;
  const sections = [],
    samples = spacing ? [] : null;
  let metres = 0,
    currentId = source,
    startIndex = 0;
  for (let k = 0; k < limit; k++) {
    const current = currentId === selected.id ? selected : riverProfile(w, currentId);
    if (!current) break;
    const { id, name, points, intermittent, water, distributaries } = current;
    // All arms start at the surveyed mouth. Follow an explicitly chosen
    // branch, otherwise use the outlet carrying the largest flow.
    // A selected braid divides the main reach into two disjoint sections.
    // Resume below the join without traversing the bypassed length twice.
    const split = selected.splitIndex != null && id === selected.drainsTo && startIndex === 0;
    const endIndex = split ? selected.splitIndex : points.length - 1;
    const drainsTo = split || distributaries?.includes(selected.id) ? selected.id : current.drainsTo;
    const from = points[startIndex],
      to = points[endIndex];
    const previous = sections.at(-1);
    if (!from || (previous && previous.drainsTo !== id)) break;
    const state = k ? traceState(w, id) : head;
    const tributaries = startIndex ? [] : state.upstream.filter(value => value !== previous?.id);
    const laterals = sideChannels(w, current, startIndex, previous).filter(s => s.index <= endIndex);
    if (samples) {
      const joins = laterals.length ? new Set(laterals.map(s => s.index)) : null;
      for (let i = startIndex; i <= endIndex; i++) {
        const q = points[i],
          distance = metres + (q.metres - from.metres);
        if (samples.length && i === startIndex) continue;
        if (
          samples.length &&
          q !== to &&
          !q.waterfall &&
          !q.spill &&
          !q.dam &&
          !joins?.has(i) &&
          distance - samples.at(-1).metres < spacing
        )
          continue;
        samples.push({ ...q, p: q.p.slice(), metres: distance, section: k });
      }
    }
    const length = to.metres - from.metres;
    sections.push({
      id,
      name,
      water,
      intermittent,
      drainsTo,
      tributaries,
      ...(laterals.length ? { laterals } : {}),
      runoff: state.runoff,
      ...(distributaries && { distributaries }),
      ...(current.tidal && { tidal: true }),
      ...(current.spill && startIndex <= current.spill.index && current.spill.index <= endIndex && { spill: current.spill }),
      ...(current.dam && { dam: current.dam }),
      ...(current.underground && { underground: true }),
      from: from.p,
      to: to.p,
      startLevel: from.elevation,
      endLevel: to.elevation,
      offset: metres,
      metres: length,
      fall: from.elevation - to.elevation,
      ...(startIndex ? { startIndex } : {}),
      ...(split ? { endIndex } : {})
    });
    metres += length;
    if (
      !drainsTo?.startsWith('river/') &&
      !drainsTo?.startsWith('brook/') &&
      !drainsTo?.startsWith('floodplain/') &&
      !drainsTo?.startsWith('delta/') &&
      !(drainsTo?.startsWith('karst/') && !drainsTo.endsWith('/sink'))
    )
      break;
    startIndex = current.joinIndex || 0;
    currentId = drainsTo;
  }
  if (!sections.length) return null;
  const last = sections.at(-1);
  const outlet = !last.drainsTo
    ? 'coast'
    : last.drainsTo.startsWith('basin/')
      ? 'lake'
      : last.drainsTo.endsWith('/sink')
        ? 'sinkhole'
        : 'limit';
  const receiver =
    outlet === 'coast'
      ? coastalWater(w, ...last.to)
      : outlet === 'lake'
        ? 'lake'
        : outlet === 'sinkhole'
          ? 'aquifer'
          : null;
  return {
    selected: selected.id,
    basinId: outlet === 'limit' ? null : last.tidal ? sedimentCoast(w).source : last.drainsTo || last.id,
    receiver,
    source: sections[0].id,
    headwater,
    outlet,
    complete: headwater && outlet !== 'limit',
    metres,
    fall: sections[0].startLevel - last.endLevel,
    ...(samples ? { points: samples } : {}),
    sections
  };
}

// Approximate drainage divides by the same junction cells that contribute
// runoff. Near a channel, use the actual valley even at a cell boundary.
// The terminal reach identifies a coastal outlet or a closed lake.
export function drainageBasin(w, p, channel) {
  if (channel?.id.startsWith('delta/'))
    return { id: sedimentCoast(w).source, first: channel.id, outlet: 'coast', mapped: true };
  if (channel?.id.startsWith('karst/'))
    return { id: channel.id.replace(/[^/]+$/, 'sink'), first: channel.id, outlet: 'sinkhole', mapped: true };
  let node = null;
  if (channel) {
    const reach = channel.id.startsWith('brook/') ? brookRecord(w, channel.id).receiver : channel.id;
    const [, i, j] = reach.split('/');
    node = junction(w, +i, +j);
  } else {
    const x = Math.round(dot(p, w.basin.side) / reachSize),
      y = Math.round(dot(p, w.basin.axis) / reachSize);
    let best = Infinity;
    for (let i = x - 2; i <= x + 2; i++)
      for (let j = y - 2; j <= y + 2; j++) {
        const candidate = junction(w, i, j);
        const d = dist2(p, candidate.p);
        if (d < best) {
          best = d;
          node = candidate;
        }
      }
    if (node.shore < 0) return null;
  }
  let first = channel?.id.startsWith('brook/') ? channel.id : null;
  for (let k = 0; k < 128; k++) {
    const next = downstream(w, node);
    const id = next ? reachId(node) : 'basin/' + node.i + '/' + node.j;
    const visible = riverRank(w, node) <= 10;
    if (visible && !first) first = id;
    if (!next || next.shore < 0 || (visible && watercourse(w, node).end < 1))
      return { id, first, outlet: next ? 'coast' : 'lake', mapped: visible, ...(!next && { termination: poolDrainage(node) }) };
    node = next;
  }
  return { id: null, first, outlet: 'limit', mapped: false };
}

// Bound the surrounding relief on both sides of a channel. Combine the
// bounds from every tributary so switching to another nearest bend does
// not cut a cliff through the valley. Actual water always has priority.
const bankMargin = 180,
  valleyMargin = 3600;
function sampleWater(w, x, y, ground, margin = bankMargin) {
  const range = ground ? valleyMargin : margin,
    p = [x, y];
  let result = null,
    closest = Infinity,
    floor = 0,
    ceiling = Infinity;
  function consider(gap, bankDistance, elevation, water, id, n, flankRange = range) {
    if (ground && bankDistance > 0) {
      const d = bankDistance;
      // The constraint weakens continuously towards its outer edge.
      const flank = 0.145 + (0.087 * d) / Math.max(1, flankRange - d);
      ceiling = Math.min(ceiling, elevation + d * flank);
      // Banks just outside the water rise slightly before the floodplain
      // is free to descend toward a separate valley.
      floor = Math.max(floor, elevation + 0.035 * Math.min(100, d) - Math.max(0, d - 100) * flank);
    }
    // A pool is measured from its rim and a stream from its centreline.
    // Just upstream of the rim a dry margin can be closer than the wet
    // channel itself. Prefer actual water, then the nearest sample.
    if (bankDistance > margin) return;
    const wet = bankDistance <= 0;
    if (result && (wet !== (result.bankDistance <= 0) ? !wet : gap >= closest)) return;
    closest = gap;
    result = { id, water, elevation, bankDistance };
    if (water === 'lake' && n) {
      result.drainage = poolDrainage(n);
      const outlet = n.spill && spillway(w, n, watercourse(w, n));
      if (outlet) {
        result.drainsTo = reachId(n);
        result.sill = outlet.p.slice();
      }
    }
    if (margin > bankMargin) result.intermittent = n ? seasonalFlow(n, water === 'lake', volume(w, n)) : false;
  }
  nearbyChannels(
    w,
    p,
    (n, q, course) => {
      if (!q) {
        if (dist2(p, n.p) > (1920 + range) ** 2) return;
        const lake = (n.lake ??= stillWater(w, n, volume(w, n)));
        let gap = Infinity;
        for (let i = 0; i < lake.p.length; i++)
          gap = Math.min(gap, segDist2(p, lake.p[i], lake.p[(i + 1) % lake.p.length]));
        gap = Math.sqrt(gap);
        if (contains(p, lake.p)) gap = -gap;
        if (gap <= range) consider(gap, gap, waterLevel(w, n), 'lake', lake.id, n);
        return;
      }
      if (closest < 0 || course.end * course.length < 0.012) return;
      const projected = clamp(course.project(p), 0, course.end);
      const d2 = dist2(p, course.pos(projected));
      if (!course.lateral && d2 > (2200 + range) ** 2) return;
      const { t, gap } = closeToCourse(p, course, projected, d2);
      const bankDistance = gap - course.width(t) / 2;
      if (bankDistance > range || (!ground && gap >= closest)) return;
      const stop = flowingFraction(w, q, course);
      const elevation = channelHeight(w, n, q, course, t / stop);
      consider(
        gap,
        bankDistance,
        elevation,
        course.width(0.5 * course.end) < 10 ? 'stream' : 'river',
        reachId(n),
        n
      );
    },
    ground || margin > bankMargin ? range : 0,
    plan => visitTributaries(plan, p, ground ? 400 : margin, consider)
  );
  if (ground)
    ground.elevation = floor <= ceiling ? clamp(ground.elevation, floor, ceiling) : (floor + ceiling) * 0.5;
  return result;
}
// For floodplain planning, extend the bank search without changing the
// shorter watercourseAt contract or the terrain used for a road profile.
export function valleyWater(w, x, y) {
  const pumped = polderWater(w, x, y, 420);
  if (pumped) return pumped;
  const local = poolWater(w, x, y, 430) || karstWater(w, x, y, 430) || distributaryAt(w, x, y, 460);
  return local ? { ...local, intermittent: false } : sampleWater(w, x, y, null, 1450);
}
export function watercourseAt(w, x, y) {
  if (!Number.isFinite(x) || !Number.isFinite(y)) throw new TypeError('Expected world coordinates');
  const island = islandSample(w, x, y);
  if (island) return island.channel ? {
    id: island.channel, water: island.water, elevation: island.h, bankDistance: island.bankDistance ?? 0
  } : null;
  const pumped = polderWater(w, x, y);
  if (pumped) return pumped;
  return poolWater(w, x, y) || karstWater(w, x, y) || distributaryAt(w, x, y) || sampleWater(w, x, y, null);
}
import { formationTerrain } from './landforms.js';
import { seafloorAt } from './bathymetry.js';

export function terrainAt(w, x, y) {
  const t = islandTerrain(w, x, y) ?? surveyedTerrain(w, x, y, surfaceTerrain(w, x, y));
  if (t.ocean) {
    const bed = seafloorAt(w,x,y);
    if(bed) return {...t, bedElevation:bed.elevation, seafloor:bed.forms, sediment:bed.sediment};
  }
  return formationTerrain(w,x,y,t);
}
function surfaceTerrain(w, x, y) {
  const t = basinTerrain(w, x, y);
  const polder = polderTerrain(w, x, y, t);
  if (polder) return polder;
  if (!t.ocean) {
    const dam = damAt(w, x, y);
    if (dam) return impoundTerrain(dam, x, y, t);
  }
  if (t.ocean) {
    const arm = distributaryAt(w, x, y, 0);
    if (arm) return { ...t, ocean: false, water: 'river', name: arm.name, tidal: true };
  }
  if (!t.water && !t.ocean) {
    const coast = depositAt(w, x, y);
    if (coast) {
      const dune = coast.landform === 'barrier island';
      const biome = dune ? 'dunes' : coast.cover === 'wetland' ? 'wetland' : 'grass';
      const name = dune
        ? coast.cover === 'beach'
          ? 'Beach'
          : 'Dune ridge'
        : coast.cover === 'wetland'
          ? 'Salt marsh'
          : 'Natural levee';
      return { ...t, ...coast, biome, name };
    }
    const k = karstAt(w, x, y);
    if (k) t.elevation = Math.round(karstHeight(k, x, y, t.elevation, t));
    const gorge = canyonAt(w, x, y);
    const section = gorge && canyonSample(gorge, x, y);
    if (section) {
      t.elevation = Math.round(canyonHeight(gorge, x, y, t.elevation));
      t.canyon = gorge.kind;
      t.landform = gorge.kind === 'slot' ? 'slot canyon' : 'river gorge';
      t.bedrock = gorge.rock;
      t.exposed = section.weight > 0.5 && Math.abs(section.lateral) > section.width * 0.5;
    }
  }
  return t;
}
// Regional rail alignment and karst site screening use the unmodified
// river basin. Neither can refer back to the resulting limestone terrain.
export function basinTerrain(w, x, y) {
  const ground = naturalTerrain(w, x, y);
  if (ground.ocean || ground.biome === 'pond') return ground;
  if (ground.biome === 'lake') return { ...ground, water: 'lake' };
  const channel = sampleWater(w, x, y, ground);
  if (channel) {
    const t = clamp(channel.bankDistance / bankMargin);
    ground.elevation = mix(channel.elevation, ground.elevation, t * t * (3 - 2 * t));
    if (t === 0) ground.water = channel.water;
  }
  ground.elevation = Math.round(ground.elevation);
  return ground;
}
