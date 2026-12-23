// Measure the same neighbourhoods on every candidate. Select by search rank,
// before testing whether the destination has a connected entrance.
import { World, GENERATOR_ID, roadGraph, pathfind, isOpenAt } from '../src/index.js';
import { centerBox, dist, dist2, area, centroid, segDist2 } from '../src/math.js';
import { findSites } from '../src/network.js';

function services(world, town) {
  const fs = world.query(centerBox(town.p, 1050), 18);
  const byId = new Map(fs.map(f => [f.id, f]));
  const graph = roadGraph(fs, { mode: 'walk' });
  const privateWays = new Set(fs.filter(f => f.tags.highway && f.tags.access === 'private').map(f => f.id));
  const publicStreets = fs.filter(f => f.kind === 'line' && !f.tags.access && !f.tags.bridge &&
    /^(residential|unclassified|tertiary|secondary|living_street)$/.test(f.tags.highway));
  const cases = [];
  const sample = world.nearby(town.p, '', { radius: 800, limit: 250 });
  for (const type of ['business', 'school', 'park']) {
    const selected = sample.filter(s => type === 'business' ? s.id.endsWith('/business') :
      s.type === type && s.id.endsWith('/use')).slice(0, type === 'business' ? 10 : 3);
    for (const s of selected) {
      const root = s.id.slice(0, s.id.lastIndexOf('/'));
      const target = type === 'park' ? byId.get(root + '/walk0')?.p.at(-1) :
        byId.get(root + (type === 'school' ? '/main' : '') + '/door')?.p[0];
      const row = { id: s.id, type, reached: false };
      cases.push(row);
      if (type === 'business') {
        const tags = s.feature.tags;
        row.address = !!(tags['addr:street'] && tags['addr:housenumber'] && tags['addr:city']);
        const hours = Array.from({length: 168}, (_, n) => isOpenAt(tags, {day: Math.floor(n / 24), minutes: n % 24 * 60}));
        row.openHours = hours.includes(null) ? null : hours.filter(Boolean).length;
      }
      if (!target) continue;
      // Start on an ordinary public street, at least a block away.
      const start = publicStreets.flatMap(f => f.p).filter(p => dist(p, target) >= 100)
        .sort((a,b) => dist2(a,target) - dist2(b,target))[0];
      const trip = start && pathfind(graph, start, target, { maxSnap: 0.05 });
      row.reached = !!trip && dist(trip.p.at(-1), target) <= 0.05;
    }
  }
  return { code: town.language.code, town: town.name, privateWays: privateWays.size,
    privateEdges: graph.edges.filter(e => privateWays.has(e.way)).length, cases };
}

// Compare occupied land near ordinary roads to the rest of the same outer
// ring. Use the same 40 m sample grid in each town for surface area.
function coverage(world, town) {
  const fs = world.query(centerBox(town.p, 2600), 17);
  const roads = fs.filter(f => f.kind === 'line' && !f.tags.bridge && !f.tags.tunnel &&
    /^(residential|unclassified|tertiary|secondary|primary|living_street)$/.test(f.tags.highway));
  const segments = roads.flatMap(f => f.p.slice(1).map((b, i) => [f.p[i], b]));
  const near = p => segments.some(([a,b]) => segDist2(p, a, b) <= 60 ** 2);
  const ground = [0,0,0,0], built = [0,0,0,0];
  function group(p) {
    const r = dist(p, town.p);
    return r < 500 ? 0 : r < 1000 ? 1 : r < 2400 ? near(p) ? 2 : 3 : -1;
  }
  for (let x=-2380; x<2400; x+=40) for (let y=-2380; y<2400; y+=40) {
    const i = group([town.p[0]+x, town.p[1]+y]);
    if (i >= 0) ground[i] += 1600;
  }
  for (const f of fs) if (f.kind === 'area' && f.tags.building) {
    const i = group(centroid(f.p));
    if (i >= 0) built[i] += area(f.p);
  }
  return {id: town.id, name: town.name, ground, built};
}

const world = new World('Halcyon');
const regions = world.languageDestinations().map(town => services(world, town));
const growth = findSites(world, centerBox([72000,67000], 94000), 1)
  .filter(t => t.t === 1 && !t.coast).sort((a,b) => dist2(a.p,[72000,67000]) - dist2(b.p,[72000,67000]))
  .slice(0, 12).map(t => coverage(world, t));
const cases = regions.flatMap(r => r.cases);
const businesses = cases.filter(c => c.type === 'business');
const summary = { regions: regions.length, towns: growth.length, destinations: cases.length,
  businesses: businesses.length, schools: cases.filter(c=>c.type==='school').length,
  parks: cases.filter(c=>c.type==='park').length,
  reached: cases.filter(c => c.reached).length, privateWays: regions.reduce((n,r)=>n+r.privateWays,0),
  privateEdges: regions.reduce((n,r)=>n+r.privateEdges,0), addresses: businesses.filter(c=>c.address).length,
  hours: businesses.filter(c=>c.openHours > 0).length,
  coveragePercent: [0,1,2,3].map(i => 100*growth.reduce((n,t)=>n+t.built[i],0)/growth.reduce((n,t)=>n+t.ground[i],0)) };
console.log(JSON.stringify({generator: GENERATOR_ID, summary, regions, growth}, null, 2));
if (regions.some(r=>!r.cases.length) || summary.businesses < 100 || !summary.schools || !summary.parks ||
    summary.reached < cases.length * 0.98 || summary.privateEdges || summary.towns < 12) process.exitCode = 1;
