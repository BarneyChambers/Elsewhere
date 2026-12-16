// Structural relief. A local exposure inherits strike, age, shortening
// and fracture regime from the regional plate survey. The same displacement
// that moves each marker bed also drives the rock surface.
import { modelGroup, mound, ramp01, windowed, formMaterial, formPoint } from './landform-math.js';
import { clamp, dir, dot, normal, roll, noise, mix } from './math.js';

const bedded = (dims, process, needs, shape, age, parts, material = 'sandstone') => [
  dims,
  material,
  process,
  needs,
  shape,
  age,
  parts,
  { engine: 'structure', cross: true }
];

export const structuralModels = modelGroup(
  'tectonic',
  'Tectonic and structural',
  ['plate fabric', 'exposed bedrock'],
  {
    'fold-mountain': bedded(
      [1060, 895, 245],
      'crustal shortening|folding|dissection',
      'compressive boundary|layered crust',
      'Asymmetric folds and overlapping thrust slices lift a series of mountain ridges. A steep forelimb faces the lower ground.',
      'Toe erosion can expose an older thrust sheet beneath the leading fold.',
      'fold-thrust-belt|thrust-sheet|ridge-and-valley'
    ),
    'ridge-and-valley': bedded(
      [1092, 910, 128],
      'differential erosion|folding',
      'shortening|alternating competent and weak beds',
      'Long ribs of resistant rock stand above strike valleys etched out of weaker strata. The limbs of successive folds repeat the same rock sequence.',
      'Gaps through a crest can isolate a smaller ridge or bench.',
      'strike-valley|hogback|fold-train'
    ),
    anticline: bedded(
      [899, 650, 145],
      'crustal shortening|arching',
      'compressive boundary|bedded rock',
      'A fold lifts the oldest beds in the middle. Trace a marker bed across the hinge to see it dip away on both flanks.',
      'If erosion removes the hard cover, the old core can form a valley.',
      'fold|breached-anticline|syncline'
    ),
    syncline: bedded(
      [903, 612, 162],
      'crustal shortening|downfolding',
      'compressive boundary|bedded rock',
      'Two bedding limbs dip towards a shared trough. Younger beds survive near the centre and catch material shed from the shoulders.',
      'Removal of the softer limbs can leave a resistant trough floor in relief.',
      'fold|anticline|strike-valley',
      'shale'
    ),
    'breached-anticline': bedded(
      [865, 601, 149],
      'arching|selective denudation',
      'shortening|weak core|weathered cover',
      'The beds arch up through a valley. Two opposing ribs are the surviving flanks of a fold whose core has been eroded out.',
      'Continuing retreat separates the outcrop belts and widens the axial valley.',
      'anticline|strike-valley|dip-slope'
    ),
    monocline: bedded(
      [810, 587, 128],
      'flexure|differential displacement',
      'orogenic margin|bedded rock',
      'A single flexure joins nearly flat beds at two levels. The middle limb is tilted and its resistant units project as lips.',
      'Erosion can detach the hard ledges from the flexure as a narrow ridge.',
      'fold|dip-slope|structural-bench'
    ),
    cuesta: bedded(
      [782, 548, 124],
      'differential erosion|scarp retreat',
      'layered rock|low dip',
      'The resistant bed forms a long gentle dip slope. Its broken edge makes a short steep scarp above a lower footslope.',
      'The scarp migrates down dip as the weaker beds beneath it weather back.',
      'dip-slope|cuesta-valley|scarp-slope'
    ),
    hogback: bedded(
      [790, 396, 128],
      'tilting|differential erosion',
      'steep beds|compressive margin',
      'A steeply dipping resistant layer stands as a narrow ridge. Both flanks descend rapidly and a second thin rib marks a nearby bed.',
      'Notches cut by erosion can break the long spine into teeth.',
      'homoclinal-ridge|notch|dip-slope'
    ),
    horst: bedded(
      [962, 680, 192],
      'extension|paired normal faults',
      'extensional province|relative uplift',
      'Two outward-facing scarps bound a high block. Its strata have moved up relative to both neighbouring blocks.',
      'Retreat of the scarps leaves triangular facets and aprons of rubble.',
      'fault-block|normal-fault|graben',
      'granite'
    ),
    graben: bedded(
      [1000, 714, 155],
      'extension|paired normal faults',
      'extensional province|relative subsidence',
      'Inward-facing scarps enclose a low block. A partial fill of younger sediment smooths the floor between them.',
      'Sediment buries the lowest fault steps as the floor subsides.',
      'basin-floor|normal-fault|horst',
      'shale'
    ),
    'tilted-fault-block': bedded(
      [934, 701, 215],
      'extension|rotation',
      'extensional province|unequal displacement',
      'A broken edge rises sharply to an asymmetric crest. Tilted rock extends down the broad back slope towards a smaller fault.',
      'Gullies dissect the raised end and shed sediment onto the downthrown side.',
      'half-graben|structural-back-slope|fault-block',
      'granite'
    ),
    'fault-block-mountains': bedded(
      [1102, 1050, 216],
      'extension|block rotation',
      'extensional province|distributed faulting',
      'Several tilted mountain blocks face the same way. A repeated pattern of narrow scarps and long back slopes steps across the range.',
      'Aprons of gravel can join along the bases of neighbouring blocks.',
      'fault-triangle|half-graben|bajada',
      'granite'
    ),
    'rift-valley': bedded(
      [1110, 944, 183],
      'lithospheric extension|step faulting',
      'extensional province|nested normal faults',
      'Inner troughs step down from raised rift shoulders. A second set of breaks offsets the first bench and confines the central sediment belt.',
      'Renewed subsidence creates room for more fill and a possible axial lake.',
      'graben|normal-fault|half-graben',
      'basalt'
    ),
    'fault-scarp': bedded(
      [710, 394, 37],
      'surface rupture|scarp diffusion',
      'normal stress or shear|fault trace',
      'Fault offset separates two remnants of the same ground surface. The break bends with the fracture and rounds off as colluvium moves downhill.',
      'An older step spreads over a wider footslope. A second rupture can leave a smaller inset step.',
      'fault-zone|normal-fault|scarp-slope',
      'granite'
    ),
    escarpment: bedded(
      [1050, 741, 199],
      'differential weathering|scarp retreat',
      'layered rock|regional relief',
      'A resistant cap stands above two inset ledges. Upper gullies interrupt the retreating cliff and deliver material to a broad footslope.',
      'A remnant spur can detach from the main front.',
      'plateau|cliff|talus-apron'
    ),
    'uplifted-plateau': bedded(
      [1010, 882, 202],
      'uplift|incision',
      'raised province|competent cap',
      'A broad, gently warped upland stands above the surrounding country. Successive breaks of slope expose a thick sequence of beds.',
      'Retreating notches can fragment the platform into smaller tables.',
      'tableland|escarpment|dissected-plateau'
    ),
    'structural-basin': bedded(
      [864, 701, 124],
      'distributed subsidence|sediment accumulation',
      'sedimentary province|bedded rock',
      'Beds dip in from every side of a closed depression. A ring of hard outcrop lies outside the younger basin fill.',
      'Further accumulation masks the steepness of the buried beds.',
      'basin-floor|structural-bench|syncline',
      'shale'
    ),
    'intermontane-basin': bedded(
      [1082, 931, 224],
      'differential uplift|aggradation',
      'orogenic belt|confined valley',
      'Opposing mountain fronts narrow at each end of a relatively flat interior. Fans overlap where sediment descends from the surrounding ridges.',
      'Coalescing fans progressively bury the rocky basin floor.',
      'mountain-range|bajada|basin-floor',
      'granite'
    ),
    'jointed-cliff': bedded(
      [589, 383, 107],
      'fracturing|block release',
      'fractured fabric|competent bedrock',
      'Two joint sets divide the headwall into projecting rock faces. Recesses mark missing blocks and the foot is mantled by angular debris.',
      'Released blocks enlarge the recess and bury the foot of the cliff.',
      'joint|cliff|rockfall-deposit'
    ),
    'foreland-basin': bedded(
      [1080, 989, 171],
      'flexural loading|sediment infill',
      'flexural foreland|approaching mountain belt',
      'A local transect crosses a steep mountain front, an asymmetric downwarp and a much lower outer bulge. Sediment thickens into the flexure.',
      'Continued loading shifts the depocentre towards the continental interior.',
      'orogenic-belt|foothills|basin-floor',
      'shale'
    )
  }
);

