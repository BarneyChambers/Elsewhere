import { World, extract, toOSM, toGeoJSON, toStreets } from '../src/index.js';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { syncIdentity } from './identity.mjs';
import { pathToFileURL } from 'node:url';

export function writeDistrict(dir, seed, x, y, width, height = width) {
  const [X, Y, W, H] = [x, y, width, height].map(Number);
  if (![X, Y, W, H].every(Number.isFinite) || Math.min(W, H) <= 0)
    throw Error('Pass output directory, seed, x, y, width and height in metres');
  syncIdentity(undefined, true);
  const w = new World(seed),
    box = [X - W / 2, Y - H / 2, X + W / 2, Y + H / 2];
  const bundle = extract(w, box),
    graph = toStreets(bundle);
  const files = {
    'region.osm': toOSM(bundle),
    'region.geojson': JSON.stringify(toGeoJSON(bundle)),
    'world.json': JSON.stringify(bundle),
    'streets.json': JSON.stringify(graph)
  };
  const hashes = {};
  mkdirSync(dir, { recursive: true });
  for (const [name, data] of Object.entries(files)) {
    hashes[name] = { bytes: Buffer.byteLength(data), sha256: createHash('sha256').update(data).digest('hex') };
    writeFileSync(join(dir, name), data);
  }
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
    osm_sha256: hashes['region.osm'].sha256,
    files: hashes
  };
  writeFileSync(join(dir, 'manifest.json'), JSON.stringify(meta, null, 2) + '\n');
  return { meta, graph, bundle };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [dir = 'sample', seed = 'Halcyon', x = '0', y = '0', width = '2400', height = width] = process.argv.slice(2);
  console.log(writeDistrict(dir, seed, x, y, width, height).meta);
}
