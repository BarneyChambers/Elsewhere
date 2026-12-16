// A kinematic construction, not a time integration. The two axes of
// relative motion are in arbitrary units. Distances and relief are metres.
// The same warped lithosphere controls crustal shortening, rift floors,
// magmatism, coastal bathymetry and the bearings used by local structures.
import { clamp, dir, gridHash, LRU, mix, noise, roll, TAU } from './math.js';

const plateSpan = 1560000,
  flexureStep = 65536;
function plateSeed(s, i, j) {
  const k = gridHash(s + 411537, i, j);
  const bearing = TAU * roll(k, 3);
  const speed = 0.22 + 0.78 * roll(k, 4);
  return {
    id: 'plate/' + i + '/' + j,
    x: (i + 0.19 + 0.62 * roll(k, 1)) * plateSpan,
    y: (j + 0.19 + 0.62 * roll(k, 2)) * plateSpan,
    vx: speed * Math.cos(bearing),
    vy: speed * Math.sin(bearing),
    maturity: 0.16 + 0.84 * roll(k, 5)
  };
}
function lithosphere(w) {
  // Some hydrology clients use a lightweight world with just a seed and
  // continent frame. Construct the same bounded cache in those clients.
  return (w._lithosphere ??= { plates: new LRU(64), nodes: new LRU(3072), last: null });
}
function plateNeighbours(w, i, j) {
  return lithosphere(w).plates.get(i + '/' + j, () => {
    const a = [];
    for (let u = i - 2; u <= i + 2; u++) for (let v = j - 2; v <= j + 2; v++) a.push(plateSeed(w.s, u, v));
    return a;
  });
}
const crustRamp = t => ((t = clamp(t)), t * t * (3 - 2 * t));

export function plateMotion(w, x, y) {
  const e =
    x + 224000 * noise(w.s + 31779, x / 1130000, y / 1470000) + 38000 * noise(w.s + 31780, y / 343000, x / 416000);
  const n =
    y + 218000 * noise(w.s + 31781, y / 1530000, x / 1240000) + 47000 * noise(w.s + 31782, x / 377000, y / 330000);
  const neighbours = plateNeighbours(w, Math.floor(e / plateSpan), Math.floor(n / plateSpan));
  let a,
    nearest = Infinity;
  for (const p of neighbours) {
    const r = (p.x - e) ** 2 + (p.y - n) ** 2;
    if (r < nearest) {
      a = p;
      nearest = r;
    }
  }
  let b,
    boundaryDistance = Infinity,
    strike = 0,
    normalSpeed = 0;
  let compression = 0,
    extension = 0,
    shear = 0,
    foreland = 0;
  // The edge nearest the site is not necessarily the bisector with the
  // second closest nucleus. Project onto every relevant bisector.
  for (const p of neighbours) {
    if (p === a) continue;
    const dx = p.x - a.x,
      dy = p.y - a.y;
    const l = Math.sqrt(dx * dx + dy * dy);
    const d = Math.max(0, ((p.x - e) ** 2 + (p.y - n) ** 2 - nearest) / (2 * l));
    const motion = ((p.vx - a.vx) * dx + (p.vy - a.vy) * dy) / l;
    if (d < boundaryDistance) {
      boundaryDistance = d;
      b = p;
      strike = Math.atan2(dx, -dy);
      normalSpeed = motion;
    }
    if (d > 375000) continue;
    compression = Math.max(compression, clamp(-motion * 0.91) * crustRamp(1 - d / 222000));
    extension = Math.max(extension, clamp(motion * 0.98) * crustRamp(1 - d / 172000));
    shear = Math.max(
      shear,
      clamp(Math.abs((p.vx - a.vx) * dy - (p.vy - a.vy) * dx) / l) * crustRamp(1 - d / 133000)
    );
    foreland = Math.max(foreland, clamp(-motion) * crustRamp(1 - Math.abs(d - 247000) / 128000));
  }
  const strain = Math.max(compression, extension, shear);
  return {
    plate: a.id,
    neighbour: b.id,
    boundaryDistance,
    strike,
    normalSpeed,
    drift: [a.vx, a.vy],
    maturity: a.maturity,
    compression,
    extension,
    shear,
    foreland,
    strain
  };
}

