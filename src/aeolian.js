import { clamp, noise, TAU } from './math.js';
import { formMaterial, modelGroup, mound, windowed } from './landform-math.js';

export const windForms = modelGroup('aeolian', 'Wind and drylands', ['mobile dry surface', 'open fetch'], {
  'barchan-dune': [
    [224, 181, 26],
    'sand',
    'saltation|slip-face avalanching',
    'one prevailing wind|limited sand|sparse anchors',
    'A broad stoss slope feeds a sharper lee slip face. Thin margins move fastest, extending two horns downwind.',
    'More abundant sand joins neighbouring horns into transverse ridges.',
    'interdune|slip-face|wind-ripple'
  ],
  'parabolic-dune': [
    [248, 185, 29],
    'sand',
    'blowout|saltation|root anchoring',
    'vegetated margins|directed wind',
    'A hollow opens through anchored sand. Its mobile nose outruns the rooted arms, which point back into the wind.',
    'Encroaching plants stabilise the arms first.',
    'blowout|stabilised-dune|slip-face'
  ],
  'transverse-dune': [
    [442, 331, 22],
    'sand',
    'saltation|grain flow',
    'abundant sand|persistent wind',
    'When sand is plentiful, successive crests span the flow. Each long windward ramp ends at a steep slip face.',
    'Crests migrate and merge as their fluxes change.',
    'dune-field|interdune|slip-face'
  ],
  'longitudinal-dune': [
    [581, 344, 27],
    'sand',
    'bidirectional drift|saltation',
    'two oblique winds|moderate sand',
    'Alternating winds feed two sides of a sinuous ridge parallel to net transport. Sheltered corridors separate the ridges.',
    'The downwind end elongates where the two winds balance.',
    'seif-dune|interdune|wind-ripple'
  ],
  'star-dune': [
    [346, 339, 78],
    'sand',
    'multidirectional drift|grain flow',
    'variable wind rose|high sand supply',
    'Several curving ridges feed a high central pyramid. Slip faces turn around the mound as the transport direction shifts.',
    'Converging transport favours vertical growth over migration.',
    'slip-face|wind-ripple'
  ],
  'reversing-dune': [
    [424, 316, 23],
    'sand',
    'seasonal reversal|grain flow',
    'opposed seasons|replenished sand',
    'Reversals steepen both flanks. Paired slip slopes and a shifting summit distinguish these ridges from one-way waves.',
    'A stronger season biases the next crest towards one side.',
    'interdune|slip-face'
  ],
  'deflation-basin': [
    [202, 145, 15],
    'gravel',
    'deflation|winnowing',
    'wind erosion|limited sand',
    'Fines are swept off the floor. Coarse lag armours the low surface while a small drift builds at its lee edge.',
    'An armoured floor restricts further lowering.',
    'desert-pavement|sand-shadow'
  ],
  yardang: [
    [440, 261, 35],
    'siltstone',
    'abrasion|deflation',
    'persistent wind|erodible beds',
    'Abrasion cuts aligned troughs. Resistant remnants keep a blunt stoss end and a long, narrowing lee tail.',
    'Continued deflation isolates and shortens the remaining keels.',
    'yardang-trough|ventifact'
  ]
});

export function windChoice(c, offer) {
  const { wind: w, moisture, temperature } = c;
  if (temperature < 0.25 || moisture >= 0.32 || w.transport < 0.24) return;
  if (w.anchors > 0.17 && w.variability < 0.66) offer('parabolic-dune', 0.68 + w.anchors);
  if (w.supply > 0.46 && w.variability < 0.47) offer('transverse-dune', 0.72 + w.supply);
  if (w.supply > 0.15 && w.variability >= 0.31 && w.variability < 0.72 && w.seasonality < 0.7)
    offer('longitudinal-dune', 0.85);
  if (w.supply > 0.46 && w.variability > 0.55) offer('star-dune', 0.9 + w.variability);
  if (w.supply > 0.28 && w.seasonality > 0.58) offer('reversing-dune', 0.64 + w.seasonality);
  if (w.supply < 0.41 && w.transport > 0.52) offer('deflation-basin', 0.75);
  if ((c.rock === 'shale' || c.rock === 'sandstone') && w.transport > 0.44 && w.variability < 0.49)
    offer('yardang', 0.72);
  if (w.supply < 0.59 && w.variability < 0.55 && w.anchors < 0.4) offer('barchan-dune', 0.55 + w.transport);
}

// Distance measured from the crest along transport, in metres. The lee
// length is determined by the local height and the slip slope, so that
// increasing the sand supply moves the toe rather than steepening the face.
function slipProfile(dx, height, length, slope) {
  if (height <= 0) return 0;
  const q = dx < 0 ? -dx / length : (dx * slope) / height;
  if (q >= 1) return 0;
  return height * (dx < 0 ? 1 - q * (0.48 + 0.52 * q) : 1 - q);
}

