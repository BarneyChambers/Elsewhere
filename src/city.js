import { isShire, shireLane, shireBend, shireBlocks, shireStreet, shireWetCut, reserveShireSpan } from './shires.js';
import { shirePassages } from './shire-paths.js';
import { clearHarbourTurns, harbourBlock, harbourSchool } from './harbour-blocks.js';
import { connectHarbourStreets } from './harbour-access.js';
import { markOfficeAvenues } from './districts.js';
import { townCircles } from './town-circles.js';
import { hillGrade, hillside, hillStreets } from './climbs.js';
import { staysDry } from './alignment.js';
import {
  add,
  sub,
  mix,
  lerp,
  dist,
  dist2,
  dot,
  dir,
  normal,
  unit,
  noise,
  nearest,
  hash,
  roll,
  random,
  TAU,
  area,
  centroid,
  contains,
  overlaps,
  pad,
  bounds,
  centerBox,
  hits,
  intersection,
  segDist2,
  key,
  line,
  point,
  simplify,
  smooth
} from './math.js';
import { reserveLandmarks, landmarkProgramme } from './landmarks.js';
import {
  reconnectSchools,
  shoreWalks,
  dryCorridors,
  coastalStreets,
  leaveCovesOpen,
  waterfront,
  coastBelt,
  dryBeaches
} from './coast.js';
import { Heap, roadGraph } from './path.js';
import { railwayServices, stationRecord, townPlatforms } from './rail-platforms.js';
import { roadWidth } from './traffic-rules.js';
import { land, sheets } from './terrain.js';
import { profiles, streetName, facilityName, nameWorshipSites, distinctName, gridStreetName, streetRegister } from './names.js';
import { footprint, anchors, townGrid, findSites } from './network.js';
import { riverEdge } from './drainage.js';
import { faces, segments, nodeLines } from './topology.js';
import {
  finishSpines,
  trimTownEnds,
  townOutskirts,
  pruneVacantStreets,
  retireEmptyEnds,
  balanceStreetEnds
} from './fringe.js';

// Use one width threshold when placing quays, choosing the dry side and
// suppressing accidental bridges. Otherwise an intermediate-width river
// deletes entire parent roads after their side streets have been allocated.
// An exposed tidal channel has no fixed bank for a street or promenade.
const needsQuays = f => f.width > 10 && !f.delta;
export const collectorCutArea = 179000;
export const landmarkCutArea = 142000;
export const neighbourhoodParkArea = 23500;
function localRoad(town, id, ps, type = 'residential', seedKey = id) {
  const major = type === 'tertiary' || type === 'secondary';
  const s = hash(seedKey, town.s);
  // In a metropolis, draw more side streets from the local place-name
  // vocabulary so nearby wards do not all repeat the same short list.
  const tags = {
    highway: type,
    name: streetName(town.l, s, major, '', town.metro && !major && roll(s, 73) >= 0.18),
    surface: 'asphalt',
    maxspeed: major ? '50' : '30'
  };
  if (major) tags.lanes = '2';
  if (!major && town.k !== 5 && roll(s, 7) < 0.12) tags.oneway = 'yes';
  if (type === 'footway' || type === 'service') {
    delete tags.maxspeed;
    delete tags.oneway;
    if (type === 'footway') {
      delete tags.name;
      tags.surface = 'paving_stones';
    } else if (roll(s, 40) < 0.62) tags.service = 'alley';
  }
  if (type === 'living_street') {
    tags.maxspeed = '20';
    tags.surface = 'paving_stones';
  }
  if (isShire(town)) {
    shireLane(tags);
    if (tags.name) tags.name = shireStreet(s, id.endsWith('/lane'));
  }
  return line(id, ps, tags, { tier: major ? 2 : 3 });
}
// Reserve enough room on both sides of a surface track for the rail bed,
// the parallel street and a verge.
function nearBranch(a, b, tracks) {
  const box = pad(bounds([a, b]), 12);
  return tracks.some(
    g =>
      hits(box, g.box) &&
      (intersection(a, b, g.a, g.b) ||
        Math.min(segDist2(g.a, a, b), segDist2(g.b, a, b), segDist2(a, g.a, g.b), segDist2(b, g.a, g.b)) < 12 ** 2)
  );
}

// A straight avenue may just graze the outside of a railway bend, crossing
// twice in the width of a junction. Ease it away before dividing the blocks.
// Keep genuine crossings through the station and both ends of the avenue.
function stationBend(ps, tracks, shape) {
  if (!tracks?.length || ps.length !== 2) return ps;
  const [a, b] = ps;
  const points = tracks.map(g => intersection(a, b, g.a, g.b)?.p).filter(Boolean);
  if (points.length !== 2 || dist2(...points) > 45 ** 2 || dist2(...points) < 0.01) return ps;
  const c = lerp(...points, 0.5),
    u = unit(sub(b, a)),
    v = normal(u);
  if (Math.min(dist(a, c), dist(b, c)) < 195) return ps;
  // Start with one carriageway and two verges of separation, keeping
  // the adjoining street alignment and the lots outside 180 m intact.
  for (const shift of [-18, 18, -36, 36]) {
    const center = add(c, v, shift);
    const detour = [add(c, u, -180), add(center, u, -30), add(center, u, 30), add(c, u, 180)];
    if (!detour.every(p => contains(p, shape))) continue;
    const way = [a, ...detour, b];
    if (way.every((p, i) => !i || !nearBranch(way[i - 1], p, tracks))) return way;
  }
  return ps;
}
// Secondary and orbital streets join the regional spokes. A gridded town
// instead starts with long, continuous avenues at a common local bearing.
function skeleton(town, shape, roads, hydro, tracks) {
  const { p, s, r, t, id, rotation } = town,
    rnd = random(s + 1021);
  const plan = [],
    names = new Set(roads.map(f => f.tags.name));
  function emit(ps, kind) {
    const f = localRoad(town, id + '/spine/' + plan.length, stationBend(ps, tracks, shape), kind);
    for (let i = 1; i <= 24 && names.has(f.tags.name); i++)
      f.tags.name = streetName(town.l, hash(f.id + '/name/' + i, s), kind !== 'residential');
    names.add(f.tags.name);
    plan.push(f);
  }
  if (town.hill) {
    for (const path of hillStreets(town, shape, roads)) emit(path, 'residential');
  } else if (!isShire(town) && townGrid(town.form, rnd)) {
    for (const d of [rotation, rotation + Math.PI / 2]) {
      const u = dir(d),
        n = normal(u),
        step = rnd(408, 643);
      for (let j = -Math.floor((0.82 * r) / step); j <= (0.82 * r) / step; j++) {
        const center = add(p, n, j * step);
        const hits = [];
        for (let m = 0; m < shape.length; m++) {
          const a = intersection(
            add(center, u, -r * 2),
            add(center, u, r * 2),
            shape[m],
            shape[(m + 1) % shape.length]
          );
          if (a) hits.push(a);
        }
        hits.sort((a, b) => a.t - b.t);
        for (let i = 1; i < hits.length; i += 2)
          if (dist(hits[i - 1].p, hits[i].p) > r * 0.3)
            emit([hits[i - 1].p, hits[i].p], j % 2 ? 'tertiary' : 'secondary');
      }
    }
  } else if (t < 2 && town.form !== 'radial') {
    const valley = town.form === 'valley',
      rural = town.form === 'terraces';
    const axis = valley ? town.angle : town.rotation;
    const count = t === 0 ? rnd.int(5, 9) : rnd.int(2, 5);
    for (let j = 0; j < count; j++) {
      const a = axis + (valley ? rnd(-0.18, 0.18) : j % 2 ? rnd(0.9, 1.93) : rnd(-0.5, 0.5));
      const u = dir(a),
        v = normal(u),
        base = add(p, v, ((j + 0.5) / count - 0.5) * r * (valley ? 0.72 : 1.42));
      const side = add(base, u, -2 * r),
        end = add(base, u, 2 * r),
        points = [];
      for (let m = 0; m < shape.length; m++) {
        const x = intersection(side, end, shape[m], shape[(m + 1) % shape.length]);
        if (x) points.push(x);
      }
      points.sort((a, b) => a.t - b.t);
      for (let m = 0; m + 1 < points.length; m += 2) {
        const first = points[m].p,
          last = points[m + 1].p,
          ps = [first],
          l = dist(first, last);
        for (let q = 1; q < 6; q++) {
          const h = add(lerp(first, last, q / 6), v, Math.min(185, l * 0.074) * rnd(-1, 1));
          if (contains(h, shape)) ps.push(h);
        }
        ps.push(last);
        if (l > 0.38 * r)
          emit(
            simplify(smooth(ps, 1), 3),
            j === 2 && t === 0 ? 'secondary' : rural && rnd() < 0.45 ? 'residential' : 'tertiary'
          );
      }
    }
  } else if (t < 2) {
    const count = t === 0 ? rnd.int(1, 2) : rnd() < 0.77 ? 1 : 0;
    for (let i = 0; i < count; i++) {
      const radius = r * (count === 1 ? rnd(0.37, 0.64) : i === 0 ? rnd(0.25, 0.37) : rnd(0.57, 0.72)),
        n = t === 0 ? rnd.int(14, 22) : 9;
      const ring = [];
      for (let j = 0; j < n; j++) {
        const u = dir(rotation + (TAU * j) / n);
        ring.push(add(p, u, radius * (1 + 0.18 * noise(s + i, u[0] * 2.5, u[1] * 2.5) + rnd(-0.082, 0.089))));
      }
      // Some belts only developed between two major approach roads.
      const full = i === 0 && rnd() < 0.62;
      const path = full ? ring.concat([ring[0]]) : ring.slice(0, rnd.int(Math.ceil(n * 0.58), n));
      emit(simplify(smooth(path, 1), 2), i === 0 && t === 0 ? 'secondary' : 'tertiary');
    }
    const radial = roads.filter(f => f.tags.highway && (f.from === id || f.to === id));
    const spokes = radial.map(f => unit(sub(f.from === id ? f.p.at(-1) : f.p[0], p)));
    for (let i = 0; i < (t === 0 ? 20 : 10); i++) {
      const u = dir(rnd(0, TAU));
      if (spokes.some(v => dot(v, u) > (t === 0 ? 0.937 : 0.845))) continue;
      spokes.push(u);
      const a = town.rim.reduce((a, b) => (dot(sub(b, a), u) > 0 ? b : a));
      const middle = add(add(p, u, r * rnd(0.4, 0.65)), normal(u), r * rnd(-0.122, 0.122));
      const end = add(p, u, r * 1.6),
        candidates = [];
      for (let i = 0; i < shape.length; i++) {
        const x = intersection(middle, end, shape[i], shape[(i + 1) % shape.length]);
        if (x) candidates.push(x);
      }
      const q = candidates.sort((a, b) => a.t - b.t)[0];
      if (!q || !contains(middle, shape)) continue;
      const ps = smooth(
        [a, lerp(a, middle, 0.64), add(middle, normal(u), rnd(-38, 38)), lerp(middle, q.p, 0.47), q.p],
        2
      );
      emit(simplify(ps, 2.6), rnd() < 0.77 ? 'tertiary' : 'residential');
    }
  }
  // A hamlet keeps its natural banks and the road into town. Disconnected
  // quay fragments would also suppress the continuation of a lone lane.
  if (isShire(town)) return plan;
  // River banks are promenades. Local streets end at these lines.
  for (const f of hydro)
    if (needsQuays(f)) {
      for (const side of [-1, 1]) {
        const bank = riverEdge(f, side, 14);
        let path = contains(bank[0], shape) ? [bank[0]] : [];
        function complete() {
          if (path.length > 1) {
            const type = side === 1 ? 'tertiary' : 'residential';
            emit(simplify(path, 3.5), type);
            plan.at(-1).bank = side;
          }
          path = [];
        }
        for (let j = 1; j < bank.length; j++) {
          const a = bank[j - 1],
            q = bank[j],
            start = contains(a, shape),
            end = contains(q, shape);
          if (start !== end) {
            for (let i = 0; i < shape.length; i++) {
              const x = intersection(a, q, shape[i], shape[(i + 1) % shape.length]);
              if (x) {
                path.push(x.p);
                break;
              }
            }
          }
          if (end) path.push(q);
          else complete();
        }
        complete();
      }
    }
  return plan;
}

