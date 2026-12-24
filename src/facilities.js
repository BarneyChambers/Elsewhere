import { entranceStation } from './shire-approaches.js';

// Civil aerodromes and restricted land are planned before individual farms.
// Each host searches a fixed area. Results are independent of tile order, zoom
// and the current camera. Nothing in this file comes from real-world sites.
import {
  add,
  sub,
  normal,
  unit,
  segDist2,
  dot,
  dist2,
  dist,
  lerp,
  roll,
  hash,
  random,
  centerBox,
  bounds,
  pad,
  hits,
  contains,
  overlaps,
  rectangle,
  point,
  line,
  polygon,
  Grid
} from './math.js';
import { placeName, streetName } from './names.js';
import { languages, placePhrase } from './languages.js';
import { coastBelt, coastalPlaces } from './coast.js';
import {
  airportMarket,
  islandMarket,
  majorCatchment,
  localAviation,
  airfieldContext,
  passengerProgramme,
  passengerFacade,
  aviationSite,
  completeAviation
} from './aviation.js';
import { airfieldEnvelopes, compactAirfield, waterAirfield } from './airstrips.js';
import { commercialCampus } from './commercial.js';
import { metroLayout } from './metro.js';
import { roadSettlements } from './fringe.js';
import { land, sheets } from './terrain.js';
import { climatePoint } from './relief.js';
import { rivers } from './drainage.js';
import { findSites, transport } from './network.js';
import { corridorIndex, clearOfCorridors } from './blocks.js';
import { splitBridges } from './topology.js';

