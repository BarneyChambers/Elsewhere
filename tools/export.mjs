import { World, extract, toOSM, toGeoJSON, roadGraph } from '../src/index.js';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { syncIdentity } from './identity.mjs';
const [dir = 'sample', seed = 'Halcyon', x = '0', y = '0', width = '2400', height = width] = process.argv.slice(2);
const [X, Y, W, H] = [x, y, width, height].map(Number);
if (![X, Y, W, H].every(Number.isFinite) || Math.min(W, H) <= 0)
  throw Error('Pass output directory, seed, x, y, width and height in metres');
syncIdentity(undefined, true);
const w = new World(seed),
  box = [X - W / 2, Y - H / 2, X + W / 2, Y + H / 2];
const bundle = extract(w, box);
const osm = toOSM(bundle),
  geo = toGeoJSON(bundle),
  graph = roadGraph(bundle.features, { noded: true });
mkdirSync(dir, { recursive: true });
const meta = {
  ...bundle,
  features: undefined,
  synthetic: true,
  units: 'm',
  orientation: 'east,south',
  count: bundle.features.length,
  buildings: bundle.features.filter(f => f.tags.building).length,
  nodes: graph.nodes.length,
  edges: graph.edges.length,
  osm_sha256: createHash('sha256').update(osm).digest('hex')
};
for (const [name, data] of Object.entries({
  'region.osm': osm,
  'region.geojson': JSON.stringify(geo),
  'world.json': JSON.stringify(bundle),
  'streets.json': JSON.stringify({
    units: 'm',
    seed,
    bounds: box,
    version: bundle.version,
    generatorId: bundle.generatorId,
    ...graph
  }),
  'manifest.json': JSON.stringify(meta, null, 2)
})) {
  writeFileSync(join(dir, name), data);
}
console.log(meta);
