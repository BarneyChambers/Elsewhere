import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  MAX_APPEARANCE_LENGTH, modifiers, profileNames, styleOptions, stateDefaults, generateAppearance,
  encodeAppearance, decodeAppearance, validAppearance, normalizeAppearance, updateAppearanceState,
  varyAppearance, relatedAppearance, populationAt
} from '../characters/appearance.js';

const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');

test('H1 fixtures pin channel order, seeded defaults, sparse edits and independent clients', () => {
  assert.equal(
    digest(modifiers.map(m => [m.id, m.min, m.max, m.default, !!m.adult])),
    '7cae0441bb82297175383f5b58e87670da0b4a17ea599131cc9df57fe7e05263'
  );
  const person = generateAppearance(42);
  assert.equal(digest(person), 'be012b15c22886f8482ed13b2e539f2ee555d10139b5471db36898762a03c3b3');
  assert.equal(encodeAppearance(person), 'H1AQAqAAAAK64');
  person.morphs.age = 30;
  person.style.hair = 'short02';
  person.state.infection = 5;
  const code = 'H1AQAqAAAAArAEtgIAMwbXNw';
  assert.equal(encodeAppearance(person), code);
  const first = decodeAppearance(code);
  assert.deepEqual(first, person);
  first.style.hair = 'none';
  first.morphs.age = 80;
  first.state.infection = 3;
  assert.deepEqual(decodeAppearance(code), person);
});

test('every modifier, style slot and gameplay channel can change in one bounded packet', () => {
  const person = generateAppearance(0xffffffff);
  for (const item of modifiers)
    person.morphs[item.id] = person.morphs[item.id] === item.max ? item.min : item.max;
  for (const [id, value] of Object.entries(person.style)) {
    const choices = styleOptions[id];
    person.style[id] = choices ? choices.find(x => x !== value) : value === 1 ? 0 : 1;
  }
  for (const id of Object.keys(person.state)) person.state[id] = id === 'weightDelta' ? -1 : 1;
  const code = encodeAppearance(person);
  assert.ok(code.length <= MAX_APPEARANCE_LENGTH);
  assert.deepEqual(decodeAppearance(code), normalizeAppearance(person));
  assert.equal(encodeAppearance(decodeAppearance(code)), code);
});

test('explicit defaults can clear generated details and independent eyes can survive quantization', () => {
  const person = generateAppearance(0);
  person.morphs['chin-height-decr-incr'] = 0;
  person.morphs['l-eye-trans-in-out'] = -0.8;
  person.morphs['r-eye-trans-in-out'] = 0.12345;
  person.morphs.age = 18;
  person.style.irisLeft = 0;
  person.style.irisRight = 0xffffff;
  person.style.hair = 'none';
  const code = encodeAppearance(person);
  const restored = decodeAppearance(code);
  assert.equal(restored.morphs.age, 18);
  assert.equal(restored.morphs['chin-height-decr-incr'], undefined);
  assert.equal(restored.morphs['l-eye-trans-in-out'], -0.8);
  assert.ok(Math.abs(restored.morphs['r-eye-trans-in-out'] - 0.12345) <= 1 / 6000);
  assert.equal(restored.style.irisLeft, 0);
  assert.equal(restored.style.irisRight, 0xffffff);
  assert.equal(restored.style.hair, 'none');
  assert.equal(encodeAppearance(restored), code);
});

// Encode arbitrary *invalid* bodies with a good copy checksum so range,
// duplicate, length, field ownership and version checks run independently.
function packet(bytes) {
  let a = 0, b = 0;
  for (const x of bytes) {
    a = (a + x) % 251;
    b = (b + a) % 251;
  }
  return 'H1' + Buffer.from([...bytes, a, b]).toString('base64url');
}

test('reject malformed, oversized, unsupported and noncanonical wire data', () => {
  const header = [1, 0, 42, 0, 0, 0];
  const bad = [
    undefined, true, null, 1, {}, [], 'H1', 'H1'.padEnd(MAX_APPEARANCE_LENGTH + 1, 'A'),
    'H1AQAqAAAAK65', 'H1AQAqAAAAK64=', 'H1AQAqAAAAK64\n', 'H1?QAqAAAAK64', 'H1AQAqAAAAK60',
    'H2AQAqAAAAK64', packet([2, ...header.slice(1)]), packet([1, 255, ...header.slice(2)]),
    packet([...header, 0, 0, 0]), packet([...header, 1, 184, 11]), // repeats seeded gender
    packet([...header, 2, 255, 255]), packet([...header, 2, 1]), packet([...header, 127]),
    packet([...header, 129, 0, 0, 0]), packet([...header, 255, 3, 0, 0]),
    packet([...header, 184, 2, 254]), // hair beyond the allowed list
    packet([...header, 2, 0, 0, 0, 0, 0]) // duplicate field
  ];
  for (const code of bad) {
    assert.equal(validAppearance(code), false, String(code));
    assert.throws(() => decodeAppearance(code));
  }
});

