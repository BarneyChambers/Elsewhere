// Gravitational relief is a change to a surveyed slope. A depletion
// area and its receiving deposit are integrated together before the
// first point is returned. This is a static inventory, not a time solver.
import { mobileGrade, settleRunout } from './runout.js';
import { clamp, noise, roll } from './math.js';
import { formMaterial, modelGroup, ramp01, mound, windowed, formPoint } from './landform-math.js';
const moving = (dims, process, needs, shape, change, parts) => [
  dims,
  'colluvium',
  process,
  needs,
  shape,
  change,
  parts,
  { engine: 'mass' }
];
export const massModels = modelGroup('hillslope', 'Mass movement', ['downslope transport', 'open runout'], {
  'rotational-slide': moving(
    [475, 324, 36],
    'rotational failure|toe compression',
    'cohesive regolith|wet weathering mantle',
    'A concave slip surface frees the head. The coherent mass tilts back and pushes a short bulge out across the foot of the slope.',
    'Drainage collects in the counter-slope bench while the scarp retreats.',
    'main-scarp|slump-block|toe-bulge|counter-slope-bench'
  ),
  'translational-slide': moving(
    [594, 302, 30],
    'planar shearing|sliding',
    'weak bedding contact',
    'A sheet of debris slides down a planar weakness. Paired shear margins frame a stripped chute and a lower, mostly intact slab.',
    'Subsequent movement breaks the slab into smaller blocks.',
    'main-scarp|slip-surface|toe'
  ),
  rockslide: moving(
    [631, 352, 56],
    'joint failure|fragmentation',
    'brittle rock|fractured backslope',
    'Intersecting joints release wedges of intact rock. A narrow impact track opens onto a coarse, lobate apron of broken blocks.',
    'Secondary falls extend the margins of the deposit.',
    'rockfall|block-field|main-scarp'
  ),
  'slump-block': moving(
    [387, 294, 39],
    'back tilting|secondary faulting',
    'deep regolith|weak horizon',
    'Several coherent benches travel downslope and rotate against the general fall. Minor scarps separate the benches.',
    'Small slips round the bench edges and feed the compressed toe.',
    'minor-scarp|rotational-slide|counter-slope-bench'
  ),
  'debris-flow': moving(
    [809, 335, 32],
    'entrainment|channel scour|levee deposition',
    'wet catchment|mobile sediment',
    'A shallow source hollow feeds a winding scour track. Coarse levees flank the channel and merge into a blunt terminal lobe.',
    'A later surge can overtop an older levee and shift the runout path.',
    'debris-tongue|runout-lobe|levee'
  ),
  earthflow: moving(
    [685, 315, 29],
    'saturation|earthflow',
    'clay-rich weathered mantle',
    'A broad depletion bowl narrows to a waist. Fine wet debris swells into a rumpled tongue with compressional ridges.',
    'The lobe can stiffen as pore water drains and later reactivate.',
    'earthflow-lobe|toe-bulge|main-scarp'
  ),
  'rockfall-deposit': moving(
    [461, 327, 39],
    'free fall|impact|sorting',
    'fractured steep bedrock',
    'Detached blocks bounce beneath the source cliff. Most stop close to the cliff, with outlying rock farther down the fall line.',
    'Repeated impacts fracture the largest blocks into scree.',
    'rockfall|boulder|talus-apron'
  ),
  'talus-cone': moving(
    [431, 389, 56],
    'rockfall|dry granular deposition',
    'bedrock chute|steep source face',
    'One narrow chute supplies a steep cone. Ridges diverge from its apex and progressively coarser debris comes to rest near the foot.',
    'Adjacent cones can merge along the cliff base.',
    'talus-slope|rockfall|scree'
  ),
  'scree-slope': moving(
    [388, 532, 44],
    'frost splitting|dry ravel',
    'cold or fractured cliff belt',
    'Multiple gullies feed a coalescent apron of angular fragments. One long talus slope replaces separate cones below the headwall.',
    'Weathering lowers the cliff while vegetation anchors the oldest debris.',
    'talus-cone|scree|block-slope'
  ),
  'colluvial-fan': moving(
    [532, 418, 29],
    'slope wash|colluvial deposition',
    'weathered footslope|convergent hollow',
    'Material creeping and washing off both sides of a small hollow spreads across a fan. Successive lobes overlap below the apex.',
    'Thin soils form first on abandoned, lower lobes.',
    'colluvium|footslope|runout-lobe'
  ),
  'creep-terrace': moving(
    [353, 344, 16],
    'soil creep|differential compaction',
    'moist soil mantle',
    'Small sheets of moving soil thicken near the front and leave a sag across the backslope. Repetition builds uneven benches.',
    'Creep rounds each step while wet seasons renew its edge.',
    'soil-creep|tread|riser'
  ),
  terracettes: moving(
    [227, 280, 10],
    'shallow creep|soil displacement',
    'fine earth|rooted slope',
    'Discontinuous narrow treads follow the local contour. Each lip is fed by a shallow strip just above it.',
    'Treads can merge or be erased by wash across the slope.',
    'tread|riser|soil-creep'
  ),
  'debris-avalanche': moving(
    [963, 561, 69],
    'rapid collapse|hummocky deposition',
    'high relief|fractured rock mass',
    'A deep collapse accelerates downhill. Disaggregated blocks spread far beyond the narrow source, leaving a train of hummocks.',
    'Fine material washes off the high blocks and collects in the spaces between them.',
    'hummock|runout-lobe|rockslide'
  ),
  'lateral-spread': moving(
    [394, 382, 14],
    'extension|lateral displacement',
    'saturated weak layer|low gradient',
    'A fractured stronger cap opens into strips over a weak, mobile substrate. The openings widen towards the free face.',
    'Subsidence lowers the separated blocks into the gaps.',
    'tension-crack|slump-block|minor-scarp'
  ),
  'complex-landslide': moving(
    [614, 440, 46],
    'compound failure|remobilisation',
    'wet regolith|broken bedrock',
    'The head remains a rotational slide while its toe breaks into a mobile debris tongue. Older displaced material feeds the younger lobe.',
    'Retrogression enlarges the arcuate head and prolongs the deposit.',
    'rotational-slide|minor-scarp|debris-tongue|toe'
  ),
  'block-glide': moving(
    [447, 277, 37],
    'planar sliding|block displacement',
    'bedded resistant rock|weak contact',
    'One coherent mass moves along a weak seam. Matching angular edges mark its vacancy and the toe of the shifted block.',
    'New fractures can split the block along inherited joints.',
    'translational-slide|slip-surface|minor-scarp'
  ),
  mudflow: moving(
    [773, 318, 23],
    'saturation|fine sediment transport',
    'moist catchment|abundant fines',
    'Fine sediment is entrained into a sinuous, confined channel. Low levees lead to a smooth, spreading runout sheet.',
    'The thin deposit dries and is incised by subsequent runoff.',
    'debris-flow|runout-lobe|mud'
  ),
  topple: moving(
    [342, 283, 32],
    'forward rotation|rock detachment',
    'upright joint slabs|free face',
    'Upright rock slabs rotate out of a free face. A narrow opening behind each slab separates it from the jointed crown.',
    'Impact breaks detached plates into a cluster of angular fragments.',
    'rockfall|tension-crack|block-slope'
  )
});

