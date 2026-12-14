// Check the local driving graph around every generated metropolitan exit.
// Run with "node tools/interchange-audit.mjs 60" for 65 reproducible seeds.
import { World, roadGraph, pathfind } from '../src/index.js';
import { transport } from '../src/network.js';
import { dist, centerBox, key, lerp, segDist2 } from '../src/math.js';

const extra = Number(process.argv[2] || 5);
if (!Number.isInteger(extra) || extra < 0) throw Error('Expected a non-negative seed count');
const seeds = ['Halcyon', 'barney', 'Mara', 'Orion', 'Oak', ...Array.from({ length: extra }, (_, i) => 'mx-' + i)];
const totals = {
  seeds: seeds.length,
  corridors: 0,
  exits: 0,
  ramps: 0,
  connected: 0,
  travelled: 0,
  unintendedTurns: 0,
  streetEnds: 0
};
const issues = [];
for (const seed of seeds) {
  const w = new World(seed);
  for (const centre of [w.home.p, w.earth.bay.p]) {
    const ways = transport(w, centerBox(centre, 23000), 0);
    for (const f of ways.filter(f => f.junctions)) {
      totals.corridors++;
      for (let j = 0; j < f.junctions.length; j += 2) {
        totals.exits++;
        const [a, b] = f.junctions.slice(j, j + 2).map(q => q.p[0]);
        const box = centerBox(lerp(a, b, 0.5), 650);
        const fs = w.query(box, 13, { roadsOnly: true }).filter(f => f.kind === 'line');
        const graph = roadGraph(fs);
        const nodes = new Map(graph.nodes.map(q => [key(q.p, 100), q]));
        const stem = f.junctions[j].id.split('/junction')[0] + '/link';
        const links = fs.filter(q => q.id.startsWith(stem));
        if (links.length !== 4) issues.push({ seed, stem, issue: 'ramp count', count: links.length });
        for (const link of links) {
          totals.ramps++;
          const p = link.p[0],
            q = link.p.at(-1);
          if (link.tags.oneway === 'yes' && [p, q].every(t => nodes.get(key(t, 100))?.next.length >= 3))
            totals.connected++;
          else issues.push({ seed, id: link.id, issue: 'terminal connection' });
          const found = pathfind(graph, p, q, { maxSnap: 0.15 });
          if (found && found.metres <= dist(p, q) * 1.37) totals.travelled++;
          else issues.push({ seed, id: link.id, issue: 'missing ramp route' });
        }
        const motorway = fs.filter(q => q.tags.highway === 'motorway'),
          ids = new Set(motorway.map(q => q.id));
        for (const n of graph.nodes) {
          if (n.next.some(e => ids.has(e[2])) && n.next.some(e => !e[2].includes('/link') && !ids.has(e[2]))) {
            totals.unintendedTurns++;
            issues.push({ seed, id: f.id, issue: 'unintended turn', p: n.p });
          }
        }
        const barrier = motorway.concat(links);
        for (const h of fs)
          if (['residential', 'service', 'living_street', 'footway'].includes(h.tags.highway)) {
            if (
              barrier.some(q =>
                [h.p[0], h.p.at(-1)].some(e => q.p.slice(1).some((p, i) => segDist2(e, q.p[i], p) < 0.01))
              )
            ) {
              totals.streetEnds++;
              issues.push({ seed, id: h.id, issue: 'street end on motorway' });
            }
          }
      }
    }
  }
}
console.log(JSON.stringify({ totals, issues }, null, 2));
if (issues.length) process.exitCode = 1;