test('reject invalid IDs, impossible state, nonadult data and malformed development records', () => {
  const person = generateAppearance(0);
  const bad = [
    null, [], {}, { ...person, assets: 2 }, { ...person, version: 2 }, { ...person, profile: 'constructor' },
    { ...person, seed: NaN }, { ...person, seed: -1 }, { ...person, seed: 2 ** 32 },
    { ...person, morphs: { age: 17.9999 } }, { ...person, morphs: { age: '25' } },
    { ...person, morphs: { height: 1.01 } }, { ...person, morphs: { constructor: 0 } },
    { ...person, morphs: JSON.parse('{"__proto__":{"age":40}}') },
    { ...person, style: { hair: '../hair' } }, { ...person, style: { feetColor: 1.25 } },
    { ...person, style: { irisRight: 0x1000000 } }, { ...person, style: { visible: true } },
    { ...person, state: { infection: 6 } }, { ...person, state: { infection: 2.1 } },
    { ...person, state: { blood: Infinity } }, { ...person, state: [] }
  ];
  for (const value of bad) assert.throws(() => encodeAppearance(value));
});

test('adult residents sample correlated traits and use stable, addressable regional profiles', () => {
  const ids = new Set(), signatures = new Set();
  let medic = 0, heavy = 0, lean = 0;
  const options = { climate: 'cold', weights: { Medic: 1, Civilian: 3 }, minAge: 27, maxAge: 51 };
  const forbidden = modifiers.filter(m => m.adult);
  for (let i = 0; i < 1024; i++) {
    const resident = populationAt(123, i, options);
    ids.add(resident.seed);
    assert.ok(resident.morphs.age >= 27 && resident.morphs.age <= 51);
    assert.equal(resident.style.outer, 'coat');
    assert.ok(forbidden.every(m => !Object.hasOwn(resident.morphs, m.id)));
    assert.ok(resident.profile === 'Medic' || resident.profile === 'Civilian');
    if (resident.profile === 'Medic') medic++;
    const { height, weight, muscle, age } = resident.morphs;
    signatures.add([height, weight, muscle, age].join('/'));
    if (i % 64 === 0) assert.deepEqual(decodeAppearance(encodeAppearance(resident)), resident);
    heavy += generateAppearance(i, 'Heavy').morphs.weight;
    lean += generateAppearance(i, 'Lean').morphs.weight;
  }
  assert.equal(ids.size, 1024);
  assert.equal(signatures.size, 1024);
  assert.ok(medic > 190 && medic < 320);
  assert.ok(heavy - lean > 380);
  assert.deepEqual(populationAt(123, 35, options), populationAt(123, 35, {
    ...options, weights: { Civilian: 3, Medic: 1 }
  }));
  for (const name of profileNames) {
    const a = generateAppearance(124, name);
    assert.equal(encodeAppearance(a).length, 13);
    assert.deepEqual(decodeAppearance(encodeAppearance(a)), a);
  }
  assert.throws(() => populationAt(1, 2, { weights: { Officer: -1 } }));
  assert.throws(() => populationAt(1, 2, { weights: { Unknown: 1 } }));
  assert.throws(() => generateAppearance(1, 'Civilian', { minAge: 17 }));
});

test('kinship, local variations and progressive infection preserve different parts of an identity', () => {
  const healthy = generateAppearance(104, 'Builder');
  healthy.morphs.firmness = 0.6;
  const scarred = { ...healthy, state: updateAppearanceState(healthy.state, { scarring: 0.2, dirt: 0.3 }) };
  const infected = {
    ...scarred, state: updateAppearanceState(scarred.state, { infection: 4, blood: 0.9, weightDelta: -0.13 })
  };
  assert.deepEqual(healthy.state, stateDefaults);
  assert.equal(scarred.state.infection, -1);
  assert.equal(infected.state.scarring, 0.2);
  assert.deepEqual(decodeAppearance(encodeAppearance(infected)), infected);
  assert.deepEqual(infected.morphs, healthy.morphs);
  assert.deepEqual(infected.style, healthy.style);
  const relative = relatedAppearance(infected, 401, { strength: 1 });
  assert.notEqual(relative.seed, healthy.seed);
  assert.equal(relative.morphs['chin-width-decr-incr'], healthy.morphs['chin-width-decr-incr']);
  assert.equal(relative.morphs.firmness, undefined);
  assert.equal(relative.style.irisLeft, healthy.style.irisLeft);
  assert.deepEqual(relative.state, stateDefaults);
  assert.deepEqual(varyAppearance(infected, 0, { strength: 0 }), infected);
  const edited = varyAppearance(infected, 401, { strength: 1, fields: ['muscle'] });
  assert.deepEqual(edited, {
    ...infected, morphs: { ...infected.morphs, muscle: generateAppearance(401, 'Builder').morphs.muscle }
  });
});
