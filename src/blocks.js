import { isShire, shireKey, shireHouse, shireTrade, shireFront } from './shires.js';
import { parishGrounds } from './shire-church.js';
import { shireGardens, shireMargins, shireGreen } from './shire-gardens.js';
import { reserveLot, surveyPlots, joinTerraces } from './parcels.js';
import { regionalHouse, regionalPlans, residentialMaterials } from './architecture.js';
import { fabricContext, designLot } from './fabric.js';
import { districtPlanFor, districtCourt, districtLot, keepStructure, describeStructure, commissionTowers } from './districts.js';
import { courtVoid } from './courts.js';
import { recordDwelling } from './dwellings.js';
import { frontageAddress } from './addresses.js';
import { insetRing, booleanRings } from './geometry.js';
import { parkCrossing } from './topology.js';
import { roadGraph } from './path.js';
import { marketPlan, tenant, businessHours } from './commerce.js';
import { worship } from './languages.js';
import {
  add,
  area,
  centroid,
  sub,
  dist,
  dist2,
  unit,
  normal,
  nearest,
  dot,
  clamp,
  dir,
  lerp,
  hashInt,
  roll,
  random,
  contains,
  bounds,
  pad,
  hits,
  polygon,
  point,
  line,
  rectangle,
  ringsIntersect,
  intersection,
  segDist2,
  Grid
} from './math.js';
import { profiles, facilityName, venueName } from './names.js';
import { roadWidth } from './traffic-rules.js';
import { travelDirection } from './travel-modes.js';

const realWidths = {
  motorway_link: 6,
  motorway: 15,
  trunk: 10,
  primary: 7,
  secondary: 6.5,
  tertiary: 5.6,
  residential: 4.15,
  living_street: 3.7,
  service: 2.8
};
export function rightOfWay(f) {
  if (f.tags.railway) return 8.9;
  if (f.tags.waterway) return f.width * 0.5 + 3;
  if (f.tags.highway === 'unclassified' && f.tags.width === '5.6') return 4.65;
  return realWidths[f.tags.highway] || 2;
}
// A two-lane high street has enough reservation for a continuous
// pavement and a shared, kerb-separated track on its opposite side.
export function activeStreet(f) {
  const t = f.tags;
  return ['primary','secondary'].includes(t.highway) && t.name && +t.lanes === 2 && +t.maxspeed <= 50 &&
    !t.tunnel && (!t.oneway || t.oneway==='no') && !f.pass && t.foot !== 'no' &&
    !['private','customers','no'].includes(t.access) && rightOfWay(f) - roadWidth(t)/2 >= 2.45;
}
export function clearOfCorridors(ps, box, corridors, entrance) {
  // Test polygon edges as well as the vertices. A large warehouse can
  // straddle a narrow stream without a single corner falling in the water.
  // Segments are already indexed by their padded buffers. A second
  // margin here only visits cells rejected by the overlap check below.
  return !corridors.test(box, g => {
    if (!hits(g.buffer, box)) return false;
    if (g.area) {
      if (g.holes?.some(ring => contained(ps, ring))) return false;
      return ringsIntersect(g.area, ps);
    }
    if (entrance && g.f === entrance.street && segDist2(entrance.p, g.a, g.b) < (g.w + 3) ** 2) return false;
    const a = g.a,
      b = g.b,
      w = g.w * g.w;
    if (contains(a, ps) || contains(b, ps)) return true;
    for (let j = 0; j < ps.length; j++) {
      const p = ps[j],
        q = ps[(j + 1) % ps.length];
      if (segDist2(p, a, b) < w || segDist2(a, p, q) < w || segDist2(b, p, q) < w || intersection(p, q, a, b))
        return true;
    }
    return false;
  });
}
// A metro ward supplies streets for the viewport and at least a 210 m
// margin. A long block can extend beyond that survey. Its distant gates
// may have no street yet. Reuse those lots only in the same crop, including
// the station and display paths that consult the same block cache.
export function blockCacheKey(block, town, corridors) {
  const crop = corridors.blockWindow;
  if (!crop || !town.metro) return block.id;
  const [w, s, e, n] = block.box,
    [left, bottom, right, top] = crop.covered;
  if (!crop.limited && w >= left && s >= bottom && e <= right && n <= top) return block.id;
  return block.id + crop.key;
}

export function corridorIndex(lines, b, step = 66, onLand) {
  return reserveCorridors(new Grid(step), lines, b, onLand);
}
export function reserveCorridors(grid, lines, b, onLand) {
  for (const f of lines) {
    if (f.turningHead && hits(f.box, b)) {
      const p = f.turningHead,
        buffer = pad(bounds([p]), 8.2);
      grid.add(buffer, { a: p, b: p, w: 8.2, buffer });
    }
    if (f.surface === 'basin' || f.surface === 'sea') {
      if (f.surface === 'sea') grid.onLand = onLand;
      if (hits(f.box, b)) grid.add(f.box, { area: f.p, holes: f.holes, buffer: f.box });
      continue;
    }
    for (let i = 1; i < f.p.length; i++) {
      const a = f.p[i - 1],
        q = f.p[i],
        w = f.widths ? Math.max(f.widths[i], f.widths[i - 1]) / 2 + 3 : rightOfWay(f);
      const buffer = pad(bounds([a, q]), w);
      if (hits(buffer, b)) grid.add(buffer, { a, b: q, w, buffer, f });
    }
  }
  return grid;
}
function convexBlock(ps) {
  // The city cutter emits positively wound faces. For a convex plot a
  // rectangle is inside if all four of its corners are inside.
  for (let i = 0; i < ps.length; i++) {
    const a = ps[i],
      b = ps[(i + 1) % ps.length],
      c = ps[(i + 2) % ps.length];
    if ((b[0] - a[0]) * (c[1] - b[1]) < (b[1] - a[1]) * (c[0] - b[0])) return false;
  }
  return true;
}
function contained(ps, ring, convex = false) {
  for (let i = 0; i < ps.length; i++) if (!contains(ps[i], ring)) return false;
  if (convex) return true;
  for (let j = 0; j < ring.length; j++) {
    const a = ring[j],
      b = ring[(j + 1) % ring.length];
    for (let i = 0; i < ps.length; i++) if (intersection(ps[i], ps[(i + 1) % ps.length], a, b)) return false;
  }
  return true;
}
function outline(b) {
  const { ps, c } = b;
  if (b.kind === 'park' && !convexBlock(ps))
    return (b.parkOutline ??= insetRing(ps, 3.8) || insetRing(ps, 0.6) || ps);
  if (!contains(c, ps)) return ps;
  const factor = 1 - Math.min(0.3, 8 / Math.sqrt(b.A));
  return ps.map(p => lerp(c, p, factor));
}
export function zone(b, town, corridors) {
  const { kind, s, id } = b,
    tag = {};
  if (isShire(town)) {
    tag[shireKey] = 'english';
    if (kind === 'church' || kind === 'grass') tag.surface = 'grass';
    if (kind === 'meadow') tag.meadow = 'pasture';
    if (kind === 'grass') tag.name = town.name + ' Green';
  }
  switch (kind) {
    case 'open':
      return null;
    case 'residential':
      return polygon(id + '/use', b.ps, { landuse: 'residential', ...tag }, { surface: 'block' });
    case 'park':
      tag.leisure = 'park';
      break;
    case 'pitch':
      tag.landuse = 'recreation_ground';
      break;
    case 'school':
    case 'hospital':
    case 'parking':
      tag.amenity = kind;
      break;
    case 'church':
      tag.landuse = 'religious';
      break;
    default:
      tag.landuse = kind;
  }
  if (['park', 'school', 'hospital'].includes(kind)) tag.name = facilityName(town.l, s, kind, town.name);
  if (kind === 'industrial' && b.product) {
    tag.industrial = 'factory';
    tag.product = b.product;
  }
  const site = polygon(id + '/use', outline(b), tag);
  if (kind === 'park' && corridors && !contains(b.c, b.ps)) {
    const walk = insetParkWalk(b, corridors);
    if (walk) site.arrival = walk.p[1];
  }
  return site;
}
// Keep the original lot datum on either side of an agricultural drive.
// A land-use split must not renumber houses down the street.
export function roadsideZones(block, town, corridors, append) {
  const f = zone(block, town);
  if (!f) return;
  const cuts = corridors
    .query(block.box)
    .filter(g => g.farm && hits(g.buffer, f.box) && ringsIntersect(g.area, f.p));
  if (!cuts.length) return append(f);
  const pieces = booleanRings(
    [f.p],
    cuts.map(g => [g.area]),
    'subtract'
  ).sort((a, b) => Math.abs(area(b[0])) - Math.abs(area(a[0])));
  for (const [i, [ring, ...holes]] of pieces.entries()) {
    if (Math.abs(area(ring)) < 5) continue;
    const id = f.id + (i ? '/part/' + i : '');
    append(polygon(id, ring, f.tags, { surface: f.surface, ...(holes.length ? { holes } : {}) }));
  }
}

const parkingFrontages = ['service', 'living_street', 'residential', 'unclassified', 'tertiary', 'secondary'];
// A block may still reference a street that was trimmed at the city edge.
// Find a curb on the surviving geometry so the aisle nodes into the network.
function curbAt(q, u, corridors) {
  let curb;
  corridors.test(pad(bounds([q]), 0.5), g => {
    const t = g.f?.tags;
    if (!t || !parkingFrontages.includes(t.highway) || t.access === 'private' || t.bridge || t.tunnel)
      return false;
    if (segDist2(q, g.a, g.b) > 0.25 || Math.abs(dot(unit(sub(g.b, g.a)), u)) < 0.99) return false;
    curb = { street: g.f, p: nearest(q, g.a, g.b), gap: g.w };
    return true;
  });
  return curb;
}