const fineForms = new Set(['mudflow', 'earthflow', 'creep-terrace', 'terracettes', 'lateral-spread']);
const cliffForms = new Set(['rockfall-deposit', 'talus-cone', 'scree-slope', 'topple']);
const quietForms = new Set(['creep-terrace', 'terracettes', 'lateral-spread']);
export function massChoice(c, seed, offer) {
  const wet = c.moisture,
    k = c.strain,
    high = c.range;
  const weak = c.rock === 'shale';
  const bedded = weak || c.rock === 'limestone' || c.rock === 'sandstone';
  const jointed = !weak && (k > 0.018 || high > 0.071 || c.height > 420);
  if (roll(seed, 718) > 0.147 + 0.28 * high + 0.15 * k || c.temperature < 0.06) return;
  if (wet > 0.31 && weak) {
    offer('earthflow', 0.9 + wet);
    offer('rotational-slide', 1.22);
    offer('mudflow', 0.55 + wet);
    offer('slump-block', 0.83);
    if (wet > 0.42) offer('lateral-spread', 0.59);
  }
  if (bedded && c.weathering > 0.041) {
    offer('translational-slide', 0.76 + high);
    if (!weak) offer('block-glide', 1.08);
  }
  if (jointed) {
    offer('rockslide', 0.67 + k);
    offer('rockfall-deposit', 1.1);
    offer('topple', 0.71);
    offer('talus-cone', 0.97);
    if (high > 0.09 || c.temperature < 0.35) offer('scree-slope', 0.65 + c.ice);
    if (high > 0.13 || k > 0.13) offer('debris-avalanche', 0.69 + k);
  }
  if (wet > 0.26 && c.weathering > 0.034) {
    offer('complex-landslide', 0.78);
    offer('debris-flow', 0.92 + wet);
    offer('colluvial-fan', 0.65 + wet);
    if (c.temperature > 0.26 && c.temperature < 0.9) {
      offer('creep-terrace', 0.67);
      offer('terracettes', 0.86);
    }
  }
}
const bowl = (x, y) => mound(Math.hypot(x, y));
const scarp = (x, a, b) => ramp01((x - a) / b);
const belt = (x, a, b, edge) => scarp(x, a - edge, edge * 2) * scarp(-x, -b - edge, edge * 2);
// Several joint sets bound a failure, with a narrower crown and toe.
// The cross-section loses width as it meets the end fractures. A common
// rounded envelope keeps the slip surface continuous even at the corners.
function faultSlab(x, y, mid, w, length, skew = 0.03) {
  const u = (x - mid + skew * y) / length;
  const v = (y - 0.085 * w * u) / w;
  const radius = Math.hypot(u, v);
  const joint = Math.max(
    Math.abs(u),
    Math.abs(v),
    Math.abs(0.664 * u + 0.679 * v),
    Math.abs(0.574 * u - 0.723 * v)
  );
  return ramp01((1 - 0.58 * radius - 0.42 * joint) / 0.345);
}
const crest = (x, freq) => 0.5 + 0.5 * Math.cos(2 * Math.PI * x * freq);

