// Compare the underlying terrain at even 500 m intervals. Surface height
// differences are a proxy for alignment quality, not a constructed road grade.
import { World, metersPerPixel } from '../src/index.js';
import { inside, centerBox, length, along } from '../src/math.js';
import { performance } from 'node:perf_hooks';
import { createHash } from 'node:crypto';
import { land } from '../src/terrain.js';
const scenes = [
  ['alpine', 'Survey-b44b0f74', [1339889, 7457016], 8.07],
  ['lowlands', 'Halcyon', [0, -165], 9.42],
  ['headland', 'barney', null, 8.5],
  ['continental', 'Halcyon', null, 6.02]
];
const median = a => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
const attempts = Number(process.argv[2] || 1),
  result = [];
for (const [name, seed, pos, z] of scenes) {
  if (process.argv[3] && !name.match(process.argv[3])) continue;
  const w = new World(seed, { cacheScale: 0.82 });
  const p = pos ?? w.destinations()[name === 'headland' ? 2 : 4].p,
    m = metersPerPixel(z);
  const b = centerBox(p, 640 * m, 377.5 * m);
  const cold = [],
    pan = [];
  let fs;
  for (let k = 0; k < attempts; k++) {
    w.clear();
    global.gc?.();
    const t = performance.now();
    fs = w.query(b, z, { display: true });
    const t1 = performance.now();
    w.query(
      b.map((v, i) => (i % 2 ? v : v + 100 * m)),
      z,
      { display: true }
    );
    cold.push(Math.round(t1 - t));
    pan.push(Math.round(performance.now() - t1));
  }
  const roads = fs.filter(f => f.tags.highway === 'motorway' && !f.tags.bridge && !f.tags.tunnel);
  let samples = 0,
    over60 = 0,
    over125 = 0,
    maximum = 0,
    wet = 0,
    metres = 0;
  const digest = createHash('sha256');
  for (const way of roads) {
    digest.update(JSON.stringify([way.id, way.p[0], way.p.at(-1)]));
    const d = length(way.p);
    metres += d;
    for (let step = 0; step + 500 < d; step += 500) {
      const a = along(way.p, step);
      if (!inside(a, b)) continue;
      const c = along(way.p, step + 500);
      const dh = Math.abs(w.terrainAt(...a).elevation - w.terrainAt(...c).elevation);
      maximum = Math.max(maximum, dh);
      if (dh > 60) over60++;
      if (dh > 125) over125++;
      samples++;
    }
    for (let step = 0; step <= d; step += 125) if (land(w, ...along(way.p, step)) <= 0) wet++;
  }
  result.push({
    name,
    z,
    seed,
    cold: median(cold),
    pan: median(pan),
    roads: roads.length,
    motorwayKm: Math.round(metres / 1000),
    summits: fs.filter(f => f.tags.natural === 'peak').length,
    samples,
    over60,
    over125,
    maximum,
    wet,
    ends: digest.digest('hex').slice(0, 16)
  });
}
console.log(JSON.stringify(result, null, 2));