function customerParking(block, suffix, plot, goal, corridors, taken, out) {
  const { ps, roads } = block;
  // Try perpendicular entrances first, then nearby gaps between buildings.
  const sides = [];
  for (let i = 0; i < ps.length; i++) {
    if (!parkingFrontages.includes(roads[i].tags.highway)) continue;
    const a = ps[i],
      b = ps[(i + 1) % ps.length],
      span = dist(a, b);
    if (span < 13) continue;
    const u = unit(sub(b, a)),
      offset = clamp(dot(sub(goal, a), u), 6, span - 6);
    sides.push({ a, u, span, offset, d: dist2(goal, add(a, u, offset)) });
  }
  sides.sort((a, b) => a.d - b.d);
  for (const { a, u, span, offset } of sides) {
    const refine = [];
    for (let i = 0; i < 37 + refine.length; i++) {
      const position = i < 37 ? offset + (i % 2 ? -1 : 1) * Math.ceil(i / 2) * 2.5 : refine[i - 37];
      if (position < 6 || position > span - 6) continue;
      const curb = curbAt(add(a, u, position), u, corridors);
      if (!curb) continue;
      const p = curb.p,
        length = dist(p, goal),
        axis = unit(sub(goal, p));
      if (length < curb.gap + 2 || dot(axis, normal(u)) < 0.72) continue;
      const lane = rectangle(lerp(p, goal, 0.5), axis, length, 3.8),
        box = bounds(lane);
      if (taken.test(box, e => hits(e.box, box) && ringsIntersect(lane, e.test))) continue;
      // A small move along the curb can clear the path to an existing door.
      // Refine only near real openings after trying the normal approaches.
      if (
        taken.test(
          pad(box, 15),
          e => e.roadPt && (segDist2(e.roadPt, p, goal) < 2.2 ** 2 || ringsIntersect(lane, [e.roadPt, e.origin]))
        )
      ) {
        if (i < 37)
          for (const d of [0.5, 1, 1.5, 2, 0.25, 0.75, 1.25, 1.75, 2.25]) refine.push(position - d, position + d);
        continue;
      }
      const edge = add(p, axis, curb.gap);
      if (!contained(rectangle(lerp(edge, goal, 0.5), axis, length - curb.gap, 3.8), ps)) continue;
      if (!clearOfCorridors(lane, box, corridors, curb)) continue;
      const id = block.id + suffix;
      out.push(polygon(id, plot, { amenity: 'parking', parking: 'surface', access: 'customers' }));
      out.push(
        line(id + '/aisle', [p, goal], {
          highway: 'service',
          service: 'parking_aisle',
          access: 'customers',
          surface: 'asphalt',
          maxspeed: '10'
        })
      );
      taken.add(box, { box, test: lane });
      const lot = bounds(plot);
      taken.add(lot, { box: lot, test: plot });
      return true;
    }
  }
}

// Keep play areas between the walks. Search around the centre at full size
// before trying a smaller court on a narrow or irregular plot.
function parkPlayground(c, u, span, boundary, walks, corridors) {
  const start = Math.atan2(u[1], u[0]) + Math.PI / 2;
  for (const [scale, radius] of [
    [1, 0.21],
    [1, 0.31],
    [0.8, 0.27],
    [0.65, 0.24]
  ]) {
    for (let i = 0; i < 16; i++) {
      const p = add(c, dir(start + (i * Math.PI) / 8), radius * span);
      const buffer = rectangle(p, u, 26 * scale + 3.2, 16 * scale + 3.2);
      if (walks.some(f => ringsIntersect(buffer, f.p))) continue;
      const shape = rectangle(p, u, 26 * scale, 16 * scale);
      if (contained(shape, boundary) && clearOfCorridors(shape, bounds(shape), corridors)) return shape;
    }
  }
}

function parkBench(c, boundary, walks, play, corridors) {
  const suitable = p =>
    contains(p, boundary) &&
    (!play || !contains(p, play)) &&
    walks.every(f => segDist2(p, f.p[0], f.p[1]) >= 1.6 ** 2) &&
    clearOfCorridors([p], bounds([p]), corridors);
  if (!walks.length && suitable(c)) return c;
  for (const fraction of [0.35, 0.6, 0.18]) {
    for (const f of walks) {
      const q = lerp(c, f.p[0], fraction),
        side = normal(unit(sub(f.p[0], c)));
      for (const offset of [2.2, -2.2]) {
        const p = add(q, side, offset);
        if (suitable(p)) return p;
      }
    }
  }
}

// The playing lines and the surrounding clear area are separate. A short
// site can take a junior field or a court, never a scaled-down adult pitch.
// Values are metres along and across the field, then the two run-offs.
const footballSizes = [
  [100, 60, 3, 3],
  [80, 50, 3, 3],
  [54.9, 36.6, 3, 3]
];
const basketballSize = [28, 15, 2, 2];
const tennisSize = [23.77, 10.97, 5.5, 3.05];
function recreation(b, sides, corridors, out, link, path) {
  const { id, c, s } = b,
    ring = outline(b);
  const courts = roll(s, 651) < 0.36 ? [tennisSize, basketballSize] : [basketballSize, tennisSize];
  const options = [...footballSizes, ...courts];
  // Prefer the established street frontage and its existing approach.
  for (const [i, side] of sides.entries()) {
    const u = unit(sub(side.b, side.a)),
      v = normal(u),
      entry = lerp(side.a, side.b, 0.5);
    for (const size of options) {
      const [w, h, x, y] = size;
      if ((w + 2 * x) * (h + 2 * y) >= b.A) continue;
      const buffer = rectangle(c, u, w + 2 * x, h + 2 * y);
      if (!contained(buffer, ring) || !clearOfCorridors(buffer, bounds(buffer), corridors)) continue;
      // Approach the near touchline from an adjoining street. A walkway
      // should never run across the playing surface to reach the centre.
      if (dot(sub(c, entry), v) <= h * 0.5 + y || !link(add(c, v, -h * 0.5), i, path)) continue;
      const sport = size === basketballSize ? 'basketball' : size === tennisSize ? 'tennis' : 'soccer';
      out.push(
        polygon(id + '/main', rectangle(c, u, w, h), {
          leisure: 'pitch',
          sport,
          surface: sport === 'soccer' ? 'grass' : 'asphalt'
        })
      );
      return;
    }
  }
  // Leave an irregular recreation ground open for informal games.
  if (clearOfCorridors([c], bounds([c]), corridors)) link(c, 0, path);
}
// School walks can share a zebra only when the approach actually crosses
// the kerb. Use the same angle when selecting an entrance and painting it.
export function crossesKerb(gate, door, a, b) {
  return Math.abs(dot(unit(sub(door, gate)), unit(sub(b, a)))) <= 0.9;
}

function campusStreet(ps, gate, door, corridors) {
  const inside = lerp(door, gate, 0.9999);
  if (ps.some((z, i) => intersection(z, ps.at(i - 1), door, inside))) return;
  const street = clearGate(corridors, gate, door);
  if (street && street.tags.access !== 'customers') return street;
}

function campusDoor(ring, wall, gate) {
  const p = ring[wall],
    q = ring[(wall + 1) % 4],
    door = lerp(p, q, 0.5);
  if (dot(sub(gate, door), normal(unit(sub(q, p)))) <= -0.2) return door;
}

// Recessed plots and abutments can make the longest side of a campus
// unusable. Try nearby positions on that side before the next frontage.
// Every candidate has to face the street and stay inside the actual site.
function campusEntrance(ps, sides, ring, corridors, school) {
  for (const side of sides) {
    const { a, b } = side;
    for (const t of [0.5, 0.46, 0.54, 0.39, 0.61, 0.28, 0.72, 0.15, 0.85]) {
      const gate = lerp(a, b, t);
      let fallback;
      for (const wall of [0, 1, 3, 2]) {
        const door = campusDoor(ring, wall, gate);
        if (!door) continue;
        const road = campusStreet(ps, gate, door, corridors);
        if (!road) continue;
        const entry = { wall, gate, door, side };
        if (school && road.tags.highway === 'residential' && !crossesKerb(gate, door, a, b)) {
          fallback ??= entry;
          continue;
        }
        return entry;
      }
      if (fallback) return fallback;
    }
  }
}

const hallStep = 0.105,
  hallLimit = 0.24;
function campusYard(c, u, w, h, school, entry, fits) {
  // Close part of the gap behind a school before reducing play space.
  for (const [scale, gap] of school
    ? [
        [1, 4.5],
        [1, 2],
        [0.9, 2],
        [0.75, 2]
      ]
    : [[1, 4.5]]) {
    const q = add(c, normal(u), h * 0.5 + gap + 7.5 * scale);
    const yard = rectangle(q, u, w * 0.88 * scale, 15 * scale);
    if (!fits(yard) || (entry && ringsIntersect(yard, [entry.gate, entry.door]))) continue;
    return { q, yard, scale };
  }
}

function schoolWalk(ps, gate, door, corridors) {
  const street = campusStreet(ps, gate, door, corridors),
    path = [gate, door];
  if (!street || travelDirection(street.tags, 'walk') == null) return false;
  return clearOfCorridors(path, bounds(path), corridors, { street, p: gate });
}

// A shallow inlet can cut across the back of a centred school. Before
// accepting a smaller hall, try moving it towards its original street.
// Keep the same gate and require a dry approach and full play area.
function shoreSchool(b, corridors, u, w, h, { gate, wall, side }, fits) {
  const front = nearest(b.c, side.a, side.b);
  for (const t of [0.25, 0.5]) {
    const c = lerp(b.c, front, t),
      ring = rectangle(c, u, w, h);
    if (!fits(ring)) continue;
    const door = campusDoor(ring, wall, gate);
    if (!door || !schoolWalk(b.ps, gate, door, corridors) || !dryLotBoundary([gate, door], corridors.onLand)) continue;
    const entry = { gate, door, wall },
      space = campusYard(c, u, w, h, true, entry, fits);
    if (space?.scale === 1) return { ring, w, h, entry, space };
  }
}