// A neighbourhood shares a bearing and a history across several arterial
// faces. The block divisions are still clipped to the real surrounding roads.
export function districtPlan(town, c, hub, grade, principal = town.rotation) {
  const centre = hub?.p || town.p,
    seed = hub?.s ?? town.s;
  // Vary how much of the fine street network was rebuilt. Arterials and
  // reserved public sites should survive changes to the size of a block.
  const renewal = town.metro ? roll(town.s, 368) : 0;
  const main = dist(c, town.p) < (town.metro ? 1940 : town.r * 0.34);
  const established = main || (hub?.level === 1 && dist(c, centre) < 1230);
  if (isShire(town)) return { layout: 'lanes', pattern: 0.087, rotation: principal,
    scale: 1.06 + 0.21 * roll(seed, 578) + 0.18 * Math.max(0, 1 - town.population / 285), lattice: null, renewal };
  const regular = town.k === 5 || town.form === 'grid' || town.form === 'seaside';
  const bay = town.form === 'bay',
    country = town.t === 2;
  const rand = roll(seed, 360),
    frame = roll(seed, 361);
  let layout;
  if (country) layout = regular ? 'grid' : 'lanes';
  else if (established && !regular && !bay) layout = 'historic';
  else if (
    (regular && grade < 0.54) ||
    rand < (regular ? 0.53 : bay ? 0.51 : town.form === 'harbour' ? 0.35 : 0.124)
  )
    layout = 'grid';
  else if (grade > 0.43 && roll(seed, 362) < (grade > 0.67 ? 0.71 : 0.47)) layout = 'garden';
  else if (town.form === 'terraces' || roll(seed, 363) < (bay ? 0.51 : 0.316)) layout = 'terraces';
  else if (grade < 0.38 && roll(seed, 364) < 0.39) layout = 'historic';
  else layout = 'lanes';
  const shared = regular || (bay && frame < 0.57);
  const rotation = shared ? principal : principal + (frame - 0.5) * 1.44;
  const pattern = { grid: 1, terraces: 0.876, garden: 0.13, historic: 0.025, lanes: 0.287 }[layout];
  const scale = { grid: 0.96, terraces: 0.878, garden: 1.165, historic: 0.876, lanes: 1.027 }[layout];
  const aspect = layout === 'terraces' ? 1.62 : layout === 'grid' ? 1.36 : 1;
  const base =
    profiles[town.k].spacing *
    (0.88 + 0.22 * roll(shared ? town.s : seed, 367)) *
    (layout === 'terraces' ? 0.986 : 1);
  const lattice =
    aspect > 1
      ? { anchor: shared ? town.p : centre, seed: shared ? town.s : seed, dx: base * aspect, dy: base / aspect }
      : null;
  return { layout, pattern, rotation, scale, lattice, renewal };
}

