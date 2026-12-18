// Repeat the control and holdout surveys without a viewer. No real airports
// are used as generated geometry or as airport-by-airport targets.
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { World, pathfind, roadGraph } from '../src/index.js';
import { site as settlement } from '../src/network.js';
import { land, sheets } from '../src/terrain.js';
import {
  area,
  bounds,
  centerBox,
  contains,
  dist,
  hits,
  inside,
  intersection,
  key,
  length,
  lerp,
  overlaps,
  pad,
  rectangle,
  segDist2,
  sub,
  unit
} from '../src/math.js';

function simpleRing(p) {
  if (p.length < 3 || Math.abs(area(p)) < 0.1) return false;
  for (let i = 0; i < p.length; i++) {
    if (dist(p.at(i - 1), p[i]) < 0.01) return false;
    for (let j = i + 2; j < p.length; j++) {
      if (i === 0 && j === p.length - 1) continue;
      if (intersection(p.at(i - 1), p[i], p[j - 1], p[j])) return false;
    }
  }
  return true;
}

const touches = (p, ring) => ring.some((q, i) => segDist2(p, q, ring.at(i - 1)) < 0.002 ** 2);
const edges = f => f.p.slice(1).map((p, i) => [f.p[i], p]);
const enters = ([a, b], ring) =>
  contains(lerp(a, b, 0.5), ring) ||
  ring.some((q, i) => {
    const hit = intersection(a, b, ring.at(i - 1), q);
    return hit && hit.t > 1e-5 && hit.t < 1 - 1e-5;
  });
const exact = { maxSnap: 0.05 };
const usableTrip = (graph, a, b) => pathfind(graph, a, b, exact) && pathfind(graph, b, a, exact);

function passengerAccess(world, site, drive, walk, report, deep) {
  const { features, roads, aviation: a, gate } = site;
  const halls = a.terminals;
  const buildings = features.filter(f => f.tags.aeroway === 'terminal');
  if (halls.length !== buildings.length || !halls.length) report('passenger building count');
  if (new Set(halls.map(h => h.name)).size !== halls.length) report('ambiguous terminal names');
  if (new Set(halls.map(h => h.id)).size !== halls.length) report('duplicate terminal IDs');
  const foot = roadGraph(
    roads.filter(f => f.tags.highway === 'footway'),
    { mode: 'walk' }
  );
  const results =
    deep && world.nearby(site.p, 'passenger terminal', { radius: 2900 }).filter(r => r.airportId === site.id);
  if (deep && results.length !== halls.length) report('wrong passenger result count');
  for (const h of halls) {
    const own = features.filter(f => f.terminalId === h.id);
    const hall = buildings.find(f => f.id === h.id);
    const door = own.find(f => f.tags.entrance === 'main');
    const gates = own.filter(f => f.tags.aeroway === 'gate');
    const stands = new Set(own.filter(f => f.tags.aeroway === 'parking_position').map(f => f.id));
    const { drive: drop, walk: entrance, platforms } = h.arrival;
    if (!hall || hall.tags.name !== h.name || hall.tags.ref !== h.ref || !contains(h.p, hall.p))
      report('unmatched terminal building', h.id);
    if (
      h.gates !== gates.length ||
      !gates.length ||
      h.stands !== stands.size ||
      gates.some(f => !stands.has(f.standId))
    )
      report('unmatched gate or stand', h.id);
    if (
      !door ||
      dist(door.p[0], entrance) > 0.05 ||
      !usableTrip(walk, gate, entrance) ||
      pathfind(drive, gate, entrance, exact)
    )
      report('unusable terminal door', h.id);
    if (!usableTrip(drive, gate, drop) || !usableTrip(foot, drop, entrance))
      report('unusable terminal kerb', h.id);
    if (h !== halls[0] && !usableTrip(foot, halls[0].arrival.walk, entrance))
      report('missing transfer walk', h.id);
    if (
      !platforms.length ||
      platforms.some(
        b => !own.some(f => f.id === b.id && f.tags.bus === 'yes') || !usableTrip(foot, entrance, b.p)
      )
    )
      report('missing terminal platform', h.id);
    if (
      deep &&
      !results.some(
        r =>
          r.id === h.id &&
          r.terminalId === h.id &&
          r.name === h.name &&
          r.feature.id === h.id &&
          dist(r.p, entrance) < 0.05
      )
    )
      report('wrong passenger destination', h.id);
  }
}

