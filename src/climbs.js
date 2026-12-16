// The regional planner chooses which valley to use. Here an ordinary
// hillside road can double back, using a few hundred metres either side
// of its corridor. Work from a complete link so tile boundaries never
// decide where a bend starts.
import { structureAt } from './grade.js';
import {
  add,
  along,
  bounds,
  clamp,
  simplify,
  smooth,
  cross,
  dist,
  dot,
  gridHash,
  inside,
  intersection,
  length,
  lerp,
  normal,
  pad,
  roll,
  segDist2,
  sub,
  unit
} from './math.js';
import { passHeight } from './relief.js';
import { Heap } from './path.js';

const climbMoves = [];
for (let i = -3; i <= 3; i++)
  for (let j = -3; j <= 3; j++) {
    const a = Math.abs(i),
      b = Math.abs(j);
    if (Math.max(a, b) === 1 || (Math.min(a, b) === 1 && Math.max(a, b) > 1) || a * b === 6)
      climbMoves.push([i, j]);
  }
function gradePenalty(g) {
  const excess = Math.max(0, g - 0.061);
  return excess * excess * 525;
}

// Keep a separate terrain trace wherever the pavement has a surveyed level.
export function roadRelief(w, road) {
  if (!road?.tags?.highway || road.kind !== 'line' || road.p.length < 2) return null;
  const metres = length(road.p);
  if (!Number.isFinite(metres) || metres < 12) return null;
  const count = clamp(Math.ceil(metres / 27), 4, 360),
    step = metres / count,
    points = [];
  let min = Infinity,
    max = -Infinity;
  for (let i = 0; i <= count; i++) {
    const p = along(road.p, i * step),
      ground = w.terrainAt(...p).elevation,
      elevation = road.pass ? structureAt(road.structure,p) : ground;
    min = Math.min(min, elevation);
    max = Math.max(max, elevation);
    points.push({ metres: i * step, p, elevation, ...(road.pass && {ground}) });
  }
  const span = Math.min(count, Math.max(1, Math.round(100 / step)));
  for (let i = 0; i <= count; i++) {
    const j = clamp(i - Math.floor(span / 2), 0, count - span);
    points[i].grade = (points[j + span].elevation - points[j].elevation) / (span * step);
  }
  return { metres, points, min, max, gradeSpan: span * step, ...(road.pass && {pass: road.tags.tunnel ? 'tunnel' : road.tags.bridge ? 'bridge' : 'road'}) };
}

// A circular fillet preserves the two approach tangents. Reserve at least
// a short straight between successive corners, even on the inside of a bend.
function roundClimb(points) {
  const path = [points[0]];
  for (let i = 1; i < points.length - 1; i++) {
    const a = points[i - 1],
      p = points[i],
      b = points[i + 1];
    const u = unit(sub(p, a)),
      v = unit(sub(b, p)),
      angle = Math.atan2(cross(u, v), dot(u, v));
    if (Math.abs(angle) < 0.075) {
      path.push(p);
      continue;
    }
    const half = Math.abs(Math.tan(angle / 2));
    const run = Math.min(
      0.474 * dist(a, p),
      0.474 * dist(p, b),
      Math.max(22, 510 / (1 + 2.8 * half * half)) * half
    );
    const radius = run / half;
    if (radius < 11.5) return;
    const entry = add(p, u, -run),
      centre = add(entry, normal(u), radius * Math.sign(angle)),
      delta = sub(entry, centre);
    path.push(entry);
    const steps = Math.ceil(Math.abs(angle) / 0.215);
    for (let j = 1; j < steps; j++) {
      const t = (angle * j) / steps;
      path.push(add(add(centre, delta, Math.cos(t)), normal(delta), Math.sin(t)));
    }
    path.push(add(p, v, run));
  }
  path.push(points.at(-1));
  return path;
}

