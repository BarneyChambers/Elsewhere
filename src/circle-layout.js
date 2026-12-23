import { TAU, add, bounds, clamp, cross, dir, dist, dot, intersection, normal, sub } from './math.js';

// A centre line need not pass through the centre of the new island. Use
// its true offset for the tie to the old road, including on skew approaches.
export function circleStation(a, along, across = 0) {
  return add(add(a.origin, a.u, along), normal(a.u), across);
}
const circleAngle = v => Math.atan2(v[1], v[0]);
const circleSweep = (a, b) => (b - a + TAU) % TAU;
const radialStation = (a, radius) => Math.sqrt(radius * radius - a.offset * a.offset);

// Offset the straight kerb and the circulating edge by the same distance.
// Their intersection is the centre of the tangent return joining the two.
function circleFillet(c, a, side, radius, r) {
  const d = a.offset + side * (a.w + r);
  const x = Math.sqrt((radius + r) ** 2 - d * d);
  const centre = circleStation(a, x, side * (a.w + r));
  return { centre, x, bearing: circleAngle(sub(centre, c)) };
}

// Consecutive samples run clockwise along the outside of the roadway.
// The vector at each vertex points from asphalt into the paving.
function appendKerbArc(out, c, radius, start, turn, includeStart) {
  const n = Math.max(2, Math.ceil(Math.abs(turn) * radius / 0.62), Math.ceil(Math.abs(turn) * 8));
  for (let i = includeStart ? 0 : 1; i <= n; i++) {
    const v = dir(start + turn * i / n);
    out.p.push(add(c, v, radius));
    out.normals.push(turn < 0 ? [-v[0], -v[1]] : v);
  }
}

function kerbReturn(c, a, b, radius) {
  const out = { p: [], normals: [] };
  const angleA = circleAngle(normal(a.u)) + Math.PI, angleB = circleAngle(normal(b.u));
  const gap = circleSweep(a.heading, b.heading);
  const axisGap = circleSweep(circleAngle(a.u), circleAngle(b.u));
  if (gap < 0.49 || gap > 2.72 || axisGap <= 0.18 || axisGap >= Math.PI) return;
  // Give the quieter or more acute mouth a tighter return. Keep a real
  // length of outer arc between successive exits whenever the space exists.
  for (const r of [4.1, 3.4, 2.7, 2.1, 1.6, 1.1]) {
    const l = circleFillet(c, a, 1, radius, r);
    const h = circleFillet(c, b, -1, radius, r);
    if (!(l.x < a.limit && h.x < b.limit)) continue;
    const curve = circleSweep(l.bearing, h.bearing);
    if (curve > gap || curve < 0.038) continue;
    const left = circleSweep(l.bearing + Math.PI, angleA);
    const right = circleSweep(angleB, h.bearing + Math.PI);
    if (left > Math.PI || right > Math.PI) continue;
    appendKerbArc(out, l.centre, r, angleA, -left, true);
    appendKerbArc(out, c, radius, l.bearing, curve, false);
    appendKerbArc(out, h.centre, r, h.bearing + Math.PI, -right, false);
    return { ...out, start: l.x, end: h.x, r };
  }
  // Two close mouths can meet before reaching the outside of the circle.
  // Fit one rounded nose between them. Never let its tip enter the lane.
  if (gap > 1.16) return;
  for (const r of [2.35, 1.82, 1.43, 1.06, 0.76, 0.57]) {
    const l = circleStation(a, 0, a.w + r), h = circleStation(b, 0, -b.w - r);
    const d = sub(h, l), den = cross(a.u, b.u);
    const start = cross(d, b.u) / den, end = cross(d, a.u) / den;
    const centre = add(l, a.u, start);
    if (start >= a.limit || end >= b.limit || Math.min(start, end) < 0 ||
        dist(c, centre) - r < radius - 0.12) continue;
    // The axes can differ from the bearings at the circle when a side
    // road is offset. The nose must finish tangent to the actual kerb.
    appendKerbArc(out, centre, r, angleA, axisGap - Math.PI, true);
    return { ...out, start, end, r, nose: true };
  }
}

// A single circulating lane, a contrasting overrun apron and a smaller
// raised core. Keep the entry and exit outside the centre, even for a
// pair of approaches that originally met at different nodes.
export function circleLayout(centre, approaches, radius) {
  const arms = [];
  const lane = clamp(radius * 0.465, 5.5, 6.45);
  const track = radius - lane / 2;
  for (const ray of approaches) {
    const { u } = ray;
    const offset = dot(sub(ray.p, centre), normal(u));
    if (Math.abs(offset) > 3.3) return;
    const origin = add(centre, normal(u), offset);
    const arm = { u, origin, offset, w: ray.width / 2, host: ray.host, limit: ray.limit };
    arm.join = circleStation(arm, radialStation(arm, track));
    arm.heading = circleAngle(sub(arm.join, centre));
    arm.entry = radialStation(arm, radius);
    arms.push(arm);
  }
  arms.sort((a, b) => a.heading - b.heading);
  const n = arms.length, corners = [], p = [];
  for (let i = 0; i < n; i++) {
    const a = arms[i], b = arms[(i + 1) % n];
    const turn = kerbReturn(centre, a, b, radius);
    if (!turn) return;
    corners.push(turn);
  }
  for (let i = 0; i < n; i++) {
    const a = arms[i], prev = corners[(i + n - 1) % n], next = corners[i];
    const x = Math.max(prev.end, next.start);
    a.depth = Math.min(a.limit, Math.max(x, radius + 6.65));
    a.edges = [prev.end, next.start];
    if (a.limit < a.entry + 0.95) return;
    a.line = Math.min(a.depth - 0.64, a.entry + 0.72);
    a.crossing = Math.min((a.limit + x) / 2, Math.max(x + 0.43, a.line + 5.35));
    a.split = a.limit - a.entry;
    if (a.depth > prev.end + 0.002) p.push(circleStation(a, a.depth, -a.w));
    if (a.depth > next.start + 0.002) p.push(circleStation(a, a.depth, a.w));
    p.push(...next.p);
  }
  for (let i = 0; i < p.length; i++) for (let k = i + 2; k < p.length; k++) {
    if (i === 0 && k === p.length - 1) continue;
    if (intersection(p[i], p[(i + 1) % p.length], p[k], p[(k + 1) % p.length])) return;
  }
  const apron = radius - lane;
  return { centre, track, lane, radius, apron, core: apron - 1.54, arms, corners, p, box: bounds(p) };
}