// After the regional gate, a second independent sample resolves the
// exposure. Avoid reusing the random lane of a pre-existing process.
export function structuralChoice(c, seed, offer) {
  const { rock, compression: k, extension: e, shear, foreland, age, range } = c;
  if (roll(seed, 530) > 0.12 + 0.49 * Math.max(k, e, shear, foreland) + 0.18 * range) return;
  const layered = rock === 'shale' || rock === 'sandstone' || rock === 'limestone';
  if (k > 0.054 && layered) {
    offer('fold-mountain', 0.59 + k * 2);
    offer('anticline', 0.74 + k);
    offer('syncline', 0.71 + k);
    if (c.weathering > 0.047) offer('breached-anticline', 0.48 + c.weathering);
    offer('ridge-and-valley', 0.9 + age * 0.53);
    offer('hogback', 0.67 + k);
  }
  if (e > 0.059) {
    offer('horst', 0.89);
    offer('graben', 1.03);
    offer('tilted-fault-block', 0.83);
    offer('fault-block-mountains', 0.71 + e);
    offer('rift-valley', 0.49 + e * 1.65);
  }
  if (e > 0.08 || shear > 0.047) offer('fault-scarp', 0.78 + shear);
  if (foreland > 0.074) offer('foreland-basin', 1.15 + foreland);
  if ((k > 0.05 || foreland > 0.09) && layered) offer('monocline', 0.94);
  if (layered && c.province === 'sedimentary-basin' && age > 0.4) offer('structural-basin', 0.69);
  if (layered && age > 0.38 && c.strain < 0.21 && roll(seed, 531) < 0.19) offer('cuesta', 0.66 + age);
  if (layered && (range > 0.079 || k > 0.076 || e > 0.076)) offer('escarpment', 0.61 + c.weathering);
  if (k > 0.06 || range > 0.21) offer('uplifted-plateau', 0.54 + range);
  if (k > 0.079 || range > 0.31) offer('intermontane-basin', 0.74 + range);
  if ((k > 0.05 || shear > 0.047 || range > 0.15) && rock !== 'shale') offer('jointed-cliff', 0.67 + shear);
}

