// Run against a trusted local checkout of b36a4c9.
import { World as After } from '../src/index.js';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
if (!process.argv[2]) throw new Error('Supply a local baseline checkout');
const { World: Before } = await import(pathToFileURL(resolve(process.argv[2], 'src/index.js')).href);
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

const cases = [
  ['nearest', [0, 0], 'airport', 250000, 1],
  ['terminal', [0, 0], 'passenger terminal', 250000, 1],
  ['regional', [0, 0], 'airport', 250000, 12],
  ['nearby', [0, 0], 'airport', 80000, 12],
  ['private', [35000, 130000], 'private airfield', 190000, 2],
  ['code', [0, 0], 'E-0123456', 160000, 12],
  ['inland', [155200, -115200], 'airport', 215000, 3],
  ['water', [33000, 240000], 'seaplane', 100000, 1],
  ['closed', [0, 0], 'closed airport', 200000, 12],
  ['timed', [0, 0], 'cargo airport', 200000, 2, { day: 0, minutes: 780 }]
];
let out = [];
const n = Number(process.argv[3] || 12);
if (!Number.isInteger(n) || n < 1 || n > 1000) throw new RangeError('Choose between 1 and 1,000 trials');
function measure(cls, seed, c) {
  const [type, p, q, radius, limit, openAt] = c;
  let t0 = performance.now(),
    w = new cls(seed);
  let count = 0,
    old = w.campuses.get.bind(w.campuses);
  w.campuses.get = (id, gen) =>
    old(id, () => {
      count++;
      return gen();
    });
  const list = w.nearby(p, q, { radius, limit, openAt });
  const ms = performance.now() - t0;
  return {
    ms: Math.round(ms),
    count,
    n: list.length,
    hash: createHash('sha256').update(JSON.stringify(list)).digest('hex')
  };
}
for (let i = 0; i < n; i++) {
  const seed = i === 0 ? 'Halcyon' : i === 1 ? 'barney' : 'WoodsAccess-' + i;
  for (let k = 0; k < cases.length; k++) {
    const c = cases[k];
    let B, A;
    if ((i + k) % 2) {
      A = measure(After, seed, c);
      B = measure(Before, seed, c);
    } else {
      B = measure(Before, seed, c);
      A = measure(After, seed, c);
    }
    assert.equal(B.hash, A.hash, seed + ':' + c[0]);
    out.push({ seed, c: c[0], B, A });
  }
}

function median(v) {
  v.sort((a, b) => a - b);
  return (v[Math.floor((v.length - 1) / 2)] + v[Math.floor(v.length / 2)]) / 2;
}
console.table(
  cases.map(([category]) => {
    const values = out.filter(row => row.c === category);
    function stats(k) {
      return [median(values.map(x => x[k].ms)), values.reduce((sum, x) => sum + x[k].count, 0)];
    }
    const [oldTime, oldHosts] = stats('B'),
      [newTime, newHosts] = stats('A');
    return { category, oldTime, newTime, oldHosts, newHosts };
  })
);
console.log(out.length + ' identical full result digests');
