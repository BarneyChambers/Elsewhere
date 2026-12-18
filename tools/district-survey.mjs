// Export a fixed corpus. The reader in district-check.py uses no generator code.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { writeDistrict } from './export.mjs';
import { pathfind } from '../src/path.js';

const dir = process.argv[2];
if (!dir) throw Error('Supply a fresh output directory');
const controls = JSON.parse(readFileSync(new URL('./control-sites.json', import.meta.url)));
const sites = [
  ['city', 'Halcyon', 0, -165, 1100, 920],
  ['small', 'Halcyon', 0, -165, 200, 160],
  ['slips', 'Survey-a27172ef', 9634, 1439, 1300, 1300],
  ['slips', 'Halcyon', -3672, -9430, 1300, 1300],
  ['waterfall', 'Jacaranda', -6819810.56, -948928.52, 600, 370],
  ...controls.slice(0, 15).map(s => [s.category, s.seed, ...s.p, 2 * s.r, 1.6 * s.r])
];
function trip(graph) {
  const { nodes, edges } = graph;
  const along = (edge, t) => nodes[edge.a].p.map((v, i) => v * (1 - t) + t * nodes[edge.b].p[i]);
  const options = edges.filter(e => !e.level && e.metres > 3);
  let best = null;
  for (let i = 0; i < Math.min(options.length, 60); i++) {
    const a = options[(i * 137) % options.length];
    const b = options[options.length - 1 - ((i * 67) % options.length)];
    const start = along(a, 0.26), end = along(b, 0.73);
    const q = pathfind(graph, start, end, { maxSnap: 0.0001 });
    if (!q || (best && best.metres >= q.metres)) continue;
    best = { start, end, metres: q.metres, seconds: q.seconds, ways: q.ways, p: q.p };
    if (q.ways.length >= 4 && q.metres > 220) break;
  }
  return best;
}

mkdirSync(join(dir, '..'), { recursive: true });
mkdirSync(dir);
const cases = [];
for (const [i, [kind, seed, x, y, width, height]] of sites.entries()) {
  const name = String(i + 1).padStart(2, '0') + '-' + kind;
  const { meta, graph, bundle } = writeDistrict(join(dir, name), seed, x, y, width, height);
  const journey = trip(graph);
  const lookup = bundle.features.find(f => f.tags.name) ?? bundle.features[0];
  const target = lookup ? { id: lookup.id, kind: lookup.kind, p: lookup.p[0], tags: lookup.tags } : null;
  cases.push({ name, seed, generatorId: meta.generatorId, bounds: meta.bounds, journey, target });
  console.log(name, meta.count, meta.nodes, meta.edges, journey?.metres.toFixed(1) ?? 'no road');
}
writeFileSync(join(dir, 'cases.json'), JSON.stringify(cases, null, 2) + '\n');