export function structuralAxis(c, downhill) {
  const strike = dir(c.strike);
  return dot(normal(strike), downhill) < 0 ? [-strike[0], -strike[1]] : strike;
}

export function structuralSurvey(s) {
  const c = s.climate,
    seed = s.seed;
  const skew = 2 * roll(seed, 546) - 1;
  const style = s.model;
  const compression = c.compression;
  const strength = clamp(0.56 + 0.37 * c.age - 0.45 * c.weathering + 0.12 * roll(seed, 547));
  const distance = 0.184 + 0.08 * roll(seed, 548);
  const beds =
    s.rock === 'granite' || s.rock === 'basalt'
      ? [s.rock, s.rock, s.rock, s.rock]
      : s.rock === 'limestone'
        ? ['limestone', 'shale', 'sandstone', 'limestone']
        : s.rock === 'shale'
          ? ['shale', 'sandstone', 'shale', 'limestone']
          : ['sandstone', 'shale', 'limestone', 'sandstone'];
  // The observable offset scales with the regional field. Each feature
  // samples only a window on a much longer fold or fault system.
  const stress = style.includes('basin') ? c.foreland : Math.max(compression, c.extension, c.shear);
  const rise = s.h * (0.84 + 0.42 * stress + 0.16 * strength);
  const spread = 3 + (0.18 + 0.59 * c.weathering + 0.23 * c.age) * (0.7 + 0.6 * roll(seed, 549)) * rise * 0.27;
  const spacing = rise * distance;
  return {
    strength,
    rise,
    spread,
    skew,
    beds,
    spacing,
    slant: 0.052 + 0.13 * roll(seed, 550),
    joint: 17 + 33 * roll(seed, 551)
  };
}

const scarpStep = (x, edge, spread) => ramp01(0.5 + (x - edge) / spread);
const narrowRidge = (x, axis, left, right, power = 1.7) =>
  Math.max(0, 1 - Math.abs((x - axis) / (x < axis ? left : right))) ** (1 / power);