function climbTrace(start, end, entry, exit, height, seed, spacing) {
  const d = dist(start, end),
    u = unit(sub(end, start)),
    v = normal(u);
  const n = clamp(Math.ceil(d / spacing), 8, 72),
    step = d / n;
  const spread = clamp(Math.ceil(Math.min(d * 0.43, 790) / step), 4, 12);
  const stride = 2 * spread + 1,
    grid = new Array((n + 1) * stride);
  const open = new Heap();
  // Adjacent diagonals often cross the same half-station. Share its
  // forecast while exploring. The finished path gets its own ground checks.
  const midpoints = new Float64Array(4 * grid.length + stride * 2);
  function pointAt(i, j) {
    const k = i * stride + j + spread;
    if (grid[k]) return grid[k];
    const s = gridHash(seed, i, j);
    const p =
      i === 0
        ? start
        : i === n
          ? end
          : add(add(start, u, step * (i + 0.215 * (roll(s) - 0.5))), v, step * (j + 0.21 * (roll(s, 1) - 0.5)));
    return (grid[k] = { p, h: height(p), i, j, cost: Infinity });
  }
  const target = pointAt(n, 0),
    source = pointAt(0, 0);
  if (target.h < 0 || source.h < 0) return;
  source.cost = 0;
  source.bearing = entry;
  open.put(source, 0);
  while (open.items.length) {
    const q = open.pop();
    if (q === target) break;
    if (q.closed) continue;
    q.closed = true;
    for (const [dx, dy] of climbMoves) {
      const i = q.i + dx,
        j = q.j + dy;
      if (i <= 0 || i > n || Math.abs(j) > spread || (i === n && j !== 0)) continue;
      const f = pointAt(i, j);
      if (f.closed || f.h < 0) continue;
      const l = dist(q.p, f.p);
      if (f.cost <= q.cost + l) continue;
      const t = unit(sub(f.p, q.p)),
        turn = 1 - dot(t, q.bearing);
      const final = f === target ? 1 - dot(t, exit) : 0;
      if (turn > 1.91 || final > 1.57 || (q === source && turn > 1.57)) continue;
      const bend = turn > 1.1 ? Math.min(l, q.span || l) * 0.448 : 0;
      if (bend && bend * bend * (2 - turn) < 144 * turn) continue;
      const rise = Math.abs(q.h - f.h);
      let cost =
        q.cost +
        l * (1 + gradePenalty(rise / l)) +
        rise * 1.8 +
        step * (turn * turn * 0.3 + final * final * 0.42 + Math.abs(j) * 0.005);
      if (cost >= f.cost) continue;
      if (Math.abs(dx) + Math.abs(dy) >= 3) {
        const x = i + q.i,
          y = j + q.j,
          k = x * stride * 2 + y + spread * 2;
        const mid = midpoints[k] || (midpoints[k] = height(add(add(start, u, x * step * 0.5), v, y * step * 0.5)));
        if (mid < 0) continue;
        const peak = (Math.max(Math.abs(mid - q.h), Math.abs(mid - f.h)) * 2) / l;
        cost += l * 0.45 * (gradePenalty(peak) - gradePenalty(rise / l));
        if (cost >= f.cost) continue;
      }
      f.prev = q;
      f.cost = cost;
      f.bearing = t;
      f.span = l;
      open.put(f, cost + dist(f.p, end) + Math.abs(target.h - f.h) * 1.8);
    }
  }
  if (!target.prev) return;
  const line = [];
  for (let q = target; q; q = q.prev) line.push(q.p);
  return line.reverse();
}

// Reject hidden shortcuts across a hairpin, including adjacent arms that
// approach closer than the width of an ordinary two-lane road.
function separateClimbs(ps) {
  for (let i = 1; i < ps.length; i++) {
    const a = ps[i - 1],
      b = ps[i];
    let gap = 0;
    for (let j = i + 2; j < ps.length; j++) {
      const c = ps[j - 1],
        d = ps[j];
      gap += dist(ps[j - 2], c);
      if (
        Math.min(a[0], b[0]) > Math.max(c[0], d[0]) + 11 ||
        Math.max(a[0], b[0]) + 11 < Math.min(c[0], d[0]) ||
        Math.min(a[1], b[1]) > Math.max(c[1], d[1]) + 11 ||
        Math.max(a[1], b[1]) + 11 < Math.min(c[1], d[1])
      )
        continue;
      if (intersection(a, b, c, d)) return false;
      if (gap > 32 && Math.min(segDist2(a, c, d), segDist2(b, c, d), segDist2(c, a, b), segDist2(d, a, b)) < 121)
        return false;
    }
  }
  return true;
}