function extents(ps, o, u) {
  const v = normal(u);
  let l = Infinity,
    r = -Infinity,
    b = r,
    t = l;
  for (const p of ps) {
    const x = (p[0] - o[0]) * u[0] + (p[1] - o[1]) * u[1],
      y = (p[0] - o[0]) * v[0] + (p[1] - o[1]) * v[1];
    if (x < l) l = x;
    if (x > r) r = x;
    if (y < t) t = y;
    if (y > b) b = y;
  }
  return { l, r, t, b, w: r - l, h: b - t };
}
function axial(ps, preferred) {
  let best = Infinity,
    axis = preferred,
    span;
  const score = u => {
    const a = extents(ps, ps[0], u),
      size = a.w * a.h;
    if (size < best) {
      best = size;
      axis = u;
      span = a;
    }
  };
  score(preferred);
  for (let i = 0; i < ps.length; i += Math.max(1, Math.floor(ps.length / 37))) {
    const a = ps[i],
      b = ps[(i + 1) % ps.length];
    if (dist2(a, b) > 196) score(unit(sub(b, a)));
  }
  return span.w >= span.h ? axis : normal(axis);
}
// An arc or shallow S follows the parent cut. Its longitudinal coordinate
// increases strictly. No intermediate edge may leave a concave street face.
function bendStreet(a, b, axis, ps, style, size, r) {
  const historic = style === 'historic',
    garden = style === 'garden';
  if (!style || size < (historic ? 91 : style === 'shire' ? 107 : garden ? 128 : 184)) return [a.p, b.p];
  const sCurve = size > 235 && r() < (garden ? 0.47 : 0.32);
  const count = Math.min(garden ? 12 : 8, Math.max(sCurve ? 5 : 3, Math.ceil(size / (style === 'shire' ? 43 : garden ? 51 : 72))));
  const amp =
    Math.min(garden ? 106 : historic ? 51 : 61, size * (garden ? 0.191 : historic ? 0.135 : 0.105)) *
    (r() < 0.5 ? -1 : 1) *
    r(0.46, 1);
  const skew = r(-0.38, 0.38),
    path = [a.p];
  for (let j = 1; j < count; j++) {
    const u = j / count,
      v = u + skew * u * (1 - u);
    const h = sCurve ? 0.625 * Math.sin(v * TAU) : Math.sin(v * Math.PI);
    const p = add(lerp(a.p, b.p, u), axis, amp * h);
    if (!contains(p, ps)) return [a.p, b.p];
    path.push(p);
  }
  path.push(b.p);
  for (let j = 1; j < path.length; j++) {
    const p = path[j - 1],
      q = path[j];
    for (let k = 0; k < ps.length; k++) {
      if ((j === 1 && k === a.i) || (j === count && k === b.i)) continue;
      const x = ps[k],
        y = ps[(k + 1) % ps.length];
      if (intersection(p, q, x, y)) return [a.p, b.p];
    }
  }
  return path;
}
// A long block can have substantial area yet be too thin for one row
// of homes. Test the actual curve against each side of the block. A
// short taper at a junction is fine. A sustained second road is not.
function squeezedFrontage(ps, roads, a, b, cut, size, depth, shallow) {
  if (size < 156) return false;
  // Use local frontage depth on already thin blocks. A larger block can
  // still pinch along part of a bend, so check for a full street length
  // with less than 16 m between centrelines.
  const clearance = shallow ? depth : 16;
  const maxRun = shallow ? Math.min(156, size * 0.68) : 156;
  let left = 0,
    right = 0;
  for (let j = 1; j < cut.length; j++) {
    const start = cut[j - 1],
      end = cut[j],
      span = dist(start, end);
    const n = Math.max(1, Math.ceil(span / 24)),
      pitch = span / n;
    for (let s = 0; s < n; s++) {
      const p = lerp(start, end, (s + 0.5) / n);
      let l = false,
        r = false;
      for (let i = 0; i < ps.length; i++) {
        if (segDist2(p, ps[i], ps[(i + 1) % ps.length]) >= clearance * clearance) continue;
        if (!linksCars(roads[i])) continue;
        if (i >= a && i <= b) l = true;
        if (i <= a || i >= b) r = true;
      }
      left = l ? left + pitch : 0;
      right = r ? right + pitch : 0;
      if (left >= maxRun || right >= maxRun) return true;
    }
  }
  return false;
}
// Return a chord through a simple face. Prefer genuine cross streets and
// penalize cuts that create narrow strips, tiny blocks or acute junctions.
function divide(ps, roads, axis, ratio, s, spacing, style) {
  const n = ps.length,
    v = normal(axis),
    span = extents(ps, ps[0], axis),
    r = random(s);
  const origin = add(ps[0], axis, mix(span.l, span.r, ratio)),
    xs = [];
  for (let i = 0; i < n; i++) {
    const a = ps[i],
      b = ps[(i + 1) % n],
      h = dot(sub(a, origin), axis),
      k = dot(sub(b, origin), axis);
    if (h < 0 === k < 0) continue;
    const p = lerp(a, b, h / (h - k));
    xs.push({ i, p, d: dot(sub(p, origin), v), oblique: Math.abs(dot(unit(sub(b, a)), axis)) });
  }
  xs.sort((a, b) => a.d - b.d);
  let best;
  for (let i = 1; i < xs.length; i += 2) {
    let a = xs[i - 1],
      b = xs[i];
    const size = b.d - a.d;
    if (size < spacing * 0.41 || Math.min(a.oblique, b.oblique) < 0.29) continue;
    if (a.i > b.i) [a, b] = [b, a];
    // A new street may stop short of controlled-access infrastructure.
    // It needs at least one genuinely accessible parent edge.
    // Keep ordinary side streets away from the ramp throat, even when
    // their mathematical endpoint falls on the intersecting surface avenue.
    if (closeToRamp(a, ps, roads, n) || closeToRamp(b, ps, roads, n)) continue;
    const barrier = reservedEdge(roads[a.i]) || reservedEdge(roads[b.i]);
    if (barrier && ((!linksCars(roads[a.i]) && !linksCars(roads[b.i])) || size < 70)) continue;
    const cut = bendStreet(a, b, axis, ps, style, size, r);
    const m1 = [a.p, ...ps.slice(a.i + 1, b.i + 1), b.p, ...cut.slice(1, -1).reverse()];
    const m2 = [b.p, ...ps.slice(b.i + 1), ...ps.slice(0, a.i + 1), a.p, ...cut.slice(1, -1)];
    const x = area(m1),
      y = area(m2);
    if (Math.min(x, y) < 0.245 * spacing ** 2) continue;
    const depth = Math.min(32, Math.max(18, spacing * 0.24));
    const shallow = size > 2.5 * spacing && Math.min(x, y) < size * depth;
    if (squeezedFrontage(ps, roads, a.i, b.i, cut, size, depth, shallow)) continue;
    const quality =
      (barrier ? 0.79 : !linksCars(roads[a.i]) && !linksCars(roads[b.i]) ? 0.7 : 1) *
      (0.5 + 0.5 * Math.min(a.oblique, b.oblique)) *
      Math.pow(Math.min(x, y) / Math.max(x, y), 0.15);
    if (best && best.q > quality) continue;
    best = {
      cut,
      sideA: roads[a.i],
      sideB: roads[b.i],
      q: quality,
      m1,
      m2,
      largerArea: Math.max(x, y),
      left: roads.slice(a.i, b.i + 1),
      right: [...roads.slice(b.i), ...roads.slice(0, a.i + 1)]
    };
  }
  return best;
}
function closeToRamp(q, ps, roads, n) {
  const prev = (q.i + n - 1) % n,
    next = (q.i + 1) % n;
  return (
    (roads[prev].tags.highway === 'motorway_link' && dist2(q.p, ps[q.i]) < 31 ** 2) ||
    (roads[next].tags.highway === 'motorway_link' && dist2(q.p, ps[next]) < 31 ** 2)
  );
}
const reservedEdge = f =>
  f.tags.highway === 'motorway' || f.tags.highway === 'motorway_link' || !!f.tags.railway || f.reserved;
const linksCars = f =>
  !!f.tags.highway &&
  !['motorway', 'motorway_link', 'footway', 'path', 'track', 'cycleway'].includes(f.tags.highway);

// Apply the same setback during the overview, landmark and detailed walks.
function blocksTerminus(buffers, cut) {
  return buffers?.some(p => cut.some((q, i) => i && segDist2(p, cut[i - 1], q) < 12 ** 2));
}

const minHeadSetback = 22;
const turningFraction = (a, b, extra = 0) => Math.min(0.82, (minHeadSetback + extra) / dist(a, b));
function blockedCut(town, trial) {
  const { cut, sideA, sideB } = trial;
  if (blocksTerminus(town.buffers, cut)) return true;
  if (town.harbourStreets && !clearHarbourTurns(cut, town.harbourStreets)) return true;
  if (town.harbourCampus && !town.harbourCampus.clear(cut)) return true;
  if (town.shireWater && shireWetCut(cut, town.shireWater, town.shireSpans)) return true;
  if (!town.tracks) return false;
  for (let i = 1; i < cut.length; i++) {
    let a = cut[i - 1],
      b = cut[i];
    // emitStreet sets the turning head back from a rail boundary. Check
    // the portion open to traffic, excluding the reserved end of the cut.
    if (i === 1 && sideA.tags.railway) a = lerp(a, b, turningFraction(a, b));
    if (i === cut.length - 1 && sideB.tags.railway) b = lerp(b, a, turningFraction(a, b));
    if (nearBranch(a, b, town.tracks)) return true;
  }
  return false;
}

// A long district between railways may have road access only at its ends.
// If all ordinary cuts fail, try a street along the district's long axis.
// Reuse the ramp, frontage and minimum-area tests for every alternative.
function longitudinalStreet(ps, roads, axis, A, spacing, seed, town) {
  const along = axial(ps, axis),
    across = normal(along);
  let best,
    score = 0;
  for (const tilt of [0, 0.18, -0.18, 0.48, -0.48]) {
    const u = tilt ? unit(add(across, along, tilt)) : across;
    for (const ratio of [0.5, 1 / 3, 2 / 3, 0.2, 0.8]) {
      const trial = divide(ps, roads, u, ratio, seed, spacing, null);
      if (!trial || blockedCut(town, trial)) continue;
      const a = linksCars(trial.sideA),
        b = linksCars(trial.sideB);
      if (!a && !b) continue;
      if ((!a && !reservedEdge(trial.sideA)) || (!b && !reservedEdge(trial.sideB))) continue;
      // Prefer two real junctions. A single approach gets a turning head
      // short of its railway or controlled-access boundary in emitStreet.
      const quality = trial.q * (a && b ? 1 : 0.5) * (1.15 - trial.largerArea / A);
      if (quality > score) {
        score = quality;
        best = { choice: trial, axis: u };
      }
    }
    if (score > 0.42) break;
  }
  return best;
}

