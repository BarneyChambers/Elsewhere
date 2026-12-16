import { add, dist, dot, hash, segDist2, sub, unit } from './math.js';

// Full travelled widths in metres. The two renderers and the lane solver
// need to agree about the edge of the carriageway, including private drives.
export const roadWidths = [18, 14.8, 10.5, 9, 8, 7.1, 6.6, 5.7, 4, 3.4];
const carriagewayWidths = {
  motorway: 18,
  trunk: 10.5,
  primary: 9,
  secondary: 8,
  tertiary: 7.1,
  unclassified: 6.6,
  residential: 6.6,
  living_street: 5.7,
  motorway_link: 5.7,
  service: 4,
  track: 3.4
};
export function roadWidth(t) {
  if (+t.width > 0) return +t.width;
  const h = t.highway,
    n = +t.lanes;
  if (h === 'service' && t.service === 'driveway') return 2.8;
  if (n >= 4) return h === 'motorway' ? 18 : 14.8;
  if (n === 3) return 10.5;
  if (h === 'motorway_link') return n === 2 ? 7.1 : 5.7;
  if (n === 1) return 4;
  if (h === 'motorway' && n === 2) return 10.5;
  if (h === 'service' && t.service === 'alley') return 3.4;
  if (h === 'residential' && t.oneway === 'yes') return 5.7;
  return carriagewayWidths[h] ?? (n === 2 ? 7.1 : undefined);
}

// Both the public router and the traffic planner start here. The latter
// also avoids destination-only entrances and the last metres of driveways.
export function driveable(t) {
  return (
    t.highway &&
    t.motor_vehicle !== 'no' &&
    t.vehicle !== 'no' &&
    t.access !== 'private' &&
    t.access !== 'no' &&
    !['cycleway', 'path', 'footway', 'pedestrian', 'steps', 'track', 'elevator'].includes(t.highway)
  );
}
export const direction = t =>
  t.oneway === '-1' ? -1 : t.oneway === 'yes' || t.oneway === '1' || t.oneway === 'true' ? 1 : 0;

export const lights = { slot: 12, amber: 8.75, clearance: 10.95, shift: 0.37 };
export function aspect(timing, seconds) {
  const phase = (timing >> 8) & 15,
    period = (timing >> 12) * lights.slot;
  const t = seconds + (timing & 255) * lights.shift - phase * lights.slot;
  const elapsed = t - period * Math.floor(t / period);
  return elapsed < lights.amber ? 'green' : elapsed < lights.clearance ? 'amber' : 'red';
}

// u points FROM the centre TO a waiting driver. A node may split a long
// through way or join several independent ways. Use a deterministic order
// before assigning phases so sectors on either side use the same cycle.
export function approaches(node, roads) {
  const arms = [];
  for (const origin of node.controls || node.p) {
    for (const f of roads) {
      const t = f.tags;
      if (f.kind !== 'line' || !driveable(t) || t.bridge || t.tunnel) continue;
      const w = (roadWidth(t) ?? 6.2) / 2;
      if (w > 15) continue;
      for (let i = 1; i < f.p.length; i++) {
        const a = f.p[i - 1],
          b = f.p[i];
        if (segDist2(origin, a, b) > 0.09 ** 2) continue;
        for (const end of [a, b]) {
          const span = dist(origin, end);
          if (span < 0.25 || (direction(t) === 1 && end === b) || (direction(t) === -1 && end === a)) continue;
          const u = unit(sub(end, origin));
          if (
            node.controls?.some(
              p => p !== origin && dot(sub(p, origin), u) > 0 && segDist2(p, origin, add(origin, u, 12)) < 0.04
            )
          )
            continue;
          arms.push({ origin, u, span, w, way: f.id });
        }
      }
    }
  }
  const bearing = a => Math.atan2(a.u[1], a.u[0]);
  arms.sort((a, b) => b.w - a.w || b.span - a.span || bearing(a) - bearing(b) || a.way.localeCompare(b.way));
  const phases = [],
    directions = [];
  for (const arm of arms) {
    if (directions.some(a => dot(a.u, arm.u) > 0.984)) continue;
    const group = phases.findIndex(v => dot(arm.u, v) < -0.942);
    arm.group = group < 0 ? phases.push(arm.u) - 1 : group;
    directions.push(arm);
  }
  const count = Math.max(2, phases.length),
    offset = hash(node.id) % 223;
  for (const arm of directions) arm.timing = ((count * 16 + arm.group) << 8) | offset;
  return directions;
}
