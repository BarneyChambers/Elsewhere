import test from 'node:test';
import assert from 'node:assert/strict';
import { gridHash, mix, noise, random } from '../src/math.js';
import { continentalField, shoreMarginAt, makeGeography } from '../src/geography.js';

function reference(s, x, y) {
  const i = Math.floor(x),
    j = Math.floor(y);
  const smooth = f => f * f * (3 - 2 * f);
  const row = k => mix(gridHash(s, i, k), gridHash(s, i + 1, k), smooth(x - i));
  return mix(row(j), row(j + 1), smooth(y - j)) / 2147483648 - 1;
}

test('noise agrees at lattice edges, losing and regaining cells across seeds and high coordinates', () => {
  const samples = [-1, 0, 1, -0.875, 2 ** 30 + 0.75, 2 ** 32 - 0.25, -(2 ** 32) - 0.75, 2 ** 39, -(2 ** 40)];
  for (const x of samples)
    for (const y of samples) {
      for (const s of [17, 17, 273, 17, 0xffffffff, 0x100000011, 17]) {
        for (const t of [0, 0.07, 0.36, 1, 0.999]) {
          assert.equal(noise(s, x + t, y - t), reference(s, x + t, y - t));
        }
      }
    }
});

test('threshold sampling preserves the full field at every shore and all road tolerances', () => {
  const rng = random(981041);
  let near = 0,
    wet = 0,
    dry = 0;
  for (const s of [1, 2, 3, 0xfffffffc]) {
    const w = { s, earth: makeGeography(s) };
    for (const { p } of Object.values(w.earth)) {
      for (const distance of [35000, 200000, 3500000, 28000000]) {
        for (let k = 0; k < 380; k++) {
          const a = p.map(v => v + rng(-distance, distance));
          const full = continentalField(w, ...a),
            margin = shoreMarginAt(w, a);
          if (Math.abs(full) <= 0.085) {
            assert.equal(margin, full);
            near++;
          } else if (full > 0) {
            assert.ok(margin > 0.085);
            dry++;
          } else {
            assert.ok(margin < -0.085);
            wet++;
          }
        }
      }
    }
  }
  assert.ok(near > 500 && wet > 2000 && dry > 2000);
});
