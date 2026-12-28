import {
  APPEARANCE_VERSION, ASSET_VERSION, channels, canonicalGroup, styleOptions, styleDefaults,
  updateAppearanceState, requireRecord
} from './channels.js';
import { modifiers } from './modifiers.js';

// These are sampling parameters, never hard eligibility rules. Uniforms and
// climate affect wardrobe choices independently of facial features.
export const appearanceProfiles = Object.freeze({
  Civilian: {},
  Athlete: { age: 29, weight: 0.43, muscle: 0.74, top: 'vest', bottom: 'shorts' },
  Lean: { weight: 0.29, muscle: 0.46 },
  Heavy: { weight: 0.77, muscle: 0.55 },
  Elder: { age: 73, muscle: 0.39 },
  Officer: { muscle: 0.59, topColor: 0x465d73, bottomColor: 0x323c4b, hat: 'cap', feet: 'boots' },
  Medic: { topColor: 0x8db4ad, bottomColor: 0x365865, top: 'shirt' },
  Builder: { muscle: 0.65, weight: 0.59, topColor: 0xbf743b, bottomColor: 0x515445, feet: 'boots' },
  Soldier: { age: 32, muscle: 0.69, topColor: 0x646343, bottomColor: 0x52553d, feet: 'boots', hat: 'cap' },
  Office: { top: 'longshirt', topColor: 0xcbd4db, bottomColor: 0x433d41 },
  Punk: { age: 26, topColor: 0x372c39, bottomColor: 0x37383b, outer: 'jacket' }
});
for (const profile of Object.values(appearanceProfiles)) Object.freeze(profile);
export const profileNames = Object.freeze(Object.keys(appearanceProfiles));

const irises = [0x301f1a, 0x483020, 0x603f24, 0x89542c, 0x7c7043, 0x415d50, 0x5e7678, 0x486583];
const hairColors = [0x181314, 0x241a18, 0x352019, 0x533120, 0x70452b, 0x8b4825, 0xab8150, 0xd0af80];
const fabric = [0xb2a085, 0x934d40, 0xe4d6ba, 0x824951, 0x557375, 0x535d80, 0x685b71, 0x646c4c, 0x353635];
const trousers = [0x504139, 0x33435b, 0x4c6172, 0x283841, 0x45463c, 0x796957, 0x686360];
const haircuts = styleOptions.hair;
const privateMorphs = new Set(modifiers.filter(m => m.adult).map(m => m.id));
const shape = ['head-round', 'head-oval', 'head-square', 'head-diamond', 'head-rectangular', 'head-triangular'];
const clamp = (x, min = 0, max = 1) => Math.max(min, Math.min(max, x));
const mix = (x, y, t) => x + (y - x) * t;
const pick = (choices, u) => choices[Math.floor(u * choices.length)];
function rare(value, power) {
  let amount = value;
  for (let i = 1; i < power; i++) amount *= value;
  return amount;
}
const climates = ['mild', 'cold', 'hot', 'arid'];
const configKeys = new Set(['climate', 'diversity', 'minAge', 'maxAge', 'palette']);

// Independent numbered streams keep a change to a garment from rerolling
// a face. Only integer operations and basic arithmetic feed the sampler.
function stream(seed) {
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) throw Error('Invalid appearance seed');
  return i => {
    let x = seed + Math.imul(i + 1, 0x9e3779b9);
    x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
    x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
    return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
  };
}

