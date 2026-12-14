// Read the planned network before the renderer chooses a zoom-dependent subset.
// Report candidates for inspection. A track passing a station or an avenue
// ending near the coast is not by itself proof of a defect.
import { World } from '../src/index.js';
import { rightOfWay } from '../src/blocks.js';
import { coastalPlaces } from '../src/coast.js';
import { along, dist, key, length, segDist2 } from '../src/math.js';
import { metroLayout } from '../src/metro.js';
import { land } from '../src/terrain.js';
import { nodeLines } from '../src/topology.js';

const count = Number(process.argv[2] || 24);
if (!Number.isSafeInteger(count) || count < 1 || count > 250) throw Error('Expected a sample of 1–250 seeds');
const seeds = Array.from(
  { length: count },
  (_, i) => ['Survey-951a746e', 'Halcyon', 'barney'][i] ?? 'tidal-' + (i - 3)
);

function railways(model) {
  const tracks = model.network.filter(f => f.tags.railway === 'subway');
  const { lines } = nodeLines(tracks);
  const nodes = new Map(),
    crossings = [],
    routes = [];
  for (const f of lines) {
    const stopKeys = new Set(model.stops.filter(s => s.tags.ref === f.tags.ref).map(s => key(s.p[0], 100)));
    const measures = [];
    let d = 0;
    for (let i = 0; i < f.p.length; i++) {
      const p = f.p[i],
        k = key(p, 100);
      if (i) d += dist(f.p[i - 1], p);
      if (stopKeys.has(k)) measures.push(d);
      const last = nodes.get(k);
      if (last && last !== f.tags.ref) {
        const nearest = model.stops.reduce((best, s) => Math.min(best, dist(s.p[0], p)), Infinity);
        crossings.push({ lines: [last, f.tags.ref], p, nearest });
      }
      nodes.set(k, f.tags.ref);
    }
    routes.push({
      id: f.id,
      ref: f.tags.ref,
      metres: d,
      stops: measures.length,
      before: measures[0] ?? d,
      after: measures.length ? d - measures.at(-1) : 0
    });
  }
  return { routes, crossings };
}

// Look for long wedges where two distinct corridors squeeze together as
// they approach a common point. Measure every metre outwards from the join.
function commonApproach(f, p, g, q) {
  const reach = rightOfWay(f) + rightOfWay(g);
  const max = Math.min(2500, length(p), length(q));
  let narrow = 0,
    shared = 0;
  for (let m = 1; m <= max; m++) {
    const pt = along(p, m);
    let d = Infinity;
    for (let j = 1; j < q.length; j++) d = Math.min(d, segDist2(pt, q[j - 1], q[j]));
    if (d < 100 && narrow === m - 1) narrow = m;
    if (d < reach * reach && shared === m - 1) shared = m;
    if (narrow < m && shared < m) break;
  }
  return { at: p[0], roads: [g.id, f.id], width: reach, narrow, shared };
}
function arterials(w, model) {
  const ends = new Map(),
    approaches = [],
    shoreTips = [],
    fragments = [];
  const roads = model.network.filter(f => f.id.includes('/artery'));
  for (const f of roads) {
    if (/_shore\d+/.test(f.id)) fragments.push(f.id);
    for (const p of [f.p, f.p.slice().reverse()]) {
      if (land(w, ...p[0]) <= 0.001) shoreTips.push({ id: f.id, p: p[0], ref: f.tags.ref });
      const k = key(p[0], 100),
        found = ends.get(k) ?? [];
      for (const [g, q] of found) approaches.push(commonApproach(f, p, g, q));
      found.push([f, p]);
      ends.set(k, found);
    }
  }
  return { roads: roads.length, fragments, shoreTips, approaches };
}
const sites = [];
for (const seed of seeds) {
  const w = new World(seed);
  for (const town of [coastalPlaces(w).find(t => t.metro), w.home].filter(Boolean)) {
    const model = metroLayout(w, town);
    sites.push({
      seed,
      kind: town.form === 'bay' ? 'bay' : 'inland',
      name: town.name,
      ...railways(model),
      ...arterials(w, model)
    });
  }
}
function summary(list) {
  const routes = list.flatMap(m => m.routes),
    crossings = list.flatMap(m => m.crossings),
    joins = list.flatMap(m => m.approaches);
  return {
    cities: list.length,
    fragments: list.flatMap(m => m.fragments).length,
    cutCities: list.filter(m => m.fragments.length).length,
    shoreTips: list.flatMap(m => m.shoreTips).length,
    joins: joins.length,
    narrow100: joins.filter(j => j.narrow >= 100).length,
    shared200: joins.filter(j => j.shared >= 200).length,
    subwaySections: routes.length,
    empty: routes.filter(s => s.stops === 0).length,
    oneStop: routes.filter(s => s.stops === 1).length,
    longTails: routes
      .filter(s => s.stops)
      .flatMap(s => [s.before, s.after])
      .filter(m => m > 5000).length,
    sharedNodes: crossings.length,
    over450m: crossings.filter(c => c.nearest > 450).length
  };
}
const totals = {};
for (const k of ['bay', 'inland']) totals[k] = summary(sites.filter(s => s.kind === k));
console.log(JSON.stringify({ totals, ...(process.argv.includes('--detail') ? { sites } : {}) }, null, 2));
