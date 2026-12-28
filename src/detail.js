// Road furniture at the pedestrian scale. Derive it from the actual network
// and retain exact intersection coordinates for the node/way exporter.
import {
  add,
  sub,
  dist,
  dist2,
  dot,
  lerp,
  normal,
  unit,
  hash,
  roll,
  key,
  contains,
  ringsIntersect,
  rectangle,
  segDist2,
  nearest,
  centerBox,
  inside,
  hits,
  pad,
  bounds,
  Grid,
  intersection,
  offset,
  point,
  line
} from './math.js';
import { isShire, shireKey } from './shires.js';
import { activeStreet, blockCacheKey, clearOfCorridors, corridorIndex, crossesKerb, develop, rightOfWay } from './blocks.js';
import { land } from './terrain.js';
import { roadWidth } from './traffic-rules.js';
import { walkConnection } from './topology.js';
import { activeCrossing, activePavement, junctionKerbs } from './active-streets.js';
const rank = {
  trunk: 5,
  primary: 4,
  secondary: 3,
  tertiary: 2,
  residential: 1,
  living_street: 1,
  unclassified: 1
};
// Buildings are set back from these same corridors. Keep public fixtures
// within that reserved strip while checking every crossing street, waterway
// and surface railway, including those just outside the visible window.
function clearVerge(p, corridors) {
  return !corridors.test([p[0], p[1], p[0], p[1]], g => {
    if (!inside(p, g.buffer)) return false;
    if (g.area) return contains(p, g.area) && !g.holes?.some(h => contains(p, h));
    const tags = g.f?.tags;
    if (tags?.bridge || ['footway', 'path', 'cycleway'].includes(tags?.highway)) return false;
    const clearance = tags?.highway ? Math.max(1.65, g.w - 1.35) : g.w;
    return segDist2(p, g.a, g.b) < clearance ** 2;
  });
}
// Street furniture uses the walking surface itself, not the wider
// reservation used to set buildings back from the carriageway.
function vergeClearances(features, box) {
  const index = new Grid(36);
  for (const f of features) {
    const t = f.tags;
    if (t.bridge || t.tunnel) continue;
    const service = t.highway === 'service' || t.highway === 'track';
    const nominal = service ? 1.5 : t.highway === 'cycleway' ? 1.2 : 1;
    const radius = Math.max(nominal, Number(t.width) / 2 || 0);
    const tree = radius ** 2,
      lamp = f.roadAnchor || f.boarding || t.highway === 'cycleway' ? tree : (service ? 1.5 : 0.5) ** 2;
    const { p } = walkConnection(f);
    const first = f.kind === 'point' ? 0 : 1;
    for (let i = first; i < p.length; i++) {
      const a = p[i ? i - 1 : 0],
        b = p[i],
        buffer = pad(bounds([a, b]), radius);
      if (hits(buffer, box)) index.add(buffer, { a, b, tree, lamp });
    }
  }
  return index;
}
// The whole boarding path must clear the neighbouring street reservation.
// Stop at the pavement where one exists, otherwise use the host street.
function blockedPlatform(p, end, host, corridors) {
  const box = bounds([p, end]);
  return corridors.test(box, ({ f, a, b, w, buffer }) => {
    const t = f?.tags;
    if (
      !t?.highway ||
      t.bridge ||
      t.tunnel ||
      f.id === host.id ||
      f.id === host.source ||
      f.id === host.parent ||
      !hits(box, buffer) ||
      ['footway', 'path', 'cycleway'].includes(t.highway)
    )
      return false;
    return (
      intersection(p, end, a, b) ||
      Math.min(segDist2(p, a, b), segDist2(end, a, b), segDist2(a, p, end), segDist2(b, p, end)) < w * w
    );
  });
}
function vergePoint(corridors, f, a, q, t, side, setback, shifts, paths, tree = false, blocked) {
  const d = dist(a, q);
  if (d < 1) return;
  const offset = normal(unit(sub(q, a)));
  const edge = side * Math.max(1.8, rightOfWay(f) - setback);
  for (const delta of shifts) {
    const at = t + delta / d;
    if (at <= 0 || at >= 1) continue;
    const p = add(lerp(a, q, at), offset, edge);
    if (!clearVerge(p, corridors)) continue;
    if (blocked?.(p)) continue;
    if (paths?.test([p[0], p[1], p[0], p[1]], g => segDist2(p, g.a, g.b) < (tree ? g.tree : g.lamp))) continue;
    return p;
  }
}
const platformShifts = [0, -5, 5, -11, 11, -17, 17];
export function busPlatforms(w, f, towns, box, corridors, append, sidewalks) {
  // Airport approaches have their own platforms and footpaths. An urban
  // verge stop here could land on an apron or alongside a runway.
  if (f.airportId) return;
  if (!['primary', 'secondary', 'tertiary'].includes(f.tags.highway) || f.tags.bridge || f.tags.tunnel) return;
  const near = pad(box, 8);
  if (!hits(f.box, near)) return;
  for (let i = 1; i < f.p.length; i++) {
    const a = f.p[i - 1],
      q = f.p[i];
    if (!hits(bounds([a, q]), near)) continue;
    const s = hash(key(a) + 'bus', w.s);
    if (roll(s, 1) > Math.min(0.54, dist(a, q) / 633)) continue;
    const walks = sidewalks?.[i] || [];
    // At stop-only zoom, reproduce the same short section of pavement.
    if (sidewalks === undefined && pavementDistrict(f, towns)?.t < 2 && f.tags.foot !== 'no') {
      for (const side of [-1, 1]) {
        if (!activeStreet(f) && pavementKind(hash(f.id, w.s), side) !== 'footway') continue;
        const edge = offset(f.p, (rightOfWay(f) - 1.45) * side);
        if (pavedSegment(towns, edge[i - 1], edge[i])) walks.push([edge[i - 1], edge[i]]);
      }
    }
    let end;
    const blocked = p => {
      end = nearest(p, a, q);
      for (const [u, v] of walks) {
        const hit = intersection(p, end, u, v);
        if (hit) end = hit.p;
      }
      return blockedPlatform(p, end, f, corridors);
    };
    const trySide = side => vergePoint(corridors, f, a, q, 0.45, side, 0.25, platformShifts, null, false, blocked);
    const p = trySide(1) || trySide(-1);
    if (!p || !towns.some(t => dist2(t.p, p) < (t.metro ? 22700 : t.r * 0.93) ** 2)) continue;
    const id = 'stop/' + key(p);
    append(
      point(id, p, {
        highway: 'bus_stop',
        public_transport: 'platform',
        bus: 'yes',
        name: f.tags.name || f.tags.ref || 'Bus'
      })
    );
    // A passenger on the waiting pad has no reason to use the nearest
    // shop entrance. Follow the short normal back to this road's own
    // pavement. Where the pavement is implicit, use its street instead.
    if (sidewalks === undefined || f.tags.foot === 'no' || ['private', 'customers', 'no'].includes(f.tags.access))
      continue;
    if (dist2(p, end) < 0.01) continue;
    append(
      line(
        id + '/walk',
        [p, end],
        { highway: 'footway', foot: 'yes', vehicle: 'no', surface: 'paved' },
        { detail: 16, boarding: id }
      )
    );
  }
}
// Subways stay on their tracks at layer -2. Choose a distinct surface
// entrance on a public path or the pedestrian verge of a nearby street.
export const entranceRadius = 170;
// A peripheral station may lie in open land beyond the street network.
// Keep the stair within its existing railway reservation and extend only
// the surface walk. Include the far kerb in a cold, cropped query.
// Two reaches, the 35 m routing halo and the 16 m site margin must
// together fit the detailed 680 m shoreline window.
export const stationReach = 314;
// A trunk or shoreline can run for kilometres. Index only nearby cells.
function reserveStationSpace(index, reach, obstacle) {
  const b = obstacle.buffer;
  if (hits(b, reach)) index.add([
    Math.max(reach[0], b[0]), Math.max(reach[1], b[1]),
    Math.min(reach[2], b[2]), Math.min(reach[3], b[3])
  ], obstacle);
}

