// Civil aerodromes and restricted land are planned before individual farms.
// Each host searches a fixed area. Results are independent of tile order, zoom
// and the current camera. Nothing in this file comes from real-world sites.
import {
  add,
  sub,
  normal,
  unit,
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
import { labelled, languages, placePhrase } from './languages.js';
import { coastBelt, coastalPlaces } from './coast.js';
import { metroLayout } from './metro.js';
import { roadSettlements } from './fringe.js';
import { land } from './terrain.js';
import { rivers } from './drainage.js';
import { findSites, transport } from './network.js';
import { corridorIndex, clearOfCorridors } from './blocks.js';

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
  if (!t.head && !regionalHost(t)) return false;
  const head = headHost(w);
  if (!t.head && head && dist2(t.p, head.p) < 34500 ** 2) return false;
  for (const q of findSites(w, centerBox(t.p, 71500), 0)) {
    if (q.id === t.id) continue;
    if (q.metro && dist2(q.p, t.p) < 67400 ** 2) return false;
    if (!t.head && regionalHost(q) && q.id < t.id && dist2(q.p, t.p) < 37700 ** 2) return false;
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
  const roads = transport(w, b, 2),
    buffers = [],
    parcels = new Grid(860);
  if (t.head) roads.push(...coastBelt(w).filter(f => f.kind === 'line'));
  if (t.metro) {
    const m = metroLayout(w, t),
      ring = m.ground.planning;
    m.ribbon ??= roadSettlements(w, t, m.network, m.nearby);
    roads.push(...m.network.filter(f => !f.tags.tunnel), ...m.ribbon.streets);
    buffers.push(line('metro-limit', ring.concat([ring[0]]), {}));
    for (const a of m.ribbon.blocks) parcels.add(a.box, a);
  }
  const water = rivers(w, b, 14).filter(f => f.tags.waterway || f.surface === 'basin');
  const corridor = corridorIndex([...roads, ...water, ...buffers], b, 515);
  const nearby = new Grid(1900);
  for (const v of towns) if (!v.metro) nearby.add(centerBox(v.p, v.r * 1.65 + 190), v);
  const origin = t.head ? w.earth.head.at(-5250, 0) : t.p;
  const min = minimumRadius(t),
    candidates = [];
  for (const f of roads) {
    if (!usableRoad.has(f.tags.highway) || f.id.includes('/artery') || f.approach) continue;
    for (let j = 1; j < f.p.length; j++) {
      const a = f.p[j - 1],
        q = f.p[j],
        r = dist2(a, q);
      if (r < 43 ** 2) continue;
      const p = lerp(a, q, 0.5),
        d = dist(p, t.p);
      if (d < min || d > limit - 1700) continue;
      if (t.head && dist2(p, origin) > 8500 ** 2) continue;
      const s = hash(f.id + '/' + j, t.s),
        dir = unit(sub(a, q));
      for (const side of [-1, 1]) {
        const u = side === 1 ? dir : sub([0, 0], dir);
        const cost =
          dist(p, origin) * 0.31 +
          roll(s, side + 13) * 3560 +
          (f.tags.highway === 'unclassified' ? 340 : 0) +
          (t.head ? Math.abs(dot(u, w.earth.head.v)) * 3200 : 0);
        candidates.push({ gate: p, u, v: normal(u), s, road: f.id, cost });
      }
    }
  }
  candidates.sort((a, b) => a.cost - b.cost || a.s - b.s);
  const sites = [],
    reserved = [];
  function choose(kind, sizes) {
    const large = t.metro;
    for (const [length, width] of sizes) {
      const reach = Math.hypot(length, width) * 0.5;
      for (const row of candidates) {
        const { u, v, s, gate } = row,
          approach = 110 + roll(s, 54) * (large ? 259 : 139);
        const p = add(gate, v, -(width * 0.5 + approach));
        const d = dist2(p, t.p);
        if (d < (min + reach) ** 2 || d > (limit - reach) ** 2 || land(w, ...p) < 0.014) continue;
        if (reserved.some(c => dist2(p, c.p) < (reach + 3100) ** 2)) continue;
        const plan = { ...row, p, length, width, large, kind };
        const ps = rectangle(p, u, length + 68, width + 84),
          box = bounds(ps);
        if (
          nearby.test(pad(box, 120), q => {
            const [dx, dy] = recentered(q, plan);
            return dx * dx + dy * dy < (q.r * 1.6 + 145) ** 2 || dist2(q.p, gate) < (q.r * 1.59 + 175) ** 2;
          })
        )
          continue;
        if (t.metro && contains(p, metroLayout(w, t).ground.planning)) continue;
        if (!clearOfCorridors(ps, box, corridor)) continue;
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
        if (!valid || Math.max(...samples) - Math.min(...samples) > (large ? 109 : 91)) continue;
        if (Math.min(...samples) > 3500) continue;
        const campus = buildCampus(t, plan, w.terrainAt(...p).biome);
        sites.push(campus);
        reserved.push(plan);
        return true;
      }
    }
    return false;
  }
  const primary = t.metro || t.head || roll(t.s, 272) < 0.68;
  if (primary && candidates.length) {
    choose(
      'aerodrome',
      t.metro
        ? [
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
              [1680, 710]
            ]
          : [
              [2660, 960],
              [2140, 847],
              [1850, 742]
            ]
    );
  }
  if ((t.metro && !t.coast) || !primary)
    choose('military', [
      [2030, 1470],
      [1540, 1320],
      [1270, 970],
      [961, 737]
    ]);
  return sites;
}
export function facilitiesFor(w, t) {
  return w.campuses.get(t.id, () => campusSites(w, t));
}
export function facilitiesIn(w, b) {
  const hosts = findSites(w, pad(b, 42200), 0);
  const head = headHost(w);
  if (head && hits(centerBox(head.p, 12900), b)) hosts.push(head);
  const sites = [];
  for (const t of hosts) {
    if (!(t.metro || t.head || regionalHost(t)) || !hits(centerBox(t.p, campusReach(t)), b)) continue;
    const radius = minimumRadius(t);
    if (
      radius &&
      Math.max((b[0] - t.p[0]) ** 2, (b[2] - t.p[0]) ** 2) + Math.max((b[1] - t.p[1]) ** 2, (b[3] - t.p[1]) ** 2) <
        radius * radius
    )
      continue;
    for (const c of facilitiesFor(w, t)) if (hits(c.box, b)) sites.push(c);
  }
  return sites;
}
function buildCampus(t, plan, biome) {
  const { kind, p, gate, u, v, length, width, s } = plan,
    airport = kind === 'aerodrome';
  const id = t.id + '/' + kind,
    w = length * 0.5,
    h = width * 0.5,
    randomizer = random(s);
  const at = (x, y) => add(add(p, u, x), v, y);
  const relative = (x, y) => at(x * w, y * h);
  const local = ps => ps.map(([x, y]) => relative(x, y));
  const name = airport
    ? labelled(t.l, 'airport', t.name)
    : placePhrase(t.l, restrictedNames[t.l], placeName(t.l, hash(id, t.s)));
  const tags = airport
    ? { aeroway: 'aerodrome', 'aerodrome:type': t.metro ? 'international' : 'regional', name }
    : { landuse: 'military', access: 'private', name };
  tags['name:' + languages[t.l].code] = name;
  const boundary = airport
    ? local([
        [-1, -0.92],
        [-0.96, -1],
        [-0.25, -0.95],
        [0.21, -1],
        [0.94, -0.96],
        [1, -0.82],
        [0.98, 0.29],
        [0.74, 0.31],
        [0.71, 0.68],
        [0.45, 0.71],
        [0.39, 0.96],
        [0.09, 0.93],
        [-0.17, 1],
        [-0.54, 0.95],
        [-0.6, 0.74],
        [-0.78, 0.72],
        [-0.76, 0.36],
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
  const zone = polygon(id, boundary, tags, { surface: 'campus' }),
    features = [zone],
    roads = [];
  const site = { id, kind, name, p, zone, features, roads, host: t.id, box: zone.box };
  if (!airport) return site;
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
  const runwayWidth = w > 1500 ? 58 : 39,
    dual = w > 1760 && h >= 700;
  const heading = Math.round((Math.atan2(u[0], -u[1]) * 18) / Math.PI);
  const ref = n => String((n + 36) % 36 || 36).padStart(2, '0');
  // A shared station table keeps turnoffs connected to both centre lines.
  const stations = [-0.86, -0.7, -0.46, -0.23, 0, 0.23, 0.46, 0.7, 0.86];
  const taxiWidth = dual ? 23 : 18;
  const tw = (suffix, ps, ref) =>
    flight('taxi/' + suffix, ps, { aeroway: 'taxiway', ref, surface: 'asphalt', width: String(taxiWidth) }, 12);
  const taxiLevel = 0.195;
  const levels = dual ? [-0.67, -0.074] : [-0.44];
  const crossways = [-0.7, 0, 0.7],
    exits = [0, 2, 4, 6, 8];
  // Fill the intervening ground using pavement widths in metres. Leave
  // shoulders along each runway and extra space beside angled turnoffs.
  const cover = ['desert', 'dunes'].includes(biome) ? { natural: 'sand' } : { landuse: 'grass' };
  const runwayGap = (runwayWidth / 2 + 9) / h,
    taxiGap = (taxiWidth / 2 + 6) / h;
  function infield(band, top, bottom, cuts, angled = false) {
    const edges = [-0.946, ...cuts, 0.946];
    for (let i = 1; i < edges.length; i++) {
      const gap = x => (taxiWidth / 2 + 5) / w + (angled && Math.abs(x) === 0.86 ? 0.046 : 0);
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
    const span = idx === 0 ? 0.932 : 0.91;
    const xs = [-span, ...stations, span];
    flight(
      'runway/' + idx,
      xs.map(x => relative(x, y)),
      { aeroway: 'runway', ref: number, width: String(runwayWidth), surface: 'asphalt' },
      9
    );
    const parallel = dual && idx === 0 ? -0.41 : taxiLevel;
    const cuts = exits.map(k => stations[k]);
    if (idx === 1) cuts.push(crossways[0], crossways[2]);
    infield(
      idx,
      y + runwayGap,
      parallel - taxiGap,
      cuts.sort((a, b) => a - b),
      true
    );
    if (dual && idx === 0) infield('middle', parallel + taxiGap, levels[1] - runwayGap, crossways);
    const letter = idx === 0 ? 'A' : 'B';
    tw(
      letter,
      stations.map(x => relative(x, parallel)),
      letter
    );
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
  if (dual)
    for (const [j, x] of crossways.entries()) {
      const path = [
        [x, -0.41],
        [x, levels[1]]
      ];
      // At the central junction, B3 already owns the strip past the second runway.
      if (!exits.some(k => stations[k] === x)) path.push([x, taxiLevel]);
      tw('cross' + j, local(path), 'C' + (j + 1));
    }
  // Extend one concrete apron right to the maintenance fronts. The rear
  // lane and its driveways use the opposite face of each building.
  const hangars = [-0.58, -0.479, -0.382, 0.4, 0.499, 0.598];
  const front = 0.593 - 0.121 / 2;
  const apron = local([
    [-0.66, 0.258],
    [0.64, 0.258],
    [0.64, front],
    [0.36, front],
    [0.34, 0.683],
    [-0.34, 0.683],
    [-0.34, front],
    [-0.66, front]
  ]);
  areaFeature('apron', apron, { aeroway: 'apron', surface: 'concrete' }, 11);
  const accesses = [-0.46, -0.23, 0, 0.23, 0.46];
  for (const [i, x] of accesses.entries())
    tw(
      'apron' + i,
      local([
        [x, taxiLevel],
        [x, 0.36]
      ]),
      'P' + (i + 1)
    );
  const stands = [-0.23, -0.177, -0.115, -0.057, 0, 0.056, 0.11, 0.172, 0.23];
  // Keep the actual junctions even in the uncut, unexported game network.
  const apronJunctions = [...hangars, ...accesses, ...stands.map(x => x - 0.009)].sort((a, b) => a - b);
  tw('apron', local(apronJunctions.map(x => [x, 0.36])), 'P');
  const terminal = local([
    [-0.27, 0.556],
    [-0.127, 0.556],
    [-0.127, 0.502],
    [-0.071, 0.502],
    [-0.071, 0.569],
    [0.073, 0.569],
    [0.073, 0.502],
    [0.131, 0.502],
    [0.131, 0.56],
    [0.26, 0.56],
    [0.26, 0.65],
    [0.09, 0.65],
    [0.09, 0.714],
    [-0.094, 0.714],
    [-0.094, 0.65],
    [-0.27, 0.65]
  ]);
  areaFeature(
    'terminal',
    terminal,
    { aeroway: 'terminal', building: 'transportation', ref: '1', 'building:levels': dual ? '4' : '2' },
    12
  );
  let number = 1;
  for (const x of stands) {
    flight(
      'stand/' + number,
      local([
        [x - 0.009, 0.36],
        [x, 0.405],
        [x, 0.46]
      ]),
      { aeroway: 'parking_position', ref: String(number) },
      15
    );
    const y = Math.abs(x) < 0.071 ? 0.569 : Math.abs(x) < 0.14 ? 0.502 : x < 0 ? 0.556 : 0.56;
    features.push(
      point(id + '/gate' + number, relative(x, y), { aeroway: 'gate', ref: String(number++) }, { detail: 16 })
    );
  }
  const backLane = 0.675;
  for (const [i, x] of hangars.entries()) {
    const ring = rectangle(relative(x, 0.593), u, w * 0.075, h * 0.121);
    const door = lerp(ring[2], ring[3], 0.5);
    const threshold = relative(x, front);
    ring.splice(3, 0, door);
    ring.splice(1, 0, threshold);
    flight(
      'taxi/hangar' + i,
      [relative(x, 0.36), threshold],
      {
        aeroway: 'taxiway',
        ref: 'H' + (i + 1),
        width: String(taxiWidth),
        surface: 'concrete',
        access: 'private'
      },
      13
    );
    areaFeature('hangar' + i, ring, { building: 'hangar', aeroway: 'hangar' }, 13);
    features.push(
      point(
        id + '/hangar' + i + '/airside',
        threshold,
        { entrance: 'yes', door: 'sliding', access: 'private', foot: 'no' },
        { detail: 13, entranceFor: id + '/hangar' + i }
      )
    );
    features.push(
      point(id + '/hangar' + i + '/door', door, { entrance: 'service', access: 'private' }, { detail: 16 })
    );
    groundRoad(
      'hangar' + i + '/drive',
      [relative(x, backLane), door],
      { access: 'private', service: 'driveway' },
      13
    );
  }
  const lots = [-0.247, 0.243];
  for (const [i, x] of lots.entries()) {
    areaFeature(
      'parking' + i,
      rectangle(relative(x, 0.798), u, w * 0.175, h * 0.142),
      { amenity: 'parking', parking: 'surface', access: 'customers' },
      13
    );
  }
  // The access road begins on the exact segment that was used to site the field.
  const mid = relative(0, 0.86),
    drop = relative(0, 0.751);
  groundRoad('entrance', [gate, relative(0, 0.952), mid], {
    highway: 'tertiary',
    name: streetName(t.l, hash(id), true, name),
    lanes: '2',
    maxspeed: '50'
  });
  groundRoad(
    'forecourt',
    [
      mid,
      ...local([
        [-0.104, 0.86],
        [-0.132, 0.83],
        [-0.132, 0.825],
        [-0.132, 0.781],
        [-0.104, 0.751],
        [-0.079, 0.751]
      ]),
      drop,
      ...local([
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
      local([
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
  const door = relative(0, 0.714),
    kerb = 0.751 - 4.6 / h,
    junction = relative(0, kerb),
    bus = relative(0.037, kerb);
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
        ...local([
          [sign * 0.079, kerb],
          [sign * 0.079, 0.751],
          [sign * 0.079, 0.807],
          [sign * 0.087, 0.825],
          [sign * 0.132, 0.825]
        ])
      ],
      main = [relative(sign * 0.132, 0.798)];
    if (count) {
      // Leave turning room on both edges and share each junction exactly.
      for (let j = 0; j < count; j++) {
        const cx = x + sign * 0.175 * ((j + 0.5) / count - 0.5),
          road = relative(cx, 0.798),
          path = relative(cx, 0.825);
        main.push(road);
        walk.push(path);
        groundRoad(
          'aisle' + sign + '/row' + j,
          [relative(cx, 0.727 + 6 / h), road, path, relative(cx, 0.869 - 6 / h)],
          tag,
          13
        );
      }
    } else {
      const middle = relative(sign * 0.244, 0.798);
      main.push(middle, relative(sign * 0.305, 0.798));
      walk.push(relative(sign * 0.244, 0.825), middle);
    }
    groundRoad('aisle' + sign, main, tag);
    roads.push(line(id + '/parking' + i + '/walk', walk, { ...footway }, { detail: 13 }));
  }
  features.push(
    point(id + '/terminal/door', door, { entrance: 'main' }, { detail: 16 }),
    point(
      id + '/bus',
      bus,
      { highway: 'bus_stop', public_transport: 'platform', bus: 'yes', name },
      { detail: 15 }
    )
  );
  site.gate = gate;
  site.road = plan.road;
  site.terminal = relative(0, 0.631);
  site.box = bounds([...boundary, gate]);
  return site;
}