// Where a long span clips a spur, steer its centre toward the height
// halfway up the climb. Leave an ordinary straight on level ground.
function easeClimb(trace, height) {
  const out = [];
  for (let i = 1; i < trace.length; i++) {
    const a = trace[i - 1],
      b = trace[i],
      l = dist(a, b);
    out.push(a);
    if (l < 142) continue;
    const mid = lerp(a, b, 0.5),
      v = normal(unit(sub(b, a))),
      target = (height(a) + height(b)) * 0.5;
    let best = Math.abs(height(mid) - target),
      point = null;
    if (best > 2.2)
      for (const shift of [-0.073, 0.073, -0.138, 0.138]) {
        const p = add(mid, v, shift * l),
          loss = Math.abs(height(p) - target) + Math.abs(shift * l) * 0.079;
        if (loss < best) {
          best = loss;
          point = p;
        }
      }
    if (point) out.push(point);
  }
  out.push(trace.at(-1));
  return out;
}

function climbScore(ps, height) {
  const l = length(ps),
    n = Math.ceil(l / 103),
    step = l / n;
  let a = height(ps[0]),
    cost = l,
    peak = 0,
    j = 1,
    acc = 0;
  for (let i = 1; i <= n; i++) {
    const at = i * step;
    while (j < ps.length - 1 && acc + dist(ps[j - 1], ps[j]) < at) {
      acc += dist(ps[j - 1], ps[j]);
      j++;
    }
    const p = lerp(ps[j - 1], ps[j], clamp((at - acc) / dist(ps[j - 1], ps[j])));
    const h = height(p);
    if (h < 0) return { cost: Infinity };
    const rise = Math.abs(h - a);
    cost += rise * 1.8 + step * gradePenalty(rise / step);
    peak = Math.max(peak, rise / step);
    a = h;
  }
  return { cost: cost + peak * peak * 3000, peak, l };
}