function airborneNetwork(ways, buildings, fields, roads, report) {
  // Test raw common vertices before the exporter's general noding pass.
  const reached = new Set(ways[0]?.p.map(p => key(p)) || []);
  const pending = new Set(ways);
  for (let prior = -1; prior !== pending.size; ) {
    prior = pending.size;
    for (const f of pending) {
      if (!f.p.some(p => reached.has(key(p)))) continue;
      for (const p of f.p) reached.add(key(p));
      pending.delete(f);
    }
  }
  for (const f of pending) report('isolated airside line', f.id);
  const segments = [];
  const streets = roads.flatMap(edges);
  for (const f of ways) {
    for (const [a, b] of edges(f)) {
      if (dist(a, b) < 0.01) report('collapsed airside edge', f.id);
      const box = bounds([a, b]);
      for (const g of segments) {
        if (!hits(g.box, box)) continue;
        const { c, d } = g;
        const shared = [a, b, c, d].filter(p => segDist2(p, a, b) < 1e-6 && segDist2(p, c, d) < 1e-6);
        if (new Set(shared.map(p => key(p))).size > 1) report('duplicate pavement', f.id + ' × ' + g.id);
        const cross = intersection(a, b, c, d);
        if (cross && ![a, b].some(p => dist(p, cross.p) < 0.001)) report('unnoded crossing', f.id + ' × ' + g.id);
        if (cross && ![c, d].some(p => dist(p, cross.p) < 0.001)) report('unnoded crossing', g.id + ' × ' + f.id);
      }
      segments.push({ c: a, d: b, id: f.id, box });
      if (streets.some(([c, d]) => intersection(a, b, c, d))) report('crosses ground access', f.id);
      for (const wall of buildings) {
        if (hits(box, wall.box) && enters([a, b], wall.p)) report('enters building', f.id + ' × ' + wall.id);
      }
      if (!f.tags.width) continue;
      const strip = rectangle(lerp(a, b, 0.5), unit(sub(b, a)), dist(a, b), Number(f.tags.width));
      for (const field of fields) {
        if (overlaps(strip, field.p) && !field.holes?.some(ring => strip.every(p => contains(p, ring))))
          report('infield on pavement', field.id + ' × ' + f.id);
      }
    }
  }
}