// Use the actual split streets, including flared bridge abutments. Building
// setbacks alone do not protect the full carriageway or its end caps.
function stationReservation(index, f, reach, paths, platform = false) {
  const t = f.tags;
  if (f.kind === 'area') {
    if (t.building || t.access === 'private' || t.amenity === 'parking')
      reserveStationSpace(index, reach, { area: f.p, buffer: f.box });
    return;
  }
  if (f.kind !== 'line' || t.tunnel) return;
  const foot = ['footway', 'path', 'cycleway', 'steps'].includes(t.highway);
  // Walks may join each other, but a railing across a public path would
  // leave one side of a perfectly connected map physically impassable.
  if (foot && !t.bridge && !['private', 'customers', 'no'].includes(t.access)) index = paths;
  if (!t.highway && t.railway !== 'rail' && !t.barrier) return;
  const width = roadWidth(t) ?? (t.railway ? 3.4 : foot ? 1.65 : t.barrier ? 0.6 : 6.2);
  const w = platform && t.railway === 'rail' ? 3 : width / 2 + (t.bridge ? rank[t.highway] >= 2 ? 2.8 : 1.3 : 0);
  for (let i = 1; i < f.p.length; i++) {
    const a = f.p[i - 1], b = f.p[i], buffer = pad(bounds([a, b]), w);
    reserveStationSpace(index, reach, { a, b, w, buffer });
  }
}

// The pin marks the first tread. Project the four corners onto the outward
// street normal and move the pin until the whole pavilion clears the kerb.
// Each move changes the bearing of the passage back to the station centre.
function stationSetback(base, out, edge, centre, extra) {
  let r = edge + extra + 2;
  for (let i = 0; i < 4; i++) {
    const e = unit(sub(centre, add(base, out, r)));
    const x = dot(e, out), z = dot(normal(e), out);
    r = edge + extra + 5.5 * Math.abs(x) + 2.5 * Math.abs(z) - 3 * x - z;
  }
  return r;
}

// Walk out through the open end. Where the public verge is behind the
// stairs, turn on the forecourt and follow the nearer side of the railing.
function stationWalk(p, e, kerb, clear) {
  const v = normal(e), forecourt = add(p, e, -1.55);
  const railing = rectangle(add(add(p, e, 4), v, 1), e, 8.4, 4.4);
  const side = dot(v, kerb.out) > 0 ? -1 : 1;
  for (const turn of [0, side, -side]) {
    const corner = turn ? add(forecourt, v, 1 + 3.25 * turn) : forecourt;
    const anchor = nearest(corner, kerb.a, kerb.b);
    const end = add(anchor, kerb.out, kerb.edge ? kerb.edge + 0.9 : 0);
    const walk = turn ? [p, forecourt, corner] : [p, forecourt];
    if (dist(corner, end) > 0.15) walk.push(end);
    if (walk.slice(2).every((b, i) => {
      const a = walk[i + 1];
      const strip = rectangle(lerp(a, b, 0.5), unit(sub(b, a)), dist(a, b), 1.65);
      return !ringsIntersect(railing, strip) && clear(strip);
    })) return { path: walk, anchor };
  }
}

// The nominal railway strip keeps buildings and headhouses off the line.
// A boarding edge belongs inside that strip. In that case reserve three
// metres around each actual track instead, including the parallel tracks.
export function stationSite(w, reach, roads, corridors, plans, platform = false) {
  const reservations = new Grid(32), paths = new Grid(32);
  // Preserve the map's turning circles, water margins and civic reserves.
  for (const g of corridors.query(reach)) {
    if (g.f && !g.f.tags.waterway && (platform || g.f.tags.railway !== 'rail')) continue;
    reserveStationSpace(reservations, reach, g);
  }
  for (const road of roads) {
    if (hits(road.box, reach)) stationReservation(reservations, road, reach, paths, platform);
  }
  // Develop only the adjoining plots, including across crops.
  const plots = [];
  for (const [town, plan] of plans) for (const block of plan.blocks) {
    if (!hits(block.box, reach)) continue;
    if (block.kind === 'landmark') reserveStationSpace(reservations, reach, { area: block.ps, buffer: block.box });
    else plots.push({ town, block, box: pad(block.box, 14) });
  }
  function clear(footprint) {
    const box = bounds(footprint);
    if (!clearOfCorridors(footprint, box, reservations)) return false;
    for (const plot of plots) {
      if (!hits(plot.box, box)) continue;
      if (!plot.index) {
        const { town, block } = plot;
        const fs = w.blocks.get(blockCacheKey(block, town, corridors), () => develop(block, town, corridors, 19, w));
        plot.index = new Grid(32);
        for (const f of fs) stationReservation(plot.index, f, reach, paths);
      }
      if (!clearOfCorridors(footprint, box, plot.index)) return false;
    }
    return true;
  }
  return { clear, paths };
}