export function climbRoad(w, ps, seed, first, last, coast, validate) {
  const len = length(ps);
  if (len < first + last + 560) return ps;
  const height = p => passHeight(w, p, true, coast);
  // Find the first and last demanding sections. Test actual rise over
  // distance, so a deep lowland gorge can count and a flat plateau needn't.
  const count = Math.ceil((len - first - last) / 192),
    ds = (len - first - last) / count;
  let lo = len,
    hi = 0,
    peak = 0,
    h = height(along(ps, first));
  for (let i = 1; i <= count; i++) {
    const s = first + i * ds;
    const next = height(along(ps, s)),
      g = Math.abs(next - h) / ds;
    if (g > 0.067) {
      lo = Math.min(lo, s - ds);
      hi = s;
      peak = Math.max(peak, g);
    }
    h = next;
  }
  if (!hi) return ps;
  const start = Math.max(first, lo - 303),
    end = Math.min(len - last, hi + 303);
  if (end - start < 460) return ps;
  const a = along(ps, start),
    b = along(ps, end);
  const front = [],
    back = [],
    middle = [];
  for (let i = 0, s = 0; i < ps.length; i++) {
    if (i) s += dist(ps[i - 1], ps[i]);
    if (s < start - 1) front.push(ps[i]);
    else if (s > end + 1) back.push(ps[i]);
    else if (s > start + 1 && s < end - 1) middle.push(ps[i]);
  }
  const x = unit(sub(a, front.at(-1))),
    y = unit(sub(back[0], b));
  const lead = Math.min(85, dist(a, b) * 0.092);
  const p = add(a, x, lead),
    q = add(b, y, -lead);
  if (dist(p, q) < 320) return ps;
  const base = climbScore([a, ...middle, b], height);
  if (base.cost < base.l * 1.222) return ps;
  // Stay inside the inter-settlement edge search margin, even on a long pass.
  const reach = pad(bounds([ps[0], ps.at(-1)]), 2090);
  let best = base.cost * 0.967,
    result = ps;
  for (const spacing of [93, 57]) {
    const trace = climbTrace(p, q, x, y, height, seed, spacing);
    if (!trace) continue;
    const part = roundClimb([a, ...easeClimb(trace, height), b]) || roundClimb([a, ...trace, b]);
    if (!part || !part.every(r => inside(r, reach))) continue;
    const score = climbScore(part, height);
    if (score.l > base.l * 2.75 || score.cost >= best || score.peak > base.peak * 1.09) continue;
    const whole = front.concat(part, back);
    if (!separateClimbs(whole) || (validate && !validate(w, ps, whole))) continue;
    result = whole;
    best = score.cost;
    if (score.peak < 0.13 || peak < 0.113 || score.cost < base.cost * 0.38) break;
  }
  return result;
}
// Sample the neighbourhood itself. A high, level plateau still supports
// regular blocks. A hillside needs long streets across the fall line.
export function hillside(w, town) {
  if (town.metro || town.coast || town.r < 140) return;
  // At a coastal escarpment the uncut regional ridge can sit more
  // than a kilometre above the actual town. Use the same shore taper
  // as the map, over most of the settlement instead of one short bank.
  const height = p => passHeight(w, p, true, true);
  const { p, r } = town,
    d = Math.min(420, r * 0.8);
  function gradient(q, reach) {
    const [x, y] = q;
    return [
      (height([x + reach, y]) - height([x - reach, y])) / (2 * reach),
      (height([x, y + reach]) - height([x, y - reach])) / (2 * reach)
    ];
  }
  // Keep the through street in a level centre even if its outskirts
  // reach a ridge. A terrace needs one sustained direction of ascent.
  const g = gradient(p, Math.min(236, r * 0.56)),
    m = Math.hypot(...g);
  // A single bank can be as wide as a village. Only change a city's
  // district plan if the slope through its centre is unusually strong.
  if (m < (town.t ? 0.057 : 0.11)) return;
  const outer = gradient(p, d);
  if (Math.hypot(...outer) < 0.057 || dot(g, outer) <= 0) return;
  const up = unit(g),
    across = normal(up);
  return { height, up, across, grade: m, gradient: !town.t ? gradient : undefined };
}

// At city scale a terrace can cross several side valleys. Try nearby
// headings against the next piece of ground instead of following the
// centre's gradient past a spur where the local fall line has reversed.
function terraceTurn(line, side, step, at, up, x, height) {
  const last = side < 0 ? line.course[0] : line.course.at(-1);
  const current = height(last);
  let best = Infinity,
    result = line.y;
  for (let j = -3; j <= 3; j++) {
    const turn = j * step * 0.33;
    const next = line.y + turn;
    const target = height(add(at, up, next));
    const delta = Math.abs(target - current - side * step * line.tilt);
    const cost =
      delta +
      Math.abs(turn - line.turn) * 0.08 +
      Math.abs(next - line.base) * 0.016 +
      Math.abs(target - line.h - x * line.tilt) * 0.055;
    if (cost < best) {
      result = next;
      best = cost;
    }
  }
  return result;
}

function hillClip(path, shape, streets) {
  const parts = [];
  let current = null;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1],
      b = path[i],
      hits = [];
    for (let j = 0; j < shape.length; j++) {
      const hit = intersection(a, b, shape[j], shape.at(j - 1));
      if (hit) hits.push(hit);
    }
    hits.sort((x, y) => x.t - y.t);
    for (const h of hits) {
      if (current) {
        current.push(h.p);
        parts.push(current);
        current = null;
      } else current = [h.p];
    }
    if (current) current.push(b);
  }
  // A terrace joins a street that already serves this settlement. Avoid
  // adding a second bend over a road that already follows the same contour.
  return parts.filter(part => {
    if (length(part) < 103) return false;
    let joins = 0;
    for (let i = 1; i < part.length; i++) {
      const a = part[i - 1],
        b = part[i];
      for (const { p } of streets)
        for (let j = 1; j < p.length; j++) {
          const u = p[j - 1],
            v = p[j];
          if (!intersection(a, b, u, v)) continue;
          if (Math.abs(dot(unit(sub(v, u)), unit(sub(b, a)))) > 0.93) return false;
          joins++;
        }
    }
    return joins > 0;
  });
}

