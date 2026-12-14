// Compare the distance between opposite pavements with the route over
// the same graph. Only count crossings with two existing public sidewalks.
import { readFileSync } from 'node:fs';
import { World, roadGraph, pathfind } from '../src/index.js';
import { add, centerBox, dist, inside, nearest, pad, segDist2 } from '../src/math.js';
import { rightOfWay } from '../src/blocks.js';
import { segments } from '../src/topology.js';

const round = Number(process.argv[2] || 3);
if (!Number.isSafeInteger(round) || round < 1) throw Error('Expected a review number');
const id = String(round).padStart(2, '0');
const { picks } = JSON.parse(
  readFileSync(new URL('../docs/reviews/' + id + '/locations.json', import.meta.url), 'utf8')
);

function audit({ seed, slug, x, y }) {
  const b = centerBox([x, y], 780),
    outer = pad(b, 90);
  const features = new World(seed).query(outer, 17);
  const roads = [],
    sidewalks = [],
    crossings = [];
  for (const f of features) {
    const { highway, footway, access } = f.tags;
    if (highway === 'crossing' && inside(f.p[0], b)) crossings.push(f);
    if (!highway || f.kind !== 'line') continue;
    if (footway === 'sidewalk' && access !== 'private') sidewalks.push(f);
    if (['trunk', 'primary', 'secondary', 'tertiary'].includes(highway)) roads.push(f);
  }
  const streets = segments(roads, 80, outer).grid;
  const walks = segments(sidewalks, 80, outer).grid;
  const graph = roadGraph(features, { mode: 'walk' });
  function kerb(q) {
    let best = 0.3 ** 2,
      p;
    for (const s of walks.query(centerBox(q, 1))) {
      const d = segDist2(q, s.a, s.b);
      if (d < best) {
        best = d;
        p = nearest(q, s.a, s.b);
      }
    }
    return p;
  }
  const pairs = [];
  for (const crossing of crossings) {
    const p = crossing.p[0],
      theta = crossing.angle;
    const g = streets.query(centerBox(p, 4)).find(s => segDist2(p, s.a, s.b) < 1e-3);
    if (!g || !Number.isFinite(theta)) continue;
    const normal = [-Math.sin(theta), Math.cos(theta)],
      reach = rightOfWay(g.f) - 1.45;
    const a = kerb(add(p, normal, reach)),
      b = kerb(add(p, normal, -reach));
    if (!a || !b) continue;
    const path = pathfind(graph, a, b, { maxSnap: 0.3 });
    pairs.push({ id: crossing.id, p, street: g.f.id, direct: dist(a, b), walk: path?.metres ?? null });
  }
  return { seed, slug, crossings: crossings.length, pairs };
}
const windows = [4, 5, 7, 8, 9].map(n => audit(picks[n]));
const pairs = windows.flatMap(w => w.pairs);
const totals = {
  crossings: windows.reduce((n, w) => n + w.crossings, 0),
  paired: pairs.length,
  disconnected: pairs.filter(t => t.walk === null).length,
  overThreeTimes: pairs.filter(t => t.walk !== null && t.walk > 3 * t.direct).length,
  over100m: pairs.filter(t => t.walk > 100).length
};
console.log(JSON.stringify({ round, sideMetres: 1560, margin: 90, totals, windows }, null, 2));