// A pond or a through road can occupy the centre but leave a dry strip
// beside the street. Try the same hall sizes behind a short, perpendicular
// walk. A block edge alone does not prove there is still a street at grade.
function schoolFrontage(b, sides, corridors, width, height, fits) {
  const fronts = [],
    clockwise = area(b.ps) > 0;
  for (const { a, b: end, f } of sides) {
    const u = unit(clockwise ? sub(end, a) : sub(a, end)),
      span = dist(a, end);
    if (span <= width * hallLimit) continue;
    for (const t of [0.5, 0.28, 0.72]) {
      const gate = lerp(a, end, t),
        door = add(gate, normal(u), rightOfWay(f) + 3);
      if (!schoolWalk(b.ps, gate, door, corridors)) continue;
      fronts.push({ u, span, entry: { gate, door, wall: 0 } });
    }
  }
  // Prefer a complete campus. If there is no room for play space at
  // any scale, keep the largest hall with a verified entrance.
  let largest;
  for (let mult = 1; mult > hallLimit; mult -= hallStep) {
    const w = width * mult,
      h = height * mult;
    for (const { u, span, entry } of fronts) {
      if (w > span) continue;
      const c = add(entry.door, normal(u), h * 0.5),
        ring = rectangle(c, u, w, h);
      if (!fits(ring)) continue;
      const space = b.A > 4000 && campusYard(c, u, w, h, true, entry, fits);
      const site = { ring, w, h, entry, space };
      if (space || b.A <= 4000) return site;
      largest ??= site;
    }
  }
  return largest;
}

// Walk around the outside of the rectangular hall. Test the full paving
// width along both sides before choosing a route. A constrained site can
// still keep its ordinary approach without this optional customer walk.
function parkingWalk(c, u, w, h, start, { wall, door }, fits) {
  const v = normal(u);
  for (const offset of [2.2, 1.45]) {
    const rear = h / 2 + offset;
    for (const side of [1, -1]) {
      if ((wall === 1 && side === -1) || (wall === 3 && side === 1)) continue;
      const p = [start];
      if (wall !== 2) {
        const edge = add(c, u, side * (w / 2 + offset));
        p.push(add(edge, v, rear), add(edge, v, wall === 0 ? -rear : 0));
        if (wall === 0) p.push(add(c, v, -rear));
      }
      p.push(door);
      if (p.every((b, i) => {
        if (!i) return true;
        const a = p[i - 1];
        return fits(rectangle(lerp(a, b, 0.5), unit(sub(b, a)), dist(a, b), 1.8));
      })) return p;
    }
  }
}

// Keep parked bicycles clear of the through path. Start at a verified
// public street, node the stand apron into that park walk and reserve room
// for two bicycles on either side of each steel loop.
function parkStand(id, sides, boundary, walks, corridors) {
  for (const [i, edge] of sides.slice(0, 4).entries()) {
    const path = walks.find(f => f.id === id + '/walk' + i);
    if (!path || path.tags.bridge || path.tags.tunnel || path.p.length !== 2) continue;
    const [start, hub] = path.p;
    const entry = curbAt(start, unit(sub(edge.b, edge.a)), corridors);
    const tags = entry?.street.tags;
    if (!tags || travelDirection(tags, 'cycle') == null || travelDirection(tags, 'walk') == null) continue;
    const u = unit(sub(hub, start)), v = normal(u), span = dist(start, hub);
    for (const d of [14, 18, 22]) for (const side of [-1, 1]) {
      if (d + 7 > span) continue;
      const exit = add(start, u, d), p = add(exit, v, 5.2 * side), centre = add(p, v, 2.05 * side);
      const yard = rectangle(centre, u, 4.4, 3.65);
      if (!contained(yard, boundary) || !clearOfCorridors(yard, bounds(yard), corridors)) continue;
      const clear = (a, b, gate) => {
        const pad = rectangle(lerp(a, b, 0.5), unit(sub(b, a)), dist(a, b), 2);
        return clearOfCorridors(pad, bounds(pad), corridors, gate) &&
          !walks.some(f => f !== path && ringsIntersect(pad, f.p));
      };
      if (!clear(entry.p, p, entry) || !clear(p, exit) || walks.some(f => ringsIntersect(yard, f.p))) continue;
      const ref = id + '/cycles';
      const rack = point(ref, p, {
        amenity: 'bicycle_parking', bicycle_parking: 'stands', capacity: '4', covered: 'no', access: 'yes',
        surface: 'paving_stones', ...(tags.name && { name: tags.name })
      }, { detail: 14, bikeStand: { centre, u, side, street: entry.street.id } });
      const ride = line(ref + '/entry', [entry.p, p], {
        highway: 'cycleway', bicycle: 'designated', foot: 'yes', surface: 'asphalt', width: '2'
      }, { pavement: entry.street.id });
      const leave = line(ref + '/exit', [p, exit], {
        highway: 'footway', foot: 'yes', surface: 'paving_stones', width: '1.9'
      }, { pavement: entry.street.id });
      return { rack, ride, leave, aisle: { p: [p, add(centre, v, 1.8 * side)] } };
    }
  }
}

// A retained frontage can be only a short, isolated piece of the street
// that originally bounded this block. Prefer the connected public ways
// around the whole park, including roads renamed by shoreline clipping.
function publicParkStreet(t) {
  return groundStreet(t) && t.motorroad !== 'yes' && (!t.access || ['yes', 'public', 'permissive'].includes(t.access)) &&
    travelDirection(t, 'walk') != null;
}
function parkNetwork(index, box) {
  const roads = new Set();
  for (const { f, buffer } of index.query(box))
    if (hits(box, buffer) && publicParkStreet(f?.tags)) roads.add(f);
  const { nodes } = roadGraph([...roads], { mode: 'walk' });
  const seen = new Set();
  let best = new Set();
  for (const node of nodes) {
    if (seen.has(node.id)) continue;
    const queue = [node.id], ways = new Set();
    while (queue.length) {
      const i = queue.pop();
      if (seen.has(i)) continue;
      seen.add(i);
      for (const [j, , way] of nodes[i].next) {
        ways.add(way);
        if (!seen.has(j)) queue.push(j);
      }
    }
    if (ways.size > best.size) best = ways;
  }
  return best;
}

// Reserve the whole paved strip. The street end follows the kerb even
// when the walk approaches obliquely. Keep its other end inside the
// mapped green and both edges back from the banks of an open channel.
function dryParkWalk(b, index, entry, hub) {
  const { p, u } = entry, axis = unit(sub(hub, p)), v = normal(axis);
  const cross = dot(u, v), span = dist(p, hub);
  if (span < 6 || Math.abs(cross) < 0.5) return;
  const landing = rectangle(hub, axis, 2.2, 2.2);
  if (!contained(landing, outline(b)) || !clearOfCorridors(landing, bounds(landing), index)) return;
  const lip = 1.1 / cross, end = add(hub, axis, 1.1);
  const strip = [add(p, u, -lip), add(p, u, lip), add(end, v, 1.1), add(end, v, -1.1)];
  const box = bounds(strip);
  if (!contained(strip.map((q, i) => i < 2 ? add(q, axis, 0.04) : q), b.ps) ||
      !clearOfCorridors(strip, box, index, entry) ||
      index.banks?.some(f => hits(f.box, box) && ringsIntersect(f.p, strip) && !f.holes?.some(h => contained(strip, h))))
    return;
  if (index.onLand) {
    if (!index.onLand(hub)) return;
    const steps = Math.ceil((span + 1.1) / 4);
    for (let i = 0; i <= steps; i++)
      if (!index.onLand(lerp(p, end, i / steps)) || !index.onLand(lerp(strip[0], strip[3], i / steps)) ||
          !index.onLand(lerp(strip[1], strip[2], i / steps))) return;
  }
  return line(b.id + '/walk0', [p, hub], { highway: 'footway', surface: 'paving_stones' });
}

function insetParkWalk(b, corridors) {
  // The map may ask for the area before the walk. Cache only for this
  // survey, never on the shared town block or across different worlds.
  const walks = corridors.insetWalks ??= new Map();
  if (walks.has(b)) return walks.get(b);
  const box = pad(bounds(b.ps), 96);
  const index = corridors.parkSurvey?.(box) || corridors;
  const network = parkNetwork(index, box);
  const gates = [], pin = centroid(outline(b));
  const edges = b.ps.map((p, i) => ({ p, q: b.ps[(i + 1) % b.ps.length], road: b.roads[i] }))
    .filter(e => publicParkStreet(e.road.tags))
    .sort((a, b) => dist2(b.p, b.q) - dist2(a.p, a.q));
  if (network.size > 1) for (const fraction of [0.5, 0.25, 0.75]) {
    for (const { p, q } of edges) {
      const gate = lerp(p, q, fraction), u = unit(sub(q, p));
      for (const g of index.query(pad(bounds([gate]), 0.1))) {
        if (!network.has(g.f?.id) || !publicParkStreet(g.f.tags) || segDist2(gate, g.a, g.b) > 0.001 ** 2 ||
            Math.abs(dot(unit(sub(g.b, g.a)), u)) < 0.999) continue;
        gates.push({ p: nearest(gate, g.a, g.b), u, street: g.f });
        break;
      }
    }
  }
  // Prefer the existing search pin. A U-shaped park can have both
  // centroids outside. Try a short walk into either arm from its street.
  let walk;
  for (const entry of gates) {
    walk = dryParkWalk(b, index, entry, pin);
    if (walk) break;
  }
  if (!walk) {
    const sense = Math.sign(area(b.ps));
    for (const depth of [28, 18, 11]) {
      for (const entry of gates) {
        walk = dryParkWalk(b, index, entry, add(entry.p, normal(entry.u), depth * sense));
        if (walk) break;
      }
      if (walk) break;
    }
  }
  walks.set(b, walk);
  return walk;
}