// Follow a softly climbing contour in each direction. Adjust in small
// increments to avoid copying every gully into a residential street.
export function hillStreets(town, shape, roads) {
  const { height, up, across, grade } = town.hill;
  const { p, r, s } = town,
    lanes = [];
  const approaches = roads.filter(
    f => f.tags.highway && (f.from === town.id || f.to === town.id) && !f.tags.highway.startsWith('motorway')
  );
  if (!approaches.length) return [];
  const gap = (town.t === 2 ? 125 : 185) * (0.89 + roll(s, 85) * 0.28),
    offset = (roll(s, 87) - 0.5) * gap;
  // Adjacent lanes share the broad deflection around a spur but do
  // not need to finish at the same height. A soft separation limit keeps
  // the outer lanes apart without forcing long parallel tangents.
  const step = Math.min(57, 26 + r * 0.05),
    n = Math.ceil((1.69 * r) / step);
  const rows = Math.ceil(r / gap);
  const paths = Array.from({ length: 2 * rows + 1 }, (_, j) => {
    const base = offset + (j - rows) * gap;
    const start = add(p, up, base);
    return { base, h: height(start), tilt: (roll(s, j + 156) - 0.5) * 0.062, course: [start] };
  });
  for (const side of [-1, 1]) {
    for (const line of paths) {
      line.y = line.base;
      line.turn = 0;
    }
    for (let i = 1; i <= n; i++) {
      const x = side * i * step,
        at = add(p, across, x);
      for (const line of paths) {
        const y = line.y;
        if (!town.t) {
          line.next = terraceTurn(line, side, step, at, up, x, height);
          continue;
        }
        const error = (line.h + x * line.tilt - height(add(at, up, y))) / grade;
        line.next =
          y + clamp(0.41 * line.turn + error * 0.48 - 0.026 * (y - line.base), -0.93 * step, 0.93 * step);
      }
      // Walk outwards from the shared street through the centre.
      for (let j = 1; j <= rows; j++) {
        const lower = paths[rows - j],
          upper = paths[rows + j];
        lower.next = clamp(
          lower.next,
          paths[rows - j + 1].next - gap * 1.72,
          paths[rows - j + 1].next - gap * 0.51
        );
        upper.next = clamp(
          upper.next,
          paths[rows + j - 1].next + gap * 0.51,
          paths[rows + j - 1].next + gap * 1.72
        );
      }
      for (const line of paths) {
        line.turn = line.next - line.y;
        line.y = line.next;
        const q = add(at, up, line.y);
        if (side < 0) line.course.unshift(q);
        else line.course.push(q);
      }
    }
  }
  for (const { course } of paths) {
    const path = simplify(smooth(course, 2), 1.4);
    lanes.push(...hillClip(path, shape, approaches));
  }
  return lanes;
}

export function hillGrade(cut, hill) {
  const height = hill.height;
  // A street can have equally high ends on opposite sides of a ravine.
  // Inspect the interior of long city cuts before accepting the junctions.
  if (hill.gradient) {
    const l = length(cut),
      parts = Math.max(1, Math.ceil(l / 100));
    let h = height(cut[0]),
      high = 0;
    for (let j = 1; j <= parts; j++) {
      const next = height(along(cut, (l * j) / parts));
      high = Math.max(high, Math.abs(next - h) / Math.max(25, l / parts));
      h = next;
    }
    return high;
  }
  let peak = 0,
    run = 0,
    h = height(cut[0]);
  for (let i = 1; i < cut.length; i++) {
    run += dist(cut[i - 1], cut[i]);
    if (run < 57 && i + 1 < cut.length) continue;
    const next = height(cut[i]);
    peak = Math.max(peak, Math.abs(next - h) / Math.max(25, run));
    h = next;
    run = 0;
  }
  return peak;
}