// Suburban streets sometimes end in a turning head. Pedestrians can still
// pass through to the next street. Both blocks share every vertex of the
// cut, including the transition between the road and the short passage.
function emitStreet(town, choice, plan, base, type, seedKey, endStreet, latticeKey, main) {
  const { cut, left, right, m1, m2, sideA, sideB } = choice;
  const fromA = linksCars(sideA);
  const fromB = linksCars(sideB);
  const blocked = reservedEdge(sideA) || reservedEdge(sideB);
  const headAtStart = !fromA || (fromB && roll(hash(base, town.s), 773) < 0.5);
  let path = cut,
    walk,
    split;
  // A turning head set back from a legal bank-side junction can itself
  // end up halfway over the water. Retain a through street in that case.
  if (endStreet && !blocked && town.shireWater) {
    const j = headAtStart ? 0 : cut.length - 2;
    const a = cut[j], b = cut[j + 1];
    const t = turningFraction(a, b, roll(hash(base, town.s), 770) * 21);
    const p = headAtStart ? lerp(a, b, t) : lerp(b, a, t);
    if (shireWetCut([headAtStart ? a : b, p], town.shireWater)) endStreet = false;
  }
  if (blocked || (endStreet && (fromA || fromB) && dist2(cut[0], cut.at(-1)) > 106 ** 2)) {
    const j = headAtStart ? 0 : cut.length - 2;
    const a = cut[j],
      b = cut[j + 1],
      t = turningFraction(a, b, roll(hash(base, town.s), 770) * 21);
    const p = headAtStart ? lerp(a, b, t) : lerp(b, a, t);
    m1.splice(left.length + cut.length - 1 - j, 0, p);
    m2.splice(right.length + j + 1, 0, p);
    cut.splice(j + 1, 0, p);
    split = headAtStart ? 0 : cut.length - 2;
    const way = headAtStart ? [cut[0], p] : [p, cut.at(-1)];
    walk = blocked
      ? line(base + '/verge', way, {}, { reserved: true })
      : plan
        ? localRoad(town, base + '/walk', way, 'footway')
        : { tags: { highway: 'footway' } };
    if (blocked) type = 'residential';
    path = headAtStart ? cut.slice(1).reverse() : cut.slice(0, -1);
  }
  const f = plan ? localRoad(town, base + '/s', path, type, seedKey + '/s') : { tags: { highway: type } };
  f.layout = town.layout;
  if (!fromA || !fromB) delete f.tags.oneway;
  if (latticeKey && f.tags.name) {
    f.tags.name = gridStreetName(town.l, town.lattice, latticeKey);
    const u = dir(town.rotation + (latticeKey[0] === 'h' ? Math.PI / 2 : 0));
    f.numbering = { origin: town.lattice.anchor, u };
    delete f.tags.oneway;
  } else if (f.tags.name) {
    const register = town.streetNames;
    const taken = main ? register?.main : register?.all;
    const clash = name => name === sideA.tags.name || name === sideB.tags.name || taken?.has(name);
    for (let n = 1; n <= 24 && clash(f.tags.name); n++) {
      f.tags.name = isShire(town) ? shireStreet(hash(seedKey + '/name/' + n, town.s)) : streetName(
        town.l,
        hash(seedKey + '/name/' + n, town.s),
        type === 'tertiary' || type === 'secondary',
        '',
        town.metro && n < 16
      );
    }
    register?.all.add(f.tags.name);
    if (main) register?.main.add(f.tags.name);
  }
  if (walk) {
    delete f.tags.oneway;
    f.turningHead = path.at(-1);
    if (!blocked) plan?.push(walk);
  }
  // A turning head faces a verge or a walking link. Its only vehicle
  // junction is at the other end, which is always first in the stored path.
  if (plan && town.parents) {
    const a = fromA ? sideA : null,
      b = fromB ? sideB : null;
    town.parents.set(f, walk && !town.minimumCutArea ? [headAtStart ? b : a, null] : [a, b]);
  }
  plan?.push(f);
  if (plan && town.shireWater) reserveShireSpan(path, town.shireWater, town.shireSpans);
  for (let i = 0; i < cut.length - 1; i++) {
    left.push(cut.length - 2 - i === split ? walk : f);
    right.push(i === split ? walk : f);
  }
}
// Two sides of a street are subdivided independently. Within this face
// an older lane can meet a street from the opposite side at one junction.
// Do not rely on which neighbouring wards have been loaded into the cache.
function alignStreets(choice, face, history, buffers, size) {
  const { cut, m1, m2, left, right, sideA, sideB } = choice;
  const { ps, roads } = face;
  if (size >= landmarkCutArea || roads.some(reservedEdge)) return;
  for (const start of [true, false]) {
    const options = history.get(start ? sideA : sideB);
    if (!options) continue;
    const lo = start ? m2[right.length - 1] : m1[left.length - 1],
      hi = start ? m1[1] : m2[1],
      i = start ? 0 : cut.length - 1,
      joint = cut[i],
      end = cut[start ? 1 : cut.length - 2];
    let best = Math.min(64, dist(joint, end) * 0.77) ** 2,
      winner;
    for (const { p, q, local } of options) {
      // A cut omitted at overview scale must not affect a larger park.
      if (local && size >= neighbourhoodParkArea) continue;
      const d = dist2(joint, p);
      if (d >= best || d < 1e-8 || segDist2(p, lo, hi) > 1e-8) continue;
      if (Math.min(dist2(lo, p), dist2(hi, p)) < 6 ** 2 || dist2(p, end) < 20 ** 2) continue;
      const arm = unit(sub(end, p));
      if (dot(arm, unit(sub(q, p))) > -0.42 || Math.abs(dot(arm, unit(sub(hi, lo)))) > 0.83) continue;
      if (blocksTerminus(buffers, [p, end])) continue;
      // Concave faces and bent streets need two independent checks.
      if (
        ps.some((a, j) => {
          const b = ps[(j + 1) % ps.length];
          if ((a === lo && b === hi) || segDist2(end, a, b) < 1e-9) return false;
          return intersection(p, end, a, b);
        })
      )
        continue;
      if (cut.some((a, j) => j > 0 && (start ? j > 2 : j < cut.length - 2) && intersection(p, end, cut[j - 1], a)))
        continue;
      best = d;
      winner = p;
    }
    if (!winner) continue;
    const a = start ? 0 : left.length,
      b = start ? right.length : 0;
    const x = area(m1),
      y = area(m2);
    // The same endpoint belongs to both children and the new street.
    m1[a] = m2[b] = winner;
    if (area(m1) < 0.65 * x || area(m2) < 0.65 * y) m1[a] = m2[b] = joint;
    else cut[i] = winner;
  }
}
function recordStreet({ cut, sideA, sideB }, size, history) {
  function record(parent, p, q) {
    if (!history.has(parent)) history.set(parent, []);
    history.get(parent).push({ p, q, local: size < neighbourhoodParkArea });
  }
  record(sideA, cut[0], cut[1]);
  record(sideB, cut.at(-1), cut.at(-2));
}
function industrialSite(town, c, density, near) {
  return density >= 0.302 && (noise(town.s + 77, c[0] / 820, c[1] / 820) > 0.56 || (near && density > 0.44));
}

