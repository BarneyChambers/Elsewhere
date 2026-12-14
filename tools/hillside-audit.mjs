// Measure the same ground under the original and current street networks.
// Run this script with a previous build folder to produce both readings.
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { World } from '../src/index.js';
import { transport, findSites, footprint } from '../src/network.js';
import { hillside } from '../src/climbs.js';
import { naturalTerrain } from '../src/relief.js';
import { rivers } from '../src/drainage.js';
import { length, along, centerBox, pad } from '../src/math.js';

const cases = [
  ['flat', 'barney', [36000, 0]],
  ['foothill', 'barney', [-473249, -2565140]],
  ['alpine', 'barney', [224737, 2489389]],
  ['flat', 'Halcyon', [36000, 0]],
  ['foothill', 'Halcyon', [-2709972, 2141814]],
  ['alpine', 'Halcyon', [-1574332, 1544149]],
  ['flat', 'Survey-d0d10597', [36000, 0]],
  ['foothill', 'Survey-d0d10597', [-1374754, -2510528]],
  ['alpine', 'Survey-d0d10597', [645857, -1942897]],
  ['pass', 'Survey-d0d10597', [-1360934, 3180816]],
  ['flat', 'Survey-b44b0f74', [36000, 0]],
  ['foothill', 'Survey-b44b0f74', [1735220, -766242]],
  ['alpine', 'Survey-b44b0f74', [832105, -1502587]],
  ['flat', 'Aiguille', [36000, 0]],
  ['foothill', 'Aiguille', [471221, -1582934]],
  ['alpine', 'Aiguille', [1116888, -3106375]],
  ['flat', 'Switchback', [36000, 0]],
  ['foothill', 'Switchback', [598917, -2165270]],
  ['alpine', 'Switchback', [-736024, -1367927]],
  ['flat', 'Outback', [36000, 0]],
  ['foothill', 'Outback', [2393142, 2191772]],
  ['alpine', 'Outback', [2314187, 1988759]],
  ['flat', 'Masala', [36000, 0]],
  ['foothill', 'Masala', [-2718618, -2201557]],
  ['alpine', 'Masala', [-3430686, -2460882]],
  ['flat', 'Freehold', [36000, 0]],
  ['foothill', 'Freehold', [2495566, -2633619]],
  ['alpine', 'Freehold', [-504393, 44266]],
  ['flat', 'Survey-20260', [36000, 0]],
  ['foothill', 'Survey-20260', [4116339, -1064756]],
  ['alpine', 'Survey-20260', [2822588, -2047171]]
];
const engine = process.argv[2] ? await import(pathToFileURL(resolve(process.argv[2], 'src/index.js'))) : { World };
const survey = process.argv[2]
  ? await import(pathToFileURL(resolve(process.argv[2], 'src/network.js')))
  : { transport };
const result = {};
const record = key => (result[key] ??= { windows: 0, roads: 0, metres: 0, above16: 0, above25: 0 });
function measure(row, ps, pitch, height) {
  const metres = length(ps);
  if (!metres) return;
  const count = Math.ceil(metres / pitch),
    step = metres / count;
  let previous = height(ps[0]);
  for (let i = 1; i <= count; i++) {
    const h = height(along(ps, i * step)),
      grade = Math.abs(h - previous) / step;
    if (grade > 0.16) row.above16 += step;
    if (grade > 0.25) row.above25 += step;
    previous = h;
  }
  row.metres += metres;
  row.roads++;
}
const lowlands = createHash('sha256');
for (const [kind, seed, p] of cases) {
  const w = new engine.World(seed),
    reference = new World(seed),
    b = centerBox(p, 8350);
  const links = survey.transport(w, b, 2, false).filter(f => f.tier === 2 && f.from);
  const row = record(kind);
  row.windows++;
  for (const f of links) {
    measure(row, f.p, 100, q => naturalTerrain(reference, ...q).elevation);
    if (kind === 'flat') lowlands.update(JSON.stringify([seed, f.id, f.p]));
  }
  // Stay on the same fixed list of sites when comparing an older revision.
  const sites = findSites(reference, centerBox(p, 9300), 2);
  for (const town of sites) {
    const hill = hillside(reference, town);
    if (!hill) continue;
    const site = record(town.t === 1 ? 'market towns' : 'villages');
    site.windows++;
    const box = pad(footprint(reference, town).box, 600);
    const plan = w.townPlan(town, survey.transport(w, box, 2), rivers(reference, box, 14));
    for (const f of plan.plan) {
      if (!f.tags.highway || ['footway', 'path'].includes(f.tags.highway)) continue;
      measure(site, f.p, 72, hill.height);
    }
  }
}
for (const row of Object.values(result)) for (const k in row) row[k] = Math.round(row[k]);
console.log(JSON.stringify({ flat: lowlands.digest('hex'), groups: result }, null, 2));
