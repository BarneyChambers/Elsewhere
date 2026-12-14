// Survey the same towns with a full and a tightly cropped camera.
// Optional argument sets the number of inland towns per regional window.
import { World, roadGraph, pathfind } from '../src/index.js';
import { findSites, footprint } from '../src/network.js';
import { centerBox, centroid, dist2, inside, overlaps, segDist2 } from '../src/math.js';

const n = Number(process.argv[2] || 5);
if (!Number.isSafeInteger(n) || n < 1 || n > 100) throw Error('Expected 1 to 100 towns per region');
const regions = [
  ['barney', 413000, -91000],
  ['Alpine', 3290000, 4500000],
  ['Voile', -432000, -950000],
  ['Halcyon', 72000, 67000],
  ['Westerlies', 456000, -95000],
  ['Tango', -50000, 14000],
  ['Clover', 190000, 34000],
  ['Test-85', 50000, 101000]
];
const survey = [['Survey-bff20ace', [7425586.48, -2741945.56], 'p1/473/-175']];
for (const [seed, x, y] of regions) {
  const w = new World(seed),
    origin = [x, y];
  const towns = findSites(w, centerBox(origin, 94000), 1)
    .filter(t => t.t === 1 && !t.coast)
    .sort((a, b) => dist2(a.p, origin) - dist2(b.p, origin));
  for (const t of towns.slice(0, n)) survey.push([seed, t.p, t.id]);
}

function sample([seed, p, id]) {
  const w = new World(seed),
    box = centerBox(p, 2600);
  const t = findSites(w, box, 1).find(s => s.id === id);
  const shape = footprint(w, t).p;
  const features = w.query(box, 16);
  const plan = w.towns.map.get(id);
  const prefix = id + '/outskirt/';
  const strips = plan.blocks.filter(b => b.id.startsWith(prefix));
  const buildings = features.filter(f => f.tags.building && f.id.startsWith(prefix));
  const lanes = plan.plan.filter(f => f.id.startsWith(prefix));
  const edgeDist = q => Math.min(...shape.map((a, i) => segDist2(q, a, shape[(i + 1) % shape.length])));
  const ends = plan.plan
    .filter(f => f.tags.highway)
    .flatMap(f => [f.p[0], f.p.at(-1)])
    .filter(q => edgeDist(q) < 1);
  const addresses = buildings.filter(f => f.tags['addr:street']).length;
  let conflicts = 0,
    cropChanges = 0,
    unreachable = 0;
  for (let j = 0; j < strips.length; j++) {
    const a = strips[j].ps;
    if (overlaps(a, shape)) conflicts++;
    for (let k = 0; k < j; k++) if (overlaps(a, strips[k].ps)) conflicts++;
  }
  if (buildings.length) {
    const crop = centerBox(centroid(buildings[Math.floor(buildings.length * 0.57)].p), 213);
    const other = new Map(new World(seed).query(crop, 18).map(f => [f.id, f]));
    for (const f of buildings)
      if (inside(centroid(f.p), crop)) {
        const match = other.get(f.id);
        if (!match || JSON.stringify([match.p, match.tags]) !== JSON.stringify([f.p, f.tags])) cropChanges++;
      }
  }
  if (lanes.length) {
    const graph = roadGraph(features);
    for (const f of lanes) if (!pathfind(graph, f.p.at(-1), p, { maxSnap: 70 })) unreachable++;
  }
  return {
    seed,
    id,
    place: t.name,
    withStrips: Number(buildings.length > 0),
    plots: strips.length,
    buildings: buildings.length,
    addresses,
    lanes: lanes.length,
    ends: ends.length,
    conflicts,
    cropChanges,
    unreachable
  };
}
const rows = survey.map(sample),
  totals = {};
for (const row of rows)
  for (const [k, v] of Object.entries(row)) if (typeof v === 'number') totals[k] = (totals[k] || 0) + v;
console.log(JSON.stringify({ towns: rows.length, totals, rows }, null, 2));
if (totals.conflicts || totals.cropChanges) process.exitCode = 1;