// Keep the subdivision path separate from the base-36 ward identifier. For
// instance, branch a of ward e and the root of ward ea must never share a key.
export function parcelate(
  town,
  face,
  plan,
  blocks,
  root,
  branch = '',
  orientation = null,
  history = town.metro ? new WeakMap() : null
) {
  const depth = branch.length,
    base = branch ? root + '~' + branch : root,
    seedKey = root + branch;
  const { ps, roads } = face,
    A = area(ps),
    prof = profiles[town.k];
  if (A < 115) return;
  if (town.reserved?.has(base)) {
    if (!town.minimumCutArea)
      blocks.push({ ps, roads, c: centroid(ps), box: bounds(ps), id: base, A, kind: 'landmark' });
    return;
  }
  if (town.minimumCutArea && A < town.minimumCutArea) {
    if (!town.previewIndustry || A <= 3200) {
      if (town.visitPlot) town.visitPlot(face, base, A);
      return;
    }
    // Continue only the likely employment branches below the park cut.
    // The terminal plot still has to pass the exact school, park and
    // industry decisions below. No homes or local streets are allocated.
    const p = centroid(ps);
    if (
      !industrialSite(town, p, town.intensity(p), dist(p, town.stop) < town.r * 0.205) &&
      !town.previewIndustry(p, A)
    )
      return;
  }
  // A park may be smaller than the district roads shown around it. Continue
  // the same cuts to find its real outline, discarding the finer streets.
  if (town.avenueCutArea && A < town.avenueCutArea) plan = null;
  const c = centroid(ps),
    density = town.intensity ? town.intensity(c) : dist(c, town.p) / town.r;
  if (town.planAt && A < 1830000) {
    // Large faces can span several older villages or station districts. Make
    // the choice once, then inherit it down to the last lot in this branch.
    const local = town.planAt(c);
    town = { ...town, ...local, planAt: null };
    orientation = null;
  }
  const s = hash(seedKey, town.s),
    rnd = random(s);
  // Keep arterial cuts and the central market intact. Later downtown blocks
  // have wider frontages. Blend the transition over several streets.
  let localScale = 1;
  if (A < landmarkCutArea && town.renewal >= 0.24 && !town.lattice && density < 0.24) {
    const d = dist(c, town.p);
    if (d > 330 && d < 2120 && !ps.some((p, i) => segDist2(town.p, p, ps[(i + 1) % ps.length]) < 255 ** 2))
      localScale += Math.min(1, (d - 330) / 275, (2120 - d) / 450) * (0.24 + town.renewal * 0.48);
  }
  const spacing =
    localScale *
    (town.blockScale || 1) *
    prof.spacing *
    (density < 0.24 ? 0.84 : density > 0.63 ? 1.18 : 1) *
    (town.t === 2 ? 1.29 : town.t === 1 ? 1.09 : 1);
  let axis = dir(town.rotation);
  const pattern = town.pattern ?? prof.grid,
    grid = town.lattice,
    style = town.layout;
  if (pattern < 0.85) {
    if (!orientation || A > 255000 || rnd() < 0.23) axis = axial(ps, axis);
    else axis = orientation;
  }
  let span = extents(ps, ps[0], axis),
    step = grid?.dx || spacing,
    crossStep = grid?.dy || spacing,
    vertical = false;
  if (span.h / crossStep > span.w / step) {
    axis = normal(axis);
    span = extents(ps, ps[0], axis);
    [step, crossStep] = [crossStep, step];
    vertical = true;
  }
  const stretch = span.w / step;
  if (
    depth < 18 &&
    stretch > 1.42 &&
    A > step * crossStep * (stretch > 2.8 ? 0.87 : grid ? 1.25 : rnd(1.33, 2.15))
  ) {
    let choice, chosen;
    const offset = grid ? dot(sub(ps[0], grid.anchor), axis) + span.l : 0;
    const uphill = town.hill?.gradient;
    let ascent;
    for (let test = 0; test < (uphill ? 10 : 5); test++) {
      const tilt = style === 'historic' ? 0.26 : style === 'garden' ? 0.207 : (1 - pattern) * 0.158;
      let u =
        test < 3 ? unit(add(axis, normal(axis), rnd(-tilt, tilt))) : test === 3 ? axial(ps, axis) : normal(axis);
      let ratio = style === 'historic' ? rnd(0.264, 0.736) : rnd(0.34, 0.66),
        latticeKey = null;
      // Fall back to contour cuts if the usual block directions run into
      // a steep bank. The division axis is perpendicular to the street.
      if (test >= 5) {
        ascent ??= unit(uphill(c, Math.min(150, Math.sqrt(A) * 0.5)));
        u = unit(add(ascent, normal(ascent), rnd(-0.48, 0.48)));
      }
      if (grid && test < 3) {
        u = axis;
        const index = Math.round((offset + span.w * 0.5) / step) + (test === 1 ? -1 : test === 2 ? 1 : 0);
        // Unequal widths distinguish a planned district from graph paper.
        // The perturbation belongs to the street, so its neighbours agree.
        const jitter = roll(grid.seed, index * 2 + (vertical ? 1 : 0)) - 0.5;
        ratio = (step * (index + jitter * (style === 'grid' ? 0.26 : 0.264)) - offset) / span.w;
        if (Math.min(ratio, 1 - ratio) * span.w < 0.458 * step) continue;
        latticeKey = (vertical ? 'v' : 'h') + index;
      }
      const trial = divide(
        ps,
        roads,
        u,
        ratio,
        s + test,
        grid ? Math.sqrt(step * crossStep) * 0.77 : spacing,
        !grid && rnd() > (style === 'historic' ? 0.235 : pattern) ? (isShire(town) ? 'shire' : style) : null
      );
      if (trial && town.hill) {
        const slope = hillGrade(trial.cut, town.hill);
        if (slope > (uphill ? 0.22 : 0.182)) continue;
        trial.q -= Math.max(0, slope - 0.044) * 4.5;
      }
      if (trial && (!choice || trial.q > choice.q) && !blockedCut(town, trial)) {
        choice = trial;
        chosen = u;
        choice.latticeKey = latticeKey;
      }
      if (choice?.q > (grid ? 0.6 : 0.798)) break;
    }
    if (!choice && A > 195000) {
      const alternative = longitudinalStreet(ps, roads, axis, A, spacing, s, town);
      if (alternative && (!town.hill || hillGrade(alternative.choice.cut, town.hill) < 0.182)) {
        choice = alternative.choice;
        chosen = alternative.axis;
      }
    }
    if (choice) {
      // Even the final cut can be an opposite-side junction for a park.
      if (!plan && town.minimumCutArea >= landmarkCutArea && choice.largerArea < town.minimumCutArea) return;
      const { m1, m2, left, right, sideA, sideB, latticeKey } = choice;
      let type =
        A > 195000 && rnd() < 0.43
          ? 'tertiary'
          : density < 0.31 && rnd() < (style === 'historic' ? 0.37 : 0.16)
            ? 'living_street'
            : 'residential';
      const kindRoll = roll(s, 340);
      if (
        A < 56500 &&
        kindRoll <
          (style === 'historic' ? 0.27 : style === 'garden' ? 0.05 : grid ? 0.065 : density < 0.4 ? 0.23 : 0.14)
      )
        type = kindRoll < (style === 'historic' ? 0.115 : 0.032) ? 'footway' : 'service';
      const a = linksCars(sideA),
        b = linksCars(sideB);
      // Dividing a block enclosed by paths cannot create an isolated public
      // street. A lane with a single connection must be usable in both
      // directions, regardless of its name, style or frontage.
      if (!a && !b) type = 'footway';
      const endStreet =
        type === 'residential' &&
        ((style === 'garden' && A < 106000 && roll(s, 877) < 0.583) || ((!a || !b) && A < 67500));
      if (history && !endStreet && type !== 'footway' && type !== 'service' && a && b) {
        if (style === 'historic') alignStreets(choice, face, history, town.buffers, A);
        recordStreet(choice, A, history);
      }
      emitStreet(town, choice, plan, base, type, seedKey, endStreet, latticeKey, A >= collectorCutArea);
      parcelate(town, { ps: m1, roads: left }, plan, blocks, root, branch + 'a', chosen, history);
      parcelate(town, { ps: m2, roads: right }, plan, blocks, root, branch + 'b', chosen, history);
      return;
    }
  }
  if (town.minimumCutArea && !town.avenueCutArea) {
    if (town.visitPlot) town.visitPlot(face, base, A);
    return;
  }
  const chance = rnd();
  if (town.avenueCutArea && chance >= 0.041 && !town.previewIndustry) return;
  const actual = roads.some(
    f => f.tags.highway && !['motorway', 'motorway_link', 'path', 'footway', 'cycleway'].includes(f.tags.highway)
  );
  if (!actual || A < 315) return;
  const near = dist(town.stop, c) < town.r * 0.205,
    centre = density < 0.302;
  const industrial = industrialSite(town, c, density, near);
  let kind = 'residential';
  if (A > 2600 && chance < 0.041) kind = 'park';
  else if (A > 6200 && chance < 0.063) kind = 'school';
  else if (A > 9800 && chance < 0.0645) kind = 'hospital';
  else if (A > 3300 && chance < 0.079) kind = rnd() < 0.62 ? 'pitch' : 'allotments';
  else if (A > 1600 && chance < 0.088 && town.t !== 2) kind = 'church';
  else if (industrial && A > 3200) kind = 'industrial';
  else if ((centre && chance < 0.45) || (near && chance < 0.37)) kind = rnd() < 0.53 ? 'retail' : 'commercial';
  else if (density > 0.71 && chance < 0.32) kind = 'meadow';
  else if (A < 1600 && chance < 0.64) kind = rnd() < 0.48 ? 'grass' : 'parking';
  if (town.previewIndustry && !(kind === 'park' && A >= neighbourhoodParkArea)) {
    if (kind !== 'industrial' && !(kind === 'residential' && town.previewIndustry(c, A))) return;
  }
  const block = { ps, roads, c, box: bounds(ps), id: base, s, A, density, kind, axis, layout: style };
  blocks.push(block);
}
// Most station walks can be verified along the corridor between the town
// centre and the stop. Keep complete ways but node only nearby intersections.
const boardingMargin = 260,
  boardingReach = 120;
function boardingStreets(town, s, ways, station, limit) {
  const lines = limit
    ? nodeLines(
        ways.filter(f => hits(f.box, limit)),
        { limit }
      ).lines
    : ways;
  const { nodes } = roadGraph(lines, { mode: 'walk', noded: !!limit });
  let root,
    near = station ? Math.max(25, town.r * 0.21) ** 2 : 25 ** 2;
  for (const n of nodes) {
    const d = dist2(n.p, town.p);
    if (d < near) {
      near = d;
      root = n;
    }
  }
  if (!root || (limit && near > boardingMargin ** 2)) return [];
  // The shortest piece of paving can strand passengers on the far side
  // of a rail yard. Price a station approach from the connected centre,
  // keeping the nearest usable gate when the walk is already direct.
  const seen = new Set(),
    queue = new Heap(),
    distance = new Float64Array(nodes.length).fill(Infinity),
    direct = station ? dist(town.p, s) * 1.65 + 35 : Infinity,
    candidates = [];
  distance[root.id] = 0;
  queue.put(root, 0);
  while (queue.items.length) {
    const n = queue.pop();
    if (seen.has(n.id)) continue;
    seen.add(n.id);
    const walk = distance[n.id];
    for (const [j, metres] of n.next) {
      if (seen.has(j)) continue;
      if (walk + metres < distance[j]) {
        distance[j] = walk + metres;
        queue.put(nodes[j], distance[j]);
      }
      const p = nearest(s, n.p, nodes[j].p),
        d = dist(s, p);
      if (station && d < 6) {
        // The direct entrance would coincide with a crossing. Keep the
        // street itself for a platform further along the same track.
        candidates.push({ p, d, a: n.id, b: j, edge: [n.p, nodes[j].p], offsetOnly: true });
        continue;
      }
      if (d < 0.1) {
        // A crossing connects the street network, but the rail centreline
        // is not a waiting area. Keep connected street points on both sides.
        for (const end of [n.p, nodes[j].p]) {
          const gap = dist(p, end);
          if (gap < 5) continue;
          for (const offset of [7, 13, 20]) {
            const reach = Math.min(offset, gap);
            candidates.push({ p: lerp(p, end, reach / gap), d: reach, a: n.id, b: j, crossing: true });
            if (reach === gap) break;
          }
        }
        continue;
      }
      if (d < boardingReach)
        candidates.push({ p, d, a: n.id, b: j, edge: d < 32 ? [n.p, nodes[j].p] : null });
    }
  }
  for (const c of candidates) {
    const walk = Math.min(distance[c.a] + dist(nodes[c.a].p, c.p), distance[c.b] + dist(nodes[c.b].p, c.p));
    c.score = c.d + Math.max(0, walk + c.d - direct);
    if (c.crossing || c.edge) c.walk = walk;
  }
  if (station && seen.size < 6) return [];
  // A street just outside this component may reconnect beyond the local
  // window. Retry citywide before choosing a more distant entrance.
  if (
    limit &&
    nodes.some(n => !seen.has(n.id) && n.next.some(([j]) => segDist2(s, n.p, nodes[j].p) < boardingReach ** 2))
  )
    return [];
  return candidates;
}