function civic(b, town, corridors, out, detail) {
  const { c, id, ps, kind, axis, A, s } = b,
    r = random(s);
  const park = kind === 'park',
    sport = kind === 'pitch';
  if (!contains(c, ps)) {
    const walk = park && insetParkWalk(b, corridors);
    if (walk) out.push(walk);
    return;
  }
  const sides = ps
    .map((a, i) => ({ a, b: ps[(i + 1) % ps.length], f: b.roads[i] }))
    .filter(g => g.f.tags.highway && !['motorway', 'motorway_link'].includes(g.f.tags.highway))
    .sort((a, b) => dist2(b.a, b.b) - dist2(a.a, a.b));
  const u = sides.length ? unit(sub(sides[0].b, sides[0].a)) : axis;
  const link = (q, idx, tags) => {
    if (!sides.length) return;
    const e = sides[idx % sides.length],
      junction = lerp(e.a, e.b, 0.5);
    if (park && (e.f.tags.foot === 'no' || ['no', 'private', 'customers'].includes(e.f.tags.access))) return;
    if (sport) {
      const entry = curbAt(junction, unit(sub(e.b, e.a)), corridors);
      if (
        !entry ||
        entry.street.tags.foot === 'no' ||
        entry.street.tags.access === 'no' ||
        !clearOfCorridors([junction, q], bounds([junction, q]), corridors, entry)
      )
        return;
    }
    if (
      park &&
      corridors.test(
        pad(bounds([junction, q]), 5),
        g =>
          g.f?.tags.railway === 'rail' &&
          (intersection(g.a, g.b, q, junction) ||
            segDist2(g.a, q, junction) < 25 ||
            segDist2(g.b, q, junction) < 25 ||
            segDist2(q, g.a, g.b) < 25)
      )
    )
      return;
    if (!ps.some((a, j) => intersection(a, ps[(j + 1) % ps.length], q, lerp(q, junction, 0.99)))) {
      const walk = line(id + '/walk' + (sport ? 0 : idx), [junction, q], tags);
      if (park && corridors.banks?.length && corridors.test(pad(walk.box, 5), g => g.f?.tags.waterway))
        out.push(...parkCrossing(walk, corridors.banks));
      else out.push(walk);
      return true;
    }
  };
  const path = { highway: 'footway', surface: 'paving_stones' };
  if (sport) return recreation(b, sides, corridors, out, link, path);
  if (park) {
    for (let j = 0; j < Math.min(sides.length, 4); j++) link(c, j, path);
    const parkBoundary = outline(b);
    const walks = out.filter(f => f.tags.highway === 'footway');
    const parking = parkStand(id, sides, parkBoundary, walks, corridors);
    if (parking) {
      const { rack, ride, leave, aisle } = parking;
      out.push(rack, ride, leave);
      walks.push(ride, leave, aisle);
    }
    if (detail < 14) return;
    const w = Math.sqrt(A);
    const play = A > 5600 && r() < 0.51 && parkPlayground(c, u, w, parkBoundary, walks, corridors);
    if (play) out.push(polygon(id + '/play', play, { leisure: 'playground' }));
    if (detail < 16) return;
    const bench = parkBench(c, parkBoundary, walks, play, corridors);
    const trees = [];
    // Each park owns its paths and candidate order. Rejecting a trunk does
    // not change the next candidate or depend on the current map window.
    for (let i = 0; i < Math.min(142, A / 206); i++) {
      const q = add(c, dir(r(0, Math.PI * 2)), w * r(0.08, 0.73));
      if (!contains(q, parkBoundary) || (bench && dist2(q, bench) < 2.5 ** 2)) continue;
      if (play && contains(q, play)) continue;
      if (walks.some(f => segDist2(q, f.p[0], f.p[1]) < 2.7 ** 2)) continue;
      if (trees.some(p => dist2(p, q) < 3.8 ** 2)) continue;
      if (!clearOfCorridors([q], bounds([q]), corridors)) continue;
      trees.push(q);
      out.push(
        point(
          id + '/tree/' + i,
          q,
          { natural: 'tree', leaf_type: town.k === 4 ? 'needleleaved' : 'broadleaved' },
          { detail: 16 }
        )
      );
    }
    if (bench) out.push(point(id + '/bench', bench, { amenity: 'bench', backrest: 'yes' }, { detail: 17 }));
    return;
  }
  if (kind === 'parking') {
    link(c, 0, { highway: 'service', service: 'parking_aisle', surface: 'asphalt' });
    return;
  }
  if (kind === 'grass' && isShire(town) && detail >= 16)
    shireGreen(b, town, outline(b), sides, ring => clearOfCorridors(ring, bounds(ring), corridors),
      (gate, front) => clearGate(corridors, gate, front), out);
  if (kind === 'meadow' && isShire(town) && detail >= 16) {
    const convex = convexBlock(ps);
    shireMargins(b, [], rightOfWay,
      (p, box) => contained(p, ps, convex) && clearOfCorridors(p, box, corridors), out, corridors);
  }
  if (kind === 'meadow' || kind === 'grass' || kind === 'allotments') return;
  const church = kind === 'church',
    school = kind === 'school';
  // The school grounds are inset from the street block. Test entire edges
  // against both boundaries, including recesses between the corners.
  const grounds = school && outline(b);
  const onLand = coastalLotTest(town, b, corridors);
  const clear = shape => contained(shape, ps) && clearOfCorridors(shape, bounds(shape), corridors);
  const dry = shape => !onLand || dryLotBoundary(shape, onLand);
  const fits = shape => clear(shape) && dry(shape);
  const available = shape => fits(shape) && (!grounds || contained(shape, grounds));
  const publicCampus = school || church;
  let site, wetHall;
  const size = Math.sqrt(A),
    width = church ? 31 : Math.min(81, size * 0.62),
    height = church ? 13 : width * r(0.37, 0.68);
  for (let mult = 1, step = hallStep; mult > hallLimit; mult -= step) {
    const w = width * mult,
      h = height * mult,
      ps2 = rectangle(c, u, w, h);
    if (!clear(ps2)) continue;
    if (!dry(ps2)) {
      wetHall = true;
      continue;
    }
    if (grounds && !contained(ps2, grounds)) {
      // The inset can be centimetres away. A whole size down would waste
      // much of the floor space on a small plot.
      step = 0.01;
      continue;
    }
    const entry = publicCampus && campusEntrance(ps, sides, ps2, corridors, school);
    const space = !isShire(town) && A > 4000 && campusYard(c, u, w, h, school, entry, available);
    site = { ring: ps2, w, h, entry, space };
    break;
  }
  if (school && wetHall && site?.entry && A > 4000)
    site = shoreSchool(b, corridors, u, width, height, site.entry, available) || site;
  if (!site && school) site = schoolFrontage(b, sides, corridors, width, height, available);
  if (site) {
    const { ring: ps2, w, h, entry, space } = site;
    let tags;
    if (church) {
      const [building, religion] = worship(town.l);
      tags = {
        building,
        amenity: 'place_of_worship',
        religion,
        name: b.worshipName || facilityName(town.l, s, 'church', town.name),
        'building:levels': '2'
      };
      if (isShire(town)) shireHouse(town, b, s, tags, w, h);
    } else tags = { building: school ? 'school' : 'hospital', 'building:levels': school ? '2' : '4' };
    // The front wall, paved approach and tagged entrance share a
    // single point. Preserve the wall vertex even in compact overviews.
    if (entry) ps2.splice(entry.wall + 1, 0, entry.door);
    out.push(polygon(id + '/main', ps2, tags));
    if (entry) {
      out.push(line(id + '/walk0', [entry.gate, entry.door], path));
      out.push(point(id + '/main/door', entry.door, { entrance: 'main' }, { detail: 17 }));
    } else if (!publicCampus && sides.length) link(add(c, normal(u), -h * 0.5), 0, path);
    if (church && isShire(town)) {
      parishGrounds(b, { c, u, w, h, entry, fits, grounds: outline(b), detail }, out);
      return;
    }
    if (space) {
      const { q, yard } = space;
      if (school) out.push(polygon(id + '/yard', yard, { leisure: 'playground' }));
      else {
        const taken = new Grid(33),
          box = bounds(ps2);
        taken.add(box, { box, test: ps2 });
        if (customerParking(b, '/yard', yard, q, corridors, taken, out) && church && entry) {
          const walk = parkingWalk(c, u, w, h, q, entry, fits);
          if (walk)
            out.push(line(id + '/parking-walk', walk, { ...path, width: '1.8', access: 'customers', vehicle: 'no' }));
        }
      }
    }
    return;
  }
  if (A < 5400)
    out.push(
      point(id + '/poi', c, {
        ...(church ? { amenity: 'place_of_worship', religion: worship(town.l)[1] } : { amenity: kind }),
        name: b.worshipName || facilityName(town.l, s, kind, town.name)
      })
    );
}
function houseShape(origin, u, w, h, type, r) {
  const v = normal(u);
  const pt = (x, y) => add(add(origin, u, (x - 0.5) * w), v, y * h);
  if (type === 'rect') return [pt(0, 0), pt(1, 0), pt(1, 1), pt(0, 1)];
  const x = r(0.25, 0.59),
    y = r(0.52, 0.82),
    d = r(0.15, 0.33);
  if (type === 'U')
    return [pt(0, 0), pt(1, 0), pt(1, 1), pt(1 - d, 1), pt(1 - d, y), pt(d, y), pt(d, 1), pt(0, 1)];
  if (type === 'T')
    return [pt(0, 0), pt(1, 0), pt(1, y), pt(1 - d, y), pt(1 - d, 1), pt(d, 1), pt(d, y), pt(0, y)];
  return [pt(0, 0), pt(1, 0), pt(1, y), pt(x, y), pt(x, 1), pt(0, 1)];
}
// The analytic shoreline can fall just inside a 50 m contour segment.
// Only blocks near water need the additional terrain samples.
function coastalLotTest(town, b, corridors) {
  return town.coast && corridors.onLand && corridors.test(pad(b.box, 65), g => g.area) ? corridors.onLand : null;
}
// A small inlet can pass between two dry corners of a lot and escape
// the coarser shoreline polygon. Try a shallower reservation before
// committing the footprint or any of its paths and address records.
function dryLotBoundary(ps, onLand) {
  if (!ps.every(onLand)) return false;
  for (let i = 0; i < ps.length; i++) {
    const a = ps.at(i - 1),
      b = ps[i],
      n = Math.ceil(dist(a, b) / 3);
    for (let j = 1; j < n; j++) if (!onLand(lerp(a, b, j / n))) return false;
  }
  return true;
}
// Shore clipping can split or remove the original side of a block. A lot
// needs a surviving street at its gate and a dry path to its front wall.
function coastalFrontage(corridors, gate, front, onLand) {
  if (!corridors.test(bounds([gate]), g => g.f?.tags.highway && segDist2(gate, g.a, g.b) < 0.01)) return false;
  if (!onLand) return true;
  if (!onLand(gate) || !onLand(lerp(gate, front, 0.5)) || !onLand(front)) return false;
  const path = [gate, front],
    box = bounds(path);
  return !corridors.test(
    box,
    g => g.area && hits(g.buffer, box) && !g.holes?.some(h => contained(path, h)) && ringsIntersect(g.area, path)
  );
}

