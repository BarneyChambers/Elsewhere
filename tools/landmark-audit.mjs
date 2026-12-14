// Verify the real street-scale scene in multiple worlds including the coastal
// cities, occasional inland sites and regressions from the first site planner.
import { World, landmarkKinds } from '../src/index.js';
import { contains, pad, segDist2, overlaps, intersection } from '../src/math.js';

const seeds = [
  'Halcyon',
  'barney',
  'Alpha',
  'Rome',
  'atlantic',
  'six',
  'hinterland',
  'delta',
  'Palm Tree',
  'Kleiner',
  'Riverland',
  'Archipelago'
];
const count = Number(process.argv[2] || 24),
  issues = [],
  totals = {};
let checked = 0;
for (let i = 0; i < count; i++) {
  const seed = seeds[i] || 'estate.' + i,
    w = new World(seed),
    sites = w.landmarks();
  const fail = (s, reason) => issues.push({ seed, id: s?.id, reason });
  for (const type of landmarkKinds) if (!sites.some(s => s.type === type)) fail(null, 'missing ' + type);
  for (const s of sites) {
    const fs = w.query(pad(s.box, 60), 18),
      main = fs.find(f => f.id === s.id),
      grounds = fs.find(f => f.id === s.id + '/grounds');
    if (!main || !grounds) {
      fail(s, 'not in map');
      continue;
    }
    if (main.kind === 'area' && (!contains(main.focus, main.p) || main.holes?.some(h => contains(main.focus, h))))
      fail(s, 'anchor in a courtyard');
    const roads = fs.filter(f => f.kind === 'line' && f.tags.highway && !f.site);
    if (!roads.some(f => f.p.some((p, j) => j && segDist2(s.front, p, f.p[j - 1]) < 0.002 ** 2)))
      fail(s, 'disconnected from ' + s.road);
    for (const f of fs) {
      if (f.kind === 'area') {
        if (f.site === s.id || f === main) {
          if (f !== grounds && f.p.some(p => !contains(p, grounds.p))) fail(s, 'outside plot ' + f.id);
        } else if ((f.tags.natural === 'water' || f.tags.building) && overlaps(grounds.p, f.p))
          fail(s, 'overlap with ' + f.id);
      }
    }
    if (main.kind === 'area')
      for (const f of roads) {
        if (
          f.p.some(
            (p, j) => j && main.p.some((a, i) => intersection(a, main.p[(i + 1) % main.p.length], p, f.p[j - 1]))
          )
        )
          fail(s, 'road through structure ' + f.id);
      }
    checked++;
    totals[s.type] = (totals[s.type] || 0) + 1;
  }
}
console.log(JSON.stringify({ seeds: count, checked, totals, issues }, null, 2));
if (issues.length) process.exitCode = 1;