function crossingPlatforms(s, candidates, barriers, ways, box) {
  const approaches = [];
  const traffic = segments(
    ways.filter(f => !['footway', 'path', 'steps', 'cycleway', 'pedestrian'].includes(f.tags.highway)),
    120,
    box
  ).all;
  for (const rail of barriers) {
    if (rail.f.tags.railway !== 'rail' || segDist2(s, rail.a, rail.b) > 0.01) continue;
    for (const end of [rail.a, rail.b]) {
      const d = dist(s, end);
      if (d < 11) continue;
      const side = normal(unit(sub(end, s)));
      for (const offset of [11, 16, 23]) {
        if (d < offset) continue;
        const stop = lerp(s, end, offset / d);
        for (const c of candidates) {
          if (!c.crossing && !c.edge) continue;
          const entrance = add(stop, side, dot(side, sub(c.p, s)) < 0 ? -5 : 5);
          const p = c.edge ? nearest(entrance, ...c.edge) : c.p;
          if (
            traffic.some(
              g =>
                segDist2(entrance, g.a, g.b) < Math.max(5.5, 1.7 * (+g.f.tags.lanes || 2) + 1.8) ** 2 ||
                intersection(p, entrance, g.a, g.b)?.t > 0.001
            )
          )
            continue;
          const path = dist(p, entrance);
          approaches.push({ p, entrance, d: path, score: path + c.walk + dist(p, c.p) + offset * 0.24 });
        }
      }
    }
  }
  return approaches;
}

// Resolve passenger stops against the connected public network before building
// footprints are assigned. A shop entrance or detached street isn't access.
function passengerPlatform(w, town, roads, approaches, waters, extra, station) {
  const belt = station ? approaches : coastBelt(w);
  const stop = station || belt.find(f => f.id === town.id + '/halt');
  if (!stop) return;
  const record = stationRecord(stop,railwayServices({ network:belt }));
  roads.railStop = record;
  if (station) station.railStop = record;
  if (record.blocked) return;
  const blocked = reason => { record.blocked = reason; };
  const id = stop.id,
    s = stop.p[0];
  const ways = [...roads.plan, ...approaches, ...(roads.shore || [])].filter(
    f =>
      f.tags.highway &&
      !f.tags.highway.startsWith('motorway') &&
      !['private', 'customers', 'no'].includes(f.tags.access) &&
      f.tags.foot !== 'no' &&
      !f.tags.bridge &&
      !f.tags.tunnel
  );
  const publicWays = [...new Map(ways.map(f => [f.id, f])).values()];
  const scope = station ? pad(bounds([s, town.p]), boardingMargin) : null;
  let candidates = boardingStreets(town, s, publicWays, station, scope);
  if (scope && !candidates.length) candidates = boardingStreets(town, s, publicWays, station);
  if (!candidates.length) return blocked('no public street');
  const b = pad(bounds([s]), boardingReach + 2),
    water = sheets(w, b, 14, 'sea').concat(waters.filter(f => f.surface === 'basin' && hits(f.box, b)));
  const barriers = segments(
    [
      ...belt.filter(f => f.tags.railway === 'rail' || (station && f.tags.highway?.startsWith('motorway'))),
      ...waters.filter(f => f.tags.waterway)
    ],
    120,
    b
  ).all;
  const track = station && barriers.find(g => g.f.tags.railway && segDist2(s, g.a, g.b) < 0.01);
  if (station && !track) return blocked('missing rail alignment');
  const side = track && normal(unit(sub(track.b, track.a)));
  if (!station && candidates.some(c => c.crossing))
    candidates = crossingPlatforms(s, candidates, barriers, publicWays, b);
  const traffic = station ? segments(publicWays.filter(f => roadWidth(f.tags) &&
    !['footway', 'pedestrian', 'steps', 'path', 'cycleway'].includes(f.tags.highway)), 120, b).all : [];
  const occupied = p => traffic.some(g => segDist2(p,g.a,g.b) < (roadWidth(g.f.tags)/2 + 1.75) ** 2);
  const ranked = (a,b) => a.score - b.score;
  const choices = candidates.filter(c => !c.offsetOnly).sort(ranked);
  if (station || !candidates.some(c => c.entrance))
    choices.push(...crossingPlatforms(s,candidates,barriers,publicWays,b).sort(ranked));
  const surroundings = [...new Map([...roads.plan,...approaches,...(roads.shore || []),...belt]
    .map(f => [f.id,f])).values()];
  const fit = townPlatforms(w,record,town.name,s,surroundings,[...new Set([...waters,...water])],extra);
  let hasWalk = false;
  for (const { p, d, entrance: offset } of choices) {
    // A station building can serve trains in either direction. Place the
    // boarding point beside the mainline on the side of the public walk.
    const entrance =
      offset ?? (side ? add(s, side, dot(side, sub(p, s)) < 0 ? -5 : 5) : d > 6 ? add(s, unit(sub(p, s)), 5) : p);
    if (occupied(entrance)) continue;
    const ps = [p, entrance];
    if (
      barriers.some(g => {
        const r = g.f.tags.railway ? 3 : g.f.tags.highway ? 14 : (g.f.widths?.[g.i] || g.f.width || 8) / 2 + 1;
        return (
          intersection(p, entrance, g.a, g.b) ||
          Math.min(
            segDist2(p, g.a, g.b),
            segDist2(entrance, g.a, g.b),
            segDist2(g.a, p, entrance),
            segDist2(g.b, p, entrance)
          ) <
            r * r
        );
      })
    )
      continue;
    if (
      water.some(f => overlaps(ps, f.p) && !f.holes?.some(h => ps.every(q => contains(q, h)))) ||
      extra.some(f => f.tags.building && overlaps(ps, f.p))
    )
      continue;
    let dry = true;
    const count = Math.ceil(d / 4);
    for (let k = 0; k <= count; k++)
      if (land(w, ...lerp(p, entrance, k / count)) <= 0) {
        dry = false;
        break;
      }
    if (!dry || entrance === p) continue;
    hasWalk = true;
    const face = fit(ps);
    if (!face) continue;
    const [platform,edge] = face;
    extra.push(edge);
    roads.plan.push(line(id + '/access', ps, {
      highway: 'footway', surface: 'paving_stones', foot: 'yes', vehicle: 'no', wheelchair:platform.tags.wheelchair
    }, { boarding: platform.id, boardingEnd: true }));
    return platform;
  }
  return blocked(hasWalk ? 'no clear platform' : 'blocked station walk');
}
// Some coastal high streets are already the exact central stretch of
// the proposed avenue. Keep that named street once and attach both outer
// arms at its existing junctions. Number both arms on the original datum.
export function sharedAvenue(f, inner) {
  if (
    f.bank ||
    [f, inner].some(g => g.tags.oneway === 'yes' || g.tags.bridge || g.tags.tunnel) ||
    f.p.length !== 2 ||
    inner.p.length < 2 ||
    !inner.p.every(p => segDist2(p, f.p[0], f.p[1]) < 1e-6)
  )
    return [f];
  const [a, b] = f.p,
    ends = [inner.p[0], inner.p.at(-1)].sort((p, q) => dist2(a, p) - dist2(a, q));
  if (dist2(ends[0], ends[1]) < 65 ** 2) return [f];
  const numbering = f.numbering || { path: f.p, zero: 0 };
  return [
    [a, ends[0]],
    [ends[1], b]
  ]
    .map((p, i) => ({ ...f, id: f.id + (i ? '/continuation' : ''), p, box: bounds(p), numbering }))
    .filter(g => dist2(...g.p) > 1);
}
// A regional lane which ends at the village point is a dangling edge. The
// face tracer cannot assign either side of it to plots. Continue out across
// the settlement on dry land to give both sides real, connected frontage.
function villageLane(w, town, shape, roads) {
  const arms = roads.filter(f => f.tags.highway && (f.from === town.id || f.to === town.id) &&
    (!isShire(town) || dist2(town.p, f.from === town.id ? f.p[0] : f.p.at(-1)) < 1));
  if (arms.length !== 1) return;
  const waters = w.riversIn(pad(bounds(shape), 200), 14);
  const road = arms[0],
    forward = road.from === town.id;
  const p = forward ? road.p[0] : road.p.at(-1),
    a = forward ? road.p[1] : road.p.at(-2);
  const angle = Math.atan2(p[1] - a[1], p[0] - a[0]);
  for (const off of [(roll(town.s, 451) - 0.5) * 0.55, 0.52, -0.52, 1.02, -1.02]) {
    const away = add(p, dir(angle + off), town.r * 2.8);
    let end;
    for (let i = 0; i < shape.length; i++) {
      const hit = intersection(p, away, shape.at(i - 1), shape[i]);
      if (hit && (!end || hit.t < end.t)) end = hit;
    }
    if (!end || dist(p, end.p) < 58) continue;
    const ps = isShire(town) ? shireBend(town, [p, end.p], town.s) : [p, end.p],
      box = pad(bounds(ps), 12);
    if (!staysDry(w, ps) || (town.hill && hillGrade(ps, town.hill) > 0.18)) continue;
    const occupied = f => f.p.some((q, j) => j && ps.some((z, i) => i && intersection(ps[i - 1], z, f.p[j - 1], q)));
    if (roads.some(g => g !== road && hits(g.box, box) && occupied(g))) continue;
    if (
      waters.some(g => {
        if (!hits(g.box, pad(box, 90))) return false;
        if (g.kind === 'area' && ps.some((q, i) => i && (contains(q, g.p) || intersection(ps[i - 1], q, g.p.at(-1), g.p[0])))) return true;
        if (occupied(g)) return true;
        const gap = ((g.width || 0) / 2 + 14) ** 2;
        return g.p.some((q, j) => ps.some((z, i) => i && (
          segDist2(q, ps[i - 1], z) < gap ||
          (j && Math.min(segDist2(z, g.p[j - 1], q), segDist2(ps[i - 1], g.p[j - 1], q)) < gap)
        )));
      })
    )
      continue;
    const lane = localRoad(town, town.id + '/lane', ps);
    delete lane.tags.oneway;
    return lane;
  }
}
// Rural works need both a local input and a way of moving it. Supply is
// scored once per village, never per building. Nearby places contribute
// only when an actual regional road links them to this settlement.
function villageCapacity(w, town, trunks, blocks) {
  const { resources: r, access } = w.contextAt(...town.p);
  const supplies = [
    ['crops', 'flour', r.crops],
    ['pasture', 'cheese', r.pasture * (0.65 + 0.35 * r.freshWater)],
    ['timber', 'lumber', r.timber],
    ['stone', 'stone', r.stone],
    ['clay', 'bricks', r.clay * (0.65 + 0.35 * r.freshWater)],
    ['marine', 'fish', town.coast ? r.marine : 0]
  ];
  const [resource, product, supply] = supplies.sort((a, b) => b[2] - a[2])[0];
  const links = new Map();
  for (const f of trunks) {
    const peer = f.from === town.id ? f.to : f.to === town.id ? f.from : null;
    const value = freightAccess[f.tags.highway];
    if (peer && value) links.set(peer, Math.max(value, links.get(peer) || 0));
  }
  let catchment = 0;
  const freight = Math.max(0, ...links.values());
  if (freight) {
    for (const peer of findSites(w, centerBox(town.p, 12500))) {
      const weight = links.get(peer.id);
      if (weight)
        catchment += Math.min(2200, peer.population) * weight * Math.max(0, 1 - dist(town.p, peer.p) / 12500);
    }
  }
  let employers = 0,
    developed = 0;
  for (const b of blocks) {
    if (b.kind === 'residential' || b.kind === 'industrial') developed += b.A;
    if (b.kind === 'commercial' || b.kind === 'retail') employers += b.A / 600;
    if (b.kind === 'school' || b.kind === 'hospital') employers += 6;
  }
  // Estimates reserve sites and yards. They describe the capacity of
  // these premises, not an observed workforce or an OSM population tag.
  const processor = supply >= 0.57 && freight >= 0.6 && catchment >= 150 && access > 0.45;
  const local = town.population * (0.027 + 0.062 * supply);
  const regional = processor ? Math.min(town.population * 0.14, catchment * 0.06) * supply : 0;
  const jobBudget = Math.max(
    0,
    Math.floor((local + regional) * access * (0.35 + 0.65 * freight) - employers * 0.3)
  );
  const areaBudget = Math.min(jobBudget * 620, developed * (processor ? 0.32 : 0.16));
  return {
    resource,
    product: processor ? product : null,
    freight,
    catchment: Math.round(catchment),
    jobBudget,
    areaBudget,
    area: 0,
    jobs: 0
  };
}
const freightAccess = { trunk: 1, primary: 1, secondary: 0.87, tertiary: 0.68, unclassified: 0.31 };
function villageWorks(w, town, trunks, blocks) {
  const sites = blocks.filter(b => b.kind === 'industrial');
  if (!sites.length) return;
  const budget = villageCapacity(w, town, trunks, blocks);
  const priority = b => Math.max(0, ...b.roads.map(f => freightAccess[f.tags.highway] || 0));
  const unused = [];
  // Prefer frontage on the freight corridor. An unreachable block cannot
  // justify an industrial estate just because the regional field peaks.
  for (const b of sites.sort((a, b) => priority(b) - priority(a) || a.A - b.A)) {
    if (!priority(b) || budget.area + b.A > budget.areaBudget) {
      unused.push(b);
      continue;
    }
    budget.area += b.A;
    if (budget.product) b.product = budget.product;
  }
  budget.jobs = Math.ceil(budget.area / 620);
  let housing = blocks.reduce((s, b) => s + (b.kind === 'residential' ? b.A : 0), 0);
  for (const b of unused.sort((a, b) => a.density - b.density)) {
    if (housing < town.population * 290) {
      b.kind = 'residential';
      housing += b.A;
    } else b.kind = 'open';
  }
  return budget;
}