export function inspectAirport(world, site, deep = false) {
  const { aviation: a, zone, features, roads, p, gate } = site;
  const errors = [];
  const report = (what, id = '') => {
    const issue = what + (id ? ' · ' + id : '');
    if (!errors.includes(issue)) errors.push(issue);
  };
  const onWater = a.surface === 'water';
  const all = [...features, ...roads];
  if (new Set(all.map(f => f.id)).size !== all.length) report('duplicate IDs');
  if (!contains(p, zone.p)) report('centre outside zone');
  const buildings = features.filter(f => f.tags.building);
  const fields = features.filter(f => f.surface === 'infield');
  const ways = features.filter(f => f.kind === 'line' && f.tags.aeroway && !f.boardingPath);
  const runways = ways.filter(f => f.tags.aeroway === 'runway');
  if (runways.length !== a.runways) report('runway count');
  if (new Set(runways.map(f => f.tags.ref)).size !== runways.length) report('duplicate runway labels');
  for (const f of all) {
    if (f.airportId !== site.id) report('missing parent', f.id);
    if (f.kind === 'area' && [f.p, ...(f.holes || [])].some(r => !simpleRing(r))) report('invalid ring', f.id);
    if (f !== zone && f.p.some((q, i) => !(i === 0 && f.id.endsWith('/entrance')) && !contains(q, zone.p)))
      report('outside grounds', f.id);
    if (f.tags.aeroway === 'gate' || f.tags.entrance) {
      if (!buildings.some(g => touches(f.p[0], g.p))) report('detached door', f.id);
    }
  }
  for (const [i, wall] of buildings.entries()) {
    for (const other of buildings.slice(i + 1))
      if (overlaps(wall.p, other.p)) report('overlapping buildings', wall.id + ' × ' + other.id);
    for (const f of roads) if (edges(f).some(edge => enters(edge, wall.p))) report('road inside building', f.id);
  }
  const index = new Map(features.map(f => [f.id, f]));
  for (const path of features.filter(f => f.boardingPath)) {
    const exit = index.get(path.gateId), head = index.get(path.headId), stand = index.get(path.standId);
    if (
      exit?.tags.entrance !== 'exit' || !head || stand?.tags.aeroway !== 'parking_position' ||
      path.tags.access !== 'private' || exit.standId !== stand.id ||
      [exit, head, stand].some(f => f.boardingId !== path.id || f.terminalId !== path.terminalId) ||
      dist(exit.p[0], path.p[0]) > 0.001 || dist(head.p[0], path.p.at(-1)) > 0.001 ||
      ways.some(f => edges(f).some(([a, b]) => edges(path).some(([u, v]) => intersection(a, b, u, v))))
    ) report('invalid boarding route', path.id);
  }
  airborneNetwork(ways, buildings, fields, roads, report);
  let terrainSamples = 0,
    platforms = 0;
  const sea = onWater ? sheets(world, site.box, 14, 'sea') : [];
  for (const f of onWater ? [zone, ...ways] : runways) {
    const points = f.kind === 'area' ? [...f.p, f.p[0]] : f.p;
    for (const [u, v] of edges({ p: points })) {
      const n = Math.max(1, Math.ceil(dist(u, v) / (onWater ? 5 : 56)));
      for (let j = 0; j <= n; j++) {
        const q = lerp(u, v, j / n);
        terrainSamples++;
        if (onWater) {
          if (land(world, ...q) >= 0) report('dry water lane', f.id);
          if (!sea.some(f => inside(q, f.box) && contains(q, f.p) && !f.holes?.some(h => contains(q, h))))
            report('outside mapped water', f.id);
        } else {
          const g = world.terrainAt(...q);
          if (g.ocean || g.water || g.biome === 'pond') report('wet runway', f.id);
        }
      }
    }
  }
  if (!onWater) {
    const drive = roadGraph(roads),
      walk = roadGraph(roads, { mode: 'walk' });
    const staff = roadGraph(roads.map(f => ({ ...f, tags: { ...f.tags, access: 'yes' } })));
    if (!roads.some(f => dist(f.p[0], gate) < 0.001)) report('missing entrance');
    if (a.access === 'public') {
      if (a.roles.includes('passenger')) passengerAccess(world, site, drive, walk, report, deep);
      if (!a.arrival.drive || !usableTrip(drive, gate, a.arrival.drive)) report('no public drive');
      if (!a.arrival.walk || !usableTrip(walk, gate, a.arrival.walk)) report('no public walk');
      if (a.terminal === 'midfield' && a.arrival.platforms.length !== 2) report('missing boarding point');
      for (const stop of a.arrival.platforms) {
        platforms++;
        if (
          !usableTrip(walk, gate, stop.p) ||
          !usableTrip(walk, a.arrival.walk, stop.p) ||
          pathfind(drive, gate, stop.p, exact)
        )
          report('wrong platform access', stop.id);
      }
    } else if (a.arrival.drive || a.arrival.walk) report('unavailable public entrance advertised');
    for (const f of features.filter(f => f.tags.entrance === 'service')) {
      if (!usableTrip(staff, gate, f.p[0])) report('no service drive', f.id);
      if (pathfind(drive, gate, f.p[0], exact) || pathfind(walk, gate, f.p[0], exact))
        report('public shortcut', f.id);
    }
  }
  if (deep) {
    const map = world.query(pad(site.box, onWater ? 355 : 45), 16);
    const ids = new Set(map.map(f => f.id));
    for (const f of all) if (!ids.has(f.id)) report('absent on map', f.id);
    const external = map.filter(f => !f.id.startsWith(site.id + '/'));
    const frontage = external.filter(
      f =>
        f.kind === 'line' &&
        f.tags.highway &&
        !f.tags.tunnel &&
        !f.tags.bridge &&
        f.tags.access !== 'private' &&
        edges(f).some(([x, y]) => segDist2(gate, x, y) < 0.005 ** 2)
    );
    if (!frontage.length) report('missing external approach', site.road);
    if (onWater) {
      const pier = map.find(f => f.id === site.road);
      // A landing can be divided into dry approaches and a bridge deck.
      // Follow the complete mapped footway from its landward end.
      const landingId = site.road.replace('/pier', '/landing');
      const parts = map.filter(
        f => f.kind === 'line' && f.tags.highway === 'footway' && (f.id === landingId || f.source === landingId)
      );
      const starts = parts.filter(f => !parts.some(g => g !== f && dist(f.p[0], g.p.at(-1)) < 0.005));
      const [landing] = starts;
      if (
        !pier ||
        starts.length !== 1 ||
        !usableTrip(roadGraph([pier, ...parts], { mode: 'walk' }), landing.p[0], gate)
      )
        report('broken pier walk', site.road);
      else if (
        !map.some(
          f =>
            f.kind === 'line' &&
            f.tags.highway &&
            f.tags.highway !== 'footway' &&
            edges(f).some(([a, b]) => segDist2(landing.p[0], a, b) < 0.005 ** 2)
        )
      )
        report('unconnected pier landing', landing.id);
      for (const f of map)
        if (f.tags.route === 'ferry' && edges(f).some(edge => enters(edge, zone.p)))
          report('ferry crosses water field', f.id);
    } else if (a.access === 'public' && frontage.length) {
      const source = frontage[0],
        junction = edges(source).find(([a, b]) => segDist2(gate, a, b) < 0.005 ** 2);
      const entry = junction.find(q => dist(q, gate) > 1);
      const joined = [...frontage, ...map.filter(f => f.airportId === site.id && f.tags.highway)];
      const drive = roadGraph(joined),
        walk = roadGraph(joined, { mode: 'walk' });
      for (const destination of a.terminals.length ? a.terminals : [a]) {
        if (
          !entry ||
          !usableTrip(drive, entry, destination.arrival.drive) ||
          !usableTrip(walk, entry, destination.arrival.walk)
        )
          report('unreachable from map feeder', destination.id || source.id);
      }
    }
    if (!onWater) {
      for (const f of external) {
        if (!hits(f.box, zone.box)) continue;
        if (
          f.kind === 'line' &&
          (f.tags.highway || f.tags.railway) &&
          !f.tags.tunnel &&
          edges(f).some(edge => enters(edge, zone.p))
        )
          report('outside transport on site', f.id);
        if (
          f.kind === 'area' &&
          (f.tags.building || f.tags.natural === 'water' || f.surface === 'field') &&
          overlaps(f.p, zone.p) &&
          !f.holes?.some(ring => zone.p.every(q => contains(q, ring)))
        )
          report('outside footprint on site', f.id);
      }
    }
  }
  return { seed: world.seed, id: site.id, p, terrainSamples, platforms, errors };
}

