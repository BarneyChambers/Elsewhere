// Check the local driving graph around every generated metropolitan exit.
// Run with "node tools/interchange-audit.mjs 60" for 65 reproducible seeds.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { World, roadGraph, pathfind, extract, toOSM } from '../src/index.js';
import { transport } from '../src/network.js';
import { dot, sub, unit, dist, centerBox, key, lerp, segDist2 } from '../src/math.js';

// Probe both sides of each diamond ramp from points strictly inside the
// adjacent graph edges. A test starting on the tip has no approach direction.
function turns(graph, links, ids) {
  const tests = [];
  for (const link of links) {
    const exit = !!link.tags.destination;
    const p = exit ? link.p[0] : link.p.at(-1);
    const j = graph.nodes.find(n => dist(n.p, p) < 0.02);
    if (!j) continue;
    const near = graph.edges.filter(e => e.a === j.id || e.b === j.id);
    const ramp = near.find(e => e.way === link.id);
    const onward = near.filter(e => ids.has(e.way));
    if (!ramp || onward.length !== 2) continue;
    const anchor = e => lerp(j.p, graph.nodes[e.a === j.id ? e.b : e.a].p, Math.min(0.6, 42 / e.metres));
    const s = anchor(ramp);
    for (const approach of onward) {
      const t = anchor(approach),
        a = exit ? t : s,
        b = exit ? s : t;
      const bend = dot(unit(sub(p, a)), unit(sub(b, p)));
      const angle = Math.round((Math.acos(Math.max(-1, Math.min(1, bend))) * 180) / Math.PI);
      const route = pathfind(graph, a, b, { maxSnap: 0.02 });
      const direct = route && Math.abs(route.metres - dist(p, a) - dist(p, b)) < 0.08;
      const expected = bend > 0;
      tests.push({ link: link.id, exit, angle, expected, direct: !!direct });
    }
  }
  return tests;
}

const args = process.argv.slice(2);
const output = args.at(-1)?.startsWith('--osm=') ? args.pop().slice(6) : '';
if (output) mkdirSync(output, { recursive: true });
const checkTurns = args.at(-1) === '--turns';
if (checkTurns) args.pop();
if (args.length > 1)
  throw Error('Use node tools/interchange-audit.mjs [EXTRA_SEEDS] [--turns] [--osm=NEW_FOLDER]');
const extra = Number(args[0] || 5);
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
if (checkTurns) totals.turns = { attempted: 0, legal: 0, blocked: 0, wrongExits: 0, wrongMerges: 0, missed: 0 };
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
        if (output) {
          // Check the XML as a separate consumer. Include partial slip
          // roads and narrow cuts on each side of an actual junction.
          const save = (part, frame, zoom) => {
            const xml = toOSM(extract(w, frame, { zoom }));
            writeFileSync(join(output, totals.exits + '-' + part + '.osm'), xml, { flag: 'wx' });
          };
          save('full', box, 13);
          save('west', centerBox([a[0] - 28, a[1]], 40), 15);
          save('east', centerBox([a[0] + 28, a[1]], 40), 15);
        }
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
        if (checkTurns) {
          const movements = turns(graph, links, ids);
          const counts = totals.turns;
          counts.attempted += movements.length;
          if (movements.length !== links.length * 2)
            issues.push({ seed, stem, issue: 'incomplete turn sample', count: movements.length });
          for (const trial of movements) {
            if (trial.expected && trial.direct) counts.legal++;
            if (!trial.expected && !trial.direct) counts.blocked++;
            if (trial.expected === trial.direct) continue;
            const issue = trial.expected ? 'missed' : trial.exit ? 'wrongExits' : 'wrongMerges';
            counts[issue]++;
            issues.push({ seed, issue, ...trial });
          }
        }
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