function dislocation(s, x, y, u, v) {
  const { structure: f, model, seed, phase } = s;
  const d = f.spread / s.b;
  const offset = f.skew * 0.05;
  const far = Math.abs(y);
  const low = -Math.min(0.47, ((s.level - 34) / f.rise) * 0.77);
  const step = (c, w = d) => scarpStep(y, c, w);
  const lift = (a, b, w) => step(a, w) - step(b, w);
  const bend = 0.31 * mound(y / 0.48);
  const flute = Math.abs(noise(seed + 620, u / 38, v / 85));
  const tail = 0.16 * noise(seed + 621, u / 187, v / 294);
  const notch = Math.max(0, noise(seed + 629, u / 101, v / 149) - 0.19);
  // Bed is the vertical displacement of a marker horizon. Elevation is
  // the eroded top, measured relative to the local datum in units of rise.
  let bed = 0,
    top = 0,
    fill = 0,
    unit = 'bedding-plane';
  if (model === 'anticline' || model === 'breached-anticline' || model === 'syncline') {
    const up = model !== 'syncline';
    const crest = mound((y + 0.064 * x) / (0.49 + 0.06 * f.skew));
    bed = (up ? 1 : -1) * (0.86 * crest + 0.16 * mound(y / 0.79));
    if (!up) {
      const limb = 0.37 * mound((far - 0.36) / 0.34);
      const infill = 0.07 * mound(y / 0.274);
      top = limb + low * 0.54 * crest + infill;
      fill = 0.12 * mound(y / 0.29);
      unit = far < 0.19 ? 'fold-trough' : far < 0.53 ? 'inward-dipping-limb' : 'outer-limb';
    } else if (model === 'breached-anticline') {
      const rib1 = mound((far - 0.246) / 0.169);
      top = 0.154 * crest + 0.594 * rib1 - 0.12 * mound(y / 0.154) + 0.09 * mound((far - 0.391) / 0.186);
      unit = far < 0.141 ? 'eroded-core' : far < 0.26 ? 'inward-scarp' : 'dip-slope';
    } else {
      top = 0.84 * crest + 0.07 * mound(y / 0.73) - 0.15 * notch;
      unit = far < 0.12 ? 'fold-hinge' : 'outward-dipping-limb';
    }
  } else if (model === 'ridge-and-valley') {
    const pitch = 0.271 + 0.038 * f.skew;
    const train = (y + 0.04 * Math.sin(phase + 5 * x)) / pitch;
    bed = 0.55 * Math.cos(Math.PI * train) + 0.27 * tail;
    const resistant = Math.cos(2 * Math.PI * train + 0.63 * Math.sin(3.14 * train));
    top = (0.125 + 0.64 * ((resistant + 1) * 0.5) ** 1.84) * (0.9 + tail - 0.46 * notch) + 0.087 * flute;
    unit = resistant < 0 ? 'strike-valley' : 'resistant-ridge';
  } else if (model === 'fold-mountain') {
    const core = 0.76 * mound((y + 0.051) / 0.45);
    const left = mound((y + 0.39 + 0.058 * x) / 0.267);
    const east = step(0.141, 0.057) - step(0.36, 0.183);
    bed = core + 0.47 * left + 0.3 * east - 0.41 * step(0.147, 0.12);
    top =
      0.26 * core +
      Math.max(0.83 * narrowRidge(y, 0.016, 0.36, 0.21), 0.64 * left, 0.41 * east) +
      0.073 * flute -
      0.25 * notch;
    unit = east > 0.41 ? 'thrust-slice' : y < -0.13 ? 'back-limb' : y < 0.03 ? 'fold-crest' : 'forelimb';
  } else if (model === 'monocline') {
    bed = 0.85 * (1 - step(0, 0.31));
    top = bed * 0.76 + 0.144 * mound((y + 0.109) / 0.127) + 0.094 * mound((y - 0.106) / 0.099);
    unit = y < -0.17 ? 'upper-flat' : y > 0.17 ? 'lower-flat' : 'inclined-limb';
  } else if (model === 'hogback') {
    const tooth = Math.max(0, 1 - 0.58 * notch);
    bed = -1.99 * y;
    top =
      (0.79 * narrowRidge(y, 0.014, 0.174, 0.127, 1.28) + 0.28 * narrowRidge(y, 0.293, 0.086, 0.066)) * tooth +
      0.06 * flute;
    unit = Math.abs(y) < 0.04 ? 'ridge-spine' : y < 0 ? 'dip-slope' : 'steep-scarp';
  } else if (model === 'cuesta') {
    bed = 1.16 * y;
    top = 0.067 + 0.815 * ramp01((y + 0.61) / 0.68) * (1 - step(0.072, 0.107)) + 0.126 * mound((y - 0.12) / 0.23);
    unit = y < 0.031 ? 'dip-slope' : y < 0.16 ? 'scarp-slope' : 'cuesta-valley';
  } else if (model === 'horst') {
    bed = 0.77 * lift(-0.237, 0.266, d);
    top = 0.91 * bed + 0.11 * mound(y / 0.62) + 0.25 * tail * bed;
    unit = far < 0.225 ? 'raised-block' : far < 0.3 ? 'outward-fault' : 'downthrown-block';
  } else if (model === 'graben') {
    bed = -0.81 * lift(-0.326, 0.295, d);
    top = 0.27 * (1 - lift(-0.323, 0.3, d * 1.13)) + low * 0.78 * lift(-0.318, 0.284, 0.145);
    fill = 0.21 * lift(-0.226, 0.197, 0.19);
    top += 0.11 * fill;
    unit = far < 0.233 ? 'subsided-floor' : far < 0.366 ? 'inward-fault' : 'rift-shoulder';
  } else if (model === 'tilted-fault-block') {
    bed = lift(-0.441, 0.214, d) * (0.56 + 1.19 * y);
    top = bed * 0.946 + 0.087 * mound((y - 0.23) / 0.234) - notch * 0.14;
    unit = y > 0.205 ? 'fault-face' : y > 0.104 ? 'raised-edge' : 'back-slope';
  } else if (model === 'fault-block-mountains') {
    const pitch = 0.362 + 0.03 * f.skew;
    for (let i = -1; i <= 1; i++) {
      const centre = i * pitch,
        arm = y - centre;
      const block =
        (0.79 - 0.138 * Math.abs(i)) *
        (step(centre - 0.21, 0.094) - step(centre + 0.104, d * 0.77)) *
        (0.73 + 2.27 * arm);
      bed += block;
      top += block - 0.07 * notch * mound(arm / 0.147);
    }
    unit = top > 0.47 ? 'fault-crest' : 'half-graben';
  } else if (model === 'rift-valley') {
    bed = -0.55 * lift(-0.381, 0.374, d) - 0.46 * lift(-0.209, 0.148, d * 0.65);
    top = 0.685 * mound((far - 0.475) / 0.252) + 0.121 + 0.291 * bed + low * 0.48 * lift(-0.158, 0.126, 0.097);
    fill = 0.31 * lift(-0.166, 0.135, 0.122);
    unit = far < 0.162 ? 'axial-trough' : far < 0.36 ? 'fault-terrace' : 'rift-shoulder';
  } else if (model === 'fault-scarp') {
    bed = 0.85 * (1 - step(0.021, Math.max(0.003, d * 0.16)));
    const healed = 0.7 * (1 - step(0.021, d * 2.1)) + 0.15 * (1 - step(0.071, d * 0.81));
    top = healed + 0.083 * mound((y - 0.081) / 0.056);
    unit =
      y < -0.04
        ? 'upthrown-surface'
        : y < 0.05
          ? 'fault-face'
          : y < 0.124
            ? 'colluvial-toe'
            : 'downthrown-surface';
  } else if (model === 'foreland-basin') {
    const foredeep = mound((y + 0.01) / 0.361),
      bulge = mound((y - 0.481) / 0.183);
    bed = 0.82 * mound((y + 0.475) / 0.287) - 0.74 * foredeep + 0.112 * bulge;
    top = 0.86 * narrowRidge(y, -0.421, 0.26, 0.316) + low * 0.84 * foredeep + 0.171 * bulge;
    fill = 0.38 * foredeep;
    unit = y < -0.24 ? 'load-front' : y < 0.32 ? 'foredeep' : 'forebulge';
  } else if (model === 'intermontane-basin') {
    // Opposed, staggered mountain fronts. One saddle admits a low
    // outlet. The bordering ranges continue past the sediment trough.
    const west = y + 0.42 + 0.103 * x + 0.083 * tail;
    const east = y - 0.49 + 0.057 * x - 0.19 * tail;
    const spur = 0.178 * Math.max(0, noise(seed + 641, u / 106, v / 199));
    const face = Math.min(Math.abs(west), Math.abs(east));
    const range = Math.hypot(0.51 * x, y * 1.18);
    const fan = Math.max(0, 0.97 * noise(seed + 632, u / 116, v / 256) + 0.48);
    const tip = mound((x - 0.42 * f.skew) / 0.38) * mound((y - 0.38) / 0.4);
    const sides =
      0.78 * mound(west / (0.24 + spur)) * windowed(x + 0.08, 0.91, 0.33) +
      0.68 * mound(east / (0.29 + spur)) * windowed(x - 0.16, 0.95, 0.44) * (1 - 0.83 * tip);
    const saddle = 0.23 * mound((x + 0.46 + 0.117 * y) / 0.24) * mound(y / 0.59);
    bed = sides * 0.62 - bend + saddle;
    top = (1 + tail + 0.16 * flute - 0.57 * notch) * sides + saddle + 0.138 * fan * mound((face - 0.224) / 0.154);
    fill = 0.29 * mound(range / 0.411);
    unit = face < 0.143 ? 'mountain-front' : face < 0.338 ? 'fan-apron' : 'basin-floor';
  } else if (model === 'structural-basin') {
    // Bedding is continuous under the basin. Selective stripping leaves
    // partial cuestas and an oblique outlet, not a circular crater rim.
    const r = Math.hypot(x * 0.91 + 0.136 * y, y + 0.13 * x * x) + 0.11 * tail;
    const erosion = clamp(0.58 + noise(seed + 642, u / 195, v / 174) - notch);
    const gap = mound((x + 0.16 + 0.36 * y) / 0.246) * step(0.17, 0.22);
    const exposed = (0.21 + 0.79 * erosion) * (1 - 0.97 * gap);
    bed = -0.93 * mound(r / 0.63);
    top =
      0.51 * exposed * mound((r - 0.505) / (0.121 + 0.071 * flute)) +
      low * 0.66 * mound(r / 0.49) +
      0.128 * (0.98 - erosion) * mound((r - 0.338) / 0.079);
    fill = 0.34 * mound(r / 0.34);
    unit = r < 0.27 ? 'basin-floor' : r < 0.46 ? 'inward-dipping-beds' : 'outcrop-ring';
  } else if (model === 'uplifted-plateau') {
    const rim = Math.hypot(x, y) + 0.184 * notch + 0.06 * flute;
    bed = 0.831 * mound(rim * 0.89);
    top = 0.82 * windowed(rim, 0.577, 0.11) + 0.15 * windowed(rim, 0.688, 0.137) + 0.05 * tail;
    unit = rim < 0.477 ? 'upland' : rim < 0.59 ? 'plateau-front' : 'lower-bench';
  } else {
    const joint = model === 'jointed-cliff';
    // Interpolate two adjacent failure blocks across the damaged
    // contact. The old sharp sample cut vertical planes through the
    // entire valley floor, even long after the cliff had ended.
    const centre = (u + 5 * Math.sin(v / 51)) / f.joint;
    const block = Math.floor(centre + 0.5);
    const phase = centre - block;
    const transition = ramp01(0.5 + (phase * f.joint) / 3.7);
    const fracture = salt => mix(roll(seed, salt + block - 1), roll(seed, salt + block), transition);
    const broken = joint ? 0.117 * (fracture(1321) - 0.5) : -0.176 * notch;
    const breakage = broken + 0.045 * tail - 0.097 * notch;
    const width = joint ? Math.max(0.01, d * 0.6) : d;
    bed = -y * 0.146 + offset;
    top =
      (joint ? 0.78 : 0.61) * (1 - step(breakage, width)) +
      0.18 * (1 - step(breakage + 0.09, width * 1.84)) +
      (joint ? 0.027 : 0.149) * (1 - step(breakage + 0.164, width * 1.37)) +
      0.077 * flute;
    if (joint) {
      const wall = windowed(y - breakage, 0.19, 0.134);
      const apron = mound((y - breakage - 0.081) / 0.26);
      const runout = 0.151 * apron * (0.65 + 0.35 * noise(seed + 640, u / 28, v / 70));
      top += wall * 0.071 * fracture(1399) + runout;
    }
    unit =
      y < breakage - 0.04
        ? 'caprock'
        : y < breakage + 0.042
          ? 'cliff-face'
          : y < 0.269
            ? 'talus-apron'
            : 'footslope';
  }
  return { bed, top, fill, unit };
}