function sampleTown(w, digest) {
  for (let i = 0; i < 90; i++) {
    const token = createHash('sha256')
      .update(digest + '/' + i)
      .digest('hex');
    const coord = offset => (parseInt(token.slice(offset, offset + 5), 16) % 740) - 370;
    const town = settlement(w, 0, coord(0), coord(5));
    if (town) return town;
  }
}

export function aviationSurvey(count, series, deep = false) {
  const totals = { sites: 0, empty: 0, missingHome: 0, terrainSamples: 0, platforms: 0, noTown: 0 };
  const distributions = {};
  const flagged = [];
  const increment = (key, value) => {
    const out = (distributions[key] ??= {});
    out[value] = (out[value] || 0) + 1;
  };
  for (let i = 0; i < count; i++) {
    const digest = createHash('sha256')
      .update('Elsewhere aviation / ' + series + ' / ' + i)
      .digest('hex');
    const world = new World('Aviation-' + digest.slice(0, 10));
    const town = sampleTown(world, digest);
    const homes = world.startingFacilities().filter(s => s.aviation);
    if (!homes.some(s => s.terminal)) totals.missingHome++;
    const windows = [centerBox(world.earth.head.p, 20000)];
    if (town) windows.push(centerBox(town.p, 143000));
    else totals.noTown++;
    if (i % 4 === 0) windows.push(centerBox(world.earth.bay.p, 46000));
    const byId = new Map(homes.map(s => [s.id, s]));
    for (const b of windows) {
      const sites = world.airportsIn(b, { status: 'all' });
      if (!sites.length) totals.empty++;
      for (const site of sites) byId.set(site.id, site);
    }
    const seen = new Set();
    for (const site of byId.values()) {
      const result = inspectAirport(world, site, deep);
      totals.sites++;
      totals.terrainSamples += result.terrainSamples;
      totals.platforms += result.platforms;
      const a = site.aviation;
      for (const key of [
        'type',
        'status',
        'access',
        'surface',
        'configuration',
        'terminal',
        'stands',
        'size',
        'ownership',
        'control',
        'hours'
      ])
        increment(key, a[key]);
      for (const r of a.roles) increment('roles', r);
      if (a.roles.includes('passenger')) {
        increment('passengerTerminals', a.terminals.length);
        increment('passengerRunways', a.runways);
        increment('passengerConfiguration', a.configuration);
        for (const hall of a.terminals) increment('concourse', hall.concourse);
      }
      for (const f of site.features.filter(f => f.tags.aeroway === 'runway'))
        increment('runwayLength500mBins', Math.floor(length(f.p) / 500) * 500);
      increment('biome', a.context.biome);
      if (seen.has(a.code)) result.errors.push('shared local code');
      seen.add(a.code);
      for (const other of byId.values())
        if (other.id < site.id && overlaps(other.zone.p, site.zone.p)) result.errors.push('overlaps ' + other.id);
      if (result.errors.length) flagged.push(result);
    }
  }
  return { count, series, deep, totals, distributions, flagged };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const [count = '8', series = '1', mode, ...rest] = process.argv.slice(2);
  if (
    rest.length ||
    (mode && mode !== '--deep') ||
    !/^\d+$/.test(count) ||
    +count < 1 ||
    +count > 1000 ||
    !/^\d+$/.test(series)
  )
    throw Error('Use node tools/aviation-audit.mjs [SEEDS [SERIES [--deep]]]');
  const report = aviationSurvey(+count, series, mode === '--deep');
  console.log(JSON.stringify(report, null, 2));
  if (!report.totals.sites || report.flagged.length) process.exitCode = 1;
}