function sampleBody(random, profile, options) {
  const { minAge = 18, maxAge = 90, diversity = 1 } = options;
  if (!Number.isInteger(minAge) || !Number.isInteger(maxAge) || minAge < 18 || minAge > maxAge || maxAge > 90 ||
      !Number.isFinite(diversity) || diversity < 0 || diversity > 2) throw Error('Invalid population range');
  const noise = i => (random(i) + random(i + 100) + random(i + 200) + random(i + 300) - 2) * diversity;
  const sex = random(0) > 0.5 ? 0.91 : 0.09;
  const age = Math.round(clamp((profile.age ?? 43) + noise(1) * (profile.age ? 13 : 24), minAge, maxAge));
  const muscle = clamp((profile.muscle ?? 0.5) + noise(2) * 0.22);
  const weight = clamp((profile.weight ?? 0.5) + noise(3) * 0.25 + (muscle - 0.5) * 0.16);
  const frame = noise(4), face = noise(5), width = noise(6), lips = noise(7);
  const jaw = width * 0.27 + (muscle - 0.5) * 0.35 + noise(8) * 0.26;
  const mixA = 0.03 + random(9) ** 2, mixB = 0.03 + random(10) ** 2, mixC = 0.03 + random(11) ** 2;
  const total = mixA + mixB + mixC;
  const morphs = {
    gender: clamp(sex + noise(12) * 0.11),
    age,
    muscle,
    weight,
    proportions: clamp(0.5 + noise(13) * 0.2),
    height: clamp(0.5 + frame * 0.2 + noise(14) * 0.1),
    african: mixA / total,
    asian: mixB / total,
    caucasian: mixC / total,
    [pick(shape, random(15))]: 0.08 + random(16) * 0.34
  };
  const detail = (id, value) => morphs[id] = clamp(value, -0.8, 0.8);
  const pair = (id, value, asym) => {
    detail('l-' + id, value + asym);
    detail('r-' + id, value - asym);
  };
  detail('head-scale-horiz-decr-incr', width * 0.29);
  detail('head-scale-vert-decr-incr', face * 0.27);
  detail('chin-height-decr-incr', face * 0.18 + noise(17) * 0.22);
  detail('chin-width-decr-incr', jaw);
  detail('chin-prominent-decr-incr', noise(18) * 0.36);
  detail('nose-scale-horiz-decr-incr', width * 0.12 + noise(19) * 0.36);
  detail('nose-scale-vert-decr-incr', face * 0.14 + noise(20) * 0.23);
  detail('nose-point-down-up', noise(21) * 0.31);
  detail('nose-curve-concave-convex', noise(22) * 0.33);
  detail('nose-scale-depth-decr-incr', noise(23) * 0.32);
  detail('mouth-scale-horiz-decr-incr', jaw * 0.22 + noise(24) * 0.32);
  detail('mouth-upperlip-volume-decr-incr', lips * 0.32 + noise(25) * 0.12);
  detail('mouth-lowerlip-volume-decr-incr', lips * 0.28 + noise(26) * 0.16);
  detail('mouth-angles-down-up', noise(27) * 0.21);
  detail('eyebrows-angle-down-up', noise(28) * 0.31);
  detail('eyebrows-trans-down-up', noise(29) * 0.25);
  pair('eye-scale-decr-incr', noise(30) * 0.2, noise(31) * 0.025);
  pair('eye-trans-in-out', noise(32) * 0.22, noise(33) * 0.02);
  pair('eye-corner2-down-up', noise(34) * 0.28, noise(35) * 0.035);
  pair('ear-scale-decr-incr', noise(36) * 0.28, noise(37) * 0.04);
  pair('cheek-volume-decr-incr', (weight - 0.5) * 0.63 + noise(38) * 0.2, noise(39) * 0.04);
  pair('cheek-bones-decr-incr', width * 0.18 + noise(40) * 0.26, noise(41) * 0.04);
  detail('asym-jaw-1-l-r', noise(42) * 0.12);
  detail('asym-nose-1-l-r', noise(43) * 0.1);
  detail('torso-scale-horiz-decr-incr', frame * 0.09 + (muscle - 0.5) * 0.31);
  detail('hip-scale-horiz-decr-incr', frame * 0.08 + noise(44) * 0.14);
  detail('measure-waist-circ-decr-incr', (weight - 0.5) * 0.36 + noise(45) * 0.13);
  detail('neck-scale-horiz-decr-incr', (muscle - 0.5) * 0.33 + noise(46) * 0.13);
  return canonicalGroup('morphs', morphs);
}

function sampleStyle(random, profile, { climate = 'mild', palette = fabric }, morphs) {
  if (!climates.includes(climate) || !Array.isArray(palette) || !palette.length || palette.length > 64 ||
      Object.keys(palette).length !== palette.length ||
      !palette.every(c => Number.isInteger(c) && c >= 0 && c <= 0xffffff))
    throw Error('Invalid population wardrobe');
  const cold = climate === 'cold', hot = climate === 'hot' || climate === 'arid';
  const { age, gender } = morphs;
  const hairColor = pick(hairColors, random(501)), left = pick(irises, random(502));
  const beard = gender > 0.5 && random(503) < 0.52 ? pick(styleOptions.beard, random(504)) : 'none';
  const outer = profile.outer ?? (cold ? 'coat' : hot || random(505) < 0.66 ? 'none' : 'jacket');
  const active = profile.top === 'vest';
  return canonicalGroup('style', {
    ...styleDefaults,
    hair: pick(haircuts, random(506)),
    brows: styleOptions.brows[Math.floor(random(507) * 12)],
    lashes: styleOptions.lashes[Math.floor(random(508) * 4)],
    beard,
    hairColor,
    beardColor: hairColor,
    browColor: hairColor,
    irisLeft: left,
    irisRight: random(509) < 0.012 ? pick(irises, random(510)) : left,
    tone: 0.025 + random(511) * 0.95,
    undertone: 0.14 + random(512) * 0.72,
    freckles: rare(random(513), 4),
    scars: rare(random(514), 8),
    tattoos: rare(random(515), 5),
    stubble: beard === 'stubble' ? 0.67 : 0,
    bodyHair: random(516) ** 2,
    birthmarks: rare(random(517), 7),
    moles: rare(random(518), 3),
    stretchMarks: rare(random(519), 6),
    pores: 0.2 + random(520) * 0.6,
    wrinkles: clamp((age - 29) / 60 + random(521) * 0.13),
    highlights: random(522) * 0.55,
    grey: clamp((age - 39) / 40 + (random(523) - 0.5) * 0.4),
    irisSize: 0.32 + random(524) * 0.36,
    pupilSize: 0.38 + random(525) * 0.24,
    posture: clamp(0.34 + random(526) * 0.28 + Math.max(0, age - 58) * 0.006),
    beardLength: 0.22 + random(538) * 0.56,
    hairLength: 0.28 + random(539) * 0.44,
    hairVolume: 0.3 + random(540) * 0.4,
    top: profile.top ?? (cold ? 'longshirt' : hot && random(527) < 0.55 ? 'vest' : 'shirt'),
    bottom: profile.bottom ?? (profile.feet || cold ? 'pants' : hot && random(528) < 0.56 ? 'shorts' :
      random(529) < 0.17 ? 'skirt' : 'pants'),
    outer,
    feet: profile.feet ?? (cold || (!active && random(530) < 0.3) ? 'boots' : 'shoes'),
    hat: profile.hat ?? (random(531) < 0.78 ? 'none' : random(532) < 0.7 ? 'cap' : 'fedora'),
    topColor: profile.topColor ?? pick(palette, random(533)),
    bottomColor: profile.bottomColor ?? pick(trousers, random(534)),
    outerColor: pick(palette, random(535)),
    feetColor: pick(trousers, random(536)),
    hatColor: pick(trousers, random(537))
  });
}

