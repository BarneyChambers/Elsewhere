// Independent shoreline diagnostic. This samples the signed field, never
// the lake classifier. A finite search cannot prove a route to the ocean.
import { World, extract } from '../src/index.js';
import { centerBox, contains, dist, lerp } from '../src/math.js';
import { continentalField } from '../src/geography.js';
import { sheets } from '../src/terrain.js';

const spacing = 5;
const radius = 430;
const width = 2 * radius + 1;
const offsets = [1, -1, width, -width, width - 1, width + 1, -width - 1, -width + 1];

function trace(w, origin) {
  if (continentalField(w, ...origin) >= 0) return { evidence: 'above sea level' };
  const seen = new Uint8Array(width * width);
  const cells = new Int32Array(200000);
  let left = radius,
    right = radius,
    top = radius,
    bottom = radius,
    count = 1;
  const x = i => origin[0] + (i - radius) * spacing;
  const y = j => origin[1] + (j - radius) * spacing;
  cells[0] = radius * width + radius;
  seen[cells[0]] = 1;
  for (let k = 0; k < count; k++) {
    const cell = cells[k],
      i = cell % width,
      j = Math.floor(cell / width);
    if (!i || !j || i === width - 1 || j === width - 1 || count + 8 > cells.length)
      return { evidence: 'search limit reached' };
    left = Math.min(left, i);
    right = Math.max(right, i);
    top = Math.min(top, j);
    bottom = Math.max(bottom, j);
    for (const offset of offsets) {
      const next = cell + offset;
      if (seen[next]) continue;
      seen[next] = 1;
      if (continentalField(w, x(next % width), y(Math.floor(next / width))) < 0) cells[count++] = next;
    }
  }

  // A channel thinner than the flood grid may still connect this pool to
  // another one. Look for a closed rectangle of dry ground at 1 m intervals.
  // Neighbouring pools may make that inconclusive even on an inland lake.
  for (let pad = spacing; pad <= 200; pad += spacing) {
    const a = x(left) - pad,
      b = y(top) - pad,
      c = x(right) + pad,
      d = y(bottom) + pad;
    let min = Infinity;
    for (let u = a; u <= c && min > 0; u++)
      min = Math.min(min, continentalField(w, u, b), continentalField(w, u, d));
    for (let v = b; v <= d && min > 0; v++)
      min = Math.min(min, continentalField(w, a, v), continentalField(w, c, v));
    if (min > 0.00005) return { evidence: 'dry rim', estimatedM2: count * spacing ** 2, rim: [a, b, c, d] };
  }
  return { evidence: 'no clear rim' };
}

function waterAt(fs, p) {
  return fs
    .filter(f => f.kind === 'area' && f.tags.water && contains(p, f.p) && !f.holes?.some(h => contains(p, h)))
    .map(f => f.tags.water);
}

function inspect(w, p) {
  const ground = w.terrainAt(...p);
  const data = extract(w, centerBox(p, 120));
  return {
    point: p,
    ...trace(w, p),
    terrain: ground.water || ground.biome,
    habitat: w.habitatAt(...p).biome,
    shoreline: waterAt(sheets(w, centerBox(p, 1), 14, 'sea'), p),
    extract: waterAt(data.features, p)
  };
}

function inletLength(w, path) {
  let total = 0;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1],
      b = path[i],
      length = dist(a, b),
      n = Math.ceil(length * 2);
    for (let j = 0; j <= n; j++)
      if (continentalField(w, ...lerp(a, b, j / n)) >= 0)
        throw new Error('The inlet check encountered dry ground');
    total += length;
  }
  return Math.round(total);
}

const input = process.argv.slice(2);
const [seed = 'Survey-54a97865', east, south] = input;
if (input.length && (input.length !== 3 || ![east, south].every(v => v.trim() && Number.isFinite(+v))))
  throw new TypeError('Use node tools/basin-audit.mjs [seed x y]');
const w = new World(seed);
const inlet = [
  [7370800, 6706300],
  [7371035, 6706455],
  [7371140, 6706460],
  [7409500, 6706460]
];
const points = input.length
  ? [[+east, +south]]
  : [
      [7363678.5, 6692714.63],
      [7366358.5, 6694634.63],
      [7364878.5, 6693994.63],
      [7362878.5, 6694754.63],
      [7376198.5, 6696354.63],
      [7368158.5, 6702234.63],
      [7377718.5, 6700634.63],
      inlet[0]
    ];
const checks = points.map(p => inspect(w, p));
if (!input.length) checks.at(-1).wetPathM = inletLength(w, inlet);
console.log(JSON.stringify({ seed, spacing, checks }, null, 2));