export function subwayEntrance(w, station, roads, corridors, plans, clearBelow) {
  const centre = station.p[0],
    setback = station.id.includes('/metro/') ? 22 : 24;
  const candidates = [], verges = [];
  const reach = centerBox(centre, stationReach + 16);
  const { clear, paths } = stationSite(w, reach, roads, corridors, plans);
  for (const road of roads) {
    const tags = road.tags;
    if (!hits(road.box, reach)) continue;
    if (
      tags.bridge ||
      tags.tunnel ||
      tags.foot === 'no' ||
      ['private', 'customers', 'no'].includes(tags.access) ||
      tags.man_made ||
      road.site
    )
      continue;
    const path = tags.highway === 'footway';
    if (!path && (!rank[tags.highway] || rank[tags.highway] >= 5)) continue;
    for (let i = 1; i < road.p.length; i++) {
      const a = road.p[i - 1],
        q = road.p[i],
        d = dist(a, q);
      const gap = Math.sqrt(segDist2(centre, a, q));
      if (d < 5 || gap > stationReach) continue;
      const projection = dist(a, nearest(centre, a, q));
      const verge = normal(unit(sub(q, a)));
      const edge = path ? 0 : roadWidth(tags) / 2;
      verges.push({ a, b: q, edge, gap });
      if (gap > entranceRadius + 8) continue;
      for (const shift of [0, -22, 22, -9, 9, -36, 36, -27, 27, -48, 48]) {
        const t = (projection + shift) / d;
        if (t < 0 || t > 1) continue;
        const base = lerp(a, q, t);
        function propose(p, penalty, kerb) {
          const metres = dist(centre, p);
          if (metres >= setback && metres <= entranceRadius) candidates.push({ p, kerb, cost: metres + penalty });
        }
        for (const side of [-1, 1]) {
          const out = [side * verge[0], side * verge[1]];
          const kerb = { a, b: q, out, edge };
          if (!path) propose(add(base, out, Math.max(1.8, rightOfWay(road) - 0.43)), 9, kerb);
          for (const extra of [1.25, 0.08]) {
            const radius = stationSetback(base, out, path ? (roadWidth(tags) || 1.65) / 2 : edge, centre, extra);
            propose(add(base, out, radius), (path ? 0 : extra > 1 ? 12 : 19) + radius - edge, kerb);
          }
        }
      }
    }
  }
  candidates.sort((a, b) => a.cost - b.cost || a.p[0] - b.p[0] || a.p[1] - b.p[1]);
  // Reserve 0.5 m on either side of the 8 x 4 m opening and a 2.5 m
  // forecourt. Keep a clear site as a fallback beyond the street grid.
  function available(p) {
    const e = unit(sub(centre, p));
    const site = rectangle(add(add(p, e, 3), normal(e), 1), e, 11, 5);
    return clearVerge(p, corridors) &&
      clear(site) && clearOfCorridors(site, bounds(site), paths) && clearBelow(p);
  }
  let best, fallback;
  for (const { p, kerb } of candidates) {
    if (!available(p)) continue;
    const walk = stationWalk(p, unit(sub(centre, p)), kerb, clear);
    if (walk) {
      best = { p, walk };
      break;
    }
    fallback ??= { p };
  }
  // Dense frontages can leave room only at an oblique angle behind the
  // kerb. Try a short walk from those pockets before taking a long subway.
  if (verges.some(g => g.gap < 110) && (!best || dist(centre, best.p) > 55)) {
    const limit = Math.min(85, best ? dist(centre, best.p) : Infinity);
    search: for (let r = 24; r < limit; r += 3) {
      const count = 3 * r;
      for (let i = 0; i < count; i++) {
        const angle = 2 * Math.PI * i / count;
        const p = add(centre, [Math.cos(angle), Math.sin(angle)], r);
        if (!available(p) || land(w, ...p) <= 0) continue;
        const links = [];
        for (const { a, b, edge } of verges) {
          const delta = sub(p, nearest(p, a, b)), gap = Math.hypot(...delta) - edge;
          if (gap < 16) links.push({ a, b, edge, out: unit(delta), gap });
        }
        links.sort((a, b) => a.gap - b.gap || a.a[0] - b.a[0] || a.a[1] - b.a[1]);
        for (const link of links) {
          const walk = stationWalk(p, unit(sub(centre, p)), link, clear);
          if (walk) {
            best = { p, walk };
            break search;
          }
        }
      }
    }
  }
  // Beyond a built-up frontage, look along the actual street normals.
  // A straight link must clear every intervening parcel, fence, river and
  // carriageway, including the end caps. Never pave across a hillside.
  if (!best) {
    verges.sort((a, b) => a.gap - b.gap || a.a[0] - b.a[0] || a.a[1] - b.a[1]);
    rural: for (const verge of verges) {
      const { a, b, edge } = verge;
      const base = nearest(centre, a, b), u = unit(sub(b, a));
      for (const shift of [0, -8, 8, -18, 18, -36, 36, -60, 60]) {
        const q = nearest(add(base, u, shift), a, b);
        const direction = unit(sub(q, centre));
        const radius = Math.min(entranceRadius - 1, dist(centre, q) - edge - 4);
        for (let r = radius; r >= setback; r -= 7) {
          const p = add(centre, direction, r);
          if (!available(p) || land(w, ...p) <= 0) continue;
          const out = unit(sub(p, nearest(p, a, b)));
          const walk = stationWalk(p, unit(sub(centre, p)), { a, b, edge, out }, clear);
          if (!walk || dist(centre, walk.anchor) > stationReach || !gentleWalk(w, walk.path)) continue;
          best = { p, walk };
          break rural;
        }
      }
    }
  }
  best ??= fallback;
  for (let r = 28; r <= 162 && !best; r += 12) {
    for (let i = 0; i < 20; i++) {
      const a = Math.PI * i / 10;
      const p = add(centre, [Math.cos(a), Math.sin(a)], r);
      if (land(w, ...p) > 0 && available(p)) {
        best = { p };
        break;
      }
    }
  }
  // A sealed interchange can still transfer passengers between platforms.
  // A rejected candidate must never become an opening through a building.
  if (!best) return { exit: null };
  const exit = point(
      station.id + '/entrance',
      best.p,
      { railway: 'subway_entrance', ref: station.tags.ref, layer: '0' },
      { stationId: station.id, detail: 17 }
    );
  return { exit, walk: best.walk };
}