// A street's structural setback need not apply to the paving at a gate.
// Keep the walk outside the rail bed and at least 1.2 m back from a bank.
function groundStreet(t) {
  return (
    t?.highway &&
    !t.bridge &&
    !t.tunnel &&
    t.access !== 'private' &&
    t.access !== 'no' &&
    t.foot !== 'no' &&
    !t.highway.startsWith('motorway')
  );
}
function clearGate(corridors, gate, front, requireStreet = true) {
  const path = [gate, front],
    box = bounds(path);
  let street;
  const grade = corridors.gradeAccess;
  const contact = g => {
    if (!groundStreet(g.f?.tags) || segDist2(gate, g.a, g.b) >= 1e-6) return false;
    street = g.f;
    return true;
  };
  const blocked = corridors.test(box, g => {
    if (!hits(g.buffer, box)) return false;
    if (g.area) return !g.holes?.some(h => contained(path, h)) && ringsIntersect(g.area, path);
    const t = g.f?.tags;
    if (!t || t.bridge || t.tunnel) return false;
    if (requireStreet && !grade?.changed.has(g.f.id)) contact(g);
    if (!t.railway && !t.waterway && !t.barrier) return false;
    const r = (t.railway ? Math.min(g.w, 4.6) : t.waterway ? Math.max(1.5, g.w - 1.8) : g.w) ** 2;
    return (
      intersection(gate, front, g.a, g.b) ||
      segDist2(gate, g.a, g.b) < r ||
      segDist2(front, g.a, g.b) < r ||
      segDist2(g.a, gate, front) < r ||
      segDist2(g.b, gate, front) < r
    );
  });
  if (requireStreet && !blocked && !street && grade) grade.parts.test(box, contact);
  return !blocked && (street || !requireStreet);
}

// Keep a walk on the same side of the same street. A bridge or rail
// crossing can leave just part of a frontage at grade. Prefer a gate
// inside the lot, otherwise follow the verge to the nearest dry approach.
function placeGate(corridors, gate, front, u, width, onLand) {
  let road = clearGate(corridors, gate, front);
  if (road) return { path: [gate, front], road };
  const path = [gate, front],
    box = bounds(path);
  let facing;
  if (
    corridors.test(box, g => {
      if (!hits(g.buffer, box)) return false;
      if (g.area) return !g.holes?.some(h => contained(path, h)) && ringsIntersect(g.area, path);
      const t = g.f?.tags;
      if (t?.barrier && intersection(gate, front, g.a, g.b)) return true;
      if (
        t?.highway &&
        !t.tunnel &&
        segDist2(gate, g.a, g.b) < 0.12 ** 2 &&
        Math.abs(dot(unit(sub(g.b, g.a)), u)) > 0.997
      )
        facing = g;
      return false;
    }) ||
    !facing
  )
    return;
  const limit = width * 0.5 - 0.55,
    v = normal(u),
    reach = 55;
  const vicinity = pad(bounds([gate]), reach),
    grade = corridors.gradeAccess;
  let near = corridors.query(vicinity);
  if (grade) near = near.filter(g => !grade.changed.has(g.f?.id)).concat(grade.parts.query(vicinity));
  const options = [];
  for (const g of near) {
    if (!groundStreet(g.f?.tags) || segDist2(gate, g.a, g.b) > reach * reach) continue;
    const dir = unit(sub(g.b, g.a));
    // On a bend only the surviving approach to the same physical street
    // may use a relaxed bearing. Other roads still need collinear verges.
    const approach = g.f.source === facing.f.id;
    if (Math.abs(dot(dir, u)) < (approach ? 0.95 : 0.997)) continue;
    for (const offset of [0, 2, -2, 4, -4, 6, -6, 9, -9, 12, -12, 16, -16, 22, -22, 30, -30, 40, -40]) {
      let a = nearest(add(gate, u, offset), g.a, g.b);
      // Leave clearance at the abutment for people turning onto a ramp.
      if (grade && g.f.source && dist2(g.a, g.b) > 9) {
        const p = dist(a, g.a) < 1.25 ? g.a : dist(a, g.b) < 1.25 ? g.b : null;
        if (p) a = add(p, dir, p === g.a ? 1.25 : -1.25);
      }
      const delta = sub(a, gate);
      const across = dot(delta, v);
      if (Math.abs(across) > (approach ? 1.8 : 0.32) || Math.abs(dot(delta, u)) > reach) continue;
      options.push({ a, d: dist(a, gate), across });
    }
  }
  const dry = p => !onLand || onLand(p);
  const valid = (a, b) => dry(a) && dry(lerp(a, b, 0.5)) && dry(b);
  options.sort((l, r) => l.d - r.d);
  let prev;
  for (const { a, d, across } of options) {
    if (prev && dist2(prev, a) < 1e-6) continue;
    prev = a;
    if (d < limit && valid(a, front) && (road = clearGate(corridors, a, front))) return { path: [a, front], road };
    if (d < limit || d < 1) continue;
    // Try the public verge first, then available setbacks along the bank.
    // The completed block still has to leave the path unobstructed.
    const end = dist(gate, front) - 0.75;
    for (let span = Math.min(facing.w - 0.45, end); ; span = Math.min(span + 1.35, end)) {
      if (span <= 0) break;
      const p = add(a, v, span - across),
        q = add(gate, v, span);
      if (
        valid(a, p) &&
        valid(p, q) &&
        valid(q, front) &&
        (road = clearGate(corridors, a, p)) &&
        clearGate(corridors, p, q, false) &&
        clearGate(corridors, q, front, false)
      )
        return { path: [a, p, q, front], road };
      if (span >= end) break;
    }
  }
  // A bridge can occupy the whole frontage. Take a dry walk back along
  // the bank to a public side street, stopping short of its own bridge.
  // The route stays on this block's side and never enters the channel.
  if (!grade?.changed.has(facing.f.id)) return;
  const end = dist(gate, front) - 0.75;
  for (const span of [Math.min(end, 6.25), end, Math.min(end, 4.25)]) {
    if (span < 1) continue;
    const q = add(gate, v, span);
    if (!valid(q, front) || !clearGate(corridors, q, front, false)) continue;
    const lo = add(q, u, -reach),
      hi = add(q, u, reach);
    const crossings = [];
    for (const g of near) {
      const t = g.f?.tags;
      if (!groundStreet(t) || t.access === 'customers' || Math.abs(dot(unit(sub(g.b, g.a)), u)) > 0.86) continue;
      const hit = intersection(lo, hi, g.a, g.b);
      if (!hit || dist2(hit.p, q) < 0.25) continue;
      if (g.f.source && Math.min(dist2(g.a, hit.p), dist2(g.b, hit.p)) < 1.2 ** 2) continue;
      crossings.push({ a: hit.p, d: dist2(q, hit.p) });
    }
    crossings.sort((a, b) => a.d - b.d);
    for (const { a } of crossings)
      if (valid(a, q) && (road = clearGate(corridors, a, q))) return { path: [a, q, front], road };
  }
}

// At a parallel railway the carriageway can be inside the rail setback.
// Stop at a real public pavement between the door and the road instead.
// Verify a dry connection on that same segment to an at-grade street.
function pavementGate(corridors, gate, front, onLand) {
  if (
    !corridors.frontagePaths ||
    !corridors.test(
      bounds([gate]),
      g =>
        g.f?.tags.railway === 'rail' && !g.f.tags.bridge && !g.f.tags.tunnel && segDist2(gate, g.a, g.b) < 4.6 ** 2
    )
  )
    return;
  const dry = p => !onLand || onLand(p),
    grade = corridors.gradeAccess;
  for (const road of corridors.frontagePaths(gate)) {
    if (road.tags.footway !== 'sidewalk' || !groundStreet(road.tags) || road.tags.access === 'customers') continue;
    for (let i = 1; i < road.p.length; i++) {
      const a = road.p[i - 1],
        b = road.p[i],
        hit = intersection(gate, front, a, b);
      if (!hit || dist2(hit.p, front) < 0.2 ** 2 || !dry(hit.p) || !clearGate(corridors, hit.p, front, false))
        continue;
      const box = pad(bounds([hit.p]), 140);
      const joined = g => {
        const t = g.f?.tags;
        if (!groundStreet(t) || t.access === 'customers' || t.highway === 'track' || t.highway === 'service')
          return false;
        const side = intersection(a, b, g.a, g.b);
        return (
          side && dist2(hit.p, side.p) <= 140 ** 2 && dry(side.p) && clearGate(corridors, hit.p, side.p, false)
        );
      };
      if (corridors.test(box, g => !grade?.changed.has(g.f?.id) && joined(g)) || grade?.parts.test(box, joined))
        return { path: [hit.p, front], road };
    }
  }
}