function track(s, x) {
  const { bend, twist } = s.slide;
  return (bend * Math.sin(x * 6.3) + twist * Math.sin(x * 12.1)) * windowed(x, 0.72, 0.145);
}

// Independent dimensionless cut and deposition shapes. Normalising their
// integrals in massSurvey conserves the eroded material after bulking.
// Negative u is uphill. The shear margins follow the surveyed path.
function massKernels(s, x, y) {
  const q = s.slide,
    id = s.model;
  const path = track(s, x);
  const vigorous = id === 'rockslide' || id === 'debris-avalanche';
  const flow = vigorous || id === 'debris-flow' || id === 'mudflow' || id === 'earthflow';
  const weathered = noise(s.seed + 795, x * 5.4 + 1.19, y * 4.9 + 0.84);
  const joint = noise(s.seed + 796, 3.51 + x * 3.9, y * 5.82 - 2.3);
  const stems = noise(s.seed + 797, x * 4.38 - 1.8, y * 2.74 + 0.93);
  const roughness = q.age * 0.017 + 0.033;
  const waver = 0.052 * stems + 0.032 * joint + 0.013 * weathered;
  const y0 = (y - path - (flow ? 0.71 : 0.45) * waver) * (1 + 0.141 * joint + 0.13 * weathered);
  const sides = Math.abs(y0);
  const e = x + q.skew * y * 0.097 + roughness * (0.83 * joint + 0.56 * weathered);
  const crunch = noise(s.seed + 781, x * (vigorous ? 8.2 : 13.9), y * 8.1);
  const furrow = noise(s.seed + 782, x * 3.2, y * (vigorous ? 10.7 : 14.3));
  const head = e + 0.39 - 0.82 * y0 * y0 + 0.024 * furrow;
  let cut = 0,
    intact = 0,
    put = 0,
    unit = 'inherited-slope';
  if (id === 'rotational-slide' || id === 'slump-block' || id === 'complex-landslide') {
    const arc = Math.sqrt(clamp(1 - (y0 / 0.449) ** 2));
    const face = scarp(head, -0.024, 0.098) * arc * arc;
    const cavity = Math.sqrt(clamp(1 - ((e + 0.178) / 0.436) ** 2)) * face;
    const pin = windowed(y0, 0.374, 0.102);
    const rollBack = (mid, len, w) =>
      faultSlab(e, y0, mid, w, len, -0.061) * clamp(0.53 + (e - mid) * 2.73 + 0.063 * crunch);
    cut = cavity * (1 - scarp(e, -0.21, 0.318));
    const slump = rollBack(-0.044, 0.17, 0.357);
    const rim = bowl((e - 0.3) / 0.24, y0 / 0.429);
    if (id === 'slump-block') {
      const bench = rollBack(-0.21, 0.1, 0.27) + rollBack(-0.015, 0.095, 0.317) + rollBack(0.164, 0.089, 0.289);
      cut += 0.21 * pin * scarp(head, 0, 0.08) * belt(e, -0.21, 0.14, 0.036) * (1 - crest(e + 0.015, 5.3));
      put = bench + 0.35 * rim;
      unit = bench > 0.14 ? 'counter-slope-bench' : e > -0.27 && e < 0.179 ? 'minor-scarp' : 'slump-toe';
    } else if (id === 'complex-landslide') {
      const split = rollBack(-0.026, 0.162, 0.297);
      intact = split;
      const tongue = bowl((x - 0.279) / 0.372, (y0 + 0.073 * crunch) / (0.14 + scarp(x, 0, 0.39) * 0.21));
      put =
        split +
        0.52 * tongue * (1 + 0.25 * crunch + 0.19 * furrow) +
        0.28 * bowl((e - 0.422) / 0.181, (y0 + 0.137) / 0.134);
      unit = e < 0.07 ? 'slump-block' : e > 0.35 ? 'toe-bulge' : 'debris-tongue';
    } else {
      put = slump + 0.76 * rim * (0.93 + 0.17 * crunch) + 0.09 * pin * belt(e, -0.12, 0.28, 0.061);
      unit = e < -0.12 ? 'back-tilted-bench' : e < 0.17 ? 'rotated-block' : 'toe-bulge';
    }
    if (cut > put && e < -0.19) unit = head < 0.114 ? 'main-scarp' : 'depletion-bowl';
  } else if (id === 'block-glide' || id === 'translational-slide' || id === 'rockslide') {
    const single = id === 'block-glide';
    const rock = id === 'rockslide';
    const width = single ? 0.258 : 0.323;
    const slip = e + 0.088 * y0 + 0.019 * furrow - (rock ? 0.78 : 0.29) * y0 * y0;
    const shearWidth = width * (1 + 0.17 * Math.sin(8.7 * e + q.skew) + 0.086 * crunch);
    const source = single
      ? faultSlab(e, y0, -0.212, shearWidth, 0.214)
      : faultSlab(slip, y0, -0.211, shearWidth, 0.235);
    const shear = belt(e, -0.32, 0.247, 0.07) * mound((sides - shearWidth + 0.039) / 0.074);
    cut = source * (0.83 - 0.31 * e) + shear * 0.19;
    if (single) {
      put = faultSlab(e, y0, 0.219, shearWidth, 0.214) * (0.9 + 0.16 * e + 0.082 * crunch);
    } else if (rock) {
      // A confined first pulse overtaken by two spreading lateral lobes.
      // Keep disruption in the source and let the free surface settle.
      const pulse = bowl((e - 0.133) / 0.326, (y0 + 0.042) / 0.272);
      const fan = 0.19 + 0.12 * scarp(e, 0.08, 0.35);
      const right = bowl((e - 0.306) / 0.255, (y0 - 0.156 + 0.04 * joint) / fan);
      const left = bowl((e - 0.368) / 0.218, (y0 + 0.173 + 0.04 * weathered) / fan);
      put = (pulse + 0.68 * right + 0.57 * left) * (1 + 0.19 * crunch + 0.11 * furrow);
      cut *= 0.93 + 0.36 * furrow;
    } else put = faultSlab(slip, y0, 0.209, width + 0.058, 0.223) * (0.92 - 0.17 * e + 0.29 * crunch);
    unit =
      shear > 0.44
        ? 'lateral-shear'
        : e < -0.32
          ? 'main-scarp'
          : cut > put
            ? 'slip-surface'
            : rock
              ? 'broken-wedge'
              : single
                ? 'displaced-block'
                : 'translated-sheet';
  } else if (id === 'mudflow' || id === 'debris-flow' || id === 'earthflow' || id === 'debris-avalanche') {
    const wet = id === 'mudflow',
      soil = id === 'earthflow',
      dry = id === 'debris-avalanche';
    const width = wet ? 0.092 : soil ? 0.178 : dry ? 0.258 : 0.119;
    const bowlHead = bowl((e + 0.341) / 0.219, y0 / (dry ? 0.363 : 0.276));
    const reach = belt(e, -0.32, 0.286, 0.092);
    const widthChange = 1 + 0.173 * stems + 0.087 * furrow + 0.11 * Math.cos(e * 14.3 + q.skew);
    const axis = sides / (width * widthChange);
    const scour = mound(axis) * reach;
    const levee = mound((axis - 1.04) / 0.365) * reach;
    const neck = bowl((e - 0.109) / 0.36, y0 / width);
    const spreading = scarp(e, 0.027, 0.319);
    const radius = width * 0.86 + (wet ? 0.36 : soil ? 0.18 : dry ? 0.247 : 0.183) * spreading;
    const snout = e - (wet ? 0.367 : soil ? 0.308 : dry ? 0.324 : 0.383) - 0.021 * crunch - 0.019 * furrow;
    const lobe = bowl(snout / (wet ? 0.232 : soil ? 0.265 : dry ? 0.346 : 0.199), y0 / radius);
    const toe = scarp(snout, -0.01, 0.152);
    cut = bowlHead * (dry ? 1.28 : 0.87) + scour * (soil ? 0.159 : dry ? 0.58 : 0.41);
    const ridge = crest(e + 0.49 * y0 * y0 + 0.008 * crunch, soil ? 12 : 6);
    put =
      lobe *
        (wet
          ? 0.52 + 0.067 * furrow
          : dry
            ? 1.11 + 0.379 * crunch + 0.28 * furrow
            : soil
              ? 0.82 + 0.26 * ridge
              : 0.69 + 0.7 * toe + 0.1 * crunch) +
      levee * (soil ? 0.04 : wet ? 0.059 : dry ? 0.092 : 0.234) +
      neck * (soil ? 0.71 : dry ? 0.2 : 0.024);
    if (dry) put += 0.28 * bowl((x - 0.34) / 0.187, (y0 + 0.29) / 0.167);
    unit =
      bowlHead > 0.1 && e < -0.17
        ? 'source-hollow'
        : levee > 0.21 && e < 0.223 && !soil && !dry
          ? 'lateral-levee'
          : e < 0.147
            ? soil
              ? 'earthflow-waist'
              : 'scoured-chute'
            : wet
              ? 'mud-sheet'
              : dry
                ? 'hummock'
                : soil
                  ? 'earthflow-lobe'
                  : toe > 0.42
                    ? 'snout'
                    : 'runout-lobe';
  } else if (id === 'lateral-spread') {
    const zone = belt(e, -0.425, 0.43, 0.087) * windowed(y0, 0.44, 0.192);
    const f = e + 0.044 * furrow + 0.078 * y0 * y0;
    const edge = crest(f * 4.1 - f * f, 0.93);
    cut = zone * (0.15 - 0.14 * e + 0.8 * Math.pow(edge, 4));
    put = zone * (0.19 + 0.14 * e + 0.329 * (1 - edge)) + 0.42 * bowl((e - 0.452) / 0.123, y0 / 0.356);
    unit = edge > 0.69 ? 'tension-crack' : e > 0.34 ? 'free-face' : 'spread-block';
  } else if (id === 'creep-terrace' || id === 'terracettes') {
    const narrow = id === 'terracettes';
    // Advect each source strip rather than clipping the downstream
    // and upstream halves of an infinite wave by the same window.
    const cycles = narrow ? 23.7 : 8.9;
    const humps = t => {
      const phase =
        (t + q.skew * y * 0.097 + 0.065 * y * y + 0.009 * noise(s.seed + 786, t * 7, y * 4)) * cycles + q.skew;
      const load = 0.79 + (narrow ? 0.68 : 0.28) * noise(s.seed + 787, t * 8, y * 9);
      const interval = phase - Math.floor(phase);
      const trough = mound((interval - 0.261) / 0.255);
      return trough * windowed(t, 0.469, 0.146) * windowed(y, 0.475, 0.164) * clamp(load);
    };
    cut = humps(x);
    put = humps(x - 0.414 / cycles);
    unit = put > 0.38 ? 'creep-lip' : humps(x - 0.536 / cycles) > 0.12 ? 'riser' : 'tread';
  } else {
    const fan = id === 'colluvial-fan';
    const talus = id === 'talus-cone';
    const fall = id === 'rockfall-deposit';
    const topple = id === 'topple';
    if (topple) {
      const u = e + 0.085 * y;
      const face = windowed(y0, 0.367, 0.086);
      const slab = crest(y0, 4.52);
      cut = faultSlab(u, y0, -0.256, 0.34, 0.109) * (0.69 + 0.51 * slab);
      put =
        belt(u, -0.134, 0.236, 0.033) * face * scarp(u, -0.19, 0.37) * (0.37 + 0.75 * slab) +
        0.32 * bowl((e - 0.27) / 0.179, y0 / 0.414) * (0.88 + 0.39 * crunch);
      unit =
        u < -0.19 ? 'back-crack' : u < 0.036 ? 'rotation-hinge' : u < 0.208 ? 'toppled-slab' : 'broken-blocks';
    } else if (fan) {
      cut =
        bowl((x + 0.3) / 0.248, (y0 - 0.117) / 0.183) +
        bowl((x + 0.32) / 0.226, (y0 + 0.132) / 0.184) +
        0.48 * bowl((x + 0.12) / 0.24, y0 / 0.139);
      const near = bowl((x - 0.168) / 0.407, y0 / (0.075 + 0.65 * clamp(x + 0.15)));
      const old = bowl((x - 0.271) / 0.291, (y0 - 0.189) / 0.255);
      put =
        0.821 * near * (1 + 0.22 * furrow) + 0.347 * old + 0.21 * bowl((x - 0.33) / 0.16, (y0 + 0.237) / 0.166);
      unit = x < -0.18 ? 'contributing-hollow' : x < 0.093 ? 'fan-apex' : old > near ? 'relict-lobe' : 'fan-apron';
    } else {
      const broad = id === 'scree-slope';
      const t = clamp((e + 0.194) / 0.729);
      const reach = belt(e, -0.19, 0.47, 0.116);
      const toe = scarp(e, 0.199, 0.26);
      const edge = 1 - t;
      const first = bowl((e + 0.269) / 0.221, y0 / (fall ? 0.227 : 0.175));
      const cone = mound(y0 / (0.083 + t * 0.465));
      const sheet = windowed(y0, 0.396 + 0.12 * t, 0.145 + 0.104 * t);
      if (broad) {
        cut = bowl((e + 0.279) / 0.18, y0 / 0.453) * (0.83 + 0.55 * furrow + 0.41 * crest(y, 4.23));
        put = sheet * reach * edge * (1 + 0.172 * furrow + 0.117 * crunch);
      } else if (fall) {
        cut = first * (0.81 + 0.73 * crunch);
        const trail = bowl((x - 0.048) / 0.33, y0 / 0.371);
        put = trail * (1 + 0.58 * crunch + 0.48 * furrow) + 0.23 * bowl((e - 0.283) / 0.215, (y0 - 0.082) / 0.233);
      } else {
        cut = first * (0.772 + 0.29 * furrow) + 0.21 * bowl((e + 0.26) / 0.126, (y0 + 0.139) / 0.146);
        put = cone * reach * edge * (1.12 + 0.22 * furrow);
      }
      unit =
        e < -0.215
          ? 'source-face'
          : fall
            ? toe > 0.31
              ? 'outlying-blocks'
              : 'impact-apron'
            : toe > 0.53
              ? 'coarse-toe'
              : talus
                ? 'cone-slope'
                : 'scree-apron';
    }
  }
  const limit = windowed(Math.hypot(x, y), 0.69, 0.091);
  cut = Math.max(0, cut) * limit;
  put = Math.max(0, put) * limit;
  if (put + cut < 0.018) unit = 'inherited-slope';
  return { cut, put, unit, intact: Math.min(put, intact * limit) };
}