export function generateAppearance(seed, profile = 'Civilian', options = {}) {
  if (typeof profile !== 'string' || !Object.hasOwn(appearanceProfiles, profile)) throw Error('Unknown profile');
  requireRecord(options, configKeys);
  const random = stream(seed), parameters = appearanceProfiles[profile];
  const morphs = sampleBody(random, parameters, options);
  const style = sampleStyle(random, parameters, options, morphs);
  return {
    version: APPEARANCE_VERSION, assets: ASSET_VERSION, seed, profile,
    morphs, style, state: updateAppearanceState()
  };
}

// Resolve one address without constructing the other residents first.
// The same world seed and local number identify the person after a revisit.
export function populationAt(seed, index, { weights = { Civilian: 1 }, ...options } = {}) {
  if (!Number.isInteger(index) || index < 0 || index > 0xffffffff) throw Error('Invalid population index');
  requireRecord(weights, new Set(profileNames));
  let total = 0;
  for (const weight of Object.values(weights)) {
    if (!Number.isSafeInteger(weight) || weight < 0) throw Error('Invalid occupation weight');
    total += weight;
  }
  if (!total || total > 0xffffffff) throw Error('Invalid occupation total');
  const resident = stream(seed)(index) * 4294967296;
  let roll = stream(resident)(600) * total;
  for (const name of profileNames) {
    roll -= weights[name] ?? 0;
    if (roll < 0) return generateAppearance(resident, name, options);
  }
  throw Error('Invalid population distribution');
}

const envelope = new Set(['version', 'assets', 'seed', 'profile', 'morphs', 'style', 'state']);
export function normalizeAppearance(person) {
  requireRecord(person, envelope);
  const { version, assets, seed, profile } = person;
  if (version !== APPEARANCE_VERSION || assets !== ASSET_VERSION || !profileNames.includes(profile))
    throw Error('Unsupported appearance version, assets or profile');
  stream(seed);
  return {
    version, assets, seed, profile,
    morphs: canonicalGroup('morphs', person.morphs),
    style: { ...styleDefaults, ...canonicalGroup('style', person.style) },
    state: updateAppearanceState(person.state)
  };
}

function blendColor(a, b, t) {
  let rgb = 0;
  for (const shift of [0, 8, 16]) rgb |= Math.round(mix((a >> shift) & 255, (b >> shift) & 255, t)) << shift;
  return rgb;
}

// Never sample private channels, and never pass a history of injuries or
// infection to a relative. A regular edit retains the original gameplay state.
function blend(person, seed, options, family) {
  const base = normalizeAppearance(person);
  const { strength = family ? 0.65 : 0.5, profile = base.profile, fields, ...population } = options;
  if (!Number.isFinite(strength) || strength < 0 || strength > 1) throw Error('Invalid variation strength');
  const random = stream(seed), other = generateAppearance(seed, profile, population);
  const result = family ? other : base;
  const source = family ? base : other;
  const selection = fields && new Set(fields);
  for (const field of channels) {
    const { group, id } = field;
    if (group === 'state' || privateMorphs.has(id) || (selection && !selection.has(id))) continue;
    if (family && (id === 'age' || id === 'gender' || id === 'muscle' || id === 'weight' ||
        (group === 'style' && !['irisLeft', 'irisRight', 'tone', 'undertone', 'hairColor', 'freckles'].includes(id))))
      continue;
    const a = result[group][id] ?? field.default, b = source[group][id] ?? field.default;
    if (a === b) continue;
    result[group][id] = field.choices ? (random(700 + field.index) < strength ? b : a) :
      field.bytes === 3 ? blendColor(a, b, strength) : mix(a, b, strength);
  }
  return normalizeAppearance(result);
}
export const varyAppearance = (person, seed, options = {}) => blend(person, seed, options, false);
export const relatedAppearance = (person, seed, options = {}) => blend(person, seed, options, true);
