// Fixed city squares. Count the first eight walkable river decks in
// generator order without selecting for dry approaches or correct spans.
import { World, GENERATOR_ID, pathfind, roadGraph } from '../src/index.js';
import { along, centerBox, contains, dist, intersection, length } from '../src/math.js';
import { rivers } from '../src/drainage.js';
import { travelDirection } from '../src/travel-modes.js';

function crosses(path, river) {
  const points = [];
  for (let i = 1; i < path.length; i++) {
    for (let j = 1; j < river.length; j++) {
      const hit = intersection(path[i - 1], path[i], river[j - 1], river[j]);
      if (hit && !points.some(p => dist(p, hit.p) < 0.01)) points.push(hit.p);
    }
  }
  return points.length;
}

function survey(seed) {
  const w = new World(seed), box = centerBox([0,0], 3600);
  const ways = w.query(box, 17, {roadsOnly: true, walkAccess: true})
    .filter(f => f.kind === 'line' && f.tags.highway && travelDirection(f.tags, 'walk') !== undefined);
  const water = rivers(w, box, 14);
  const graph = roadGraph(ways, {mode: 'walk'});
  const sample = [];
  for (const f of ways) {
    if (!f.tags.bridge || f.tags.footway === 'sidewalk') continue;
    const span = length(f.p), mid = along(f.p, span / 2);
    const bank = water.find(r => r.surface === 'river' && contains(mid, r.p));
    if (!bank) continue;
    const axis = water.find(r => r.id + '/banks' === bank.id);
    const ends = [f.p[0], f.p.at(-1)];
    const problems = [];
    if (!(Number(f.tags.layer) > 0)) problems.push('grade');
    if (!axis || crosses(f.p, axis.p) % 2 !== 1) problems.push('same bank');
    if (Math.abs(w.groundAt(...ends[0]) - w.groundAt(...ends[1])) / span > 0.15) problems.push('steep');
    const approaches = [];
    for (const p of ends) {
      // A bridge can end exactly at a junction. Check every public
      // approach, including streets with a different source identifier.
      const arms = ways.filter(g => !g.tags.bridge &&
        (dist(p, g.p[0]) < 0.01 || dist(p, g.p.at(-1)) < 0.01));
      if (!arms.length) problems.push('no approach');
      approaches.push(arms.map(a => {
        const line = dist(p, a.p[0]) < 0.01 ? a.p : [...a.p].reverse();
        const reach = Math.min(8, length(line));
        for (let n=0; n<=16; n++) {
          const q = along(line, reach*n/16);
          if (contains(q, bank.p) || w.watercourseAt(...q)?.bankDistance < 0) {
            problems.push('unmarked water'); break;
          }
        }
        return along(line, reach);
      }));
    }
    for (const a of approaches[0]) for (const b of approaches[1]) {
      if (!pathfind(graph, a, b, {maxSnap:0.05})?.ways.includes(f.id)) problems.push('disconnected');
    }
    sample.push({seed, id:f.id, river:bank.id, mid, span, problems});
    if (sample.length === 8) break;
  }
  return sample;
}

const samples = ['Halcyon','Survey-5e84131d','tidal-5'].flatMap(survey);
const failures = samples.filter(s => s.problems.length);
console.log(JSON.stringify({generator:GENERATOR_ID, sites:samples.length, failed:failures.length, samples}, null, 2));
if (samples.length < 20 || failures.length) process.exitCode = 1;
