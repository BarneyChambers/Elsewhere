// Local East/South basis in metres. u follows the process (wind, ice,
// fault or flow); v is its clockwise normal. A site has bounded support.
import { add, clamp, dot, mix, sub } from './math.js';

export function formPoint(s, u = 0, v = 0) {
  return add(add(s.p, s.axis, u), s.side, v);
}

export function formLocal(s, x, y) {
  const t = sub([x, y], s.p);
  return [dot(t, s.axis), dot(t, s.side)];
}

export function ramp01(x) {
  const t = clamp(x);
  return t * t * (3 - 2 * t);
}

export function windowed(x, half, fade) {
  return ramp01((half - Math.abs(x)) / fade);
}
export function mound(x) {
  return Math.abs(x) >= 1 ? 0 : (1 - x * x) ** 2;
}

export function formMaterial(level, material, unit, cover = 'bare_rock', waterLevel = null) {
  return { level, material, unit, cover, waterLevel };
}

// Metadata is also read by the field guides and coverage compiler. Only
// definitions used by the live site selection / sampler belong here.
export function modelGroup(family, heading, controls, entries) {
  return Object.fromEntries(
    Object.entries(entries).map(([id, row]) => {
      const [dimensions, material, processes, needs, description, change, associates, tuning = {}] = row;
      const name = tuning.name || id.replaceAll('-', ' ');
      return [
        id,
        {
          family,
          heading,
          id,
          name,
          dimensions,
          material,
          processes: processes.split('|'),
          prerequisites: [...controls, ...needs.split('|').filter(Boolean)],
          description,
          change,
          associates: associates.split('|').filter(Boolean),
          ...tuning
        }
      ];
    })
  );
}

// A quadratic fit at a vertex is a useful, reproducible numerical GDS
// observation. Avoid interpreting aspect on a perfectly flat floor.
export function landformShape(sample, x, y, d = 4) {
  const z = sample(x, y),
    l = sample(x - d, y),
    r = sample(x + d, y),
    n = sample(x, y - d),
    s = sample(x, y + d);
  const gx = (r - l) / (2 * d),
    gy = (s - n) / (2 * d);
  const slope = Math.hypot(gx, gy);
  const aspect = slope < 1e-6 ? null : ((Math.atan2(-gx, gy) * 180) / Math.PI + 360) % 360;
  const xx = (r + l - 2 * z) / (d * d),
    yy = (n + s - 2 * z) / (d * d);
  const xy =
    (sample(x + d, y + d) + sample(x - d, y - d) - sample(x + d, y - d) - sample(x - d, y + d)) / (4 * d * d);
  const cos = slope < 1e-6 ? 0 : gx / slope,
    sin = slope < 1e-6 ? 1 : gy / slope;
  const profile = xx * cos * cos + 2 * xy * sin * cos + yy * sin * sin;
  const across = xx + yy - profile;
  const label = k => (Math.abs(k) < 0.001 ? 'L' : k < 0 ? 'V' : 'C');
  return { elevation: z, slope, aspect, profile, across, shape: label(profile) + label(across), step: d };
}

export function fadeToGround(base, surface, weight) {
  return weight === 1 ? surface : mix(base, surface, weight);
}