// Worker messages carry the small survey only. Rebuild the same local
// field on first contact after structured clone or independent reload.
const deposits = new WeakMap();
// Adjacent sector packets contain independent copies of the same metadata.
// Share only the immutable evaluator. Never share editable survey objects.
const recent = new Map();
function fieldKey(s, grade) {
  const { depth, bulk, relief, age, bend, twist, skew, baseLimit } = s.slide;
  return [s.model, s.seed, s.a, s.b, s.level, s.curvature, s.fall,
    depth, bulk, relief, age, bend, twist, skew, baseLimit, grade].join('/');
}
function sedimentLayer(s) {
  const local = deposits.get(s);
  if (local) return local;
  const { grade } = s.slide.settlement;
  const key = fieldKey(s, grade);
  const fn = recent.get(key);
  if (!fn) return settle(s, grade).thickness;
  deposits.set(s, fn);
  return fn;
}
function settle(s, grade) {
  const g = s.slide;
  const field = settleRunout(s, grade, (x, y) => {
    const { cut, put, intact } = massKernels(s, x, y);
    return {
      previous: inheritedSlope(s, x * s.a, y * s.b).previous,
      eroded: cut * g.depth,
      loose: (put - intact) * g.depth,
      intact: intact * g.depth
    };
  });
  if (field) {
    deposits.set(s, field.thickness);
    recent.set(fieldKey(s, grade), field.thickness);
    if (recent.size > 4) recent.delete(recent.keys().next().value);
  }
  return field;
}

