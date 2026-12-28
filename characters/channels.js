import { modifiers } from './modifiers.js';

export const ASSET_VERSION = 1;
export const APPEARANCE_VERSION = 1;

// Order is part of the H1 wire format. IDs, never labels or resource paths,
// cross the network. The renderer owns local coverage and visibility rules.
export const styleOptions = Object.freeze({
  hair: ['short02', 'none', 'afro01', 'bob01', 'bob02', 'braid01', 'long01', 'ponytail01', 'short01', 'short03', 'short04'],
  brows: [...Array.from({ length: 12 }, (_, i) => 'eyebrow' + String(i + 1).padStart(3, '0')), 'none'],
  lashes: [...Array.from({ length: 4 }, (_, i) => 'eyelashes0' + (i + 1)), 'none'],
  beard: ['none', 'stubble', 'moustache', 'goatee', 'sideburns', 'full'],
  top: ['shirt', 'vest', 'longshirt', 'none'],
  bottom: ['pants', 'shorts', 'skirt', 'none'],
  outer: ['none', 'jacket', 'coat'],
  feet: ['shoes', 'boots', 'none'],
  hat: ['none', 'fedora', 'cap']
});
for (const choices of Object.values(styleOptions)) Object.freeze(choices);

const colors = {
  skinTint: 0xffffff,
  irisLeft: 0x624331,
  irisRight: 0x624331,
  hairColor: 0x432e22,
  browColor: 0x392920,
  beardColor: 0x453026,
  topColor: 0xe7dcc6,
  bottomColor: 0x415365,
  outerColor: 0x525944,
  feetColor: 0x44312a,
  underwearColor: 0x363539,
  hatColor: 0x67665e
};
const amounts = {
  tone: 0.4,
  undertone: 0.5,
  freckles: 0,
  scars: 0,
  tattoos: 0,
  stubble: 0,
  bodyHair: 0,
  birthmarks: 0,
  moles: 0,
  stretchMarks: 0,
  pores: 0.5,
  wrinkles: 0,
  highlights: 0.2,
  grey: 0,
  irisSize: 0.5,
  pupilSize: 0.5,
  posture: 0.5,
  beardLength: 0.5,
  hairLength: 0.5,
  hairVolume: 0.5
};
export const styleDefaults = Object.freeze({
  ...Object.fromEntries(Object.entries(styleOptions).map(([name, items]) => [name, items[0]])),
  ...colors,
  ...amounts
});
export const stateDefaults = Object.freeze({
  dirt: 0,
  sweat: 0,
  wetness: 0,
  blood: 0,
  bruising: 0,
  scarring: 0,
  wear: 0,
  sun: 0,
  beardGrowth: 0,
  weightDelta: 0,
  infection: -1
});

// 3000 steps per unit represent both 1/3 and ordinary decimal slider steps.
// Give channel numbers a canonical order, independent of object key order.
export const channels = [];
const byGroup = { morphs: new Map(), style: new Map(), state: new Map() };
function add(group, id, value, min, max, scale, bytes, choices) {
  const field = { group, id, default: value, min, max, scale, bytes, choices, index: channels.length };
  if (byGroup[group].has(id)) throw Error('Duplicate appearance field ' + id);
  byGroup[group].set(id, field);
  channels.push(field);
}
for (const item of modifiers)
  add('morphs', item.id, item.default, item.min, item.max, item.id === 'age' ? 100 : 3000, 2);
for (const [id, choices] of Object.entries(styleOptions))
  add('style', id, choices[0], 0, choices.length - 1, 1, 1, choices);
for (const [id, value] of Object.entries(colors)) add('style', id, value, 0, 0xffffff, 1, 3);
for (const [id, value] of Object.entries(amounts)) add('style', id, value, 0, 1, 1000, 2);
for (const [id, value] of Object.entries(stateDefaults)) {
  if (id === 'infection') add('state', id, value, -1, 5, 1, 1);
  else add('state', id, value, id === 'weightDelta' ? -1 : 0, 1, 1000, 2);
}

export function requireRecord(record, allowed) {
  if (!record || typeof record !== 'object' || Array.isArray(record) ||
      ![null, Object.prototype].includes(Object.getPrototypeOf(record))) throw Error('Invalid appearance record');
  for (const key of Object.keys(record)) {
    if (!allowed.has(key)) throw Error('Unknown appearance field');
  }
}

export function packValue(field, value) {
  const x = field.choices ? field.choices.indexOf(value) : value;
  if (!Number.isFinite(x) || x < field.min || x > field.max || (field.scale === 1 && !Number.isInteger(x)))
    throw Error('Invalid appearance value for ' + field.id);
  return Math.round((x - field.min) * field.scale);
}

export function unpackValue(field, n) {
  if (n > (field.max - field.min) * field.scale) throw Error('Appearance value out of range');
  return field.choices ? field.choices[n] : (n + field.min * field.scale) / field.scale;
}

export const macroDefaults = Object.freeze(Object.fromEntries(
  modifiers.filter(m => m.category === 'macro' && !m.adult).map(m => [m.id, m.default])
));

export function canonicalGroup(group, values) {
  const target = group === 'morphs' ? { ...macroDefaults } : {};
  const fields = byGroup[group];
  requireRecord(values, fields);
  for (const id of Object.keys(values)) {
    const field = fields.get(id);
    const value = unpackValue(field, packValue(field, values[id]));
    if (group !== 'morphs' || value !== field.default) target[id] = value;
  }
  return target;
}

export function updateAppearanceState(state = {}, patch = {}) {
  return { ...stateDefaults, ...canonicalGroup('state', state), ...canonicalGroup('state', patch) };
}
