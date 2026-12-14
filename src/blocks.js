import { regionalHouse, regionalPlans, residentialMaterials } from './architecture.js';
import { frontageAddress } from './addresses.js';
import { insetRing, booleanRings } from './geometry.js';
import { parkCrossing } from './topology.js';
import { marketPlan, tenant, businessHours } from './commerce.js';
import { worship } from './languages.js';
import {
  add,
  area,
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
import { profiles, facilityName } from './names.js';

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
  return realWidths[f.tags.highway] || 2;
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
export function zone(b, town) {
  const { kind, s, id } = b,
    tag = {};
  switch (kind) {
    case 'open':
      return null;
    case 'residential':
      return polygon(id + '/use', b.ps, { landuse: 'residential' }, { surface: 'block' });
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
  return polygon(id + '/use', outline(b), tag);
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
    for (let i = 0; i < 37; i++) {
      const position = offset + (i % 2 ? -1 : 1) * Math.ceil(i / 2) * 2.5;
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
      return;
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
function civic(b, town, corridors, out, detail) {
  const { c, id, ps, kind, axis, A, s } = b,
    r = random(s);
  const park = kind === 'park',
    sport = kind === 'pitch';
  if (!contains(c, ps)) return;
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
      if (kind === 'school') out.push(point(id + '/main/door', q, { entrance: 'main' }, { detail: 17 }));
      return true;
    }
  };
  const path = { highway: 'footway', surface: 'paving_stones' };
  if (sport) return recreation(b, sides, corridors, out, link, path);
  if (park) {
    for (let j = 0; j < Math.min(sides.length, 4); j++) link(c, j, path);
    if (detail < 14) return;
    const w = Math.sqrt(A);
    const parkBoundary = outline(b);
    const walks = out.filter(f => f.tags.highway === 'footway');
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
  if (kind === 'meadow' || kind === 'grass' || kind === 'allotments') return;
  const church = kind === 'church',
    school = kind === 'school';
  // The school grounds are inset from the street block. Test entire edges
  // against both boundaries, including recesses between the corners.
  const grounds = school && outline(b);
  const fits = shape => contained(shape, ps) && clearOfCorridors(shape, bounds(shape), corridors);
  const size = Math.sqrt(A),
    width = church ? 31 : Math.min(81, size * 0.62),
    height = church ? 13 : width * r(0.37, 0.68);
  for (let mult = 1, step = 0.105; mult > 0.24; mult -= step) {
    const w = width * mult,
      h = height * mult,
      ps2 = rectangle(c, u, w, h);
    if (!fits(ps2)) continue;
    if (grounds && !contained(ps2, grounds)) {
      // The inset can be centimetres away. A whole size down would waste
      // much of the floor space on a small plot.
      step = 0.01;
      continue;
    }
    let tags;
    if (church) {
      const [building, religion] = worship(town.l);
      tags = {
        building,
        amenity: 'place_of_worship',
        religion,
        name: facilityName(town.l, s, 'church', town.name),
        'building:levels': '2'
      };
    } else tags = { building: school ? 'school' : 'hospital', 'building:levels': school ? '2' : '4' };
    // The front wall, paved approach and tagged school entrance share a
    // single point. Preserve the wall vertex even in compact overviews.
    const front = add(c, normal(u), -h * 0.5);
    if (school && sides.length) ps2.splice(1, 0, front);
    out.push(polygon(id + '/main', ps2, tags));
    if (sides.length) link(front, 0, path);
    if (A > 4000) {
      // Close part of the gap behind the school before reducing play space.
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
        if (!fits(yard) || (grounds && !contained(yard, grounds))) continue;
        if (school) out.push(polygon(id + '/yard', yard, { leisure: 'playground' }));
        else {
          const taken = new Grid(33),
            box = bounds(ps2);
          taken.add(box, { box, test: ps2 });
          customerParking(b, '/yard', yard, q, corridors, taken, out);
        }
        break;
      }
    }
    return;
  }
  if (A < 5400)
    out.push(
      point(id + '/poi', c, {
        ...(church ? { amenity: 'place_of_worship', religion: worship(town.l)[1] } : { amenity: kind }),
        name: facilityName(town.l, s, kind, town.name)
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

// Some plot edges survive after clipping a street or shifting a railway.
// Require the actual street at the gate and a clear walk to the front wall.
function homeFrontage(corridors, gate, front) {
  const path = [gate, front],
    box = bounds(path);
  let street = false;
  const blocked = corridors.test(box, g => {
    if (!hits(box, g.buffer)) return false;
    if (g.area) return !g.holes?.some(h => contained(path, h)) && ringsIntersect(g.area, path);
    const t = g.f?.tags;
    if (!t || t.bridge || t.tunnel) return false;
    if (
      t.highway &&
      t.access !== 'private' &&
      !t.highway.startsWith('motorway') &&
      segDist2(gate, g.a, g.b) < 1e-6
    )
      street = true;
    if (!t.railway && !t.waterway && !t.barrier) return false;
    const r = g.w ** 2;
    return (
      intersection(gate, front, g.a, g.b) ||
      segDist2(gate, g.a, g.b) < r ||
      segDist2(front, g.a, g.b) < r ||
      segDist2(g.a, gate, front) < r ||
      segDist2(g.b, gate, front) < r
    );
  });
  return street && !blocked;
}

// Look for real gaps in the completed frontage. A shared courtyard may
// move toward its entrance on a deep plot, without removing a home or
// changing street numbers to make room.
function sharedCourt(b, fronts, taken, corridors, out, detail, convex, onLand) {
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
      (!onLand || ring.every(onLand)) &&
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
        out.push(
          polygon(id + '/wing', ring, {
            building: 'apartments',
            'building:levels': String(r.int(2, 4)),
            'roof:shape': r.pick(['gabled', 'flat'])
          })
        );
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
        (onLand && !buffer.every(onLand)) ||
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
    if (terraced) tags.house = 'terraced';
  }
  if (+tags['building:levels'] > 2) {
    tags['building:levels'] =
      roll(seed, 686) < pressure * 0.13 ? '3' : roll(seed, 687) < 0.32 + activity * 0.48 ? '2' : '1';
  }
}

// Place frontages along the actual edges of the block. Corner lots compete
// for area by deterministic priority and are tested against the whole block.
export function develop(b, town, corridors, detail = 19, world, packLot) {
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
  const local = kind === 'residential' ? regionalPlans(world, town, b) : null;
  const terraced =
    fringe < 0.47 &&
    !industry &&
    !garden &&
    (rows || historic || town.k === 2 || town.k === 0 || town.k === 3 || dense) &&
    r() < (rows ? 0.933 : dense ? 0.87 : 0.54);
  const flats =
    fringe < 0.55 &&
    !industry &&
    !rows &&
    (!garden || dense) &&
    ((urban && dense && r() < 0.65) || r() < (town.k === 1 ? 0.39 : 0.19));
  const verge =
    (garden
      ? r(5.5, 11)
      : historic
        ? r(0.45, 2.2)
        : rows
          ? r(0.92, 3.4)
          : r(dense ? 0.52 : 1.35, dense ? 3.3 : town.k === 5 ? 12 : 7)) +
    fringe * 5.8;
  let market;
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
      base = industry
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
              (1 + fringe * 0.71);
    const n = Math.max(1, Math.round((l - 9) / base)),
      interval = (l - 9) / n;
    if (interval < 5.9) continue;
    const front = verge + rightOfWay(road) + r(0.1, 1.62),
      depth = industry ? r(22, 58) : office ? r(17, 33) : flats ? r(14, 22) : dense ? r(12, 19) : r(9, 15.4);
    for (let i = 0; i < n; i++) {
      if (r() < (town.t === 2 ? 0.19 : dense ? 0.012 : density > 0.7 ? 0.105 : 0.052) + fringe ** 2 * 0.41)
        continue;
      // On a roadside strip the polygon begins at the verge. Driveways
      // and addresses still start on the actual street centreline.
      const gate = add(a, u, 4.5 + interval * (i + 0.5)),
        roadPt = b.roadOffset ? add(gate, v, -b.roadOffset) : gate,
        setback = front + (terraced ? 0 : r(-0.2, 2.3));
      const w = Math.min(
        fringe > 0.45 && !major ? 18 : Infinity,
        interval * (terraced ? 0.991 : major ? r(0.72, 0.94) : flats ? r(0.63, 0.92) : r(0.5, 0.798))
      );
      const h = depth * r(0.77, 1.19);
      candidates.push({
        u,
        v,
        w,
        h,
        road,
        roadPt,
        setback,
        main,
        k,
        i,
        score: r() + Number(main) * 0.68 + Math.min(1, l / 135)
      });
    }
  }
  candidates.sort((a, b) => b.score - a.score);
  // The analytic shoreline can fall just inside a 50 m contour segment.
  // Only blocks near a sea polygon need the additional terrain samples.
  const onLand =
    town.coast && corridors.onLand && corridors.test(pad(b.box, 65), g => g.area) ? corridors.onLand : null;
  const busy = (urban ? (density < 0.22 ? 0.44 : density < 0.48 ? 0.22 : 0.085) : 0.064) * (1 - fringe * 0.92);
  for (const lot of candidates) {
    const { u, v, roadPt, road, setback, main, k, i } = lot,
      suffix = k + '-' + i;
    const seed = hashInt(s ^ Math.imul(37783, k) ^ Math.imul(i, 3779)),
      lr = random(seed);
    const origin = add(roadPt, v, setback);
    if (!contains(origin, ps)) continue;
    if (town.coast && !coastalFrontage(corridors, roadPt, origin, onLand)) continue;
    const style = lr() < (rows ? 0.71 : garden ? 0.34 : 0.51) ? 'rect' : lr.pick(['T', 'U', 'L', 'L']);
    for (const m of [1, 0.77, 0.53]) {
      const w = lot.w * (m === 1 ? 1 : 0.894),
        h = lot.h * m;
      if (w < 4.45 || h < 5.7 || w * h < (industry ? 118 : 39)) break;
      const test = rectangle(add(origin, v, h / 2), u, w, h),
        box = bounds(test);
      if (
        !contained(test, ps, convex) ||
        (onLand && !test.every(onLand)) ||
        // Plots on this side have the same axes. Their width is capped
        // below the spacing of the gates, even for an attached terrace.
        taken.test(box, e => e.edge !== k && hits(e.box, box) && ringsIntersect(e.test, test)) ||
        !clearOfCorridors(test, box, corridors)
      )
        continue;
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
      if (terraced && building === 'house') tags.house = 'terraced';
      if (town.t === 2 && kind === 'residential') villageHome(tags, town, b, seed, w, main, terraced);
      if (local) residentialMaterials(tags, local, seed, style === 'rect' && w / h > 0.77 && w / h < 1.3);
      if (road.tags.name) {
        tags['addr:street'] = road.tags.name;
        const frontage = road.numbering?.path || road.from ? roadPt : origin;
        tags['addr:housenumber'] = frontageAddress(frontage, road, v, town);
        tags['addr:city'] = town.name;
      }
      const center = add(origin, v, h * 0.36);
      let holes;
      if (style === 'rect' && w > 25 && h > 26 && !industry && lr() < 0.6) {
        holes = [rectangle(add(origin, v, h * 0.5), u, w * 0.38, h * 0.43).reverse()];
      }
      const outline = holes ? shape : regionalHouse(local, seed, origin, u, v, w, h, terraced, shape);
      // A display packet can consume the ordinary lot directly. Keep more
      // complex footprints and any extended tags as regular features.
      const packed = packLot && detail < 16 && !holes && packLot(suffix, outline, tags);
      let fid;
      if (!packed) {
        fid = id + '/lot' + suffix;
        out.push(polygon(fid, outline, tags, holes ? { holes } : undefined));
      }
      taken.add(box, { box, test, edge: k });
      if (fronts) fronts[k].push({ p: roadPt, origin, w });
      let customer = false;
      if (!industry && lr() < (shop ? 0.88 : office ? 0.58 : busy * (main ? 1.93 : 0.68))) {
        const occupant = tenant((market ??= marketPlan(b, town)), seed, lr, main, Math.abs(area(shape)));
        if (occupant) {
          const { key, type, cuisine } = occupant;
          // Work through the whole block in stable lot order, including stores
          // hidden at this zoom. Search, exports and nested views must all agree.
          let name = facilityName(town.l, seed, type, town.name);
          for (let n = 1; n <= 8 && venueNames.has(name); n++)
            name = facilityName(town.l, hashInt(seed + n * 2654435769), type, town.name);
          venueNames.add(name);
          if (detail < 16 && key === 'shop') break;
          const business = { [key]: type, name, opening_hours: businessHours(type, seed) };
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
      const hasDoor = lr() < 0.51 || customer;
      if (hasDoor) {
        const door = customer ? { entrance: 'main', access: 'customers' } : { entrance: 'main' };
        out.push(point(fid + '/door', origin, door, { detail: customer ? 17 : 18 }));
      }
      const approach = setback > 4.5 && lr() < (terraced ? 0.38 : 0.74);
      const isDrive = approach && !terraced && !flats && setback > 6 && lr() < 0.76 && !customer;
      if (approach || customer || (hasDoor && kind === 'residential' && homeFrontage(corridors, roadPt, origin))) {
        out.push(
          line(
            fid + '/access',
            [roadPt, origin],
            isDrive
              ? { highway: 'service', service: 'driveway', access: 'private' }
              : { highway: 'footway', surface: 'paving_stones', access: customer ? 'customers' : 'private' },
            { detail: isDrive ? 16 : 17 }
          )
        );
      }
      if (!dense && lr() < 0.59) {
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
  const court = fronts && sharedCourt(b, fronts, taken, corridors, out, detail, convex, onLand);
  if (!court && kind === 'residential' && A > 2900 && r() < 0.39) {
    rearGarden(b, taken, corridors, out, detail, convex, onLand);
  } else if (!court && contains(c, ps) && A > 2900) {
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
      else if (r() < 0.34) out.push(polygon(id + '/shed', rectangle(c, u, 7, 4), { building: 'shed' }));
    }
  }
  if (detail < 16) return out;
  return out.filter(f => {
    if (f.tags.natural) return !taken.test(f.box, e => contains(f.p[0], e.test));
    if (f.kind === 'line' && f.id.endsWith('/access')) {
      const a = f.p[0],
        p = lerp(a, f.p[1], 0.992);
      return !taken.test(
        f.box,
        e => hits(f.box, e.box) && e.test.some((q, i) => intersection(q, e.test[(i + 1) % 4], a, p))
      );
    }
    return true;
  });
}