// Coupled source and sink. The normalisation is amortised over every
// subsequent query and never depends on the requesting viewport.
export function massSurvey(s) {
  const { model: id, seed, fall, climate } = s;
  const quiet = quietForms.has(id),
    face = cliffForms.has(id),
    fine = fineForms.has(id);
  const strong = id === 'rockslide' || id === 'debris-avalanche';
  if (
    fall < (quiet && id !== 'lateral-spread' ? 0.035 : quiet ? 0.009 : face || strong ? 0.024 : 0.014) ||
    (id === 'lateral-spread' && fall > 0.064)
  )
    return null;
  const offset = roll(seed, 720) - 0.5;
  const depth = Math.min(
    s.level * 0.221,
    s.h *
      (id === 'terracettes'
        ? 0.046
        : id === 'creep-terrace'
          ? 0.132
          : id === 'lateral-spread'
            ? 0.314
            : face
              ? 0.677
              : 0.524)
  );
  const cutaway = face ? 1.57 : quiet ? 0.18 : 0.73;
  const relief = Math.min(0.35 * s.level, s.h * cutaway * (0.88 + 0.31 * climate.weathering));
  const angular = face || strong || id === 'block-glide';
  const bulk = quiet ? 1 : 1 + (fine ? 0.062 : angular ? 0.27 : 0.15) * (0.79 + 0.39 * roll(seed, 721));
  const info = (s.slide = {
    depth,
    relief,
    bulk,
    angular,
    fine,
    baseLimit: depth * 1.73 + 5,
    skew: offset * 2,
    bend: (roll(seed, 722) - 0.5) * (quiet ? 0.024 : angular ? 0.083 : 0.165),
    twist: (roll(seed, 723) - 0.5) * (angular ? 0.026 : 0.061),
    age: 0.09 + 0.86 * roll(seed, 724),
    runout: 0
  });
  const nx = quiet ? 256 : 49,
    ny = quiet ? 24 : 34;
  const dx = 1.4 / nx,
    dy = 1.4 / ny;
  let taken = 0,
    left = 0,
    hx = 0,
    hy = 0,
    tx = 0,
    ty = 0;
  let eroding = 0,
    filling = 0,
    cut2 = 0,
    fill2 = 0,
    shared = 0;
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < ny; j++) {
      const x = (i + 0.5) * dx - 0.7,
        y = (j + 0.5) * dy - 0.7;
      const { cut, put } = massKernels(s, x, y);
      if (cut + put === 0) continue;
      const { previous } = inheritedSlope(s, x * s.a, y * s.b);
      eroding += cut * previous;
      filling += put * previous;
      cut2 += cut * cut;
      fill2 += put * put;
      shared += cut * put;
      taken += cut;
      left += put;
      hx += x * cut;
      hy += y * cut;
      tx += x * put;
      ty += y * put;
    }
  if (!left || !taken) return null;
  info.head = [(hx / taken) * s.a, (hy / taken) * s.b];
  info.toe = [(tx / left) * s.a, (ty / left) * s.b];
  info.runout = info.toe[0] - info.head[0];
  info.ratio = (bulk * taken) / left;
  // Compare centres of mass, including deposition on a partly
  // evacuated surface. Linear in thickness, so one solve suffices.
  const potential = eroding / taken - filling / left;
  const cost = (0.5 * cut2) / taken + (0.5 * info.ratio * fill2 - shared) / left;
  if (potential <= 0 || info.runout <= 0) return null;
  if (cost > 0) info.depth = Math.min(depth, (0.72 * potential) / cost);
  if (!quiet) {
    const gross = inheritedSlope(s, ...info.head).previous - inheritedSlope(s, ...info.toe).previous;
    if (gross <= 0) return null;
    const endpoint = massKernels(s, info.toe[0] / s.a, info.toe[1] / s.b);
    const heap = endpoint.put * info.ratio - endpoint.cut;
    if (heap > 0) info.depth = Math.min(info.depth, (0.89 * gross) / heap);
  }
  info.descent = potential - cost * info.depth;
  info.volume = taken * s.a * s.b * dx * dy * info.depth;
  if (info.depth < 0.24 || info.volume < 500) return null;
  const grade = mobileGrade(s);
  if (grade) {
    const field = settle(s, grade);
    if (!field || field.descent <= 0 || field.volume < 500 || field.toe[0] <= field.head[0]) return null;
    const { volume, head, toe, ratio, descent, settlement } = field;
    Object.assign(info, { volume, head, toe, ratio, descent, settlement, runout: toe[0] - head[0] });
  }
  return info;
}

