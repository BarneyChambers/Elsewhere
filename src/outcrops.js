// Weathering extends beyond a single opening. The shoulders rejoin the
// measured bed, while local structure steers aligned outcrops and scree.
import { roll, clamp, mix, noise } from './math.js';
import { formMaterial, mound, ramp01, windowed } from './landform-math.js';
import { vaultRelief } from './rock-volume.js';

export function weatheredHost(s, a, b) {
  const fins = [];
  if (s.model === 'rock-arch') {
    const jitter = n => roll(s.seed, 351 + n);
    const spacing = Math.max(57, 0.168 * s.a);
    for (let k = 0; k < 10; k++) {
      const side = k % 2 === 0 ? 1 : -1;
      const offset = spacing * (0.91 + Math.floor(k / 2) + 0.21 * jitter(11 * k)) * side;
      const centre = k < 2 ? b * 0.16 * (jitter(11 * k + 1) - 0.5) : s.b * (jitter(11 * k + 1) - 0.5) * 1.22;
      const half = s.b * (k < 2 ? 0.34 + 0.26 * jitter(11 * k + 2) : 0.15 + 0.38 * jitter(11 * k + 2));
      const width = Math.min(spacing * 0.21, 7 + 18 * jitter(11 * k + 3));
      const height = s.volume.height * (0.44 + 0.76 * jitter(11 * k + 4));
      const slant = 0.044 + 0.072 * (jitter(11 * k + 5) - 0.5);
      fins.push({ offset, centre, half, width, height, slant, key: s.seed + 2271 + 11 * k });
    }
  }
  return { a, b, fins };
}

function finBelt(s, u, v) {
  let head = 0,
    scree = 0;
  const { host, seed } = s;
  const fracture = noise(seed + 2307, v / 69, u / 380) * 6.4 + noise(seed + 2308, v / 15, u / 190) * 1.84;
  const soft = 1.18 * noise(seed + 2309, u / 11, v / 19) + 0.34 * noise(seed + 2310, u / 3, v / 2);
  for (const f of host.fins) {
    const t = v - f.centre;
    if (Math.abs(t) > f.half + 48) continue;
    const face = u - f.offset - v * f.slant - fracture;
    if (Math.abs(face) > f.width * 4.5 + 20) continue;
    const r = Math.abs(face);
    const wear = noise(f.key + 2, t / 42, 0);
    const split = noise(f.key + 3, t / 11, 0);
    const joint = ramp01((wear + 0.24) * 3);
    const flank = windowed(t, f.half, 0.36 * f.half);
    const width = f.width * (0.93 - 0.31 * joint + 0.2 * split);
    const block = windowed(face + soft, width + 3, Math.max(6, width * 0.86));
    const margin = windowed(t, f.half + 26, 0.24 * f.half + 26);
    const cap = 0.93 - 0.52 * joint + 0.13 * split - 0.055 * soft;
    const toe = Math.max(0, 1 - r / (width * 1.87 + 21));
    head = Math.max(head, f.height * cap * flank * block);
    scree = Math.max(scree, f.height * (0.22 + 0.053 * soft) * margin * toe * toe);
  }
  const toe = Math.max(0, 1 - Math.abs(u) / 52);
  scree = Math.max(scree, toe * toe * 8.7 * windowed(v, host.b * 0.91, host.b * 0.47));
  const rise = Math.max(head, scree) + Math.min(head, scree) * 0.4;
  return { rise, unit: head > 4 ? 'sandstone-fin' : scree > 0.45 ? 'talus-apron' : 'pediment' };
}

