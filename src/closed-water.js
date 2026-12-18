// All stages use the same bed. The open interval from the deepest point
// to each bank is monotone except for the single surveyed island. A
// continuous crest surrounds the complete high-water footprint.
import { TAU, clamp, roll, dir, mix, segDist2 } from './math.js';
import { formMaterial, formPoint, modelGroup, ramp01 } from './landform-math.js';

const localLake = (size, rock, process, setting, description, evolution, parts) => [
  size,
  rock,
  process,
  setting,
  description,
  evolution,
  parts,
  { engine: 'basin' }
];

export const closedModels = modelGroup(
  'lacustrine',
  'Closed basins',
  ['isolated depression', 'no active surface outlet', 'water below spill elevation'],
  {
    'kettle-lake': localLake(
      [319, 252, 11],
      'gravel',
      'buried ice melt|groundwater exchange',
      'former ice margin|gravel and sand',
      'A steep hollow breaks the outwash surface. A gently scalloped gravel shelf rims the water.',
      'The bank follows the water table. Sand washes from the sides and organic mud fills the bottom.',
      'outwash-plain|littoral-shelf'
    ),
    'endorheic-lake': localLake(
      [906, 615, 18],
      'silt',
      'inward drainage|evaporation',
      'moisture deficit|enclosed low relief',
      'A wide silt floor and shallow bays surround a bedrock island above the seasonal high stand.',
      'Falling water exposes a broad margin. Dissolved minerals concentrate in the remaining water.',
      'salt-lake|littoral-shelf|lake-terrace'
    ),
    maar: localLake(
      [527, 462, 36],
      'tuff',
      'magma and water interaction|excavation',
      'volcanic heat|groundwater',
      'A deep rounded explosion crater cuts below the host surface inside a low uneven rim of ejecta.',
      'Loose rim material fans into the crater as groundwater floods the deep floor.',
      'crater-lake|littoral-shelf'
    ),
    playa: localLake(
      [676, 420, 3],
      'clay',
      'temporary inundation|evaporation',
      'strong moisture deficit|fine sediment',
      'A nearly level clay and salt pan lies inside an older high-water line. Shallow water covers it only at high stage.',
      'Sheet wash brings fine sediment onto the floor. The exposed surface crusts between floods.',
      'seasonal-pan|playa-crust|ephemeral-lake'
    )
  }
);

export function closedChoice(c, seed, offer) {
  if (roll(seed, 1791) > 0.15) return;
  const wet = c.moisture;
  if (c.ice > 0.07 && wet > 0.24) offer('kettle-lake', 1 + c.ice);
  if (c.temperature > 0.25 && wet < 0.45) offer('endorheic-lake', 0.35 + wet);
  if (c.thermal > 0.21 && wet > 0.24) offer('maar', 0.81 + c.thermal);
  if (wet < 0.33 && c.temperature > 0.37) offer('playa', 1.55 - wet);
}

// A star polygon splits into wedges with one linear coordinate per
// wedge. This makes the vector shore and the zero-depth line identical,
// even halfway along an edge. There is no contour resampling per tile.
function shoreField(n, radius) {
  const ring = Array.from({ length: n }, (_, k) => {
    const angle = (TAU * k) / n,
      r = radius(angle);
    return dir(angle).map(d => d * r);
  });
  const normals = ring.map(([x, y], i) => {
    const [a, b] = ring[(i + 1) % n];
    const det = x * b - a * y;
    return [(b - y) / det, (x - a) / det];
  });
  return { ring, normals };
}
function shoreCoordinate(field, x, y) {
  const n = field.normals.length;
  const i = Math.floor((Math.atan2(y, x) * n) / TAU);
  const [a, b] = field.normals[(i + n) % n];
  return a * x + b * y;
}
function shoreline(s, basin, stage) {
  if (basin.stages[stage] <= basin.bottom) return null;
  const scale = 1 + (basin.stages[stage] - basin.datum) / (8 * basin.amplitude);
  const p = basin.shape.ring.map(([x, y]) => formPoint(s, x * scale * s.a, y * scale * s.b));
  const holes = [];
  if (basin.island) {
    const r = (basin.datum + 3 * basin.amplitude - basin.stages[stage]) / (3 * basin.amplitude);
    holes.push(basin.island.ring.map(([x, y]) => formPoint(s, (x * r + 0.157) * s.a, y * r * s.b)).reverse());
  }
  return { p, holes };
}