// Look for real gaps in the completed frontage. A shared courtyard may
// move toward its entrance on a deep plot, without removing a home or
// changing street numbers to make room.
function sharedCourt(b, town, fronts, taken, corridors, out, detail, convex, onLand, context) {
  const { ps, c } = b,
    gaps = [],
    r = random(b.s + 85241);
  const frontages = fronts.flat();
  if (frontages.length < 12 || !contains(c, ps)) return false;
  for (const [k, row] of fronts.entries()) {
    if (!row.length || !parkingFrontages.includes(b.roads[k].tags.highway)) continue;
    const a = ps[k],
      z = ps[(k + 1) % ps.length],
      span = dist(a, z),
      u = unit(sub(z, a)),
      v = normal(u);
    const middle = dot(sub(c, a), u),
      depth = dot(sub(c, a), v);
    if (depth < 43 || span < 45) continue;
    for (const f of row) f.at = dot(sub(f.p, a), u);
    row.sort((x, y) => x.at - y.at);
    let prev = 6;
    function gap(end) {
      if (end - prev < 3.4) return;
      const at = clamp(middle, prev + 1.7, end - 1.7),
        offset = middle - at;
      if (Math.abs(offset) > 48) return;
      gaps.push({ u, v, p: add(a, u, at), depth, offset, score: Math.abs(offset) * 1.2 + Math.min(78, depth) });
    }
    for (const f of row) {
      gap(f.at - f.w / 2);
      prev = f.at + f.w / 2;
    }
    gap(span - 6);
  }
  const width = r(39, 63),
    height = r(39, 51),
    reach = r(62, 79);
  // Reserve every existing front-door approach even in a compact display
  // query where driveways and paths have not yet been emitted.
  function vacant(ring, curb) {
    const box = bounds(ring);
    return (
      (!onLand || dryLotBoundary(ring, onLand)) &&
      !taken.test(box, e => hits(e.box, box) && ringsIntersect(e.test, ring)) &&
      !frontages.some(f => ring.some((p, i) => intersection(p, ring.at(i - 1), f.p, f.origin))) &&
      clearOfCorridors(ring, box, corridors, curb)
    );
  }
  gaps.sort((a, b) => a.score - b.score);
  for (const { u, v, p, depth, offset } of gaps.slice(0, 10)) {
    const curb = curbAt(p, u, corridors);
    if (!curb || curb.street.tags.foot === 'no' || curb.street.tags.access === 'no') continue;
    const span = Math.min(depth, reach),
      shift = clamp(offset, -21, 21);
    const center = add(add(curb.p, v, span), u, shift);
    if (ps.some((a, k) => segDist2(center, a, ps.at(k - 1)) < 33 ** 2)) continue;
    for (const scale of [1, 0.8, 0.64]) {
      const w = width * scale,
        h = height * scale,
        reserve = rectangle(center, u, w + 4, h + 4);
      if (!contained(reserve, ps, convex) || !vacant(reserve)) continue;
      const bend = add(curb.p, v, Math.min(33, span * 0.61));
      const passage = Math.abs(shift) < 0.1 ? [curb.p, center] : [curb.p, bend, center];
      const clear = passage.every((q, i) => {
        if (!i) return true;
        const a = passage[i - 1],
          axis = unit(sub(q, a)),
          n = dist(a, q),
          start = i === 1 ? add(a, axis, curb.gap) : a;
        return (
          contained(rectangle(lerp(start, q, 0.5), axis, dist(start, q), 2.6), ps, convex) &&
          vacant(rectangle(lerp(a, q, 0.5), axis, n, 2.6), i === 1 ? curb : null)
        );
      });
      if (!clear) break;
      let addressRoad = curb.street;
      // Preserve the garden and the wing at a bridge abutment. Only the
      // short approach across the verge needs to move down to street level.
      if (corridors.gradeAccess?.changed.has(curb.street.id)) {
        const threshold = add(curb.p, v, curb.gap + 1.3);
        const entry = placeGate(corridors, curb.p, threshold, u, 10, onLand);
        if (!entry) break;
        if (dist2(entry.path[0], curb.p) > 0.0001) {
          const safe = entry.path.every((q, i) => {
            if (!i) return true;
            const a = entry.path[i - 1];
            return vacant(rectangle(lerp(a, q, 0.5), unit(sub(q, a)), dist(a, q), 2.4), curb);
          });
          if (!safe) break;
          passage.splice(0, 1, ...entry.path);
          if (entry.road.tags.name !== curb.street.tags.name) addressRoad = entry.road;
        }
      }
      const id = b.id + '/court';
      const wing = h >= 34 && w >= 32 && r() < 0.77;
      const back = wing ? r(10, 13) : 0,
        gardenDepth = h - (wing ? back + 3 : 0);
      const middle = add(center, v, (gardenDepth - h) / 2);
      out.push(polygon(id, rectangle(middle, u, w, gardenDepth), { leisure: 'garden', access: 'permissive' }));
      if (wing) {
        const door = add(center, v, h / 2 - back);
        const ring = rectangle(add(door, v, back / 2), u, w * r(0.55, 0.84), back);
        ring.splice(1, 0, door);
        // Count from the actual public mouth, even if the walk bends.
        // Front doors already occupy the plain number and its A suffix.
        const address = {};
        if (addressRoad.tags.name) {
          const number = frontageAddress(passage[0], addressRoad, sub(door, passage[0]), town);
          address['addr:city'] = town.name;
          address['addr:street'] = addressRoad.tags.name;
          address['addr:housenumber'] = number.endsWith('A') ? number.slice(0, -1) + 'C' : number + 'B';
        }
        const wingTags = {
          ...address,
          building: 'apartments',
          'building:levels': String(r.int(2, 4)),
          'roof:shape': r.pick(['gabled', 'flat'])
        };
        recordDwelling(context, b.s + 85241, wingTags);
        out.push(polygon(id + '/wing', ring, wingTags));
        if (detail >= 17) out.push(point(id + '/door', door, { entrance: 'main' }, { detail: 17 }));
        passage.push(door);
      }
      out.push(
        line(
          id + '/walk',
          passage,
          { highway: 'footway', surface: 'paving_stones', access: 'permissive' },
          { court: true, detail: 15 }
        )
      );
      if (detail >= 16)
        for (const sign of [-1, 1]) {
          const p = add(add(middle, u, w * sign * r(0.25, 0.39)), v, gardenDepth * r(-0.3, 0.3));
          if (passage.some((q, i) => i && segDist2(p, passage[i - 1], q) < 3 ** 2)) continue;
          out.push(point(id + '/tree' + sign, p, { natural: 'tree', leaf_type: 'broadleaved' }, { detail: 16 }));
        }
      return true;
    }
  }
  return false;
}
// A house's reserved rectangle gives a stable rear wall even if its
// visible footprint has wings. Compare plausible back plots in the same
// block before deciding which, if any, can take a private garden.
function rearGarden(b, taken, corridors, out, detail, convex, onLand) {
  const parcels = taken.query(b.box || bounds(b.ps)).filter(e => e.edge != null);
  const r = random(b.s + 31407);
  const candidates = [];
  for (const { test, edge } of parcels) {
    const front = lerp(test[0], test[1], 0.5);
    const gate = nearest(front, b.ps[edge], b.ps[(edge + 1) % b.ps.length]);
    const rear = lerp(test[2], test[3], 0.5);
    const u = unit(sub(test[2], test[3])),
      v = normal(u);
    const width = dist(test[2], test[3]) - r(0.7, 1.8);
    const depth = Math.min(dot(sub(b.c, rear), v), width * r(1.1, 2.3), Math.sqrt(b.A) * r(0.16, 0.26));
    // Favour large plots sheltered inside the block. At one quarter of
    // the typical block width from the core, halve the area score.
    const balance = 1 / (1 + (16 * dist2(add(rear, v, depth / 2), b.c)) / b.A);
    candidates.push({ front, gate, rear, u, v, width, depth, balance, quality: balance * width * depth });
  }
  const usable = candidates.filter(c => c.width > 5 && c.depth > 6).sort((a, b) => b.quality - a.quality);
  let best,
    score = 0;
  for (const { rear, u, v, width, depth, balance } of usable.slice(0, 7)) {
    for (const factor of [1, 0.76, 0.54]) {
      const d = depth * factor;
      if (d < 6 || width * d * balance <= score) break;
      const start = add(rear, v, 1.15),
        center = add(start, v, d / 2);
      const buffer = rectangle(center, u, width + 0.8, d + 0.8),
        box = bounds(buffer);
      if (
        !contained(buffer, b.ps, convex) ||
        (onLand && !dryLotBoundary(buffer, onLand)) ||
        taken.test(box, e => hits(e.box, box) && ringsIntersect(e.test, buffer)) ||
        !clearOfCorridors(buffer, box, corridors)
      )
        continue;
      // Also reserve each front path in low-detail views where doors and
      // driveways haven't been emitted yet.
      if (
        candidates.some(({ front, gate }) => buffer.some((p, i) => intersection(p, buffer.at(i - 1), front, gate)))
      )
        continue;
      score = width * d * balance;
      best = { start, u, v, width, d };
      break;
    }
  }
  if (!best) return;
  const { start, u, v, width, d } = best;
  const at = (x, y) => add(add(start, u, width * x), v, d * y);
  const id = b.id + '/garden';
  const ring = [at(-0.5, 0), at(0.5, 0)];
  if (width > 10 && r() < 0.53) ring.push(at(0.5, r(0.68, 0.9)), at(r(0.19, 0.41), 1));
  else ring.push(at(0.5, 1));
  ring.push(at(-0.5, r(0.8, 1)));
  out.push(polygon(id, ring, { leisure: 'garden', access: 'private' }));
  if (detail < 16 || r() > 0.62) return;
  const p = at(r(-0.28, 0.28), r(0.45, 0.72));
  if (!out.some(f => f.tags.natural === 'tree' && dist2(f.p[0], p) < 4 ** 2))
    out.push(point(id + '/tree', p, { natural: 'tree', leaf_type: 'broadleaved' }, { detail: 16 }));
}

// Keep the footprint and lot-specific draws. A wide plot in a small
// village is often a pair of houses, especially away from the main road.
function villageHome(tags, town, block, seed, width, main, terraced) {
  const demand = clamp((town.population - 175) / 900);
  const activity = clamp(
    0.48 * clamp(1 - block.density) +
      (main ? 0.28 : 0) +
      (block.layout === 'grid' ? 0.15 : 0) +
      (['market', 'harbour', 'terraces'].includes(town.form) ? 0.14 : 0)
  );
  const pressure = demand * activity;
  if (tags.building === 'apartments') {
    if (roll(seed, 683) < pressure * 0.52) {
      tags['building:levels'] = roll(seed, 684) < pressure ? '3' : '2';
      return;
    }
    tags.building = terraced ? 'house' : width >= 14 && roll(seed, 685) < 0.54 ? 'semidetached_house' : 'detached';
  }
  if (+tags['building:levels'] > 2) {
    tags['building:levels'] =
      roll(seed, 686) < pressure * 0.13 ? '3' : roll(seed, 687) < 0.32 + activity * 0.48 ? '2' : '1';
  }
}

// A narrow walk around a bridge abutment does not provide vehicle access.
// Keep the existing door and the public street at its original grade.
function loadingDrive(corridors, site, entry, onLand) {
  if (!entry || entry.path.length !== 2 || dist2(entry.path[0], site.roadPt) > 1e-6) return false;
  const t = entry.road.tags;
  if ((!realWidths[t.highway] && t.highway !== 'unclassified') || t.motor_vehicle === 'no' || t.vehicle === 'no')
    return false;
  const apron = [];
  for (const sign of [-1, 1]) {
    const a = add(site.roadPt, site.u, sign * site.gateHalf),
      b = add(site.origin, site.u, sign * site.gateHalf);
    if (!clearGate(corridors, a, b, false)) return false;
    if (onLand && (!onLand(a) || !onLand(lerp(a, b, 0.5)) || !onLand(b))) return false;
    if (sign < 0) apron.push(a, b);
    else apron.push(b, a);
  }
  const box = bounds(apron);
  return !corridors.banks?.some(
    f => hits(f.box, box) && ringsIntersect(f.p, apron) && !f.holes?.some(h => contained(apron, h))
  );
}

