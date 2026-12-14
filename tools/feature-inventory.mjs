// Count the tag keys and selected categorical values seen in each sample window.
// A window can contain a hundred cafés but still contributes one café hit.
// This measures coverage of a known sample, never worldwide prevalence.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { World, metersPerPixel } from '../src/index.js';
import { centerBox, hits } from '../src/math.js';
import { surveyPlan } from './continuity-audit.mjs';

const categorical = new Set(
  `access aeroway amenity barrier bicycle boundary bridge building building:part
  crossing entrance foot geological highway historic indoor junction landuse leisure man_made natural office
  parking place power public_transport railway route service shop sport station surface tourism tunnel water
  waterway wetland`.split(/\s+/)
);

export function inventory(windows) {
  const keys = new Map(),
    values = new Map(),
    seeds = new Set();
  let count = 0;
  for (const { seed, features, bounds } of windows) {
    seeds.add(seed);
    count++;
    const seen = new Set(),
      pairs = new Set();
    for (const f of features) {
      if (bounds && !hits(bounds, f.box)) continue;
      for (const [k, v] of Object.entries(f.tags)) {
        if (v == null || v === '') continue;
        seen.add(k);
        if (categorical.has(k)) pairs.add(k + '=' + v);
      }
    }
    for (const k of seen) keys.set(k, (keys.get(k) ?? 0) + 1);
    for (const k of pairs) values.set(k, (values.get(k) ?? 0) + 1);
  }
  const sorted = m => Object.fromEntries([...m.keys()].sort().map(k => [k, m.get(k)]));
  return { windows: count, seeds: seeds.size, keys: sorted(keys), values: sorted(values) };
}

function* sample(round) {
  const sites = JSON.parse(readFileSync(new URL('control-sites.json', import.meta.url), 'utf8'));
  let world;
  for (const p of [...sites, ...surveyPlan(round, 0, true)]) {
    if (!world || world.seed !== p.seed) world = new World(p.seed);
    const z = p.z ?? 18;
    const mpp = metersPerPixel(z);
    const bounds = p.p ? centerBox(p.p, p.r) : centerBox([p.x, p.y], 640 * mpp, 377.5 * mpp);
    yield { seed: p.seed, bounds, features: world.query(bounds, z) };
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const round = Number(process.argv[2]);
  if (!Number.isSafeInteger(round) || round < 1) throw Error('Usage: node tools/feature-inventory.mjs ROUND');
  console.log(JSON.stringify({ round, ...inventory(sample(round)) }, null, 2));
}
