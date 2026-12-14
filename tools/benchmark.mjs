// Run with node --expose-gc tools/benchmark.mjs [seed] [rounds] [width] [height].
// Times include the display LOD, climate image and the one-way structured clone.
import { World, metersPerPixel, VERSION } from '../src/index.js';
import { displayQuery, displayTransfer, displayRelief } from '../src/display.js';
import { centerBox } from '../src/math.js';
import { performance } from 'node:perf_hooks';
const [seed = 'Halcyon', rounds = '1', width = '1440', height = '840'] = process.argv.slice(2);
const median = arr => arr.slice().sort((a, b) => a - b)[Math.floor(arr.length / 2)];
const w = new World(seed, { cacheScale: 0.82 }),
  views = w.destinations(),
  start = views[0].p;
const scenes = [
  ['overview', [8832886, -1924215], 4],
  ['ocean', views[5].p, 4.94],
  ['offshore', w.earth.ocean.p, 9.1],
  ['peninsula', views[4].p, 6.02],
  ['region', start, 8.3],
  ['metropolis', start, 10.88],
  ['headland', views[2].p, 12.84],
  ['bay', views[1].p, 14.25],
  ['downtown', [0, -165], 15.65],
  ['shops', start, 17.4],
  ['harbour', views[3].p, 15.12]
];
const report = [],
  mb = bytes => Math.round(bytes / 1048576);
// V8 releases backing stores on a separate sweep. Leave an event-loop
// turn between collections and measure outside the timing interval.
async function memory() {
  if (global.gc)
    for (let i = 0; i < 3; i++) {
      global.gc();
      await new Promise(resolve => setImmediate(resolve));
    }
  return process.memoryUsage();
}
for (const [name, p, z] of scenes) {
  const records = [],
    m = metersPerPixel(z),
    b = centerBox(p, (width / 2 + 155) * m, (height / 2 + 155) * m);
  for (let i = 0; i < Number(rounds); i++) {
    w.clear();
    const m0 = await memory(),
      t = performance.now();
    let packet = displayQuery(w, b, z),
      t1 = performance.now();
    packet.relief = displayRelief(w, b, z);
    const t2 = performance.now();
    const n = packet.fs.length + (packet.houses?.count || 0);
    structuredClone(packet, { transfer: displayTransfer(packet) });
    const t3 = performance.now();
    packet = null;
    const m1 = await memory(),
      t4 = performance.now();
    const moved = b.map((v, i) => v + (i % 2 ? 0 : m * 100));
    packet = displayQuery(w, moved, z);
    packet.relief = displayRelief(w, moved, z);
    const t5 = performance.now();
    structuredClone(packet, { transfer: displayTransfer(packet) });
    const t6 = performance.now();
    const heap = m1.heapUsed - m0.heapUsed,
      buffers = m1.arrayBuffers - m0.arrayBuffers;
    packet = null;
    records.push({
      features: n,
      generate: t1 - t,
      relief: t2 - t1,
      clone: t3 - t2,
      cold: t3 - t,
      pan: t5 - t4,
      panTransfer: t6 - t5,
      retainedMiB: mb(heap),
      retainedBuffersMiB: mb(buffers),
      retainedTotalMiB: mb(heap + buffers)
    });
  }
  report.push({
    name,
    z,
    ...Object.fromEntries(Object.keys(records[0]).map(k => [k, Math.round(median(records.map(r => r[k])))]))
  });
  console.error(name, report.at(-1).cold, 'ms');
}
console.log(
  JSON.stringify(
    {
      version: VERSION,
      node: process.version,
      seed,
      rounds: +rounds,
      width: +width,
      height: +height,
      explicitGC: !!global.gc,
      scenes: report
    },
    null,
    2
  )
);
