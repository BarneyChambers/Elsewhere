// Measure planned street centrelines independently of subdivision.
// Supply a folder containing a second generator to compare the same locations.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { Grid, pad, dist, along, length, segDist2, unit, sub, dot, bounds } from '../src/math.js';

const allowed = new Set(['residential', 'living_street']);
export function closeRuns(ways, clearance = 16, minimum = 180) {
  // Sample every eight metres. Count distinct pairs that stay parallel
  // within 15 degrees for at least the given run, ignoring junctions.
  const roads = ways.filter(g => allowed.has(g.tags.highway) && !g.tags.bridge && !g.tags.tunnel);
  const grid = new Grid(100),
    rows = [];
  for (const road of roads) {
    const size = length(road.p);
    if (size < minimum * 0.8) continue;
    const n = Math.ceil(size / 8),
      step = size / n,
      seen = new Map();
    let a = road.p[0];
    for (let i = 1; i <= n; i++) {
      const b = along(road.p, i * step),
        p = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2],
        u = unit(sub(b, a));
      for (const g of grid.query([p[0], p[1], p[0], p[1]])) {
        if (Math.abs(dot(u, g.u)) < 0.9659258 || segDist2(p, g.a, g.b) >= clearance * clearance) continue;
        let r = seen.get(g.road);
        if (!r) {
          r = { last: -1, run: 0, max: 0 };
          seen.set(g.road, r);
        }
        if (r.last === i) continue;
        r.run = r.last === i - 1 ? r.run + step : step;
        r.last = i;
        if (r.run > r.max) {
          r.max = r.run;
          r.p = p;
        }
      }
      a = b;
    }
    for (const [g, r] of seen)
      if (r.max >= minimum)
        rows.push({ metres: Math.round(r.max), p: r.p.map(Math.round), pair: [road.id, g.id] });
    for (let i = 1; i < road.p.length; i++) {
      const a = road.p[i - 1],
        b = road.p[i];
      if (dist(a, b) < 0.25) continue;
      grid.add(pad(bounds([a, b]), clearance), { road, a, b, u: unit(sub(b, a)) });
    }
  }
  return rows.sort((a, b) => b.metres - a.metres);
}
async function sample(root, cases) {
  const source = f => import(pathToFileURL(resolve(root, 'src/' + f + '.js')));
  const { World } = await source('index'),
    { site, footprint, transport } = await source('network'),
    { rivers } = await source('drainage');
  const result = [];
  for (const [seed, i, j, kind] of cases) {
    const w = new World(seed),
      t = site(w, 0, i, j);
    if (!t || t.metro) throw new Error(seed + ' is not a city in this generator');
    const b = pad(footprint(w, t).box, 1200);
    const { plan, blocks } = w.townPlan(t, transport(w, b, 2), rivers(w, b, 14));
    const roads = plan.filter(f => allowed.has(f.tags.highway));
    const pairs = closeRuns(roads);
    const short = blocks.filter(
      b => b.kind === 'residential' && (2 * b.A) / length([...b.ps, b.ps[0]]) < 16 && length(b.ps) > 400
    );
    result.push({
      seed,
      kind,
      p: t.p.map(Math.round),
      population: t.population,
      roads: roads.length,
      roadKm: Math.round(roads.reduce((n, r) => n + length(r.p), 0) / 1000),
      blocks: blocks.length,
      narrow: short.length,
      pairs: pairs.length,
      metres: pairs.reduce((n, r) => n + r.metres, 0),
      longest: pairs[0] || null
    });
  }
  return result;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const cases = JSON.parse(readFileSync(new URL('frontage-sites.json', import.meta.url), 'utf8'));
  const report = await sample(process.argv[2] || fileURLToPath(new URL('../', import.meta.url)), cases);
  const groups = {};
  for (const s of report) {
    const row = (groups[s.kind] ??= { cities: 0, affected: 0 });
    row.cities++;
    if (s.pairs) row.affected++;
    for (const k of ['roads', 'roadKm', 'blocks', 'narrow', 'pairs', 'metres']) row[k] = (row[k] || 0) + s[k];
  }
  console.log(JSON.stringify({ groups, report }, null, 2));
}