function inheritedSlope(s, u, v) {
  const g = s.slide,
    x = u / s.a,
    y = v / s.b;
  const { model: id, seed } = s;
  const face = cliffForms.has(id);
  const quiet = quietForms.has(id);
  const r = Math.hypot(x, y);
  const grit = noise(seed + 792, u / 19, v / 21);
  const trace = 0.074 * noise(seed + 793, u / 118, v / 57) + 0.025 * grit;
  const shoulder =
    1 - scarp(x + trace, face ? -0.366 : quiet ? -0.55 : -0.422, face ? 0.207 : quiet ? 0.92 : 0.719);
  const ridge = windowed(y + trace, 0.839, 0.486) * windowed(x, 0.882, 0.276);
  const country = s.level - Math.min(s.fall, 0.142) * u + s.curvature * r * r;
  const fold = g.relief * (shoulder - 0.16) * ridge;
  const texture = (quiet ? 0.21 : 1) * (1.74 * grit + 0.373 * noise(seed + 794, u / 6, v / 5));
  const previous = Math.max(g.baseLimit, country + fold + texture);
  return { previous, trace, grit, ridge };
}
export function massRelief(s, u, v) {
  const g = s.slide,
    x = u / s.a,
    y = v / s.b;
  const quiet = quietForms.has(s.model),
    face = cliffForms.has(s.model);
  const { previous, trace, grit, ridge } = inheritedSlope(s, u, v);
  const q = massKernels(s, x, y);
  const eroded = q.cut * g.depth;
  const loose = g.settlement && sedimentLayer(s);
  const deposited = loose ? loose(x, y) + q.intact * g.depth * g.ratio : q.put * g.depth * g.ratio;
  if (loose && q.unit === 'inherited-slope' && deposited > 0.18) q.unit = 'runout-lobe';
  const change = deposited - eroded;
  const inCut = eroded > deposited;
  const fresh = clamp(eroded / Math.max(g.depth, 0.01));
  const skin = clamp(0.29 + 0.139 * grit + 0.143 * noise(s.seed + 801, u / 49, v / 58) + 0.183 * g.age);
  const breach = ramp01((fresh - skin + 0.14) / 0.315);
  const bedrock = inCut && !g.fine && breach > 0.41;
  const relief = change + previous;
  const intensity = clamp((eroded + deposited) / Math.max(0.11, g.depth * 0.71));
  const base = ramp01(Math.sqrt(intensity)) * (0.81 + 0.19 * ramp01(0.47 + grit));
  const outcrop = face ? 0.76 * windowed(x + trace + 0.253, 0.163, 0.092) * ridge : 0;
  const active = clamp(base + outcrop);
  const old = g.age * s.climate.moisture;
  const toe = clamp((x + 0.11) / 0.62);
  const sorted = clamp((g.angular ? 0.53 : g.fine ? 0.04 : 0.24) + 0.39 * toe + 0.09 * grit);
  const source = bedrock || (outcrop > 0.4 && !deposited);
  const material = source ? s.rock : active < 0.034 ? s.rock : g.fine ? 'silt' : g.angular ? 'scree' : 'colluvium';
  const cover = source ? 'bare_rock' : quiet ? 'grass' : g.fine ? 'soil' : sorted > 0.63 ? 'scree' : 'gravel';
  const m = formMaterial(relief, material, q.unit, cover);
  m.coverage = active;
  m.previous = previous;
  m.eroded = eroded;
  m.deposited = deposited;
  m.mobile = loose ? Math.max(0, deposited - q.intact * g.depth * g.ratio) : 0;
  m.change = change;
  const stripping = 0.61 + 0.24 * breach + 0.097 * outcrop;
  m.exposure = clamp(
    (source ? stripping : quiet ? 0.47 : g.fine ? 0.82 : 0.778) + 0.174 * grit - old * (source ? 0.238 : 0.455)
  );
  m.coarse = sorted;
  m.moisture = clamp(s.climate.moisture + 0.22 * toe * active - 0.36 * Number(source));
  return m;
}