// Place frontages along the actual edges of the block. Corner lots compete
// for area by deterministic priority and are tested against the whole block.
export function develop(b, town, corridors, detail = 19, world, packLot, survey) {
  const hillside = b.hillside && b.kind === 'residential' && detail >= 15 && world?.grade;
  // A raised garden needs the whole parcel, including neighbouring claims.
  // Run the detailed pass even for a compact display packet on those blocks.
  if (hillside) {
    detail = 19;
    packLot = undefined;
  }
  const shire = isShire(town);
  const sites = survey || hillside || (shire && detail >= 16) ? [] : null;
  const out = [],
    { id, kind, ps, s, density, A, c } = b;
  if (kind === 'open') return [];
  if (!['residential', 'retail', 'commercial', 'industrial'].includes(kind)) {
    civic(b, town, corridors, out, detail);
    return out;
  }
  const r = random(s + 1341),
    profile = profiles[town.k],
    taken = new Grid(33);
  const industry = kind === 'industrial',
    shop = kind === 'retail',
    office = kind === 'commercial';
  const fringe = typeof b.fringe === 'number' ? b.fringe : 0;
  const dense = (density < 0.36 && fringe < 0.28) || shop || office,
    urban = town.t === 0;
  const garden = b.layout === 'garden',
    rows = b.layout === 'terraces',
    historic = b.layout === 'historic';
  const fronts =
    urban && dense && kind === 'residential' && A >= 13500 && !garden && !b.roadOffset ? ps.map(() => []) : null;
  const local = !shire && kind === 'residential' ? regionalPlans(world, town, b) : null;
  const context = fabricContext(world, town, b);
  const district = districtPlanFor(context, town, b);
  const frontsPlan = shire ? shireFront(town, b) : district;
  let tradeIndex = 0, placed = 0;
  const towers = district?.core ? [] : null;
  const terraced = frontsPlan?.attached ?? (
    fringe < 0.47 &&
    !industry &&
    !garden &&
    (rows || historic || town.k === 2 || town.k === 0 || town.k === 3 || dense) &&
    r() < (rows ? 0.933 : dense ? 0.87 : 0.54));
  const flats = frontsPlan?.flats ?? (
    fringe < 0.55 &&
    !industry &&
    !rows &&
    (!garden || dense) &&
    ((urban && dense && r() < 0.65) || r() < (town.k === 1 ? 0.39 : 0.19)));
  const verge = frontsPlan?.verge ?? (
    (garden
      ? r(5.5, 11)
      : historic
        ? r(0.45, 2.2)
        : rows
          ? r(0.92, 3.4)
          : r(dense ? 0.52 : 1.35, dense ? 3.3 : town.k === 5 ? 12 : 7)) +
    fringe * 5.8);
  let market,
    inhabited = false;
  const venueNames = new Set(),
    candidates = [],
    convex = convexBlock(ps);
  for (let k = 0; k < ps.length; k++) {
    const a = ps[k],
      q = ps[(k + 1) % ps.length],
      road = b.roads[k],
      hw = road.tags.highway;
    const l = dist(a, q);
    if (!hw || hw === 'motorway' || hw === 'motorway_link' || hw === 'footway' || l < 9.2) continue;
    const u = unit(sub(q, a)),
      v = normal(u),
      main = ['primary', 'secondary', 'tertiary', 'trunk'].includes(hw);
    const major = industry || office,
      base = frontsPlan?.spacing ?? (industry
        ? r(31, 68)
        : office
          ? r(19, 42)
          : flats
            ? r(16, 27)
            : (rows
                ? 7.8
                : garden
                  ? Math.max(profile.front * 1.55, 17)
                  : profile.front * (dense ? 0.92 : 1.24) * (terraced ? 0.91 : 1.18)) *
              (town.t === 2 ? 1.31 : 1) *
              (1 + fringe * 0.71));
    const n = Math.max(1, Math.round((l - 9) / base)),
      interval = (l - 9) / n;
    if (interval < 5.9) continue;
    const front = verge + rightOfWay(road) + r(0.1, 1.62),
      depth = frontsPlan?.depth ?? (industry ? r(22, 58) : office ? r(17, 33) : flats ? r(14, 22) : dense ? r(12, 19) : r(9, 15.4));
    for (let i = 0; i < n; i++) {
      const vacant = shire ? (terraced ? 0.051 : 0.117) : town.t === 2 ? 0.19 :
        dense ? 0.012 : density > 0.7 ? 0.105 : 0.052;
      if (r() < vacant + fringe ** 2 * 0.41) continue;
      // On a roadside strip the polygon begins at the verge. Driveways
      // and addresses still start on the actual street centreline.
      const gate = add(a, u, 4.5 + interval * (i + 0.5)),
        roadPt = b.roadOffset ? add(gate, v, -b.roadOffset) : gate,
        setback = front + (terraced ? 0 : r(-0.2, 2.3));
      const w = Math.min(
        fringe > 0.45 && !major ? 18 : Infinity,
        interval * (terraced ? 0.991 : major ? r(0.72, 0.94) : flats ? r(0.63, 0.92) : r(0.5, 0.798))
      );
      const h = shire ? Math.min(depth * r(0.85, 1.12), terraced ? Math.max(6.3, w * 0.91) : 9.85) :
        depth * r(0.77, 1.19);
      candidates.push({
        u,
        v,
        w,
        h,
        interval,
        road,
        roadPt,
        setback,
        main,
        k,
        i,
        score: shire ? (main || road.from || road.id.endsWith('/lane') ? 1.75 : 0) +
          Math.min(0.48, l / 250) - dist(roadPt, town.p) / 87 + r() * 0.12 :
          r() + Number(main) * 0.68 + Math.min(1, l / 135)
      });
    }
  }
  candidates.sort((a, b) => b.score - a.score);
  const onLand = coastalLotTest(town, b, corridors);
  const busy = (urban ? (density < 0.22 ? 0.44 : density < 0.48 ? 0.22 : 0.085) : 0.064) * (1 - fringe * 0.92);
  // A village can convert a planned flat into a house after the plot
  // is placed. Keep that physical row stable across population changes.
  const rowEdges = terraced && kind === 'residential' && (!flats || town.t === 2) ? [] : null;
  const clearPlot = (p, box) =>
    contained(p, ps, convex) && (!onLand || p.every(onLand)) && clearOfCorridors(p, box, corridors);
  for (const lot of candidates) {
    if (shire && placed >= b.shirePlots) break;
    const { u, v, road, main, k, i } = lot,
      suffix = k + '-' + i;
    const seed = hashInt(s ^ Math.imul(37783, k) ^ Math.imul(i, 3779)),
      lr = random(seed);
    const style = shire || lr() < (rows ? 0.71 : garden ? 0.34 : 0.51) ? 'rect' : lr.pick(['T', 'U', 'L', 'L']);
    let corner = false;
    for (const m of [1, 0.77, 0.53, -1, -2, -3]) {
      if (m < 0 && !corner) break;
      const tight = m < 0;
      const w = tight ? Math.min(lot.interval * 0.91, Math.max(lot.w, 7)) : lot.w * (m === 1 ? 1 : 0.894);
      const shift = m >= -1 ? 0 : (m === -2 ? 1 : -1) * Math.max(0, (lot.interval - w) / 2 - 0.07);
      const roadPt = shift ? add(lot.roadPt, u, shift) : lot.roadPt;
      const edge = Math.max(rightOfWay(road), b.roadOffset || 0);
      const setback = tight ? Math.min(lot.setback, edge + 0.8) : lot.setback;
      const origin = add(roadPt, v, setback);
      const h = tight ? Math.max(5.8, (industry ? 119 : 40) / w, lot.h * 0.48) : lot.h * m;
      if (w < 4.45 || h < 5.7 || w * h < (industry ? 118 : 39) || h > lot.h) continue;
      if (!contains(origin, ps)) continue;
      if (town.coast && !coastalFrontage(corridors, roadPt, origin, onLand)) continue;
      const vergePoint = add(roadPt, v, Math.min(setback, edge));
      const test = rectangle(add(origin, v, h / 2), u, w, h),
        box = bounds(test);
      if (
        !contained(test, ps, convex) ||
        (onLand && !dryLotBoundary(test, onLand)) ||
        taken.test(box, e => e.edge !== k && hits(e.box, box) && ringsIntersect(e.test, test)) ||
        !clearOfCorridors(test, box, corridors)
      )
        continue;
      const site = reserveLot(taken, k, u, origin, vergePoint, test, box, industry ? 2 : shire && !terraced ? 1.6 : undefined);
      if (!site) {
        corner = true;
        continue;
      }
      site.roadPt = roadPt;
      const shape = houseShape(origin, u, w, h, style, lr);
      const building = industry
        ? lr.pick(['warehouse', 'industrial', 'industrial'])
        : office
          ? 'commercial'
          : shop
            ? 'retail'
            : flats
              ? 'apartments'
              : terraced
                ? 'house'
                : lr.pick(['house', 'detached', 'house', 'semidetached_house']);
      const levels = industry
        ? lr.int(1, 2)
        : office
          ? lr.int(3, urban ? 8 : 4)
          : flats
            ? lr.int(3, dense ? 6 : 4)
            : dense
              ? lr.int(2, 4)
              : lr.int(1, 2);
      const tags = {
        building,
        'building:levels': String(levels),
        'roof:shape': industry || office || town.k === 3 ? 'flat' : lr.pick(['gabled', 'hipped', 'gabled'])
      };
      if (b.urbanTerrace && levels < (flats ? 6 : 4))
        tags['building:levels'] = String(Math.max(levels + 1, terraced && density < 0.52 ? 3 : 2));
      if (town.t === 2 && kind === 'residential') villageHome(tags, town, b, seed, w, main, terraced);
      if (road.tags.name) {
        tags['addr:street'] = road.tags.name;
        const frontage = road.numbering?.path || road.from ? roadPt : origin;
        tags['addr:housenumber'] = frontageAddress(frontage, road, v, town);
        tags['addr:city'] = town.name;
      }
      const center = add(origin, v, h * 0.36);
      let holes;
      if ((!district || district.inherited) && style === 'rect' && w > 25 && h > 26 && !industry && lr() < 0.6) {
        holes = [rectangle(add(origin, v, h * 0.5), u, w * 0.38, h * 0.43).reverse()];
      }
      let outline;
      // A business must have a public approach across its own frontage.
      // Resolve the same split grade at map and door zooms.
      const shopFront = shire && b.shireTrades?.[tradeIndex] && w >= 6.1 && w * h >= 47 &&
        clearGate(corridors, roadPt, origin);
      const trade = shopFront && shopFront.tags.foot !== 'no' && !['private', 'no', 'customers'].includes(shopFront.tags.access)
        ? shireTrade(town, b.shireTrades[tradeIndex++]) : null;
      if (shire) {
        placed++;
        shireHouse(town, b, seed, tags, w, h, trade);
        outline = test;
      } else if (district && !keepStructure(district, seed, tags, w, h, holes)) {
        holes ||= districtCourt(district, seed, origin, u, v, w, h, tags);
        outline = districtLot(district, seed, tags, origin, u, v, w, h, test, holes);
      } else {
        if (local) residentialMaterials(tags, local, seed, style === 'rect' && w / h > 0.77 && w / h < 1.3);
        const residentialCourt = !holes && courtVoid(context, seed, origin, u, v, w, h, terraced || !!rowEdges, tags);
        if (residentialCourt) holes = residentialCourt;
        const baseline = residentialCourt ? test : holes ? shape : regionalHouse(local, seed, origin, u, v, w, h, terraced, shape);
        outline = designLot(context, seed, tags, origin, u, v, w, h, terraced || !!rowEdges, baseline, holes);
        if (district) describeStructure(district, seed, tags, w, h, holes);
      }
      recordDwelling(shire && context ? { ...context, rural: true, historic: true,
        year: Math.round(1720 + 173 * roll(b.s, 511)) } : context, seed, tags);
      // A display packet can consume the ordinary lot directly. Keep more
      // complex footprints and any extended tags as regular features.
      inhabited = true;
      // Hold full-width neighbours until the last site on this block is
      // known. A smaller retry has lost its party wall and stands alone.
      const inRow = rowEdges && m === 1 && !holes && lot.interval - w <= 0.25;
      if (rowEdges && tags.building === 'house') tags.building = 'detached';
      // Resolve the skyline on the complete block before freezing the
      // compact map attributes. Every approach still uses the original gate.
      const tower = towers && !holes && w >= 14 && h >= 14 && w * h >= 265;
      const packed = !tower && !inRow && packLot && detail < 16 && !holes && packLot(suffix, outline, tags);
      let fid;
      if (!packed) {
        fid = id + '/lot' + suffix;
        const home = polygon(fid, outline, tags, holes ? { holes } : undefined);
        // A deep shop or warehouse can span several sectors. Record the
        // actual doorstep even when a crop sees only its back wall.
        if (town.t < 2 && activeStreet(road) && !road.tags.bridge &&
            Math.max(home.box[2]-home.box[0],home.box[3]-home.box[1]) > 28 &&
            dist2(origin,roadPt) < 14**2 && dist2(town.p,roadPt) < (town.metro ? 25400 : 0.9*town.r)**2)
          home.frontGrade = add(origin,v,-1);
        if (inRow) (rowEdges[k] ??= [])[i] = { site, home, interval: lot.interval, suffix };
        if (tower) towers.push({ home, suffix, seed, tags, w, h, centre: add(origin, v, h / 2),
          score: Math.min(w, h) + Math.sqrt(w * h) + (main ? 6 : 0) });
        if ((!inRow && !tower) || !packLot || detail >= 16) out.push(home);
      }
      if (fronts) fronts[k].push({ p: roadPt, origin, w });
      let customer = false;
      if (trade || (!shire && !industry && lr() < (shop ? 0.88 : office ? 0.58 : busy * (main ? 1.93 : 0.68)))) {
        const occupant = trade || tenant((market ??= marketPlan(b, town)), seed, lr, main, Math.abs(area(district && !district.inherited ? outline : shape)));
        if (occupant) {
          const { key, type, cuisine } = occupant;
          // Work through the whole block in stable lot order, including stores
          // hidden at this zoom. Search, exports and nested views must all agree.
          const name = trade?.name || venueName(town, seed, occupant, center, venueNames, tags['addr:street']);
          venueNames.add(name);
          if (detail < 16 && key === 'shop') break;
          const business = { [key]: type, name, opening_hours: businessHours(type, seed) };
          if (trade) business[shireKey] = 'english';
          if (occupant.brand) business.brand = occupant.brand;
          for (const address of ['addr:street', 'addr:housenumber', 'addr:city'])
            if (tags[address]) business[address] = tags[address];
          if (cuisine) business.cuisine = cuisine;
          fid ??= id + '/lot' + suffix;
          out.push(point(fid + '/business', holes ? add(origin, v, 3.5) : center, business));
          customer = true;
        }
      }
      // All remaining draws use a lot-specific RNG. Lower-detail requests
      // can stop here without changing the next building or its business.
      if (detail < 16) break;
      // The front-wall midpoint is shared by the entrance and its approach.
      // Keep the lot's existing random draws for gardens and private drives.
      lr(); // Keep the historic draw for the optional entrance.
      const door = customer ? { entrance: 'main', access: 'customers' } : { entrance: 'main' };
      if (shire) door[shireKey] = 'english';
      out.push(point(fid + '/door', origin, door, { detail: customer ? 17 : 18 }));
      const approach = setback > 4.5 && lr() < (terraced ? 0.38 : 0.74);
      const drive = approach && !terraced && !flats && setback > 6 && lr() < (shire ? 0.18 : 0.76) && !customer;
      let entry = placeGate(corridors, roadPt, origin, u, w, onLand);
      if (!entry && !industry) entry = pavementGate(corridors, roadPt, origin, onLand);
      const isDrive = industry
        ? loadingDrive(corridors, site, entry, onLand)
        : drive && (shire ? loadingDrive(corridors, site, entry, onLand) : entry?.road.tags.footway !== 'sidewalk');
      if (sites) {
        site.id = fid;
        site.interval = lot.interval;
        site.streetId = entry?.road?.id;
        site.setback = dist(origin, vergePoint);
        sites.push(site);
      }
      if (entry) {
        out.push(
          line(
            fid + '/access',
            entry.path,
            isDrive && entry.path.length === 2
              ? {
                  highway: 'service',
                  service: 'driveway',
                  access: 'private',
                  ...(shire ? { [shireKey]: 'english', lane_markings: 'no', width: '3.2', surface: 'compacted' } : {}),
                  ...(industry ? { width: String(2 * site.gateHalf), surface: 'paved' } : {})
                }
              : { highway: 'footway', surface: 'paving_stones', access: customer ? 'customers' : 'private',
                  ...(shire ? { [shireKey]: 'english', width: '1.4' } : {}) },
            { detail: isDrive ? 16 : 17 }
          )
        );
      }
      if (!shire && !dense && lr() < 0.59) {
        const tree = add(origin, v, h + lr(3, 10));
        if (
          contains(tree, ps) &&
          !taken.test(bounds([tree]), e => contains(tree, e.test)) &&
          clearOfCorridors([tree], bounds([tree]), corridors)
        )
          out.push(point(fid + '/tree', tree, { natural: 'tree', leaf_type: 'broadleaved' }, { detail: 16 }));
      }
      break;
    }
  }
  if (towers?.length) {
    commissionTowers(district, towers, b.hillside && world?.grade);
    if (packLot && detail < 16)
      for (const { home, suffix, tags } of towers) if (!packLot(suffix, home.p, tags)) out.push(home);
  }
  if (rowEdges) {
    joinTerraces(rowEdges, taken, clearPlot);
    if (packLot && detail < 16)
      for (const edge of rowEdges)
        if (edge)
          for (const member of edge) {
            if (member && !packLot(member.suffix, member.home.p, member.home.tags)) out.push(member.home);
          }
  }
  const court = fronts && sharedCourt(b, town, fronts, taken, corridors, out, detail, convex, onLand, context);
  if (!shire && !court && kind === 'residential' && A > 2900 && r() < 0.39) {
    rearGarden(b, taken, corridors, out, detail, convex, onLand);
  } else if (!shire && !court && contains(c, ps) && A > 2900) {
    const u = b.axis,
      w = Math.min(Math.sqrt(A) * 0.31, 39),
      q = rectangle(c, u, w, w * 0.68),
      box = bounds(q);
    if (
      contained(q, ps, convex) &&
      !taken.test(box, e => hits(e.box, box) && ringsIntersect(e.test, q)) &&
      clearOfCorridors(q, box, corridors)
    ) {
      if (industry || office || shop) customerParking(b, '/carpark', q, c, corridors, taken, out);
      else if (inhabited && r() < 0.34)
        out.push(polygon(id + '/shed', rectangle(c, u, 7, 4), { building: 'shed' }));
    }
  }
  if (detail < 16) return out;
  const visible = out.filter(f => {
    if (f.tags.natural) return !taken.test(f.box, e => contains(f.p[0], e.test));
    if (f.kind === 'line' && f.id.endsWith('/access')) {
      for (let i = 1; i < f.p.length; i++) {
        const a = f.p[i - 1],
          b = i === f.p.length - 1 ? lerp(a, f.p[i], 0.999) : f.p[i];
        if (taken.test(f.box, e => hits(e.box, f.box) && ringsIntersect(e.test, [a, b]))) return false;
      }
      return true;
    }
    return true;
  });
  if (sites?.length) {
    surveyPlots(b, town, sites, taken, visible, clearPlot, survey, hillside && world);
    if (shire) shireGardens(sites, visible);
  }
  if (shire && sites) shireMargins(b, sites, rightOfWay, clearPlot, visible, corridors);
  return visible;
}