export function closedSurvey(s, stage) {
  const dry = s.model === 'playa',
    volcanic = s.model === 'maar';
  const amplitude = dry ? 0.56 : Math.round(Math.max(0.58, Math.min(2.4, 0.15 * s.h)) * 100) / 100;
  const datum = Math.round((s.level - (volcanic ? s.h * 0.27 : 2.1 * amplitude)) * 100) / 100;
  const stages = { low: +(datum - amplitude).toFixed(2), current: datum, high: +(datum + amplitude).toFixed(2) };
  const bottom = dry ? datum + 0.12 : datum - s.h;
  const spill = { p: formPoint(s, 0.62 * s.a, 0), elevation: s.level + (volcanic ? s.h * 0.12 : 0) };
  const eccentricity = volcanic ? 0.027 : s.model === 'kettle-lake' ? 0.066 : 0.101;
  const shape = shoreField(
    192,
    t =>
      0.391 *
      (1 +
        eccentricity *
          (Math.sin(t * 3 + s.phase) +
            0.46 * Math.cos(t * 5 - s.phase) +
            0.22 * Math.sin(t * 8) +
            0.21 * Math.cos(t * 11 + 3 * s.phase) +
            0.12 * Math.sin(t * 19 + s.phase) +
            0.07 * Math.cos(t * 29 - s.phase) +
            0.04 * Math.sin(t * 41 + 2 * s.phase)))
  );
  const basin = {
    stage,
    stages,
    bottom,
    datum,
    amplitude,
    shape,
    spill,
    island:
      s.model === 'endorheic-lake' ? shoreField(72, t => 0.059 * (1 + 0.087 * Math.cos(4 * t + s.phase))) : null,
    loss: dry || s.model === 'endorheic-lake' ? 'evaporation' : 'infiltration',
    outlet: null
  };
  basin.high = shoreline(s, basin, 'high');
  basin.shore = stage === 'high' ? basin.high : shoreline(s, basin, stage);
  basin.level = basin.shore ? stages[stage] : null;
  return basin;
}

export function closedRelief(s, u, v) {
  const x = u / s.a,
    y = v / s.b,
    r = Math.hypot(x, y);
  const b = s.basin;
  const dry = s.model === 'playa',
    volcanic = s.model === 'maar';
  const t = shoreCoordinate(b.shape, x, y);
  const a = b.amplitude;
  let h, material, unit, cover;
  if (t <= 1.125) {
    if (dry) {
      h = mix(b.bottom, b.stages.high, clamp((t - 0.75) / 0.375));
      material = t < 0.75 ? 'salt' : 'clay';
      unit = t < 0.75 ? 'playa-crust' : 'wash-margin';
      cover = t < 0.75 ? 'bare_rock' : 'sand';
    } else {
      const shelf = b.datum - 2 * a;
      h = t <= 0.75 ? mix(b.bottom, shelf, ramp01(t / 0.75)) : b.datum + 8 * a * (t - 1);
      material = t < 0.75 ? 'silt' : closedModels[s.model].material;
      unit = t < 0.75 ? 'lake-bed' : 'littoral-shelf';
      cover = t < 0.75 ? 'mud' : 'sand';
      if (b.island) {
        const d = shoreCoordinate(b.island, x - 0.157, y);
        const rise = b.datum + 3 * a * (1 - d) - s.h * ramp01((d - 1.35) / 0.72);
        if (rise > h) {
          h = rise;
          material = s.rock;
          unit = 'island';
          cover = 'bare_rock';
        }
      }
    }
  } else {
    // For all angles the high stand lies strictly inside r=0.62.
    // The rim on that closed ellipse has a non-negative excess over
    // the sill, equal to zero exactly at the downhill end of the axis.
    const rim =
      b.spill.elevation + (1 - x / r) * (0.51 + (volcanic ? 0.071 * s.h : Math.min(4.5, s.fall * s.a * 0.33)));
    const bank = (1.125 * r) / t;
    h =
      r <= 0.62
        ? mix(b.stages.high, rim, ramp01((r - bank) / (0.62 - bank)))
        : mix(rim, s.level - u * Math.min(s.fall, 0.033), ramp01((r - 0.62) / 0.26));
    unit = r >= 0.7 ? 'country-rock' : volcanic ? 'ejecta-rim' : 'basin-rim';
    material = r >= 0.7 ? s.rock : closedModels[s.model].material;
    cover = r >= 0.7 ? 'native' : volcanic ? 'bare_rock' : 'grass';
  }
  const wet = b.level != null && t <= 1.125 && h < b.level - 1e-9;
  return { ...formMaterial(h, material, unit, wet ? 'water' : cover, wet ? b.level : null), catchment: r <= 0.62 };
}

export function closedChannel(s, x, y, f) {
  const b = s.basin;
  if (!b.shore) return null;
  const p = [x, y];
  let distance = Infinity;
  for (const ring of [b.shore.p, ...b.shore.holes]) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++)
      distance = Math.min(distance, segDist2(p, ring[j], ring[i]));
  }
  return {
    id: s.id + '/water',
    water: 'lake',
    elevation: b.level,
    stage: b.stage,
    closed: true,
    bankDistance: (f.water ? -1 : 1) * Math.sqrt(distance),
    bedElevation: f.floor,
    depth: f.water ? b.level - f.floor : 0
  };
}