export function gentleWalk(w, path, slope = 0.15) {
  let height = w.groundAt(...path[0]);
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i], d = dist(a, b), n = Math.ceil(d / 4);
    for (let j = 1; j <= n; j++) {
      const p = lerp(a, b, j / n), h = w.groundAt(...p);
      if (land(w, ...p) <= 0 || Math.abs(h - height) > slope * d / n) return false;
      height = h;
    }
  }
  return true;
}
// Crossings need the full neighbouring network even when a tile ends at the
// stripes. Try either side of the midpoint, keeping both kerbs clear.
const schoolClearance = 18;
function crossingPoint(f, a, q, length, corridors, gate) {
  const source = f.source || f.parent || f.id,
    side = normal(unit(sub(q, a))),
    reach = rightOfWay(f) - 1.45,
    clearance = gate ? schoolClearance : 8;
  for (const delta of gate ? [0] : [0, -12, 12, -24, 24]) {
    const p = gate || lerp(a, q, 0.5 + delta / length),
      stripe = [add(p, side, -reach), add(p, side, reach)];
    if (corridors.onLand && (!corridors.onLand(p) || !stripe.every(corridors.onLand))) continue;
    const blocked = corridors.test(pad(bounds(stripe), clearance), g => {
      if (g.area) return ringsIntersect(g.area, stripe) && !g.holes?.some(h => stripe.every(x => contains(x, h)));
      const tags = g.f?.tags;
      if (tags?.bridge || tags?.tunnel || ['footway', 'cycleway', 'path'].includes(tags?.highway)) return false;
      // Bridge and section cuts can change the street's ID but both endpoints
      // of the chosen segment still lie on its original centreline.
      if (
        tags?.highway &&
        (g.f.id === f.id || g.f.id === source || source.startsWith(g.f.id + ':')) &&
        segDist2(a, g.a, g.b) < 1e-6 &&
        segDist2(q, g.a, g.b) < 1e-6
      )
        return false;
      return (
        segDist2(p, g.a, g.b) < Math.max(clearance, g.w + 2.5) ** 2 ||
        stripe.some(x => segDist2(x, g.a, g.b) < (g.w + 1.8) ** 2)
      );
    });
    if (!blocked) return { p, stripe };
  }
}
function zebra(p, f, a, q) {
  return point(
    'walk/' + key(p),
    p,
    {
      highway: 'crossing',
      crossing: 'uncontrolled',
      'crossing:markings': 'zebra',
      tactile_paving: 'yes'
    },
    { angle: Math.atan2(q[1] - a[1], q[0] - a[0]), roadClass: f.tags.highway, detail: 17 }
  );
}
// Local streets have implicit pavements. Put the marking at the actual
// end of a school walk so the walking graph and the road share one node.
// An obstructed gate cannot borrow a clear spot farther along the street.
function schoolCrossings(fixtures, grid, box, out) {
  const { schools, paths, buildings, corridors } = fixtures;
  for (const walk of schools) {
    const p = walk.p[0];
    if (!inside(p, box) || schools.some(g => g.id < walk.id && dist2(g.p[0], p) < 24 ** 2)) continue;
    for (const { f, a, q } of grid.query(centerBox(p, 0.01))) {
      const t = f.tags;
      if (
        t.highway !== 'residential' ||
        !(+t.maxspeed >= 25 && +t.maxspeed <= 40) ||
        t.tunnel ||
        t.bridge ||
        Number(t.layer || 0) !== 0 ||
        t.foot === 'no' ||
        (t.access && !['yes', 'public', 'permissive'].includes(t.access)) ||
        segDist2(p, a, q) > 1e-6
      )
        continue;
      // Leave a straight, junction-free approach in both directions.
      // The same buffer excludes nearby signals and main-road zebras,
      // including those just outside the viewport.
      if (
        Math.min(dist2(p, a), dist2(p, q)) < schoolClearance ** 2 ||
        !crossesKerb(p, walk.p[1], a, q) ||
        !crossingPoint(f, a, q, dist(a, q), corridors, p)
      )
        continue;
      const zone = centerBox(p, 10);
      if (
        paths.some(
          g =>
            hits(g.box, zone) &&
            ['service', 'track'].includes(g.tags.highway) &&
            g.p.some((v, i) => i && segDist2(p, g.p[i - 1], v) < 100)
        )
      )
        continue;
      if (
        buildings.some(
          g =>
            hits(g.box, zone) &&
            (contains(p, g.p) || g.p.some((v, i) => segDist2(p, g.p.at(i - 1), v) < rightOfWay(f) ** 2))
        )
      )
        continue;
      out.push(zebra(p, f, a, q));
      break;
    }
  }
}
// A riverside walk is possible between streets that actually end on a
// developed bank. Include the next junction beyond either cut edge even
// when the viewport only shows the middle of the path.
const riverWalkReach = 440;
function besideRiver(f, b) {
  return (
    f.bankRiver &&
    f.tags.highway === 'residential' &&
    hits(f.box, b) &&
    f.p.some((p, i) => i && hits(bounds([f.p[i - 1], p]), b))
  );
}
export function bankStreetExtent(banks, box) {
  const near = pad(box, 210);
  return banks.some(f => besideRiver(f, near)) ? pad(near, riverWalkReach) : near;
}
function bankWalkClear(f, corridors, a, b, entry) {
  const mid = lerp(a, b, 0.5);
  if (corridors.onLand && ![a, mid, b].every(corridors.onLand)) return false;
  let water = false;
  const blocked = corridors.test(pad(bounds([a, b]), 24), g => {
    if (g.area) return ringsIntersect(g.area, [a, b]) && !g.holes?.some(h => contains(a, h) && contains(b, h));
    if (entry && (g.f === entry || g.f === f) && segDist2(a, g.a, g.b) < 0.01) return false;
    if (
      g.f?.id === f.bankRiver &&
      g.f.width >= 19 &&
      !g.f.tags.intermittent &&
      segDist2(mid, g.a, g.b) < (g.w + 24) ** 2
    )
      water = true;
    const clearance = g.w + 1;
    return (
      Math.min(segDist2(a, g.a, g.b), segDist2(b, g.a, g.b), segDist2(g.a, a, b), segDist2(g.b, a, b)) <
        clearance ** 2 || !!intersection(a, b, g.a, g.b)
    );
  });
  return !blocked && water;
}
export function riverWalks(roads, corridors, box) {
  const near = pad(box, 150),
    limit = pad(near, riverWalkReach + 16),
    out = [];
  for (const f of roads) {
    if (
      !besideRiver(f, near) ||
      f.tags.bridge ||
      f.tags.tunnel ||
      ['no', 'private'].includes(f.tags.access) ||
      Number(f.tags.layer || 0) !== 0 ||
      f.tags.foot === 'no'
    )
      continue;
    const path = offset(f.p, -f.bank * 8.5),
      gates = [];
    let distance = 0;
    for (let i = 1; i < f.p.length; i++) {
      const a = f.p[i - 1],
        b = f.p[i],
        span = dist(a, b),
        s = distance;
      distance += span;
      const extent = bounds([a, b]);
      if (!hits(extent, limit)) continue;
      for (const g of corridors.query(extent)) {
        const street = g.f,
          t = street?.tags;
        if (
          !street?.layout ||
          !['residential', 'living_street', 'tertiary'].includes(t.highway) ||
          t.bridge ||
          t.tunnel ||
          Number(t.layer || 0) !== 0 ||
          t.foot === 'no' ||
          ['no', 'private'].includes(t.access)
        )
          continue;
        const hit = intersection(a, b, g.a, g.b);
        if (
          !hit ||
          !inside(hit.p, limit) ||
          Math.min(dist2(hit.p, street.p[0]), dist2(hit.p, street.p.at(-1))) > 0.01
        )
          continue;
        const q = lerp(path[i - 1], path[i], hit.t);
        if (!bankWalkClear(f, corridors, hit.p, q, street)) continue;
        const at = s + span * hit.t;
        gates.push({ i, at, key: Math.round(at * 1000), p: hit.p, q });
      }
    }
    gates.sort((a, b) => a.at - b.at);
    const tags = { highway: 'footway', surface: 'paving_stones' };
    const id = f.id + '/riverside/',
      used = new Set();
    for (let k = 1; k < gates.length; k++) {
      const left = gates[k - 1],
        right = gates[k],
        span = right.at - left.at;
      if (span < 1 || span > riverWalkReach) continue;
      const ps = [left.q, ...path.slice(left.i, right.i), right.q].filter(
        (p, i, all) => !i || dist2(p, all[i - 1]) > 0.0001
      );
      if (!hits(bounds(ps), near) || ps.some((p, i) => i && !bankWalkClear(f, corridors, ps[i - 1], p))) continue;
      out.push(line(id + left.key + '-' + right.key, ps, { ...tags }, { detail: 15 }));
      for (const g of [left, right]) {
        if (used.has(g.key)) continue;
        used.add(g.key);
        out.push(line(id + 'link' + g.key, [g.p, g.q], { ...tags }, { detail: 15 }));
      }
    }
  }
  return out;
}
// A shallow pedestrian underpass can serve paired street ends beside a
// station. Keep both flights outside the running lines. Deliberately limit
// the search to one station catchment within the street query's 210 m halo.
export const passageRadius = 76;
export function stationPassage(w, station, roads, water, plans, mainlines) {
  const c = station.p[0],
    zone = centerBox(c, 128);
  const tracks = [];
  for (const f of mainlines) {
    if (f.tags.tunnel || f.tags.bridge || !hits(f.box, zone)) continue;
    for (let j = 1; j < f.p.length; j++) {
      if (f.works?.[j]) continue;
      const a = f.p[j - 1],
        b = f.p[j];
      if (segDist2(c, a, b) < 128 ** 2) tracks.push({ f, a, b });
    }
  }
  if (!tracks.some(t => segDist2(c, t.a, t.b) < 60 ** 2)) return [];
  const streets = roads.filter(
    f =>
      hits(f.box, zone) &&
      (rank[f.tags.highway] || ['footway', 'path', 'pedestrian'].includes(f.tags.highway)) &&
      (!f.tags.access || ['yes', 'public', 'permissive'].includes(f.tags.access)) &&
      f.tags.foot !== 'no'
  );
  let density = 0;
  const ends = [];
  for (const f of streets) {
    let close = false;
    for (let i = 1; i < f.p.length; i++) {
      const a = f.p[i - 1],
        b = f.p[i];
      if (segDist2(c, a, b) > 128 ** 2) continue;
      close = true;
      for (const track of tracks) {
        const q = intersection(a, b, track.a, track.b);
        if (q && dist2(c, q.p) < 128 ** 2) return [];
      }
    }
    if (!close || !f.layout || rank[f.tags.highway] !== 1 || f.tags.bridge || f.tags.tunnel) continue;
    density++;
    for (const p of [f.p[0], f.p.at(-1)]) if (dist2(c, p) < passageRadius ** 2) ends.push({ p, f });
  }
  if (density < 6 || ends.length < 2) return [];
  const choices = [];
  for (const track of tracks)
    for (let i = 1; i < ends.length; i++)
      for (let j = 0; j < i; j++) {
        const left = ends[j],
          right = ends[i],
          a = left.p,
          b = right.p;
        if (left.f === right.f || dist2(a, b) > 58 ** 2) continue;
        const hit = intersection(a, b, track.a, track.b);
        if (!hit || Math.min(dist(hit.p, a), dist(hit.p, b)) < 14) continue;
        // Keep the tunnel nearly perpendicular to a single surface line.
        const cross = unit(sub(b, a)),
          normalToRail = normal(unit(sub(track.b, track.a)));
        if (Math.abs(cross[0] * normalToRail[0] + cross[1] * normalToRail[1]) < 0.91) continue;
        choices.push({ a, b, track, hit, from: left.f, to: right.f, cost: dist(a, b) + dist(c, hit.p) * 0.25 });
      }
  if (!choices.length) return [];
  const vicinity = pad(zone, 85);
  const constraints = roads
    .filter(f => !f.tags.tunnel && hits(f.box, vicinity))
    .concat(water.filter(f => hits(f.box, vicinity) && (f.surface === 'basin' || f.tags.waterway)));
  const index = corridorIndex(constraints, vicinity);
  for (const { a, b, track, hit, from, to } of choices.sort((a, b) => a.cost - b.cost)) {
    const u = unit(sub(b, a)),
      n = normal(u),
      at = d => add(hit.p, u, d);
    // Run each stair beside the track, leaving room for the turning circle
    // and a landing outside the approach road.
    for (const side of [-1, 1]) {
      const lo = at(-Math.min(8, dist(a, hit.p) - 8.6)),
        hi = at(Math.min(8, dist(b, hit.p) - 8.6));
      const foot = add(lo, n, side * 5.6),
        far = add(hi, n, side * 5.6);
      if (!intersection(foot, far, track.a, track.b)) continue;
      if ([lo, hi, foot, far].some(p => segDist2(p, track.a, track.b) < 5.3 ** 2)) continue;
      const ps = [a, lo, foot, far, hi, b],
        box = pad(bounds(ps), 2);
      if (ps.some(p => land(w, ...p) < 0.02)) continue;
      const spans = ps.slice(1).map((v, i) => [ps[i], v]);
      if (
        index.test(box, g => {
          if (g.area) return spans.some(span => ringsIntersect(g.area, span));
          if ((g.f === track.f && g.a === track.a && g.b === track.b) || g.f === from || g.f === to) return false;
          if (!g.f && (dist2(a, g.a) < 0.01 || dist2(b, g.a) < 0.01)) return false;
          return spans.some(
            ([p, q]) =>
              intersection(p, q, g.a, g.b) ||
              Math.min(segDist2(g.a, p, q), segDist2(g.b, p, q), segDist2(p, g.a, g.b), segDist2(q, g.a, g.b)) <
                (g.w + 1.5) ** 2
          );
        })
      )
        continue;
      // Check the existing lots before selecting the corridor. A new link
      // cannot displace a building, garden wall or driveway.
      const strips = spans.map(([p, q]) => {
        const n = normal(unit(sub(p, q)));
        return [add(p, n, 1.8), add(q, n, 1.8), add(q, n, -1.8), add(p, n, -1.8)];
      });
      const blocked = plans.some(([town, plan]) =>
        plan.blocks.some(block => {
          if (!hits(block.box, box)) return false;
          if (block.kind === 'landmark') return true;
          return develop(block, town, index, 19, w).some(
            f =>
              hits(f.box, box) &&
              strips.some(
                strip =>
                  ((f.tags.building || f.tags.barrier || f.tags.highway) && ringsIntersect(f.p, strip)) ||
                  (f.tags.natural === 'tree' && contains(f.p[0], strip))
              )
          );
        })
      );
      if (blocked) continue;
      const id = station.id + '/underpass/',
        tags = {
          highway: 'footway',
          surface: 'paving_stones',
          access: 'yes',
          foot: 'yes',
          motor_vehicle: 'no',
          bicycle: 'no'
        };
      const step = {
        ...tags,
        highway: 'steps',
        step_count: '20',
        handrail: 'yes',
        wheelchair: 'no',
        ramp: 'no',
        surface: 'concrete'
      };
      return [
        line(id + 'approach0', spans[0], tags),
        line(id + 'down', spans[1], { ...step, incline: 'down' }),
        line(id + 'tunnel', spans[2], { ...tags, tunnel: 'yes', layer: '-1', lit: 'yes', wheelchair: 'no' }),
        line(id + 'up', spans[3], { ...step, incline: 'up' }),
        line(id + 'approach1', spans[4], tags)
      ];
    }
  }
  return [];
}

