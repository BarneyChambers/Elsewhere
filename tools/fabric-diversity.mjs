// Count conservative signatures. Ten-centimetre snapping ignores coordinate
// noise. Omit seeds, parcel IDs, dates, wear and paint. A hash collision
// undercounts diversity rather than inventing a new design.
import { studyParcel } from './fabric-lab.mjs';
import { fabricDefects } from '../src/fabric.js';
import { hash } from '../src/math.js';
import { pathToFileURL } from 'node:url';

export function diversity(samples) {
  if (!Number.isSafeInteger(samples) || samples < 1) throw RangeError('Expected a positive sample count');
  const unique = new Set(), roofs = new Set(), types = new Set();
  for (let seed = 0; seed < samples; seed++) {
    const { f, design: d } = studyParcel(seed);
    const issues = fabricDefects(f.tags, f.holes);
    if (issues.length) throw Error('Seed ' + seed + ' failed ' + issues.join(', '));
    const shape = [f.tags['building:levels'], d.structure, d.roof, d.cover, d.wall, d.window, d.portal, d.balcony,
      d.outlet, d.foundation, Math.round((+f.tags['roof:height'] || 0) * 10)];
    for (const [x, z] of f.p) shape.push(Math.round(x * 10), Math.round(z * 10));
    unique.add(hash(shape.join('/')));
    roofs.add(d.roof);
    types.add(d.type);
  }
  return { samples, distinct: unique.size, roofs: roofs.size, types: types.size };
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url)
  console.log(JSON.stringify(diversity(Number(process.argv[2] ?? 3000000))));