function traceShift(s, u, v) {
  const x = u / s.a,
    seed = s.seed;
  const flex = 0.041 * Math.sin(4 * x + s.phase) + 0.021 * Math.sin(9 * x + 0.98 * s.phase);
  const shift = 0.034 * noise(seed + 597, u / 76, v / 353) + 0.011 * noise(seed + 598, u / 27, v / 144);
  return flex + shift;
}
export function structuralRelief(s, u, v) {
  const { structure: f, seed, level } = s;
  const x = u / s.a,
    joints = s.model === 'jointed-cliff';
  const y = v / s.b + traceShift(s, u, v);
  const q = dislocation(s, x, y, u, v);
  const edge = 0.043 * noise(seed + 602, u / 83, v / 61);
  const taper = windowed(x, 0.848 + edge, 0.39) * windowed(y, 0.77 + edge, 0.21);
  const grit = noise(seed + 603, u / 34, v / 27);
  const texture = 2.43 * grit + 0.62 * noise(seed + 604, u / 9, v / 11);
  const uplift = f.rise * taper;
  const dip = clamp(s.fall, 0, 0.061) * (u * dot(s.downhill, s.axis) + v * dot(s.downhill, s.side));
  const datum = level - dip;
  const abrasion = (1 - q.fill * 2) * (0.04 * noise(seed + 605, u / 110, v / 56) + 0.027 * grit);
  const h = q.top * uplift + texture * taper + ramp01((q.top - 0.04) / 0.167) * abrasion * uplift;
  const z = Math.max(12, datum + h);
  const marker = datum + f.rise * (q.bed + 0.044 * x) * taper + 0.38 * texture;
  const layer = Math.floor((z - marker) / f.spacing);
  const stone = f.beds[((layer % 4) + 4) % 4];
  const gravel = q.fill > 0.031 || q.unit === 'colluvial-toe';
  const material = gravel ? 'gravel' : stone;
  const outcrop =
    q.top > 0.28 ||
    [
      'cliff-face',
      'fault-face',
      'inclined-limb',
      'steep-scarp',
      'resistant-ridge',
      'scarp-slope',
      'inward-scarp',
      'thrust-slice'
    ].includes(q.unit);
  const cover = gravel
    ? 'gravel'
    : q.unit === 'talus-apron'
      ? 'scree'
      : outcrop
        ? 'bare_rock'
        : s.climate.moisture > 0.39
          ? 'grass'
          : 'scree';
  const result = formMaterial(z, material, taper > 0.09 ? q.unit : 'foothills', cover);
  result.marker = marker;
  result.layer = layer;
  result.fill = q.fill * uplift;
  result.exposure = clamp((outcrop ? 0.71 : 0.138) + 0.36 * grit + (joints ? 0.15 : 0) - q.fill);
  return result;
}