const restrictedNames = [
  'Zone militaire de @',
  'Militärgebiet @',
  '@ Military Area',
  'Zona militar de @',
  '@ militärområde',
  '@ Military Area',
  '@演習場',
  '@军事区',
  '@ सैन्य क्षेत्र',
  'منطقة @ العسكرية',
  '@ সামরিক এলাকা',
  'Zona militar de @',
  'Kawasan Militer @',
  '@ فوجی علاقہ',
  'Военная зона @',
  '@ Askerî Bölgesi',
  'Area militare di @'
];
const regionalHost = t => !t.metro && roll(t.s, 271) < 0.118;
// A second, lower-priority host tier exists only in difficult hinterlands.
// The cheaper climate field screens candidates before any roads are built.
function outlyingHost(w, t) {
  if (t.metro || t.head || t.coast || t.population > 160000 || roll(t.s, 271) >= 0.307) return false;
  const { biome, height } = climatePoint(w, ...t.p, {});
  return height > 840 || ['alpine', 'tundra', 'upland', 'taiga', 'desert', 'dunes', 'rainforest'].includes(biome);
}
const campusReach = t => (t.metro ? 42100 : t.head ? 12800 : 17400);
const minimumRadius = t => (t.metro ? 14800 : t.head ? 0 : 3400);
const usableRoad = new Set(['primary', 'secondary', 'tertiary', 'unclassified']);
function headHost(w) {
  const sites = coastalPlaces(w).filter(t => t.head);
  return sites.find(t => t.port) || sites[0];
}
// Rural sites own disjoint catchments. In a metropolitan region the major city
// has priority over regional candidates. Coastal towns share a single airport.
function independentHost(w, t) {
  if (t.metro) return true;
  const outlying = !t.head && !regionalHost(t);
  if (outlying && !outlyingHost(w, t)) return false;
  const head = headHost(w);
  if (!t.head && head && dist2(t.p, head.p) < 34500 ** 2) return false;
  for (const q of findSites(w, centerBox(t.p, 71500), 0)) {
    if (q.id === t.id) continue;
    if (q.metro && dist2(q.p, t.p) < 67400 ** 2) return false;
    if (t.head || dist2(q.p, t.p) >= 37700 ** 2) continue;
    if (regionalHost(q) && (outlying || q.id < t.id)) return false;
    if (outlying && q.id < t.id && outlyingHost(w, q)) return false;
  }
  return true;
}
function recentered(t, plan) {
  const { u, v, p } = plan;
  const d = sub(t.p, p);
  return [Math.max(0, Math.abs(dot(d, u)) - plan.length / 2), Math.max(0, Math.abs(dot(d, v)) - plan.width / 2)];
}
function reserveOverlaps(items, ring, box = bounds(ring)) {
  return items.some(f => hits(f.box, box) && overlaps(f.p, ring));
}
// Never join a driveway to an elevated part of the source road. This must
// include crossings computed after placement, such as a motorway underpass.
function levelEntrance(street, gate, water, motorways) {
  const near = centerBox(gate, 1000);
  const local = f => hits(f.box, near);
  const parts = splitBridges([street], water.filter(local), near, motorways.filter(local));
  return parts.some(
    f => !f.tags.bridge && !f.tags.tunnel && f.p.some((p, i) => i && segDist2(gate, f.p[i - 1], p) < 1e-6)
  );
}
// Broad parcel relief can miss an intervening ridge. Test the actual
// alignment after layout, including each arm of a crossing field. These
// are world-building limits for earthwork on the ungraded terrain.
function runwayGround(w, campus, terrain) {
  const a = campus.aviation;
  if (!a?.runways) return true;
  const small = a.type === 'airstrip';
  let relief = 0;
  for (const f of campus.features) {
    if (f.tags.aeroway !== 'runway') continue;
    const start = f.p[0],
      end = f.p.at(-1);
    const length = dist(start, end);
    const limit = length * (small ? 0.036 : 0.025),
      rise = small ? 8 : 6;
    function suitable(a, b, fine) {
      const n = Math.ceil(length / (fine ? 44 : 96));
      let low = Infinity,
        high = -Infinity,
        previous,
        earlier;
      for (let i = 0; i <= n; i++) {
        const g = w.terrainAt(...lerp(a, b, i / n));
        if (g.water || g.ocean || g.biome === 'pond') return false;
        low = Math.min(low, g.elevation);
        high = Math.max(high, g.elevation);
        if (high - low > limit) return false;
        if (i && Math.abs(g.elevation - previous) > rise) return false;
        if (fine && i > 1 && Math.abs(g.elevation - earlier) > rise) return false;
        earlier = previous;
        previous = g.elevation;
      }
      relief = Math.max(relief, high - low);
      return true;
    }
    if (!suitable(start, end, false)) return false;
    // A narrow ridge can pass between the first samples, or catch just
    // one side of a broad passenger runway. Test centre and both edges.
    if (a.roles.includes('passenger')) {
      const edge = Number(f.tags.width) * 0.5,
        cross = normal(unit(sub(end, start)));
      for (const offset of [-edge, 0, edge])
        if (!suitable(add(start, cross, offset), add(end, cross, offset), true)) {
          terrain.constrained = true;
          return false;
        }
    }
  }
  a.context.runwayRelief = relief;
  return true;
}
export function facilityReservations(sites) {
  if (!sites.length) return null;
  const areas = sites.map(c => c.zone);
  return (ring, box) => reserveOverlaps(areas, ring, box);
}
function campusSites(w, t) {
  if (!independentHost(w, t)) return [];
  const limit = campusReach(t),
    b = centerBox(t.p, limit + 2800);
  const towns = findSites(w, pad(b, 8800), 2);
  const outlying = !t.metro && !t.head && !regionalHost(t);
  // An upland or desert town can still be part of a dense conurbation.
  // Rule that out before generating a whole district of approach roads.
  if (outlying && airportMarket(t, towns, []).settlements > 44) return [];
  const roads = transport(w, b, 2),
    buffers = [],
    planning = [],
    adjacent = [],
    parcels = new Grid(860);
  if (t.head) roads.push(...coastBelt(w).filter(f => f.kind === 'line'));
  // Two cities can share a hinterland. Include the full reach of nearby
  // metropolitan roads used by World.query, even if the neighbouring
  // city centre is outside this host's population and candidate windows.
  // Never ask for a neighbour's airports while placing our own.
  const peers = t.metro
    ? findSites(w, centerBox(t.p, limit + 55300), 0).filter(
        q => q.metro && q.id !== t.id && dist2(q.p, t.p) < (limit + 55300) ** 2
      )
    : [];
  const owns = peers.length ? p => peers.every(q => dist2(p, t.p) < dist2(p, q.p)) : null;
  if (t.metro) {
    for (const city of [t, ...peers]) {
      const m = metroLayout(w, city),
        ring = m.ground.planning;
      m.ribbon ??= roadSettlements(w, city, m.network, m.nearby);
      const lines = city === t ? roads : adjacent;
      lines.push(...m.network.filter(f => !f.tags.tunnel), ...m.ribbon.streets);
      planning.push(ring);
      buffers.push(line(city.id + '/metro-limit', ring.concat([ring[0]]), {}));
      for (const a of m.ribbon.blocks) parcels.add(a.box, a);
    }
  }
  const drainage = rivers(w, b, 14);
  const water = drainage.filter(f => f.tags.waterway || f.surface === 'basin');
  const banks = drainage.filter(f => f.surface === 'river');
  const market = airportMarket(t, towns, roads);
  if (outlying && market.railway && market.settlements > 22 && market.arterialLinks >= 5) return [];
  const approaches = adjacent.length ? roads.concat(adjacent) : roads;
  const motorways = approaches.filter(f => f.tags.highway === 'motorway');
  const roadById = new Map(roads.map(f => [f.id, f]));
  const corridor = corridorIndex([...approaches, ...water, ...buffers], b, 515);
  const nearby = new Grid(1900);
  for (const v of towns) if (!v.metro) nearby.add(centerBox(v.p, v.r * 1.65 + 190), v);
  const origin = t.head ? w.earth.head.at(-5250, 0) : t.p;
  const min = minimumRadius(t),
    candidates = [];
  for (const f of roads) {
    if (
      !usableRoad.has(f.tags.highway) ||
      f.id.includes('/artery') ||
      f.approach ||
      f.tags.access === 'private' ||
      f.tags.tunnel ||
      f.tags.bridge ||
      f.tags.motorroad === 'yes'
    )
      continue;
    for (let j = 1; j < f.p.length; j++) {
      const a = f.p[j - 1],
        q = f.p[j],
        r = dist2(a, q);
      if (r < 43 ** 2 || f.works?.[j]) continue;
      const p = lerp(a, q, 0.5),
        d = dist(p, t.p);
      if (d < min || d > limit - 1700) continue;
      if (t.head && dist2(p, origin) > 8500 ** 2) continue;
      const station = entranceStation(f.p, j);
      if (station === null) continue;
      const s = hash(f.id + '/' + station, t.s),
        dir = unit(sub(a, q));
      for (const side of [-1, 1]) {
        const u = side === 1 ? dir : sub([0, 0], dir);
        const cost =
          dist(p, origin) * 0.31 +
          roll(s, side + 13) * 3560 +
          (f.tags.highway === 'unclassified' ? 340 : 0) +
          (t.head ? Math.abs(dot(u, w.earth.head.v)) * 3200 : 0);
        candidates.push({ gate: p, u, v: normal(u), s, road: f.id, roadClass: f.tags.highway, cost });
      }
    }
  }
  candidates.sort((a, b) => a.cost - b.cost || a.s - b.s);
  const sites = [],
    reserved = [];
  let onIsland;
  function choose(kind, sizes) {
    const terrain = { constrained: false };
    const large = t.metro;
    const local = kind !== 'military' && kind !== 'aerodrome';
    // Large freight yards need a regional approach. Local fields favour
    // minor links, leaving the more valuable frontages for through traffic.
    const access = row => ['primary', 'secondary'].includes(row.roadClass);
    const rank = row => row.cost + (access(row) === (kind === 'cargo' || kind === 'heliport') ? 0 : 2400);
    const pool = local
      ? candidates.filter(row => kind !== 'cargo' || access(row)).sort((a, b) => rank(a) - rank(b))
      : candidates;
    for (const [length, width] of sizes) {
      // Keep the cape's existing mix of local fields and rescue sites.
      // Only extend its ladder for a lost passenger plot on rough ground.
      if (kind === 'aerodrome' && t.head && length < 1680 && !terrain.constrained) break;
      const reach = Math.hypot(length, width) * 0.5;
      const hub = kind === 'aerodrome' && length > 4500;
      // An exceptional parcel needs a strong existing road. If none of
      // the nearer approaches fit, continue with the ordinary size ladder.
      const rows = hub
        ? pool.filter(row => access(row) && dist2(row.gate, t.p) >= (min + 8500) ** 2).slice(0, 480)
        : pool;
      for (const row of rows) {
        const { u, v, gate } = row,
          s = local ? hash(kind, row.s) : row.s,
          approach = 110 + roll(s, 54) * (large ? 259 : 139);
        const p = add(gate, v, -(width * 0.5 + approach));
        const d = dist2(p, t.p);
        if (d < (min + reach) ** 2 || d > (limit - reach) ** 2 || land(w, ...p) < 0.014) continue;
        if (reserved.some(c => dist2(p, c.p) < (reach + 3100) ** 2)) continue;
        const plan = { ...row, s, p, length, width, large, kind, outlying };
        const ps = rectangle(p, u, length + 68, width + 84),
          box = bounds(ps);
        // Keep the full parcel and the approach on our side of every
        // inter-city bisector. Two independent plans cannot claim it.
        if (owns && (!ps.every(owns) || !owns(add(gate, u, -11)) || !owns(add(gate, u, 11)))) continue;
        if (
          nearby.test(pad(box, 120), q => {
            const [dx, dy] = recentered(q, plan);
            return dx * dx + dy * dy < (q.r * 1.6 + 145) ** 2 || dist2(q.p, gate) < (q.r * 1.59 + 175) ** 2;
          })
        )
          continue;
        if (planning.some(ring => contains(p, ring))) continue;
        if (!clearOfCorridors(ps, box, corridor) || w.formationsIn?.(box).length) continue;
        if (parcels.test(box, a => hits(a.box, box) && overlaps(ps, a.ps))) continue;
        const roadEnd = add(p, v, width * 0.5 + 14);
        const link = rectangle(lerp(gate, roadEnd, 0.59), u, 22, approach - 44);
        if (!clearOfCorridors(link, bounds(link), corridor)) continue;
        if (parcels.test(pad(bounds(link), 32), a => overlaps(link, a.ps))) continue;
        // The terrain check includes the full runway strip and its ends.
        const samples = [];
        let valid = true;
        for (let k = -5; k <= 5 && valid; k++)
          for (let l = -2; l <= 2; l++) {
            const q = add(add(p, u, (length * k) / 10), v, (width * l) / 4);
            if (land(w, ...q) < 0.003) {
              valid = false;
              break;
            }
            if (k % 5 === 0 && l % 2 === 0) samples.push(w.terrainAt(...q).elevation);
          }
        const rise = Math.max(...samples) - Math.min(...samples);
        if (!valid || rise > (hub ? 55 : local ? Math.min(84, 0.05 * length) : large ? 109 : 91)) continue;
        if (Math.min(...samples) > 3500) continue;
        if (kind !== 'military') {
          plan.context = airfieldContext(w, t, plan, market, roads, rise);
          if (plan.context.floodRisk > 0.56) continue;
          if (kind === 'aerodrome' && !large && (market.port || t.head || plan.context.coastal)) {
            onIsland ??= islandMarket(t, (x, y) => land(w, x, y));
            plan.context.island = onIsland(p);
          }
          if (local) {
            const places = towns.filter(q => q.id !== t.id && !reserved.some(c => c.locality?.id === q.id));
            plan.locality = places.sort((a, b) => dist2(p, a.p) - dist2(p, b.p))[0] || {
              l: t.l,
              name: placeName(t.l, hash(kind, t.s))
            };
          }
        }
        const spec = kind === 'aerodrome' && passengerProgramme(t, plan);
        if (spec.offset && spec.size !== 'mega') {
          // Prefer the flatter half for the longer end or angled wing.
          // Columns run left to right and the wing starts at negative
          // local x. Mirror it if the relief rises more on the left.
          const range = points => Math.max(...points) - Math.min(...points);
          const excess = range(samples.slice(3)) - range(samples.slice(0, 6));
          if (Math.abs(excess) > 9) plan.longSide = Math.sign(excess);
        }
        let campus = local
          ? compactAirfield(t, plan)
          : spec.offset
            ? commercialCampus(t, plan, spec)
            : buildCampus(t, plan, spec);
        if (!runwayGround(w, campus, terrain)) {
          if (!spec.offset) continue;
          // Moving the angled wing out towards the edge of the tested
          // plot sometimes clears a ridge. Try that alignment once, then
          // fall back to the conventional programme on this same parcel.
          campus = commercialCampus(t, plan, spec, true);
          if (!runwayGround(w, campus, terrain)) {
            if (hub) continue;
            campus = buildCampus(t, plan, passengerProgramme(t, plan, true));
            if (!runwayGround(w, campus, terrain)) continue;
          }
        }
        if (kind !== 'military') {
          // The projection of a dry road onto a dry field may cut a small
          // pond. Reserve the whole approach against the visible coast and
          // actual channel banks, including the join on the source road.
          const spur = rectangle(lerp(gate, roadEnd, 0.5), u, 16, approach);
          const scope = bounds(ps.concat(spur));
          const street = roadById.get(row.road);
          if (!clearOfCorridors(spur, bounds(spur), corridor, { street, p: gate }) ||
              w.formationsIn?.(bounds(spur)).length) continue;
          const wet = sheets(w, scope, 14, 'sea').concat(
            banks.filter(f => hits(f.box, scope)).map(f => ({ ...f, surface: 'basin' }))
          );
          if (wet.length) {
            const shoreline = corridorIndex(wet, scope, 590);
            if (!clearOfCorridors(ps, box, shoreline) || !clearOfCorridors(spur, bounds(spur), shoreline))
              continue;
          }
          if (land(w, ...gate) <= 0.001 || w.watercourseAt(...gate)?.bankDistance < 20) continue;
          if (!levelEntrance(street, gate, water.concat(wet.filter(f => f.tags.water === 'pond')), motorways))
            continue;
        }
        sites.push(campus);
        reserved.push(plan);
        return true;
      }
    }
    return false;
  }
  if (outlying) {
    choose('airstrip', [
      [1010, 273],
      [776, 225],
      [532, 184]
    ]);
    return sites;
  }
  const primary = t.metro || t.head || roll(t.s, 272) < 0.68;
  if (primary && candidates.length) {
    choose(
      'aerodrome',
      t.metro
        ? [
            ...(majorCatchment(market) ? [[4760, 2370]] : []),
            [4090, 1710],
            [3680, 1440],
            [3160, 1270],
            [2770, 1080],
            [2360, 910]
          ]
        : t.head
          ? [
              [2570, 908],
              [2170, 790],
              [1680, 710],
              [1420, 598],
              [1190, 520]
            ]
          : [
              [2660, 960],
              [2140, 847],
              [1850, 742],
              // A short commuter field can still fit an upland settlement
              // after all of the larger regional plots fail the grade test.
              [1420, 598],
              [1190, 520]
            ].slice(market.catchment < 95000 ? 2 : market.catchment < 180000 ? 1 : 0)
    );
  }
  if ((t.metro && !t.coast) || !primary)
    choose('military', [
      [2030, 1470],
      [1540, 1320],
      [1270, 970],
      [961, 737]
    ]);
  const served = sites.some(site => site.terminal);
  const role = !served && !market.railway ? 'airstrip' : localAviation(t, market);
  // Recovering a compact passenger site should still leave the cape's
  // emergency role eligible for its own separate parcel.
  const rescue = t.head && role === 'heliport' && reserved.some(c => c.kind === 'aerodrome' && c.length < 1680);
  if (candidates.length && (!served || t.metro || rescue || roll(t.s, 802) < 0.46)) {
    const addField = kind => choose(kind, airfieldEnvelopes(t, kind, market));
    const first = addField(role);
    if (!first && role !== 'airstrip') addField('airstrip');
    if (first && t.metro && market.catchment > 10500000) addField(localAviation(t, market, role));
  }
  if (t.head || t.coast) {
    const water = waterAirfield(w, t, towns, approaches, market, min, limit, owns);
    if (water) sites.push(water);
  }
  return sites;
}
export function facilitiesFor(w, t) {
  return w.campuses.get(t.id, () => campusSites(w, t));
}
function facilityHosts(w, b) {
  const hosts = findSites(w, pad(b, 42200), 0);
  const head = headHost(w);
  if (head && hits(centerBox(head.p, 12900), b)) hosts.push(head);
  const eligible = [];
  for (const t of hosts) {
    if (!hits(centerBox(t.p, campusReach(t)), b)) continue;
    if (!(t.metro || t.head || regionalHost(t) || outlyingHost(w, t))) continue;
    const radius = minimumRadius(t);
    if (
      radius &&
      Math.max((b[0] - t.p[0]) ** 2, (b[2] - t.p[0]) ** 2) + Math.max((b[1] - t.p[1]) ** 2, (b[3] - t.p[1]) ** 2) <
        radius * radius
    )
      continue;
    eligible.push(t);
  }
  return eligible;
}
export function facilitiesIn(w, b) {
  const sites = [];
  for (const t of facilityHosts(w, b)) {
    for (const c of facilitiesFor(w, t)) if (hits(c.box, b)) sites.push(c);
  }
  return sites;
}
// Campus centres and terminal doors both lie in the host's annulus.
// A host beyond the current farthest match cannot improve a complete
// result. Keep equal distances so IDs still decide ties. Don't build
// the campus, runways and access routes until the lower bound passes.
export function* nearestFacilities(w, origin, radius, cutoff) {
  const b = centerBox(origin, radius);
  const queue = facilityHosts(w, b).map(t => {
    const distance = dist(t.p, origin);
    return { t, lower: Math.max(0, distance - campusReach(t), minimumRadius(t) - distance) };
  });
  queue.sort((a, b) => a.lower - b.lower);
  for (const { t, lower } of queue) {
    if (lower > cutoff() + 0.001) break;
    for (const site of facilitiesFor(w, t)) if (hits(site.box, b)) yield site;
  }
}
function buildCampus(t, plan, spec) {
  const { kind, p, gate, u, v, length, width, s } = plan,
    airport = kind === 'aerodrome';
  const id = t.id + '/' + kind,
    w = length * 0.5,
    h = width * 0.5,
    randomizer = random(s);
  const at = (x, y) => add(add(p, u, x), v, y);
  const relative = (x, y) => at(x * w, y * h);
  const local = ps => ps.map(([x, y]) => relative(x, y));
  const wide = spec && spec.bays >= 6;
  const midfield = airport && spec.terminal === 'midfield';
  const approach = dist(gate, p);
  const tongue = (approach - 18) / h;
  const boundary = midfield
    ? local([
        [-0.997, -0.89],
        [-0.943, -0.988],
        [-0.24, -0.963],
        [0.52, -1],
        [0.938, -0.977],
        [1, -0.88],
        [0.981, -0.27],
        [0.996, 0.414],
        [0.986, 0.89],
        [0.913, 0.979],
        [0.45, 0.986],
        [7.8 / w, 0.99],
        [7.8 / w, tongue],
        [-7.8 / w, tongue],
        [-7.8 / w, 0.994],
        [-0.132, 0.994],
        [-0.28, 0.958],
        [-0.91, 0.973],
        [-0.993, 0.845],
        [-0.978, -0.12]
      ])
    : airport
      ? local([
          [-1, -0.89],
          [-0.948, -0.99],
          [-0.25, randomizer(-1, -0.948)],
          [randomizer(0.08, 0.45), -1],
          [0.95, randomizer(-0.99, -0.948)],
          [1, -0.85],
          [0.976, randomizer(0.28, 0.41)],
          [wide ? 0.77 : 0.71, 0.34],
          [0.715, randomizer(0.75, 0.89)],
          [randomizer(0.39, 0.62), 0.78],
          [0.38, randomizer(0.925, 1)],
          [0.09, randomizer(0.93, 0.99)],
          [-0.17, 1],
          [-0.43, 0.95],
          [-0.5, randomizer(0.75, 0.94)],
          [wide ? -0.79 : -0.71, 0.72],
          [-0.73, randomizer(0.32, 0.48)],
          [-0.98, 0.29]
        ])
      : local(
          [
            [-0.94, -0.83],
            [-0.28, -0.94],
            [-0.13, -0.74],
            [0.15, -0.8],
            [0.16, -0.95],
            [0.93, -0.89],
            [0.94, -0.43],
            [0.77, -0.31],
            [0.97, 0.17],
            [0.77, 0.63],
            [0.41, 0.69],
            [0.26, 0.99],
            [-0.19, 0.9],
            [-0.35, 0.67],
            [-0.96, 0.77],
            [-0.92, 0.38],
            [-0.76, 0.28],
            [-0.99, -0.19]
          ].map(([x, y]) => [x + randomizer(-0.053, 0.053), y + randomizer(-0.044, 0.044)])
        );
  if (!airport) {
    const name = placePhrase(t.l, restrictedNames[t.l], placeName(t.l, hash(id, t.s)));
    const tags = { landuse: 'military', access: 'private', name, ['name:' + languages[t.l].code]: name };
    const zone = polygon(id, boundary, tags, { surface: 'campus' });
    return { id, kind, name, p, zone, features: [zone], roads: [], host: t.id, box: zone.box };
  }
  const site = aviationSite(t, plan, boundary, spec);
  const { name, features, roads } = site;
  const { biome } = plan.context;
  const areaFeature = (suffix, ps, tags, detail = 12) =>
    features.push(polygon(id + '/' + suffix, ps, tags, { detail }));
  const flight = (suffix, ps, tags, detail) => features.push(line(id + '/' + suffix, ps, tags, { detail }));
  const groundRoad = (suffix, ps, attrs = {}, detail) =>
    roads.push(
      line(
        id + '/' + suffix,
        ps,
        { highway: 'service', surface: 'asphalt', maxspeed: '30', ...attrs },
        detail && { detail }
      )
    );
  const dual = spec.configuration !== 'single';
  const runwayWidth = dual ? (spec.stands >= 12 ? 60 : 52) : w > 1100 ? 42 : 34;
  const heading = Math.round((Math.atan2(u[0], -u[1]) * 18) / Math.PI);
  const ref = n => String((n + 36) % 36 || 36).padStart(2, '0');
  // A shared station table keeps turnoffs connected to both centre lines.
  const station = 0.55 + roll(s, 721) * 0.053;
  const stations = [-0.86, -station, -0.46, -0.23, 0, 0.23, 0.46, station, 0.86];
  const taxiWidth = dual ? 23 : 18;
  const tw = (suffix, ps, ref) =>
    flight('taxi/' + suffix, ps, { aeroway: 'taxiway', ref, surface: 'asphalt', width: String(taxiWidth) }, 12);
  const apronShift = midfield ? 0.59 : 0;
  const taxiLevel = midfield ? 0.14 : 0.195;
  const levels = midfield
    ? [-0.69 - roll(s, 722) * 0.039, 0.681 + roll(s, 723) * 0.034]
    : dual
      ? [-0.703 + roll(s, 722) * 0.077, -0.11 + roll(s, 723) * 0.068]
      : [-0.56 + roll(s, 722) * 0.26];
  const crossways = midfield ? [-0.73] : [-station, 0, station];
  const exits = [0, 2, 4, 6, 8].filter(
    k => spec.stands >= 12 || k % 4 === 0 || roll(s, 942 + k) < (dual ? 0.7 : 0.35)
  );
  // Fill the intervening ground using pavement widths in metres. Leave
  // shoulders along each runway and extra space beside angled turnoffs.
  const cover = ['desert', 'dunes'].includes(biome) ? { natural: 'sand' } : { landuse: 'grass' };
  const runwayGap = (runwayWidth / 2 + 9) / h,
    taxiGap = (taxiWidth / 2 + 6) / h;
  function infield(band, top, bottom, cuts, angled = false) {
    const edges = [-0.946, ...cuts, midfield && top > 0 ? 0.912 : 0.946];
    for (let i = 1; i < edges.length; i++) {
      const gap = x => (taxiWidth / 2 + 5) / w + (angled && (x === stations[0] || x === stations[8]) ? 0.046 : 0);
      const left = edges[i - 1] + gap(edges[i - 1]),
        right = edges[i] - gap(edges[i]);
      const corner = Math.min(randomizer(10, 26), (right - left) * w * 0.28, (bottom - top) * h * 0.26);
      if (corner < 4) continue;
      const dx = corner / w,
        dy = corner / h;
      const ring = local([
        [left + dx, top],
        [right - dx, top],
        [right, top + dy],
        [right, bottom - dy],
        [right - dx, bottom],
        [left + dx, bottom],
        [left, bottom - dy],
        [left, top + dy]
      ]);
      features.push(
        polygon(id + '/infield/' + band + '-' + i, ring, { ...cover }, { detail: 12, surface: 'infield' })
      );
    }
  }
  infield('edge', -0.917, levels[0] - runwayGap, []);
  for (const [idx, y] of levels.entries()) {
    const d = idx === 0 ? 'L' : 'R',
      opposite = idx === 0 ? 'R' : 'L',
      number = ref(heading) + (dual ? d : '') + '/' + ref(heading + 18) + (dual ? opposite : '');
    const start = -0.91 - roll(s, 735 + idx) * 0.027,
      finish = 0.91 + roll(s, 737 + idx) * 0.027;
    const shorter = idx === 1 && spec.configuration === 'staggered_parallel';
    const inset = shorter ? 0.135 + roll(s, 739) * 0.035 : 0;
    const insetLeft = !midfield && roll(s, 740) < 0.5;
    const left = start + (insetLeft ? inset : 0),
      right = finish - (insetLeft ? 0 : inset);
    stations[0] = left + 0.055;
    stations[8] = right - 0.055;
    const xs = [left, ...stations, right];
    flight(
      'runway/' + idx,
      xs.map(x => relative(x, y)),
      { aeroway: 'runway', ref: number, width: String(runwayWidth), surface: spec.surface },
      9
    );
    const parallel = midfield ? (idx ? 0.452 : taxiLevel - apronShift) : dual && idx === 0 ? -0.41 : taxiLevel;
    const cuts = exits.map(k => stations[k]);
    if (idx === 1 && !midfield) cuts.push(crossways[0], crossways[2]);
    infield(
      idx,
      Math.min(y + runwayGap, parallel + taxiGap),
      Math.max(y - runwayGap, parallel - taxiGap),
      cuts.sort((a, b) => a - b),
      true
    );
    if (midfield && idx === 1) {
      infield('middle', 0.349, parallel - taxiGap, crossways);
      infield('south', y + runwayGap, 0.871, []);
    } else if (!midfield && dual && idx === 0)
      infield('middle', parallel + taxiGap, levels[1] - runwayGap, crossways);
    const letter = idx === 0 ? 'A' : 'B';
    const lane = stations.map((x, i) => relative(x + (i === 0 ? 0.046 : i === 8 ? -0.046 : 0), parallel));
    if (midfield) lane.splice(1, 0, relative(crossways[0], parallel));
    tw(letter, lane, letter);
    for (const [j, k] of exits.entries()) {
      const x = stations[k],
        bend = k === 0 ? 0.046 : k === 8 ? -0.046 : 0;
      tw(
        letter + j,
        local([
          [x, y],
          [x, (y + parallel) * 0.5],
          [x + bend, parallel]
        ]),
        letter + (j + 1)
      );
    }
  }
  if (midfield) {
    // The western link joins the taxiways clear of all public ground.
    const x = crossways[0];
    tw(
      'cross0',
      local([
        [x, taxiLevel - apronShift],
        [x, 0.452]
      ]),
      'C1'
    );
  } else if (dual)
    for (const [j, x] of crossways.entries()) {
      const path = [
        [x, -0.41],
        [x, levels[1]]
      ];
      // At the central junction, B3 already owns the strip past the second runway.
      if (!exits.some(k => stations[k] === x)) path.push([x, taxiLevel]);
      tw('cross' + j, local(path), 'C' + (j + 1));
    }
  // A shared frontage can occupy more of one end. Size and translate the
  // entire apron, public loop, parking and workshop rows together, leaving
  // the existing taxiway junctions and the source road in place.
  const scale =
    !midfield && wide && (plan.context.railNearby || plan.context.port) ? 0.81 + 0.18 * roll(s, 949) : 1;
  const bias = spec.bays < 6 ? 0 : spec.roles.includes('cargo') ? -1 : Math.floor(3 * roll(s, 950)) - 1;
  const shift = (bias || (roll(s, 951) < 0.5 ? -1 : 1)) * (1 - scale) * 0.63;
  const yard = (x, y) => relative(y === taxiLevel ? x : x * scale + shift, y - apronShift);
  const yardRing = points => points.map(([x, y]) => yard(x, y));
  // Extend one concrete apron right to the maintenance fronts. The rear
  // lane and its driveways use the opposite face of each building.
  const rowSize = side => spec.bays / 2 + side * bias;
  const hangars = [];
  for (const side of [-1, 1]) {
    const count = rowSize(side);
    const spacing = 0.276 / count;
    for (let i = 0; i < count; i++)
      hangars.push(side * (0.355 + spacing * (i + 0.43 + 0.14 * roll(s, 751 + i + side * 6))));
  }
  hangars.sort((a, b) => a - b);
  const front = 0.5325;
  const { face, positions, span } = passengerFacade(spec, s);
  const apron = yardRing([
    [-0.66, 0.258],
    [0.66, 0.258],
    [0.66, front],
    [span + 0.018, front],
    [span + 0.012, face.at(-1)[1] - 0.012],
    ...face.map(([x, y]) => [x, y - 0.012]).reverse(),
    [-span - 0.012, face[0][1] - 0.012],
    [-span - 0.018, front],
    [-0.66, front]
  ]);
  areaFeature('apron', apron, { aeroway: 'apron', surface: 'concrete' }, 11);
  const accesses = spec.stands < 7 ? [-0.46, 0, 0.46] : [-0.46, -0.23, 0, 0.23, 0.46];
  // Merge near-coincident approaches before any line is emitted. Two
  // independently rounded vertices can collapse to one in geographic XML.
  const joins = [...hangars, ...positions.map(p => p.lead)];
  for (const [i, x] of accesses.entries()) {
    const arrival = joins.find(q => Math.abs(x - q) * w < taxiWidth * 0.7) ?? x;
    if (arrival === x) joins.push(x);
    tw(
      'apron' + i,
      yardRing([
        [x, taxiLevel],
        [arrival, 0.36]
      ]),
      'P' + (i + 1)
    );
  }
  const junctions = joins.sort((a, b) => a - b);
  tw('apron', yardRing(junctions.map(x => [x, 0.36])), 'P');
  const terminal = yardRing([
    ...face,
    [span, 0.65],
    [0.09, 0.65],
    [0.09, 0.714],
    [0, 0.714],
    [-0.094, 0.714],
    [-0.094, 0.65],
    [-span, 0.65]
  ]);
  areaFeature(
    'terminal',
    terminal,
    {
      aeroway: 'terminal',
      building: 'transportation',
      ref: '1',
      'building:levels': String(spec.stands >= 12 ? 4 : dual ? 3 : spec.stands >= 7 ? 2 : 1),
      'roof:shape': plan.context.temperature < 0.25 ? 'gabled' : 'flat'
    },
    12
  );
  for (const [i, { x, y, lead, gate }] of positions.entries()) {
    const ref = String(i + 1);
    flight(
      'stand/' + ref,
      yardRing([
        [lead, 0.36],
        [x, 0.39],
        [x, y]
      ]),
      { aeroway: 'parking_position', ref },
      15
    );
    features.push(
      point(
        id + '/gate' + ref,
        yard(x, gate),
        { aeroway: 'gate', ref },
        {
          detail: 16,
          terminalId: id + '/terminal',
          standId: id + '/stand/' + ref
        }
      )
    );
  }
  const backLane = 0.675;
  for (const [i, x] of hangars.entries()) {
    const cargo = spec.roles.includes('cargo') && i < 2;
    const token = cargo ? 'warehouse' + i : 'hangar' + i;
    const depth = 0.088 + roll(s, 775 + i) * 0.033;
    const breadth = scale * Math.min(0.135, (0.276 / rowSize(Math.sign(x))) * (0.65 + roll(s, 783 + i) * 0.18));
    const ring = rectangle(yard(x, front + depth / 2), u, w * breadth, h * depth);
    const door = lerp(ring[2], ring[3], 0.5);
    const threshold = yard(x, front);
    ring.splice(3, 0, door);
    ring.splice(1, 0, threshold);
    flight(
      'taxi/' + token,
      [yard(x, 0.36), threshold],
      {
        aeroway: 'taxiway',
        ref: (cargo ? 'F' : 'H') + (i + 1),
        width: String(taxiWidth),
        surface: 'concrete',
        access: 'private'
      },
      13
    );
    areaFeature(
      token,
      ring,
      {
        ...(cargo ? { building: 'warehouse' } : { building: 'hangar', aeroway: 'hangar' }),
        'roof:shape': cargo || i % 2 ? 'gabled' : 'round',
        'building:material': 'metal'
      },
      13
    );
    features.push(
      point(
        id + '/' + token + '/airside',
        threshold,
        { entrance: 'yes', door: 'sliding', access: 'private', foot: 'no' },
        { detail: 13, entranceFor: id + '/' + token }
      )
    );
    features.push(
      point(id + '/' + token + '/door', door, { entrance: 'service', access: 'private' }, { detail: 16 })
    );
    groundRoad(token + '/drive', [yard(x, backLane), door], { access: 'private', service: 'driveway' }, 13);
  }
  const lots = [-0.247, 0.243];
  for (const [i, x] of lots.entries()) {
    areaFeature(
      'parking' + i,
      rectangle(yard(x, 0.798), u, w * 0.175 * scale, h * 0.142),
      { amenity: 'parking', parking: 'surface', access: 'customers' },
      13
    );
  }
  // The access road begins on the exact segment that was used to site the field.
  const mid = yard(0, 0.86),
    drop = yard(0, 0.751);
  // Reach the middle from the other end of the field. No artificial
  // tunnel, level crossing or airside road connection is required.
  const entry = midfield
    ? local([
        [0, 0.974],
        [0.024, 0.94],
        [0.85, 0.94],
        [0.915, 0.9],
        [0.952, 0.846],
        [0.965, 0.747],
        [0.965, 0.423],
        [0.946, 0.356],
        [0.898, 0.318],
        [0.075, 0.318],
        [0.022, 0.302]
      ])
    : [yard(0, 0.92)];
  if (midfield) {
    // Long perimeter approaches reserve a second boarding point near the
    // regional road. The stops have physical access, no invented service.
    const junction = at(0, approach - 38);
    const platform = at(5.8, approach - 38);
    entry.unshift(junction);
    roads.push(
      line(
        id + '/gateway-walk',
        [junction, platform],
        { highway: 'footway', surface: 'paving_stones' },
        { detail: 13 }
      )
    );
    features.push(
      point(
        id + '/gateway-bus',
        platform,
        { highway: 'bus_stop', public_transport: 'platform', bus: 'yes', name, local_ref: 'A' },
        { detail: 15 }
      )
    );
  }
  groundRoad('entrance', [gate, ...entry, mid], {
    highway: 'tertiary',
    name: streetName(t.l, hash(id), true, name),
    lanes: '2',
    maxspeed: '50'
  });
  groundRoad(
    'forecourt',
    [
      mid,
      ...yardRing([
        [-0.104, 0.86],
        [-0.132, 0.83],
        [-0.132, 0.825],
        [-0.132, 0.781],
        [-0.104, 0.751],
        [-0.079, 0.751]
      ]),
      drop,
      ...yardRing([
        [0.079, 0.751],
        [0.104, 0.751],
        [0.132, 0.79],
        [0.132, 0.825],
        [0.132, 0.83],
        [0.104, 0.86]
      ]),
      mid
    ],
    { oneway: 'yes' }
  );
  for (const sign of [-1, 1]) {
    // Turn off the public loop before the car park. Each service road
    // follows the strip between the apron and parking, then turns behind
    // its own row of hangars. The airside taxiways stay independent.
    const row = hangars.filter(x => sign * x > 0).sort((a, b) => sign * (a - b));
    groundRoad(
      'hangar-lane' + sign,
      yardRing([
        [sign * 0.104, 0.751],
        [sign * 0.109, 0.729],
        [sign * 0.121, 0.711],
        [sign * 0.139, 0.705],
        [sign * 0.337, 0.705],
        [sign * 0.354, 0.699],
        [sign * 0.368, 0.681],
        ...row.map(x => [x, backLane])
      ]),
      { access: 'private' },
      13
    );
  }
  // A fixed kerb offset also fits the shorter regional forecourt.
  const door = yard(0, 0.714),
    kerb = 0.751 - 4.6 / h,
    junction = yard(0, kerb),
    bus = yard(0.037, kerb);
  const footway = { highway: 'footway', surface: 'paving_stones' };
  roads.push(
    line(id + '/walk', [door, junction, drop], { ...footway }, { detail: 13 }),
    line(id + '/platform-walk', [junction, bus], { ...footway, footway: 'sidewalk' }, { detail: 13 })
  );
  // A pedestrian spine on the public side of the access aisles avoids the
  // private hangar turnoffs. Both crossings have matching forecourt nodes.
  for (const [i, x] of lots.entries()) {
    const sign = Math.sign(x),
      tag = { service: 'parking_aisle' },
      count = h * 0.142 > 72 ? Math.ceil((w * 0.175) / 44) : 0,
      walk = [
        sign < 0 ? junction : bus,
        ...yardRing([
          [sign * 0.079, kerb],
          [sign * 0.079, 0.751],
          [sign * 0.079, 0.807],
          [sign * 0.087, 0.825],
          [sign * 0.132, 0.825]
        ])
      ],
      main = [yard(sign * 0.132, 0.798)];
    if (count) {
      // Leave turning room on both edges and share each junction exactly.
      for (let j = 0; j < count; j++) {
        const cx = x + sign * 0.175 * ((j + 0.5) / count - 0.5),
          road = yard(cx, 0.798),
          path = yard(cx, 0.825);
        main.push(road);
        walk.push(path);
        groundRoad(
          'aisle' + sign + '/row' + j,
          [yard(cx, 0.727 + 6 / h), road, path, yard(cx, 0.869 - 6 / h)],
          tag,
          13
        );
      }
    } else {
      const middle = yard(sign * 0.244, 0.798);
      main.push(middle, yard(sign * 0.305, 0.798));
      walk.push(yard(sign * 0.244, 0.825), middle);
    }
    groundRoad('aisle' + sign, main, tag);
    roads.push(line(id + '/parking' + i + '/walk', walk, { ...footway }, { detail: 13 }));
  }
  features.push(
    point(id + '/terminal/door', door, { entrance: 'main' }, { detail: 16 }),
    point(
      id + '/bus',
      bus,
      {
        highway: 'bus_stop',
        public_transport: 'platform',
        bus: 'yes',
        name,
        ...(midfield ? { local_ref: 'B' } : {})
      },
      { detail: 15 }
    )
  );
  site.terminal = yard(0, 0.631);
  site.box = bounds([...boundary, gate]);
  return completeAviation(site, plan, spec, drop, door);
}
