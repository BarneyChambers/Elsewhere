import { World, roadWidth } from '../src/index.js';
import { site } from '../src/network.js';
import { coastalPlaces } from '../src/coast.js';
import { karstIn } from '../src/karst.js';
import { utilitiesIn } from '../src/utilities.js';
import { railwayClearance } from './railway-clearance.mjs';
import { add, bounds, centerBox, contains, dist, Grid, hits, intersection, length, normal, pad, rectangle, ringsIntersect, segDist2, sub, unit } from '../src/math.js';

// Audit the returned map itself, independently of the entrance search grid.
function obstructs(site, f) {
  const t = f.tags;
  if (f.kind === 'area') return (t.building || t.access === 'private' || t.amenity === 'parking') &&
    ringsIntersect(site, f.p);
  if (f.kind !== 'line' || !t.highway || t.tunnel) return false;
  const path = ['footway', 'path', 'cycleway', 'steps'].includes(t.highway);
  if (path && !t.bridge && !['private', 'customers'].includes(t.access)) return false;
  const radius = (roadWidth(t) ?? (path ? 1.65 : 6.2)) / 2;
  for (let i = 1; i < f.p.length; i++) {
    const a = f.p[i - 1], b = f.p[i];
    if (contains(a, site) || contains(b, site)) return true;
    for (let j = 0; j < site.length; j++) {
      const p = site[j], q = site.at(j - 1);
      if (intersection(p, q, a, b) || Math.min(segDist2(p, a, b),
        segDist2(a, p, q), segDist2(b, p, q)) < radius ** 2) return true;
    }
  }
  return false;
}