function outcropApron(s, u, v, base) {
  const { host, model, seed, volume: g } = s;
  const rain = s.climate.moisture;
  const relief =
    noise(seed + 1700, u / 152, v / 195) * 0.52 +
    noise(seed + 1701, u / 62, v / 74) * 0.31 +
    noise(seed + 1702, u / 21, v / 27) * 0.145 +
    noise(seed + 1703, u / 8, v / 5) * 0.032;
  let unit = 'weathered-slope',
    rise = 0,
    cover = 'native';
  const lip = u / host.a,
    across = v / host.b;
  let amount = 0;
  if (model === 'rock-arch') {
    const belt = finBelt(s, u, v);
    rise = belt.rise + g.height * relief * 0.37;
    unit = belt.unit;
    amount = unit === 'sandstone-fin' ? 1 : unit === 'talus-apron' ? 0.91 : clamp(0.23 + relief * 0.81);
    cover = unit === 'sandstone-fin' ? 'bare_rock' : unit === 'talus-apron' ? 'scree' : 'sand';
  } else if (model === 'lava-tube') {
    const axis = across + 0.13 * noise(seed + 1704, u / 102, 0);
    const levee = mound((Math.abs(axis) - 0.49) / 0.23);
    const fringe = windowed(axis, 1.46, 0.63) * windowed(lip, 1.49, 0.72);
    const lobes = noise(seed + 1709, u / 37, v / 15);
    rise = g.height * fringe * (0.22 + relief * 0.32 + levee * 0.16 + lobes * 0.083);
    unit = levee > 0.32 ? 'flow-levee' : 'cooled-flow';
    amount = fringe * clamp(0.72 + lobes * 0.57);
    cover = 'bare_rock';
  } else {
    // Joint-aligned limestone shoulders, a valley through a dry bridge,
    // or the granite nose disturbed by the excavation.
    const flank = across + 0.17 * noise(seed + 1704, u / 163, 0);
    const spine = mound(flank / 1.72) * windowed(lip, 1.93, 1.34);
    const groove = noise(seed + 1706, u / 223, v / 39);
    const valley = model === 'natural-bridge' ? mound((flank - 0.1 * noise(seed + 1708, u / 112, 0)) / 0.51) : 0;
    const hillslope = spine * (1 - valley);
    rise = g.height * (hillslope * (0.43 + 0.16 * groove) + relief * 0.39);
    const apron = clamp(hillslope * 0.68 + 0.16 * groove + 0.27 * relief);
    unit = valley > 0.51 ? 'dry-valley' : groove > 0.32 ? 'rock-rib' : 'weathered-slope';
    amount = clamp(0.069 + apron * 1.1 - 0.28 * rain + 0.41 * valley);
    cover = valley > 0.51 ? 'gravel' : groove > 0.07 ? 'bare_rock' : 'scree';
  }
  const q = formMaterial(base + rise, s.rock, unit, cover);
  q.coverage = amount;
  return q;
}

export function hostRelief(s, u, v, base) {
  const { a, b } = s.host;
  const core = Math.hypot(u / a, v / b);
  const patch = noise(s.seed + 2533, u / 31, v / 37);
  const edge = windowed(core, 0.978 + 0.09 * patch, 0.333 + 0.09 * patch);
  const q = edge > 0 ? vaultRelief(s, u, v) : null;
  // Both the solid interval and its walking approaches have unconditional
  // priority. Continue the inherited grade in the spaces between outcrops.
  if (q && q.roof != null) return q;
  if (q && s.model !== 'rock-arch' && edge === 1) {
    const clear = q.unit === 'approach' || q.unit === 'abutment' || q.unit === 'wall';
    q.coverage = clear ? clamp(1 - 0.64 * ramp01((core - 0.27) / 0.33) + patch * 0.24) : 1;
    return q;
  }
  const h = outcropApron(s, u, v, base);
  if (!q) return h;
  let coreWeight = edge;
  if (s.model === 'rock-arch') {
    const guard = windowed(u, Math.max(39, s.volume.half + 22), 12);
    const channel = windowed(v, s.volume.radius * 1.44, s.volume.radius * 0.8);
    const side = windowed(u, Math.max(58, s.volume.half + 48), 31);
    coreWeight = Math.max(guard * channel, edge * side);
    h.level += coreWeight * (1 - guard) * Math.max(0, h.level - base) * 0.1;
  }
  const chosen = coreWeight > 0.49 ? q : h;
  return {
    ...chosen,
    level: mix(h.level, q.level, coreWeight),
    coverage: mix(h.coverage, q.coverage ?? 1, coreWeight)
  };
}
