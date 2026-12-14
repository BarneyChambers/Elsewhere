// Isolate the parcel cutter and display packer from the street and terrain
// stages. Replay exactly the same complete block plans in every variant.
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { World, metersPerPixel } from '../src/index.js';
import { centerBox } from '../src/math.js';
import { displayQuery, DisplayCache } from '../src/display.js';

const [count = '10', ...roots] = process.argv.slice(2);
const runs = Number(count);
if (!Number.isInteger(runs) || runs < 1 || runs > 100) throw new Error('Expected a run count from 1 to 100');
const classes = [DisplayCache];
for (const root of roots)
  classes.push((await import(pathToFileURL(resolve(root, 'src', 'display.js')))).DisplayCache);
const cameras = [
  ['Halcyon', 1, 14.25],
  ['barney', 0, 14.65],
  ['Doorstep-10', 0, 15]
];
const results = [];
for (const [seed, index, z] of cameras) {
  const w = new World(seed),
    d = w.destinations()[index],
    m = metersPerPixel(z),
    b = centerBox(d.p, 875 * m, 605 * m);
  const input = [];
  w.displayBlocks.read = (...args) => {
    input.push(args);
    return { data: [], rest: [] };
  };
  displayQuery(w, b, z);
  const times = classes.map(() => []),
    hash = [];
  for (let i = -2; i < runs; i++) {
    for (let a = 0; a < classes.length; a++) {
      const j = (a + Math.abs(i)) % classes.length,
        cache = new classes[j](1);
      global.gc?.();
      const t = performance.now();
      for (const args of input) cache.read(...args);
      if (i >= 0) times[j].push(Math.round(performance.now() - t));
      if (i === -1) {
        const h = createHash('sha256');
        for (const value of cache.map.values()) {
          h.update(Buffer.from(value.data.buffer));
          h.update(JSON.stringify([value.attributes, value.rest]));
        }
        hash[j] = h.digest('hex');
      }
      cache.clear();
    }
  }
  const median = times.map(group => group.slice().sort((a, b) => a - b)[Math.floor(runs / 2)]);
  results.push({ seed, z, blocks: input.length, hash, median, times });
}
console.log(
  JSON.stringify(
    { node: process.version, runs, variants: ['current', ...roots], gc: !!global.gc, results },
    null,
    2
  )
);
