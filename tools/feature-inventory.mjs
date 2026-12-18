// Count the tag keys and selected categorical values seen in each sample window.
// A window can contain a hundred cafés but still contributes one café hit.
// This measures coverage of a known sample, never worldwide prevalence.
import { Worker, parentPort, workerData } from 'node:worker_threads';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { World, metersPerPixel } from '../src/index.js';
import { centerBox, hits } from '../src/math.js';
import { reserve } from './check.cjs';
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

function* sample(sites) {
  let world;
  for (const p of sites) {
    if (!world || world.seed !== p.seed) world = new World(p.seed);
    const z = p.z ?? 18;
    const mpp = metersPerPixel(z);
    const bounds = p.p ? centerBox(p.p, p.r) : centerBox([p.x, p.y], 640 * mpp, 377.5 * mpp);
    if (!bounds.every(Number.isFinite)) throw Error('Invalid camera bounds for ' + p.seed);
    yield { seed: p.seed, bounds, features: world.query(bounds, z) };
  }
}

// A World lives for one contiguous run of cameras with the same seed.
// Assign entire runs so nearby views retain their warm caches and order.
export function cameraRuns(sites) {
  const runs = [];
  for (const site of sites) {
    if (!runs.length || runs.at(-1)[0].seed !== site.seed) runs.push([]);
    runs.at(-1).push(site);
  }
  return runs;
}

// Count a seed once globally even when it appears in several nonadjacent runs.
export function mergeInventories(parts, expectedWindows, seeds) {
  const windows = parts.reduce((n, part) => n + part.windows, 0);
  if (windows !== expectedWindows) throw Error('Incomplete survey inventory');
  const sum = field => {
    const totals = new Map();
    for (const part of parts) {
      for (const [key, count] of Object.entries(part[field])) {
        if (!Number.isSafeInteger(count) || count < 1 || count > part.windows) throw Error('Invalid count for ' + key);
        totals.set(key, (totals.get(key) || 0) + count);
      }
    }
    return Object.fromEntries([...totals.keys()].sort().map(key => [key, totals.get(key)]));
  };
  return { windows, seeds: new Set(seeds).size, keys: sum('keys'), values: sum('values') };
}

export async function cameraInventory(sites, workers = 1) {
  if (!Number.isInteger(workers) || workers < 1 || workers > 3) throw Error('Expected 1–3 camera workers');
  if (workers === 1 || !sites.length) return inventory(sample(sites));
  const runs = cameraRuns(sites);
  const cursor = new Int32Array(new SharedArrayBuffer(4));
  const pool = [];
  try {
    const tasks = Array.from({ length: Math.min(workers, runs.length) }, () => {
      const worker = new Worker(new URL(import.meta.url), { workerData: { cameraRuns: runs, cursor } });
      pool.push(worker);
      return new Promise((resolve, reject) => {
        let result;
        worker.once('message', value => { result = value; });
        worker.once('error', reject);
        worker.once('exit', code => {
          if (code || !result) reject(Error('Camera worker exited without a complete inventory'));
          else resolve(result);
        });
      });
    });
    const parts = await Promise.all(tasks);
    return mergeInventories(parts, sites.length, sites.map(site => site.seed));
  } finally {
    await Promise.all(pool.map(worker => worker.terminate()));
  }
}

export function surveySites(round) {
  const sites = JSON.parse(readFileSync(new URL('control-sites.json', import.meta.url), 'utf8'));
  return [...sites, ...surveyPlan(round, 0, true)];
}

export async function surveyInventory(round, workers = 1) {
  const lease = await reserve(43895, 'camera survey');
  try {
    return { round, ...(await cameraInventory(surveySites(round), workers)) };
  } finally {
    lease.close();
  }
}

if (parentPort && workerData?.cameraRuns) {
  const { cursor, cameraRuns } = workerData;
  function* next() {
    for (;;) {
      const run = cameraRuns[Atomics.add(cursor, 0, 1)];
      if (!run) return;
      yield* sample(run);
    }
  }
  parentPort.postMessage(inventory(next()));
} else if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const round = Number(process.argv[2]);
  if (!Number.isSafeInteger(round) || round < 1) throw Error('Usage: node tools/feature-inventory.mjs ROUND');
  console.log(JSON.stringify(await surveyInventory(round, 2), null, 2));
}