// A corner only continues two matching surface paths at one street node.
// Requiring a shared setback strip keeps the whole link in ground already
// reserved from buildings, without having to generate every adjoining lot.
function clearCorner(a, b, corridors) {
  const p = a.p,
    q = b.p,
    ps = [p, q];
  if (corridors.onLand && ![p, lerp(p, q, 0.5), q].every(corridors.onLand)) return false;
  let reserved = false;
  const blocked = corridors.test(pad(bounds(ps), 9), g => {
    if (g.area) return ringsIntersect(g.area, ps) && !g.holes?.some(h => ps.every(t => contains(t, h)));
    const tags = g.f?.tags;
    if (tags?.bridge || tags?.tunnel || ['path', 'footway', 'cycleway'].includes(tags?.highway)) return false;
    const d = segDist2(p, g.a, g.b),
      e = segDist2(q, g.a, g.b);
    if (tags?.highway && Math.max(d, e) < (g.w - 0.5) ** 2) reserved = true;
    // Stay away from through lanes and any rail, stream or turning bulb.
    const junction = dist2(g.a, a.node) < 1e-5 || dist2(g.b, a.node) < 1e-5;
    const clearance = tags?.highway && tags.highway !== 'motorway' && junction ? Math.max(1.5, g.w - 4.1) : g.w;
    return (
      Math.min(d, e, segDist2(g.a, p, q), segDist2(g.b, p, q)) < clearance ** 2 || !!intersection(p, q, g.a, g.b)
    );
  });
  return reserved && !blocked;
}
// Segment indices are stable when a query spans only one side of the
// village. Use stations along the complete lane, before cropping it.
function shireVerge(f, village, verges, box) {
  let first = 1, last = f.p.length - 1;
  while (first <= last && dist(f.p[first - 1], f.p[first]) < 27) first++;
  while (last >= first && dist(f.p[last - 1], f.p[last]) < 27) last--;
  for (let i = first; i <= last; i++) {
    const a = f.p[i - 1], q = f.p[i], span = dist(a, q);
    if (span < 27 || !hits(pad(bounds([a, q]), 12), box)) continue;
    verges.push({ f, a, q, i, village, begin: i === first, end: i === last, n: Math.max(1, Math.round(span / 56)) });
  }
}