// The planning unit is the whole settlement. A viewport never chooses the road
// orientation or the recursion depth, so adjacent requests see identical blocks.
export function planTown(w, town, transport, waters) {
  const ordinary = layOutTown(w, town, transport, waters);
  // Shore clipping can leave only the landing and disconnected avenues.
  // A single inhabited block or a functioning street network rules out
  // replanning. Keep the first plan if there is no safe alternative.
  if (
    town.t >= 2 ||
    !town.coast ||
    town.metro ||
    (ordinary.blocks.length && ordinary.plan.length > 1) ||
    ordinary.blocks.some(b => b.kind === 'residential' || b.kind === 'landmark')
  )
    return ordinary;
  const repaired = layOutTown(w, town, transport, waters, ordinary);
  return repaired?.blocks.some(b => b.kind === 'residential') ? repaired : ordinary;
}

function layOutTown(w, town, transport, waters, repair) {
  const hill = hillside(w, town);
  if (hill) town = { ...town, hill };
  const shape = footprint(w, town),
    limit = pad(shape.box, 125);
  const regional = transport.filter(f => hits(f.box, limit));
  const shore = town.coast ? waterfront(w, town) : null;
  if (shore) for (const f of shore) if (f.tags.highway && f.tags.highway !== 'footway') regional.push(f);
  const hydro = waters.filter(f => f.tags.waterway && hits(f.box, limit));
  const ring = anchors(w, town).filter(f => f.kind === 'line');
  // Reserve the rail bed before subdivision. A mainline may skirt a
  // settlement without calling at it. Both sides need a clear frontage.
  const surfaceRail = regional.filter(f => f.tags.railway === 'rail' && !f.tags.bridge && !f.tags.tunnel);
  const tracks = surfaceRail.length ? segments(surfaceRail, 160, limit).all : null;
  let plan;
  const campus = repair && harbourSchool(repair);
  if (repair) {
    const streets = harbourBlock(w, town, shape, ring, regional, waters, campus);
    if (!streets) return;
    plan = streets.map((ps, i) => localRoad(town, town.id + '/harbour/' + i, ps, 'tertiary'));
    town = { ...town, harbourStreets: [...plan, ...ring], harbourCampus: campus };
  } else {
    plan = skeleton(town, shape.p, regional, hydro, tracks);
    if (town.t === 2 && !plan.length) {
      const lane = villageLane(w, town, shape.p, regional);
      if (lane) plan.push(lane);
    }
    if (town.coast) plan = dryCorridors(w, plan, 42);
  }
  const blocks = [],
    extra = [];
  if (town.rim.length === 3) for (const f of ring) plan = plan.flatMap(g => sharedAvenue(g, f));
  const rim = line(town.id + '/edge', shape.p.concat([shape.p[0]]), {});
  const fs = faces([rim, ...regional, ...ring, ...plan], limit);
  const wet = segments(hydro, 160, limit).grid;
  const shireSpans = isShire(town) && hydro.length ? [] : null;
  if (shireSpans) for (const f of regional.concat(plan)) if (f.tags.highway) reserveShireSpan(f.p, wet, shireSpans);
  const lakes = waters.filter(f => f.surface === 'basin' && hits(f.box, limit));
  const candidates = landmarkProgramme(town).length ? [] : null;
  const parents = town.t < 2 ? new Map() : null;
  const streetNames = streetRegister([...plan, ...ring, ...regional]);
  for (const face of fs) {
    const a = face.ps[0],
      b = face.ps[1],
      c = add(lerp(a, b, 0.5), normal(unit(sub(b, a))), 0.1);
    if (!contains(c, shape.p)) continue;
    // A concave channel can have a centroid on dry land. Classify using
    // the inward-facing side of an actual quay edge before cutting blocks.
    const waterSide = face.roads.findIndex(f => f.bank);
    if (waterSide !== -1) {
      const p = face.ps[waterSide],
        q = face.ps[(waterSide + 1) % face.ps.length],
        m = lerp(p, q, 0.5);
      const near = wet
        .query(pad(bounds([m]), 127))
        .filter(g => needsQuays(g.f))
        .sort((a, b) => segDist2(m, a.a, a.b) - segDist2(m, b.a, b.b))[0];
      if (near && dot(sub(nearest(m, near.a, near.b), m), normal(sub(q, p))) > 0) continue;
    }
    const center = centroid(face.ps);
    if (
      wet.test(pad(bounds([center]), 124), s => segDist2(center, s.a, s.b) < (0.5 * s.f.width + 9) ** 2) &&
      area(face.ps) < 185000
    )
      continue;
    const id = town.id + '/b' + hash(key(c)).toString(36);
    const planForm = hill
      ? {
          rotation: Math.atan2(hill.up[1], hill.up[0]),
          pattern: 0.09,
          layout: !town.t && dist(center, town.p) < town.r * 0.68 ? 'terraces' : 'garden',
          scale: town.t ? 1.31 : 1.01
        }
      : districtPlan(town, center, null, dist(center, town.p) / town.r);
    const zone = { ...town, ...planForm, blockScale: planForm.scale, parents, streetNames, tracks };
    if (shireSpans) Object.assign(zone, { shireWater: wet, shireSpans });
    if (candidates) candidates.push({ face, id, zone, c: center });
    else parcelate(zone, face, plan, blocks, id);
  }
  let landmarks = [];
  if (candidates) {
    landmarks = reserveLandmarks(
      w,
      town,
      candidates,
      wet,
      waters.filter(f => f.tags.natural === 'water' && hits(f.box, limit)),
      (d, visitPlot) => {
        parcelate(
          { ...d.zone, parents: null, streetNames: null, minimumCutArea: landmarkCutArea, visitPlot },
          d.face,
          [],
          [],
          d.id
        );
      }
    );
    for (const d of candidates) parcelate({ ...d.zone, reserved: d.reserved }, d.face, plan, blocks, d.id);
  }
  if (campus) {
    for (let i = blocks.length - 1; i >= 0; i--) {
      const b = blocks[i];
      if (!campus.overlaps(b)) continue;
      if (b.kind === 'landmark') return;
      blocks.splice(i, 1);
    }
    if (blocks.some(b => b.id === campus.school.id)) return;
  }
  // Development thins in pockets near the edge and reaches farther along
  // arterial corridors. Service lanes are served by real occupied blocks.
  const arterials = segments(
    regional.filter(f => f.tags.highway && f.tags.highway !== 'motorway'),
    375,
    limit
  ).grid;
  const occupied = new Set();
  const corridorWidth = Math.min(195, Math.max(86, town.r * 0.13));
  for (const b of blocks) {
    if (b.kind === 'landmark') {
      for (const road of b.roads) occupied.add(road.id);
      continue;
    }
    const [x, y] = b.c;
    if (lakes.some(f => hits(f.box, b.box) && contains(b.c, f.p))) {
      b.fringe = 1;
      b.kind = 'open';
      continue;
    }
    const connected = arterials.test(
      pad(b.box, corridorWidth),
      edge => segDist2(b.c, edge.a, edge.b) < corridorWidth ** 2
    );
    const rough =
      noise(town.s + 440, x / 534, y / 534) * 0.16 +
      noise(town.s + 441, x / 970, y / 970) * 0.246 +
      noise(town.s + 449, x / 165, y / 165) * 0.079;
    // Leave wider wooded wedges between access roads, particularly in
    // small gridded towns where a fixed-width corridor filled the whole rim.
    const edge =
      town.t === 2 ? 1.46 : Math.max(0.52, (town.t === 1 ? 0.73 : 0.802) + rough + (connected ? 0.48 : 0));
    const slope = hill?.gradient ? Math.hypot(...hill.gradient(b.c, 94)) : 0;
    // Only survey individual foundations where the settlement planner has
    // measured a sustained slope. A high, flat plateau is still level.
    if (hill && (hill.gradient ? slope : hill.grade) >= 0.057) b.hillside = true;
    const bluff = b.density > 0.52 && !connected && slope > 0.31;
    if (b.density > edge || bluff) {
      b.fringe = 1;
      b.kind = roll(b.s, 806) < 0.67 ? 'open' : 'meadow';
    } else {
      if (hill?.gradient && b.kind === 'residential') {
        // Irregular hillside districts have fewer blocks per kilometre.
        // Reserve some sloping plots for neighbourhood parks, and keep
        // most of the extra housing near routes on gentler ground.
        if (slope > 0.14 && slope < 0.3 && b.A > 3000 && b.A < 50000 && roll(b.s, 816) < 0.18) b.kind = 'park';
        else if (slope <= 0.2 && b.density < 0.79 && (connected || b.density < 0.6) && b.A < 92000)
          b.urbanTerrace = true;
      }
      b.fringe = Math.min(1, Math.max(0, (b.density - 0.41 - rough * 0.48 - (connected ? 0.12 : 0)) / 0.61));
      for (const road of b.roads) occupied.add(road.id);
    }
  }
  // A quiet street across two undeveloped plots can be the only way to
  // reach a cluster farther along the road. Keep a parent cut for every
  // occupied side street, following the subdivision back to a through road.
  if (parents) {
    for (let i = plan.length - 1; i >= 0; i--) {
      const f = plan[i];
      if (!occupied.has(f.id) && f.tags.highway !== 'tertiary') continue;
      const links = parents.get(f);
      if (!links) continue;
      const ends = f.turningHead
        ? links.filter(g => g?.p.some((p, j) => j && segDist2(f.p[0], g.p[j - 1], p) < 0.01))
        : links;
      if (ends.some(g => g && (!parents.has(g) || occupied.has(g.id)))) continue;
      const connector = ends.find(g => g);
      if (connector) occupied.add(connector.id);
    }
  }
  const limits = { church: 731, hospital: 1950, school: 640, pitch: 458, park: 265 },
    locations = campus ? { school: [campus.school.c] } : {};
  for (const b of blocks) {
    const kind = b.kind;
    if (!limits[kind]) continue;
    const list = (locations[kind] ??= []);
    if (list.some(p => dist(p, b.c) < limits[kind])) b.kind = 'residential';
    else list.push(b.c);
  }
  // Industrial noise spans several village blocks. Preserve occupied
  // street frontage in a small settlement surrounded by workshops.
  if (town.t === 2 && !blocks.some(b => b.kind === 'residential')) {
    const sites = blocks
      .filter(b => ['industrial', 'retail', 'commercial'].includes(b.kind))
      .sort((a, b) => a.density - b.density);
    for (const b of sites.slice(0, Math.ceil(sites.length * 0.72))) b.kind = 'residential';
  }
  const districtCenters = [],
    districtNames = new Set([town.name]);
  if (town.t < 2) {
    for (const block of blocks)
      if (block.density > 0.35 && block.density < 0.84 && block.A > 3500 && block.kind === 'residential') {
        if (districtCenters.every(p => dist(p, block.c) > Math.max(697, town.r * 0.44))) {
          districtCenters.push(block.c);
          extra.push(
            point(block.id + '/district', block.c, {
              place: town.t ? 'neighbourhood' : 'suburb',
              name: distinctName(town.l, block.s, districtNames)
            })
          );
        }
      }
  }
  let station;
  if (regional.some(f => f.tags.railway && (f.to === town.id || f.from === town.id))) {
    station = point(town.id + '/station', town.stop, {
      railway: 'station',
      public_transport: 'station',
      train: 'yes',
      name: facilityName(town.l, town.s, 'station', town.name)
    });
    extra.push(station);
  }
  // Only the established avenues cross navigable water. Independent
  // residential cuts are not allowed to create bridges by accident.
  let streets = plan.filter(f => {
    if (f.bank || f.id.includes('/spine/')) return true;
    if (!occupied.has(f.id) && f.tags.highway !== 'tertiary') return false;
    return !wet.test(
      pad(f.box, 86),
      g =>
        needsQuays(g.f) &&
        f.p.some(
          (p, i) =>
            segDist2(p, g.a, g.b) < (g.f.widths[g.i] * 0.5 + 3) ** 2 ||
            (i && intersection(f.p[i - 1], p, g.a, g.b))
        )
    );
  });
  if (parents) streets = pruneVacantStreets(streets, blocks, parents);
  const joined = new Set(streets.map(f => f.id));
  for (const b of blocks)
    if ((!b.fringe || isShire(town)) && b.roads.some(f => f.id.startsWith(town.id + '/b') && !joined.has(f.id))) {
      b.roads = b.roads.map(f => (f.id.startsWith(town.id + '/b') && !joined.has(f.id) ? { ...f, tags: {} } : f));
    }
  for (const site of landmarks)
    for (const f of site.parts) {
      if (f.kind === 'line' && f.tags.highway) streets.push(f);
      else extra.push(f);
    }
  const approaches = [...regional, ...ring];
  const local = town.t < 2 ? trimTownEnds(streets, blocks, approaches, rim, limit) : streets;
  const finished = finishSpines(local, blocks, approaches, limit, extra);
  if (town.t < 2) {
    const outskirts = townOutskirts(w, town, shape, transport, waters);
    blocks.push(...outskirts.blocks);
    finished.push(...outskirts.streets);
  }
  // A simplified town boundary can extend a little past the analytic
  // shore. Keep the existing junction vertices when trimming its streets.
  const roads = shore ? coastalStreets(w, finished, approaches, shore) : { plan: finished };
  if (campus) {
    blocks.unshift(campus.school);
    roads.plan.push(campus.walk);
  }
  if (shore) reconnectSchools(w, roads.plan, approaches, blocks, waters);
  // A cove can remove the last junction on a formerly continuous road.
  if (town.t < 2) roads.plan = retireEmptyEnds(roads.plan, blocks, approaches, limit, hill);
  const retained = shore ? [...approaches.filter(f => !shore.includes(f)), ...roads.shore] : approaches;
  if (repair) connectHarbourStreets(w, roads, retained, waters);
  if (shore) {
    leaveCovesOpen(blocks, [...roads.plan, ...retained], limit, extra);
    shoreWalks(w, finished, roads.plan, retained, blocks, waters, extra);
  }
  balanceStreetEnds(roads.plan, retained);
  if (station || (town.head && shore)) {
    const platform = passengerPlatform(w, town, roads, approaches, waters, extra, station);
    if (platform) {
      roads.platform = platform;
      extra.push(platform);
    }
  }
  if (shore)
    roads.shore = dryBeaches(
      w,
      roads.shore,
      [...roads.plan, ...approaches, ...roads.shore, ...hydro],
      blocks,
      town
    );
  if (isShire(town)) {
    shireBlocks(town, blocks, hydro);
    shirePassages(w, town, blocks, roads.plan, retained, waters);
  }
  const industry = town.t === 2 ? villageWorks(w, town, regional, blocks) : undefined;
  markOfficeAvenues(town, blocks);
  nameWorshipSites(town, blocks);
  const circles = townCircles(town, roads.plan, retained, [...hydro, ...lakes]);
  return { ...roads, blocks, extra, landmarks, industry, circles };
}