export function structuralBeds(s, q) {
  const { beds, spacing } = s.structure;
  // Persistent numbers let a section follow identical geological contacts
  // even where the marker emerges through the surface and disappears.
  return Array.from({ length: 17 }, (_, i) => {
    const bed = i - 9;
    return { bed, rock: beds[((bed % 4) + 4) % 4], z: q.marker + bed * spacing };
  });
}

export function structuralTraces(s) {
  const id = s.model,
    skew = s.structure.skew;
  const faults = {
    horst: [-0.237, 0.266],
    graben: [-0.326, 0.295],
    'rift-valley': [-0.381, -0.209, 0.148, 0.374],
    'tilted-fault-block': [-0.441, 0.214],
    'fault-scarp': [0.021],
    'fault-block-mountains': [-1, 0, 1].map(i => i * (0.362 + 0.03 * skew) + 0.104)
  };
  const folds = {
    anticline: [0],
    syncline: [0],
    'breached-anticline': [0],
    monocline: [0],
    'fold-mountain': [0.016],
    'ridge-and-valley': [-1, 0, 1].map(i => i * (0.271 + 0.038 * skew))
  };
  const zones = faults[id] || folds[id] || [];
  const kind = faults[id] ? 'fault' : 'fold-axis';
  return zones.map(offset => {
    const p = Array.from({ length: 81 }, (_, i) => {
      const x = 0.55 * (i / 40 - 1),
        u = x * s.a;
      const target =
        offset -
        (id === 'ridge-and-valley'
          ? 0.04 * Math.sin(s.phase + 5 * x)
          : ['anticline', 'syncline', 'breached-anticline'].includes(id)
            ? 0.064 * x
            : 0);
      let v = target * s.b;
      for (let k = 0; k < 6; k++) v = s.b * (target - traceShift(s, u, v));
      return formPoint(s, u, v);
    });
    return { p, kind };
  });
}