// Reproducible real settlements rather than hand-placed fixture graphs.
// node tools/underworld.mjs [seed ...] [--bay] [--terrain] [--streets|--all-streets] [--clearance] [--inventory]
const scenarios = [
  ['Halcyon', 0, 1], ['Halcyon', 0, 4], ['Halcyon', 0, 34], ['Halcyon'],
  ['Survey-5e84131d'], ['Survey-951a746e', 'bay'], ['Halcyon', 221, 32],
  ['Granite'], ['Crossing'], ['tidal-5', 'bay'], ['earth'], ['barney']
];
const extra = process.argv.slice(2);
const seeds = extra.filter(arg => !arg.startsWith('--'));
const complete = extra.includes('--all-streets'), clearance = extra.includes('--clearance');
const profile = extra.includes('--terrain'), inspect = complete || clearance || extra.includes('--streets');
const inventory = extra.includes('--inventory'), bay = extra.includes('--bay');
const timer = start => Math.round(performance.now() - start);
for (const [seed, i, j] of seeds.length ? seeds.map(seed => bay ? [seed, 'bay'] : [seed]) : scenarios) {
  const w = new World(seed);
  const town = i == null ? w.home : i === 'bay' ? coastalPlaces(w).find(t => t.metro) : site(w, 0, i, j);
  const summary = { seed, city: town.name, id: town.id, population: town.population };
  const start = performance.now();
  const diagram = w.undergroundDiagram(town);
  const diagramMS = timer(start);
  const n = w.underworld(town);
  if (!n) {
    console.log(JSON.stringify({ ...summary, stations: 0 }));
    continue;
  }
  const ms = timer(start);
  const diagramKB = Math.ceil(Buffer.byteLength(JSON.stringify(diagram)) / 1024);
  const surveyKB = Math.ceil(Buffer.byteLength(JSON.stringify(n)) / 1024);
  const stations = new Map(n.stations.map(s => [s.id, s]));
  const edges = new Map(n.stations.map(s => [s.id, []]));
  const branchCodes = new Set(), branchTypes = {}, branchDepths = {};
  const grid = new Grid(150), errors = [];
  const stale = reason => errors.push(reason);
  if (stations.size !== n.stations.length) stale('duplicate station ID');
  if (new Set(n.stations.map(s => s.name)).size !== stations.size) stale('duplicate station name');
  let slope = 0, metres = 0, crossings = 0, low = Infinity, high = -Infinity, minCover = Infinity;
  let minRiver = Infinity, minGap = Infinity, near = Infinity;
  for (const s of n.stations) {
    if (s.platforms.some(d => Math.abs(Math.hypot(...d.u) - 1) > 1e-6)) stale('invalid axis ' + s.id);
    if (s.platforms.length !== s.lines.length) stale('platform ' + s.id);
    const depth = w.groundAt(...s.centre) - s.y;
    low = Math.min(low, depth);
    high = Math.max(high, depth);
    if (depth < 12) stale('shallow station ' + s.id);
    for (let k = 1; k < s.platforms.length; k++) if (s.platforms[k-1].y - s.platforms[k].y < 11.99) stale('shared deck ' + s.id);
    for (const other of n.stations) if (other !== s) near = Math.min(near, dist(s.centre, other.centre));
  }
  for (const f of n.tunnels) {
    const { from, to, line, heights, branch } = f.underworld;
    if (branch) {
      const { code, type, depth, portals, i } = branch;
      if (branchCodes.has(code)) stale('duplicate installation ' + code);
      branchCodes.add(code);
      branchTypes[type] = (branchTypes[type] || 0) + 1;
      branchDepths[depth] = (branchDepths[depth] || 0) + 1;
      const a = f.p[i - 1], b = f.p[i];
      if (portals.length !== 2 || Math.abs(dist(portals[0].p, portals[1].p) - 52) > 1e-6 ||
        Math.abs(portals[0].y - portals[1].y) > 3.5) stale('branch spacing ' + branch.id);
      for (const { p, y, t } of portals) {
        const expected = (1 - t) * heights[i - 1] + t * heights[i];
        if (!(Math.abs(y - expected) < 1e-6 && segDist2(p, a, b) < 1e-8 && Math.min(dist(p, a), dist(p, b)) >= 11))
          stale('branch opening ' + branch.id);
      }
    }
    if (!stations.has(from) || !stations.has(to)) {
      stale('missing endpoint ' + f.id);
      continue;
    }
    for (const [id, sign] of [[from, 1], [to, -1]]) {
      const station = stations.get(id), deck = station.platforms.find(d => d.line.id === line.id);
      const expected = deck && add(station.centre, deck.u, sign * 32);
      const where = sign === 1 ? 0 : f.p.length - 1;
      if (!deck || Math.abs(deck.y - heights[where]) > 1e-6 || dist(expected, f.p[where]) > 1e-6) {
        stale('portal mismatch ' + f.id);
      }
    }
    edges.get(from).push(to);
    edges.get(to).push(from);
    metres += length(f.p);
    for (let k = 1; k < f.p.length; k++) {
      const a = f.p[k-1], b = f.p[k], y = heights[k-1], z = heights[k];
      slope = Math.max(slope, Math.abs(z-y) / dist(a,b));
      const box = pad(bounds([a,b]), 6);
      for (const old of grid.query(box)) {
        if (!hits(box, old.box)) continue;
        if (old.id === line.id && (old.f === f && Math.abs(old.k-k) <= 1)) continue;
        const cross = intersection(a, b, old.a, old.b);
        const distance = Math.min(segDist2(a, old.a, old.b), segDist2(b, old.a, old.b),
          segDist2(old.a, a, b), segDist2(old.b, a, b));
        if (!cross && distance > 12 ** 2) continue;
        const gap = Math.max(Math.min(y,z) - Math.max(old.y,old.z), Math.min(old.y,old.z) - Math.max(y,z));
        minGap = Math.min(minGap, gap);
        if (gap < 11.99) stale('clearance ' + f.id + ':' + k + ' / ' + old.f.id + ':' + old.k);
        if (cross) crossings++;
      }
      grid.add(box, { box, id: line.id, f, k, a, b, y, z });
      if (profile) {
        const steps = Math.ceil(dist(a,b) / 80);
        for (let m = 0; m < steps; m++) {
          const t = m / steps;
          const x = a[0] + (b[0]-a[0]) * t, south = a[1] + (b[1]-a[1]) * t;
          const depth = w.groundAt(x,south) - y - (z-y)*t;
          minCover = Math.min(minCover, depth);
          if (w.terrainAt(x,south).water) minRiver = Math.min(minRiver,depth);
          if (depth < 6) stale('cover ' + f.id + ':' + k + ' ' + depth.toFixed(1));
        }
      }
    }
  }
  const seen = new Set([n.stations[0].id]);
  for (const id of seen) for (const next of edges.get(id)) seen.add(next);
  if (seen.size !== n.stations.length) stale('unreachable');
  if (!(slope <= 0.04)) stale('gradient');
  const sample = n.stations.reduce((best,s) => best.platforms.length >= s.platforms.length ? best : s);
  const started = performance.now();
  const local = w.query(centerBox(sample.centre, 95), 19);
  const viewMS = timer(started);
  const main = local.find(f => f.underworld?.id === sample.id)?.underworld;
  if (!main || main.y !== sample.y) stale('street mismatch ' + sample.id);
  const streets = { inspected: 0, linked: 0, nearBores: {} };
  function compare(features, box) {
    const result = railwayClearance(w, features, box);
    for (const [kind, count] of Object.entries(result.checked))
      streets.nearBores[kind] = (streets.nearBores[kind] || 0) + count;
    for (const c of result.contacts) stale(c.kind + ' ' + c.id + ' in ' + c.bore + ':' + c.span);
    return result.spans;
  }
  if (clearance) {
    // Check the full network against mapped infrastructure, including
    // tunnels that never come near a station or enter a sampled crop.
    const extent = pad(bounds(n.tunnels.flatMap(f => f.p)), 10);
    streets.networkSpans = compare([
      ...n.tunnels, ...w.cityLevels(town), ...utilitiesIn(w, extent).flatMap(s => s.parts),
      ...karstIn(w, extent).flatMap(s => s.channels)
    ], extent);
  }
  if (inspect) {
    for (const s of n.stations.filter((_, k) => complete || k % Math.ceil(n.stations.length / 10) === 0)) {
      const box = centerBox(s.centre, 225), fs = w.query(box, 19);
      streets.inspected++;
      if (clearance) compare(fs, box);
      const station = fs.find(f => f.underworld?.id === s.id);
      if (!station) { stale('missing ' + s.id); continue; }
      const { entry, ground } = station.underworld;
      if (!entry) { stale('sealed ' + s.id); continue; }
      const walk = fs.find(f => f.id === s.id + '/approach');
      if (walk?.roadAnchor && dist(walk.p[0], entry) < 1e-7) streets.linked++;
      else stale('detached ' + s.id);
      if (ground - s.y < 12 || dist(entry,s.centre) < 22) stale('entrance ' + s.id);
      const e = unit(sub(s.centre, entry));
      const footprint = rectangle(add(add(entry, e, 3), normal(e), 1), e, 11, 5);
      const obstacle = fs.find(f => obstructs(footprint, f));
      if (obstacle) stale('obstructed ' + s.id + ' by ' + obstacle.id);
      const crop = w.query(centerBox(entry, 1), 19);
      if (!crop.some(f => f.stationId === s.id && dist(entry,f.p[0]) < 1e-7)) stale('crop ' + s.id);
    }
  }
  const stats = { ...summary, stations: stations.size, lines: n.lines.length, bores: n.tunnels.length,
    ...(inspect && { streets }),
    branches: branchCodes.size, branchTypes, branchDepths,
    interchanges: n.stations.filter(s => s.platforms.length > 1).length,
    km: Math.round(metres / 1000), crossings, nearestMetres: Math.round(near),
    depth: [Math.round(low), Math.round(high)], gradient: +slope.toFixed(4),
    minGap, minCover, minRiver, diagramKB, surveyKB, diagramMS, ms, viewMS, station: sample.name, entry: main?.entry,
    errors: errors.length, examples: errors.slice(0,5) };
  console.log(JSON.stringify(stats));
  if (inventory) for (const s of n.stations) console.log(JSON.stringify(s));
  if (errors.length) process.exitCode = 1;
}