export function windRelief(s, u, v) {
  const {
    a,
    b,
    h,
    level,
    climate: { wind },
    seed
  } = s;
  const t = v / b;
  const ripple =
    0.047 *
    wind.transport *
    Math.cos(TAU * (u / 6.3 + 0.13 * Math.sin(v / 17) + 0.08 * Math.sin(u / 13) + s.phase));
  const distortion = 2.7 * noise(seed + 101, u / 56, v / 39);
  const x = u / a;
  if (s.model === 'yardang') {
    const tail = clamp((x + 0.48) / 1.19);
    const side = t + 0.044 * Math.sin(5 * x + s.phase) + 0.022 * noise(seed + 102, u / 80, v / 127);
    const band = Math.round(side * 5);
    const head = -0.49 + 0.12 * noise(seed + 103, band, 0);
    const leading = windowed(Math.max(0, head - x), 0.14, 0.14);
    const profile = mound((side * 5 - band) / (0.51 - 0.23 * tail));
    const ridge = profile * leading * (1 - tail) ** 1.25 * (0.84 + 0.2 * Math.cos(band * 2.1));
    const hollow = windowed(x, 0.76, 0.17) * 0.18;
    return formMaterial(
      level + h * (ridge - hollow) + 0.15 * distortion,
      'siltstone',
      ridge > 0.069 ? 'yardang' : 'yardang-trough',
      ridge > 0.069 ? 'bare_rock' : 'sand'
    );
  }
  if (s.model === 'deflation-basin') {
    const hollow = mound(Math.hypot(x * 1.35 + 0.1, t * 1.62) + 0.007 * distortion);
    const drift = mound((x - 0.56 + distortion * 0.01) / 0.18) * mound(t / 0.6);
    return formMaterial(
      level + h * (0.19 * drift - hollow) + ripple,
      'gravel',
      hollow > 0.27 ? 'desert-pavement' : drift > 0.04 ? 'sand-shadow' : 'lag',
      'scree'
    );
  }
  if (s.model === 'star-dune') {
    const r = Math.hypot(x, t),
      count = 4 + (seed % 3);
    const az = Math.atan2(t, x);
    const angle =
      az +
      s.phase +
      0.53 * r * Math.sin(s.phase) +
      0.35 * r * wind.variability +
      0.117 * Math.sin(2 * az + s.phase) +
      distortion * 0.012;
    const wave = 0.5 + 0.5 * Math.cos(angle * count);
    const reach = 0.81 + 0.102 * Math.sin(az - s.phase) + 0.042 * Math.sin(3 * az + s.phase);
    const flank = clamp(1 - r / reach);
    const rise = flank * (1 - (0.26 + 0.15 * wind.variability) * (1 - wave) * (r / (r + 0.29)));
    return formMaterial(
      level + h * rise + ripple,
      'sand',
      r < 0.08 ? 'summit' : wave > 0.7 ? 'arm' : 'slip-face',
      'sand'
    );
  }
  if (s.model === 'parabolic-dune') {
    const dx = u - a * (0.31 - 1.81 * t * t) - distortion;
    const crest = h * windowed(t, 0.71, 0.22) * clamp(1 - 1.03 * t * t);
    const drift = slipProfile(dx, crest, a * 0.35, 0.585);
    const hollow = mound((x + 0.16) / 0.45) * mound(t / 0.46) * h * 0.22;
    const roots = Math.abs(t) > 0.37 && drift > 0.5;
    return formMaterial(
      level + drift - hollow + ripple,
      'sand',
      roots ? 'fixed arm' : hollow > 1 ? 'blowout' : 'mobile nose',
      roots ? 'scrub' : 'sand'
    );
  }
  if (s.model === 'transverse-dune' || s.model === 'reversing-dune' || s.model === 'longitudinal-dune') {
    const linear = s.model === 'longitudinal-dune',
      reverse = s.model === 'reversing-dune';
    const along = linear ? v : u,
      cross = linear ? x : t;
    const gap = (linear ? b : a) * (0.305 + 0.095 * wind.supply);
    const arc =
      gap * (0.084 * Math.sin(cross * 6 + s.phase) + 0.045 * Math.sin(cross * 11 + s.phase)) + distortion;
    const nearest = Math.round((along - arc) / gap);
    const bulge = 0.09 * noise(seed + 103, u / 249, v / 249);
    const tilt = 0.09 * Math.cos(cross * 5 + s.phase);
    const slope = linear ? 0.43 + tilt : 0.58;
    let rise = 0,
      lee = false;
    // Take the upper envelope on overlap. Picking the closest crest can
    // leave a vertical discontinuity where asymmetric neighbours meet.
    for (let i = nearest - 1; i <= nearest + 1; i++) {
      const d = along - arc - i * gap;
      const lift = h * (0.8 + 0.18 * Math.cos(i * 1.79) + bulge);
      const upwind = reverse
        ? lift / (0.55 - 0.06 * wind.seasonality)
        : linear
          ? lift / (0.43 - tilt)
          : gap * 0.64;
      const candidate = slipProfile(d, lift, upwind, slope);
      if (candidate > rise) {
        rise = candidate;
        lee = d > 0;
      }
    }
    return formMaterial(
      level + rise + ripple,
      'sand',
      rise < 0.2 ? 'interdune' : lee || reverse ? 'slip-face' : 'stoss',
      'sand'
    );
  }
  const width = windowed(t, 0.73, 0.21);
  const dx = u - a * (-0.12 + 1.27 * t * t) - distortion;
  const rise = h * clamp(1 - 1.46 * t * t) * width;
  const mobile = slipProfile(dx, rise, a * (0.57 - 0.33 * t * t), 0.59);
  const unit = mobile < 0.15 ? 'interdune' : dx > 0 ? 'slip-face' : Math.abs(t) > 0.38 ? 'horn' : 'stoss';
  return formMaterial(level + mobile + ripple, 'sand', unit, 'sand');
}