const fixtureShifts = [0, -4, 4, -8, 8];
function pavementDistrict(f, towns) {
  return towns.find(t => hits(f.box, pad([t.p[0], t.p[1], t.p[0], t.p[1]], t.metro ? 28000 : t.r * 1.1)));
}
function pavedSegment(towns, a, b) {
  return towns.some(t => t.t < 2 && dist2(t.p, lerp(a, b, 0.5)) < (t.metro ? 25400 : 0.9 * t.r) ** 2);
}
function pavementKind(k, side) {
  if (roll(k, 73 + side) >= 0.77) return null;
  return side > 0 && roll(k, 71) < 0.22 ? 'cycleway' : 'footway';
}
function pavementTags(kind) {
  return kind === 'cycleway'
    ? { highway: 'cycleway', surface: 'asphalt', oneway: 'no' }
    : { highway: 'footway', footway: 'sidewalk', surface: 'paving_stones' };
}
// splitBridges emits the approaches and their shared deck in travel order.
// Derive each kerb directly from its approach, even outside the requested crop.
function deckPavements(w, deck, before, after, towns, out) {
  if (
    !deck.source ||
    before?.source !== deck.source ||
    after?.source !== deck.source ||
    rank[deck.tags.highway] < 2 ||
    deck.tags.tunnel ||
    deck.tags.foot === 'no' ||
    (deck.tags.access && !['yes', 'public', 'permissive'].includes(deck.tags.access)) ||
    before.tags.bridge ||
    after.tags.bridge ||
    !(pavementDistrict(before, towns)?.t < 2 && pavementDistrict(after, towns)?.t < 2)
  )
    return;
  const a = hash(before.id, w.s),
    b = hash(after.id, w.s);
  for (const side of [-1, 1]) {
    const active = activePavement(w,deck,side);
    const kind = activePavement(w,before,side)?.highway || pavementKind(a, side);
    const next = activePavement(w,after,side)?.highway || pavementKind(b, side);
    if (!kind || kind !== next || (kind === 'cycleway' && deck.tags.bicycle === 'no')) continue;
    const d = (rightOfWay(deck) - 1.45) * side,
      from = offset(before.p.slice(-3), d),
      to = offset(after.p.slice(0, 3), d);
    if (!pavedSegment(towns, from.at(-2), from.at(-1)) || !pavedSegment(towns, to[0], to[1])) continue;
    const ps = offset(deck.p, d);
    ps[0] = from.at(-1);
    ps[ps.length - 1] = to[0];
    out.push(
      line(
        deck.id + '/pavement' + side,
        ps,
        { ...(active?.highway === kind ? active : pavementTags(kind)), bridge: deck.tags.bridge, layer: deck.tags.layer },
        { detail: 16, ...((active || kind === 'cycleway') && { pavement:deck.id }), ...(active && deck.structure && { structure:deck.structure }) }
      )
    );
  }
}
// Short opposing T arms on one uninterrupted carriageway share a single
// controller. Keep both real junction vertices for turns and extraction.
// Exclude through crossings, split carriageways and adjacent parallel exits.
function signalSite(way, other, p, id) {
  if (rank[way.tags.highway] < rank[other.tags.highway]) [way, other] = [other, way];
  if (way.tags.oneway || other.tags.oneway || way.tags.tunnel || other.tags.tunnel) return;
  const path = other.p,
    from = dist2(p, path[0]) < 0.01,
    to = dist2(p, path.at(-1)) < 0.01;
  if (!from && !to) return;
  return { id, p, way, arm: unit(sub(from ? path[1] : path.at(-2), p)) };
}
function jointSignals(candidates, box, out) {
  const hosts = new Map();
  for (const c of candidates) {
    if (!c.way) continue;
    if (!hosts.has(c.way)) hosts.set(c.way, []);
    hosts.get(c.way).push(c);
  }
  for (const list of hosts.values()) {
    for (const a of list) {
      let d = 8 ** 2;
      for (const b of list) {
        const gap = dist2(a.p, b.p);
        if (gap >= d || gap < 0.09 || dot(a.arm, b.arm) > -0.95) continue;
        if (Math.abs(dot(unit(sub(a.p, b.p)), a.arm)) > 0.59) continue;
        d = gap;
        a.next = b;
      }
    }
  }
  for (const a of candidates) {
    if (!inside(a.p, box)) continue;
    const b = a.next?.next === a && a.next;
    if (b && a.id > b.id) continue;
    const data = { detail: 16 };
    if (b) data.controls = [a.p, b.p];
    out.push(point('light/' + a.id, a.p, { highway: 'traffic_signals' }, data));
  }
}
export function streetDetails(
  w,
  roads,
  towns,
  box,
  z,
  fixtures,
  corridors = fixtures?.corridors,
  boarding = false
) {
  const out = [],
    verges = [],
    grid = new Grid(120),
    corners = new Map(),
    cornerBox = pad(box, 5),
    signals = [],
    signalBox = pad(box, 16),
    seen = new Set();
  function corner(f, path, node, p) {
    if (
      !inside(p, cornerBox) ||
      Number(f.tags.layer || 0) !== 0 ||
      (f.tags.access && !['yes', 'public', 'permissive'].includes(f.tags.access)) ||
      (path.tags.highway === 'cycleway' && f.tags.bicycle === 'no')
    )
      return;
    const k = key(node),
      tips = corners.get(k) || [];
    tips.push({ f, path, p, node });
    corners.set(k, tips);
  }
  // Main road limits can split a way from its rural section. Only the
  // mapped village length receives the fingerposts and entrance boards.
  const villages = towns.filter(isShire);
  for (const f of fixtures?.shireSections || []) {
    const t = villages.find(v => v.id === f.shireGuide.village);
    if (t && !f.tags.tunnel && !f.tags.bridge && hits(pad(f.box, 16), box)) shireVerge(f, t, verges, box);
  }
  for (let index = 0; index < roads.length; index++) {
    const f = roads[index];
    const h = f.tags.highway;
    if (!rank[h] || !hits(pad(f.box, fixtures ? 30 : 16), box)) continue;
    if (f.tags.bridge) {
      if (z >= 16 && !isShire(f)) deckPavements(w, f, roads[index - 1], roads[index + 1], towns, out);
      continue;
    }
    const survey = !f.source && f.pass;
    const k = hash(survey?.section ?? f.id, w.s),
      major = rank[h] >= 2;
    const town = pavementDistrict(f, towns);
    if (!town) continue;
    const walkable = major && !f.tags.tunnel && f.tags.access !== 'private' && f.tags.foot !== 'no';
    const shire = isShire(f);
    const sidewalks = walkable && !shire && town.t < 2 ? [] : null;
    const continuous = sidewalks && activeStreet(f);
    if (z >= 16 && sidewalks) {
      // Explicit pavements on urban stretches only. Avoid fragments approaching
      // the water, and don't create lanes on the motorway itself.
      for (const side of [-1, 1]) {
        const active = continuous && activePavement(w,f,side);
        const kind = active?.highway || pavementKind(k, side);
        if (kind) {
          const cycle = kind === 'cycleway';
          const d = (rightOfWay(f) - 1.45) * side,
            ps = offset(f.p, d);
          let path = [],
            start = 0;
          const finish = () => {
            if (path.length > 1) {
              const pavement = line(f.id + '/pavement' + side + '/' + start, path, active || pavementTags(kind), {
                detail: 16, ...((active || cycle) && { pavement:f.id })
              });
              out.push(pavement);
              if (active && z >= 17) {
                corridors ??= corridorIndex(roads, pad(box, 65));
                junctionKerbs(f,pavement,box,corridors,out);
              }
              if (start === 1) corner(f, pavement, f.p[0], path[0]);
              if (start + path.length === ps.length + 1) corner(f, pavement, f.p.at(-1), path.at(-1));
            }
            path = [];
          };
          for (let j = 1; j < ps.length; j++) {
            const a = ps[j - 1],
              b = ps[j];
            if (pavedSegment(towns, a, b)) {
              if ((!cycle || active) && (z >= 17 || boarding)) (sidewalks[j] ??= []).push([a, b]);
              if (!path.length) {
                start = j;
                path.push(a);
              }
              path.push(b);
            } else finish();
          }
          finish();
        }
      }
    }
    if (boarding) busPlatforms(w, f, towns, fixtures?.box ?? box, corridors, g => out.push(g), sidewalks);
    if (shire) {
      const village = villages.find(t => f.id.startsWith(t.id + '/'));
      if (village && fixtures && z >= 18 && !f.tags.tunnel && f.tags.access !== 'private' &&
          f.tags.foot !== 'no' && Number(f.tags.width) >= 4.9) shireVerge(f, village, verges, box);
      continue;
    }
    for (let i = 1; i < f.p.length; i++) {
      const a = f.p[i - 1],
        q = f.p[i],
        b = bounds([a, q]),
        l = dist(a, q);
      if (!hits(b, signalBox) || l < 1) continue;
      if (villages.length && +f.tags.width === 5.6 &&
          villages.some(t => segDist2(t.p, a, q) < (t.r * 1.42) ** 2)) continue;
      for (const g of grid.query(b)) {
        if (g.f === f || (!major && rank[g.f.tags.highway] < 2) || !hits(g.b, b)) continue;
        const hit = intersection(a, q, g.a, g.q);
        if (!hit || !inside(hit.p, signalBox)) continue;
        const id = key(hit.p, 20),
          seed = hash(id, w.s);
        if (seen.has(id)) continue;
        seen.add(id);
        const other = rank[g.f.tags.highway],
          priority = rank[h] + other;
        if (priority >= 6 || (priority >= 4 && roll(seed, 51) < 0.38)) {
          signals.push(signalSite(f, g.f, hit.p, id) || { id, p: hit.p });
        }
      }
      grid.add(b, { f, b, a, q });
      if (z < 17 || !towns.some(t => dist2(t.p, lerp(a, q, 0.5)) < (t.metro ? 25400 : 0.99 * t.r) ** 2)) continue;
      if (l > 82 && walkable && (continuous || roll(k, survey?.segments?.[i] ?? i) < 0.43)) {
        corridors ??= corridorIndex(roads, pad(box, 65));
        const crossing = crossingPoint(f, a, q, l, corridors);
        if (crossing) {
          const { p, stripe } = crossing,
            mark = zebra(p, f, a, q);
          out.push(mark);
          // Use the checked kerb-to-kerb line only when both sides are
          // actual walkable segments of this road. The middle vertex is
          // also the tagged crossing on the vehicle way.
          const pair = sidewalks?.[i];
          if (pair?.length === 2 && pair.every(([a, b], j) => segDist2(stripe[j], a, b) < 1e-6)) {
            const tags = { highway:'footway', footway:'crossing', crossing:'uncontrolled' };
            if (continuous) {
              tags.width = '2.4';
              tags.tactile_paving = 'yes';
              if (f.tags.bicycle !== 'no') tags.bicycle = 'yes';
              activeCrossing(w,f,a,q,mark,corridors,out);
            }
            out.push(
              line(
                mark.id + '/link',
                [stripe[0], p, stripe[1]],
                tags,
                { detail: 17, ...(continuous && { pavement:f.id }) }
              )
            );
          }
        }
      }
      if (fixtures && z >= 18 && l >= 38) verges.push({ f, a, q, i, major, n: Math.floor(l / 38) });
    }
  }
  jointSignals(signals, box, out);
  if (fixtures?.schools?.length) schoolCrossings(fixtures, grid, box, out);
  for (const tips of corners.values()) {
    if (tips.length < 2) continue;
    tips.sort((a, b) => (a.path.id < b.path.id ? -1 : a.path.id > b.path.id ? 1 : 0));
    for (let i = 0; i < tips.length; i++)
      for (let j = i + 1; j < tips.length; j++) {
        const a = tips[i],
          b = tips[j],
          gap = dist2(a.p, b.p);
        if (a.f === b.f || a.path.tags.highway !== b.path.tags.highway || gap < 0.01 || gap > 3.25 ** 2) continue;
        corridors ??= corridorIndex(roads, pad(box, 65));
        if (clearCorner(a, b, corridors))
          out.push(line(a.path.id + '/corner/' + b.path.id, [a.p, b.p], { ...a.path.tags }, { detail: 16 }));
      }
  }
  if (fixtures && verges.length) {
    // Sidewalks on the last road in the query can cross the first. Resolve
    // lights only after all driveways and pedestrian links are known.
    for (const f of out) if (f.kind === 'line') fixtures.paths.push(f);
    for (const f of roads)
      if (['path', 'steps', 'pedestrian', 'cycleway', 'footway', 'service', 'track'].includes(f.tags.highway))
        fixtures.paths.push(f);
    const paths = vergeClearances(fixtures.paths, fixtures.box);
    for (const { f, a, q, i, major, n, village, begin, end } of verges) {
      if (village) {
        const flip = f.shireGuide?.flip ?? 1;
        for (let j = 0; j < n; j++) {
          const mid = (j + 0.5) / n, k = lerp(a, q, mid);
          const range = dist(k, village.p);
          const arm = !!f.shireGuide?.destination;
          const first = begin && j === 0, last = end && j === n - 1;
          const finger = arm && f.shireGuide.starts && (flip > 0 ? first : last) && range > 12 && range < 58;
          const plate = arm && f.shireGuide.ends && (flip > 0 ? last : first) && range > village.r * 0.55 && range <= village.r * 1.35;
          if (!finger && !plate && (range > village.r * 0.74 || roll(hash(f.id, i), j) < 0.43)) continue;
          const sign = finger || plate, side = flip * (plate || (i + j) % 2 ? -1 : 1);
          const p = vergePoint(fixtures.corridors, f, a, q, mid, side, sign ? 0.28 : 0.42, fixtureShifts, paths, true);
          if (!p) continue;
          const u = unit(sub(q, a)).map(x => x * flip);
          const kind = finger ? 'fingerpost' : plate ? 'nameboard' : 'lantern';
          const tags = finger ? { tourism: 'information', information: 'guidepost',
            destination: f.shireGuide.destination } :
            plate ? { traffic_sign: 'city_limit', name: village.name } :
            { highway: 'street_lamp', lamp_type: 'electric', height: '4.2' };
          out.push(point(f.id + '/verge/' + i + '/' + j, p, { ...tags, [shireKey]: 'english' },
            { detail: 18, shire: { kind, u, side: side * flip } }));
        }
        continue;
      }
      for (let j = 0; j < n; j++) {
        const t = (j + 0.5) / n,
          s = j % 2 ? -1 : 1;
        // The older cycle tracks use the same verge as the signed tracks.
        // Try the outer strip when the usual lamp pitch occupies a path.
        const lamp = vergePoint(fixtures.corridors, f, a, q, t, s, 0.75, fixtureShifts, paths) ||
          (major && vergePoint(fixtures.corridors, f, a, q, t, s, 0.17, fixtureShifts, paths));
        if (lamp) out.push(point(f.id + '/lamp/' + i + '/' + j, lamp, { highway: 'street_lamp' }, { detail: 18 }));
        if (major && roll(hash(key(lerp(a, q, t))), i) < 0.46) {
          const tree = vergePoint(fixtures.corridors, f, a, q, t, -s, 0.18, fixtureShifts, paths, true);
          if (tree)
            out.push(
              point(
                f.id + '/tree/' + i + '/' + j,
                tree,
                { natural: 'tree', leaf_type: 'broadleaved' },
                { detail: 18 }
              )
            );
        }
      }
    }
  }
  return out;
}