export function massRoute(s, count = 81) {
  return Array.from({ length: count }, (_, i) => {
    const x = 0.647 * ((2 * i) / (count - 1) - 1);
    return formPoint(s, x * s.a, track(s, x) * s.b);
  });
}

// A clast is part of the volume of the receiving deposit. Its drawn
// portion above the representative surface does not increase that volume.
// Stable candidate addresses survive filtering and query boundaries.
const debrisCache = new WeakMap();
export function runoutClasts(s, box = s.box) {
  if (!s.slide?.angular) return [];
  let blocks = debrisCache.get(s);
  if (!blocks) {
    blocks = [];
    const tumble = s.model === 'rockfall-deposit' || s.model === 'debris-avalanche';
    const count = tumble ? 552 : 316;
    for (let k = 0; k < count; k++) {
      const lane = n => roll(s.seed, 7101 + 11 * k + n);
      const x = -0.199 + 0.789 * lane(0);
      const y = track(s, x) + (0.476 + 0.43 * x) * (lane(1) * 2 - 1);
      if (x * x + y * y > 0.451) continue;
      const u = x * s.a,
        v = y * s.b;
      const m = massRelief(s, u, v);
      if (m.change < 0.164 || m.deposited < 0.121 || lane(2) > m.coarse * 0.95) continue;
      // Reject near-vertical surfaces. Size sorting is biased down
      // slope and capped by the available thickness in the deposit.
      const gx = massRelief(s, u + 1, v).level - massRelief(s, u - 1, v).level;
      const gy = massRelief(s, u, v + 1).level - massRelief(s, u, v - 1).level;
      if (gx * gx + gy * gy > 2.48) continue;
      const radius = 0.231 + Math.min(m.deposited, (tumble ? 2.42 : 1.39) * m.coarse) * lane(3) ** 1.6;
      const p = formPoint(s, u, v);
      if (blocks.some(a => (p[0] - a.p[0]) ** 2 + (p[1] - a.p[1]) ** 2 < 1.26 * (a.radius + radius) ** 2))
        continue;
      const height = radius * (0.46 + 0.62 * lane(4));
      const angle = Math.atan2(s.axis[1], s.axis[0]) + (lane(5) - 0.5) * 1.95;
      blocks.push({ id: s.id + '/clast/' + k, p, radius, height, angle, floor: m.level, rock: s.rock });
    }
    blocks.forEach(t => {
      Object.freeze(t.p);
      Object.freeze(t);
    });
    debrisCache.set(s, Object.freeze(blocks));
  }
  return blocks.filter(({ p }) => p[0] >= box[0] && p[1] >= box[1] && p[0] <= box[2] && p[1] <= box[3]);
}