function flexureNode(w, i, j) {
  return lithosphere(w).nodes.get(i + '/' + j, () => {
    const r = plateMotion(w, i * flexureStep, j * flexureStep);
    // Broad roots support the folds. Foreland loading and downfaulted
    // floors are negative. Do not use a discontinuous plate ID in a height.
    // A weak inherited boundary can steer joints and vent alignment
    // without a new topographic load. Limit bulk deformation to yielding
    // belts, otherwise even small strains move entire settlement networks.
    const yieldAt = value => crustRamp((value - 0.38) / 0.62);
    return (
      1120 * yieldAt(r.compression) -
      224 * yieldAt(r.extension) -
      112 * yieldAt(r.foreland) +
      76 * yieldAt(r.shear)
    );
  });
}

export function crustalDeflection(w, x, y) {
  const cache = lithosphere(w);
  const a = x / flexureStep,
    b = y / flexureStep,
    i = Math.floor(a),
    j = Math.floor(b);
  let r = cache.last;
  if (!r || i !== r.i || j !== r.j)
    cache.last = r = {
      i,
      j,
      h00: flexureNode(w, i, j),
      h01: flexureNode(w, i, j + 1),
      h10: flexureNode(w, i + 1, j),
      h11: flexureNode(w, i + 1, j + 1)
    };
  const u = crustRamp(a - i),
    v = crustRamp(b - j);
  return mix(mix(r.h00, r.h10, u), mix(r.h01, r.h11, u), v);
}

export function rockClimate(w, x, y, c, rock, ocean) {
  const m = plateMotion(w, x, y);
  const age = clamp(0.57 * m.maturity + 0.32 + 0.26 * noise(w.s + 9084, x / 405000, y / 334000) - 0.54 * m.strain);
  const wet = clamp(c.wet),
    heat = clamp(c.heat);
  const weathering = clamp(
    age * (0.18 + 0.57 * wet + 0.38 * wet * heat + 0.41 * clamp(1 - Math.abs(c.heat - 0.14) * 9))
  );
  const ice = clamp((0.234 - c.heat) * 5.8) * clamp(0.39 + wet * 1.32);
  const direction = noise(w.s + 1209, x / 716000, y / 831000);
  const bearing = 0.54 + 1.8 * direction + 1.21 * noise(w.s + 9088, x / 201000, y / 208000);
  const variability = clamp(0.47 + 0.68 * noise(w.s + 9079, x / 138400, y / 159000));
  const seasonality = clamp(0.42 + 0.65 * noise(w.s + 9103, x / 239000, y / 249000));
  const anchors = clamp((c.forest - 0.105) * 2.5) * clamp(4.5 * heat);
  const supply = clamp(
    0.42 +
      (rock === 'sandstone' ? 0.18 : rock === 'granite' ? -0.11 : 0) +
      0.59 * noise(w.s + 9097, x / 64200, y / 71800) +
      0.18 * weathering -
      0.2 * anchors
  );
  const wind = {
    axis: dir(bearing),
    bearing,
    variability,
    seasonality,
    anchors,
    supply,
    transport: clamp((0.6 - wet) * 2.3) * clamp(1.1 - anchors) * clamp(heat * 4)
  };
  const thermal = clamp(
    0.83 * m.extension +
      0.71 * m.compression +
      0.29 * m.shear +
      0.76 * crustRamp((noise(w.s + 9115, x / 197000, y / 220000) - 0.365) / 0.51) +
      (rock === 'basalt' ? 0.36 : 0)
  );
  const province = ocean
    ? 'ocean-basin'
    : m.extension > 0.22 && m.extension > m.compression
      ? 'rift-valley'
      : m.compression > 0.22 || c.range > 0.43
        ? 'orogenic-belt'
        : m.shear > 0.36
          ? 'fault-zone'
          : m.foreland > 0.26
            ? 'foreland-basin'
            : age > 0.62 && rock === 'granite'
              ? 'continental-shield'
              : age > 0.61
                ? 'craton'
                : 'sedimentary-basin';
  return {
    ...m,
    province,
    age,
    thermal,
    wind,
    ice,
    weathering,
    rock,
    ocean,
    moisture: wet,
    temperature: heat,
    range: c.range,
    deformation: c.deformation,
    height: c.height
  };
}
