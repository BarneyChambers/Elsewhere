import { avenueNumbering } from './addresses.js';
import { workingPort } from './port.js';
import { reserveUniversity } from './university.js';
import { reserveLandmarks } from './landmarks.js';
import { roadSettlements, trimLocalStreets, balanceStreetEnds } from './fringe.js';
import { languages, languageRoads, labelled } from './languages.js';
// The metropolis is a network of centres, not a scaled-up town. A bounded
// district graph is cached at regional scale. Only intersecting faces are
// subdivided into blocks and lots at street zoom.
import {
  TAU,
  add,
  sub,
  lerp,
  normal,
  unit,
  dir,
  dist2,
  dist,
  dot,
  clamp,
  random,
  roll,
  hash,
  hashInt,
  noise,
  area,
  hits,
  bounds,
  centerBox,
  pad,
  contains,
  overlaps,
  centroid,
  point,
  line,
  polygon,
  key,
  Grid,
  smooth,
  length,
  along,
  nearest,
  simplify,
  intersection,
  segDist2
} from './math.js';
import { profiles, placeName, streetName, facilityName, nameWorshipSites, distinctName, streetRegister } from './names.js';
import { land, sheets } from './terrain.js';
import { rivers, riverEdge } from './drainage.js';
import { bankStreetExtent } from './detail.js';
import {
  drySections,
  dryParts,
  dryCorridors,
  trimShore,
  waterfront,
  coastalArteries,
  dryBeaches
} from './coast.js';
import { metroGround, fringeValue, buildingDemand, settlementCover } from './growth.js';
import { transport, anchors, findSites, avenueApproaches } from './network.js';
import { segments, faces, splitBridges, lakesideStreets } from './topology.js';
import { parcelate, districtPlan, collectorCutArea, landmarkCutArea, neighbourhoodParkArea } from './city.js';

function metroCurve(a, b, s, factor = 0.114) {
  const l = dist(a, b),
    n = Math.max(3, Math.round(l / 458)),
    v = normal(unit(sub(b, a))),
    out = [a];
  for (let i = 1; i < n; i++) {
    const d = i / n,
      t = d * l;
    const k =
      (factor * noise(s, t / 5940, 3) * l + noise(s + 4, t / 1860, 0) * 201 + noise(s + 7, t / 588, 2) * 68) *
      Math.sin(d * Math.PI);
    out.push(add(lerp(a, b, d), v, k));
  }
  out.push(b);
  return simplify(smooth(out, 2), 4.5);
}
// At a meander the same connector can cross the channel several times
// within one extended deck. Screen against the regional channel first,
// then measure only suspect links against the full 30 m survey.
function followsChannel(link, channels) {
  for (const { f, samples } of channels) {
    if (!hits(link.box, f.box)) continue;
    let previous;
    for (const g of samples) {
      if (!hits(link.box, g.box)) continue;
      for (let i = 1; i < link.p.length; i++) {
        const a = link.p[i - 1],
          b = link.p[i];
        const cut = intersection(a, b, g.a, g.b);
        if (!cut) continue;
        const gap = previous ? dist2(previous, cut.p) : Infinity;
        if (gap > 0.01 && gap < (g.width * 11 + 120) ** 2) return true;
        previous = cut.p;
      }
    }
  }
  return false;
}

function channelCrossings(ps, grid) {
  const cuts = [];
  for (let i = 1; i < ps.length; i++) {
    const a = ps[i - 1],
      b = ps[i];
    for (const g of grid.query(bounds([a, b]))) {
      const hit = intersection(a, b, g.a, g.b);
      if (hit && !cuts.some(q => dist2(q.p, hit.p) < 0.01))
        cuts.push({ p: hit.p, f: g.f, width: g.f.widths[g.i] });
    }
  }
  return cuts;
}

function bankDetour(w, f) {
  const limit = pad(f.box, 420),
    water = rivers(w, limit, 14);
  const channels = water.filter(g => g.tags.waterway);
  const decks = splitBridges([f], channels, limit).filter(g => g.tags.bridge && length(g.p) > 160);
  if (!decks.length) return;
  const grid = segments(channels, 165, limit).grid;
  const suspect = decks.some(deck => {
    const hits = channelCrossings(deck.p, grid);
    return hits.length > 1 && length(deck.p) > 3.8 * Math.max(...hits.map(h => h.width));
  });
  if (!suspect) return;
  const before = channelCrossings(f.p, grid);
  const river = before[0]?.f;
  // Do not turn a bridge at a confluence into a ford over its tributary.
  if (!river || before.some(hit => hit.f !== river)) return;
  const crossingsNeeded = before.length % 2;
  const a = f.p[0],
    b = f.p.at(-1),
    axis = unit(sub(b, a)),
    v = normal(axis),
    l = dist(a, b);
  const ponds = water.filter(g => g.surface === 'basin');
  const clear = (ps, crossing) => {
    for (let i = 1; i < ps.length; i++) {
      const p = ps[i - 1],
        q = ps[i],
        count = Math.ceil(dist(p, q) / 9);
      for (let j = 0; j <= count; j++) {
        const m = lerp(p, q, j / count);
        if (land(w, ...m) <= 0.002 || ponds.some(g => contains(m, g.p))) return false;
        // A short, near-perpendicular bridge can taper into its own banks.
        // Elsewhere leave a riverside street and a verge between the two.
        if (crossing && dist(m, crossing.p) < crossing.width + 65) continue;
        if (grid.test(centerBox(m, 125), g => segDist2(m, g.a, g.b) < (g.f.widths[g.i] / 2 + 34) ** 2))
          return false;
      }
    }
    return true;
  };
  for (const shift of [72, 120, 170, 226, 295]) {
    if (shift > l * 0.13) break;
    for (const sign of [-1, 1]) {
      const path = f.p.map((p, i) =>
        !i || i === f.p.length - 1 ? p : add(p, v, sign * shift * Math.sin((Math.PI * dot(sub(p, a), axis)) / l))
      );
      const hits = channelCrossings(path, grid);
      if (hits.length !== crossingsNeeded || (crossingsNeeded && hits[0].f !== river)) continue;
      if (!clear(path, hits[0])) continue;
      if (crossingsNeeded) {
        const parts = splitBridges([line(f.id, path, f.tags)], channels, limit);
        const deck = parts.find(g => g.tags.bridge);
        if (!deck || length(deck.p) > hits[0].width * 1.9 + 20) continue;
        const bank = water.find(g => g.id === river.id + '/banks');
        if (
          bank &&
          parts.some(g => !g.tags.bridge && g.p.some((p, i) => i > 0 && overlaps([g.p[i - 1], p], bank.p)))
        )
          continue;
      }
      return path;
    }
  }
}

function alignRiverLinks(w, links) {
  if (!links.length) return;
  const box = bounds(links.flatMap(f => [f.p[0], f.p.at(-1)]));
  const coarse = rivers(w, pad(box, 600), 10).filter(f => f.tags.waterway);
  if (!coarse.length) return;
  const channels = coarse.map(f => ({
    f,
    samples: f.p.slice(1).map((b, i) => {
      const a = f.p[i];
      return { a, b, box: bounds([a, b]), width: f.widths[i + 1] };
    })
  }));
  const survey = new Map();
  for (const f of links) {
    if (!followsChannel(f, channels)) continue;
    const path = bankDetour(w, f);
    if (path) {
      survey.set(f.id, { ...f });
      f.p = path;
      f.box = bounds(path);
    }
  }
  return survey.size ? survey : null;
}

function clearBayFork(path, link, obstacles, resume) {
  // A coastal artery can already be tied into the old alignment. Moving
  // that cut would strand the end of the artery in a new block.
  for (let i = 1; i <= resume; i++) {
    const a = link.p[i - 1],
      b = link.p[i];
    for (const g of obstacles.query(pad(bounds([a, b]), 1))) {
      if (g.f === link) continue;
      for (const p of [g.f.p[0], g.f.p.at(-1)])
        if (dist2(p, link.p[0]) > 1 && dist2(p, path.at(-1)) > 1 && segDist2(p, a, b) < 0.01) return false;
    }
  }
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1],
      b = path[i];
    for (const g of obstacles.query(pad(bounds([a, b]), 28))) {
      if (g.f === link) continue;
      if (i === 1 && segDist2(a, g.a, g.b) < 28 ** 2) return false;
      const cut = intersection(a, b, g.a, g.b);
      if (!cut || dist2(cut.p, path.at(-1)) < 0.01) continue;
      if (g.f.tags?.railway || Math.abs(dot(unit(sub(a, b)), unit(sub(g.a, g.b)))) > 0.95) return false;
    }
  }
  return true;
}

// Where a district road would run down the inner avenue, let both
// movements share the avenue first. Branch before the regional roads
// meet its ends and keep the outer approach and its hub unchanged.
function bayJunctions(w, t, network, survey) {
  const centre = t.p,
    links = network.filter(f => f.id.includes('/connector/') && dist2(f.p[0], centre) < 0.01);
  let avenue, obstacles;
  for (const end of [t.rim[0], t.rim.at(-1)]) {
    const u = unit(sub(end, centre)),
      v = normal(u),
      span = dist(end, centre);
    const link = links.find(f => segDist2(along(f.p, 75), centre, end) < 12 ** 2 && length(f.p) > span);
    if (!link) continue;
    const limit = centerBox(centre, 2650);
    obstacles ??= segments(
      network.filter(f => !f.tags.tunnel && hits(f.box, limit)).concat(avenueApproaches(w, t)),
      280,
      limit
    ).grid;
    const channels = rivers(w, limit, 14),
      water = channels.filter(g => g.tags.waterway);
    // Try an earlier or later turning if a rail crossing, bridge or
    // neighbouring junction occupies the preferred site. The last
    // alignment also rejoins sooner to preserve an existing rail crossing.
    for (const [fraction, reach] of [
      [0.4, 1.12],
      [0.27, 1.12],
      [0.55, 1.12],
      [0.26, 0.82]
    ]) {
      const resume = link.p.findIndex(p => dot(sub(p, centre), u) > span * reach);
      if (resume < 1) continue;
      const target = link.p[resume],
        lateral = dot(sub(target, centre), v),
        sign = lateral < 0 ? -1 : 1;
      const fork = lerp(centre, end, fraction);
      if (water.some(g => g.p.some((p, i) => i && segDist2(fork, g.p[i - 1], p) < (g.widths[i] / 2 + 41) ** 2)))
        continue;
      const shoulder = add(add(fork, u, span * 0.18), v, sign * span * 0.14);
      const elbow = add(
        lerp(centre, end, Math.min(0.88, reach * 0.8)),
        v,
        sign * Math.max(span * 0.16, Math.abs(lateral) * 0.62)
      );
      const approach = simplify(smooth([fork, shoulder, elbow, target], 2), 3);
      if (!clearBayFork(approach, link, obstacles, resume)) continue;
      const clear = dryParts(w, approach, 0.0015, 22, true);
      if (clear.length !== 1 || clear[0][0] !== fork || clear[0].at(-1) !== target) continue;
      const path = approach.concat(link.p.slice(resume + 1));
      const joined = line(link.id, path, link.tags);
      if (
        channels.some(
          g => g.surface === 'basin' && approach.some((p, i) => i && overlaps([approach[i - 1], p], g.p))
        )
      )
        continue;
      // Sharing the avenue must not send the district road over a river
      // and straight back again. Compare both courses on the same water.
      const decks = road => splitBridges([road], water, road.box).filter(f => f.tags.bridge);
      const next = decks(joined);
      if (next.some(f => length(f.p) > 160) || next.length > decks(link).length) continue;
      avenue ??= anchors(w, t).find(f => f.kind === 'line');
      survey ??= new Map();
      if (!survey.has(link.id)) survey.set(link.id, { ...link });
      link.p = path;
      link.box = joined.box;
      break;
    }
  }
  // Keep the same journey available to cityNetwork and the detailed map.
  if (avenue) network.push({ ...avenue, sharedAvenue: true });
  return survey;
}

// Retain each terminal station as a vertex. A short overrun follows the
// original alignment and cannot overshoot a clipped coastline.
function subwayExtent(ps, indices, seed) {
  const first = indices[0],
    last = indices.at(-1);
  const overrun = (i, j) => lerp(ps[i], ps[j], Math.min(1, (65 + roll(seed, i) * 50) / dist(ps[i], ps[j])));
  return [overrun(first, first - 1), ...ps.slice(first, last + 1), overrun(last, last + 1)];
}
// Some station approaches end inside an urban block. A surface railway
// can continue past a station to another line or an established crossing.
// Retain those junctions and shorten only the free end in developed land.
function railTermini(w, t, network, stops, boundary) {
  const ends = [];
  const stations = new Set(stops.map(f => f.p[0]));
  const tracks = network.filter(f => f.tags.railway === 'rail');
  const cuts = [];
  const cityLines = network.some(f => f.sharedAvenue)
    ? network
    : [...network, ...anchors(w, t).filter(f => f.kind === 'line')];
  for (const rail of tracks) {
    const ps = rail.p;
    // A detached spur with a lone station may depend on both tails.
    if (ps.filter(p => stations.has(p)).length < 2) continue;
    for (const reverse of [false, true]) {
      const route = reverse ? ps.slice().reverse() : ps;
      if (!contains(route[0], boundary)) continue;
      // An overrun cannot pass its first stop. Query only the unserved
      // span and the clearance a buffer stop needs on either side.
      const end = route.findIndex(p => stations.has(p));
      const reach = pad(bounds(route.slice(0, end + 1)), 12);
      const regional = [...cityLines, ...transport(w, reach, 2)];
      let d = 0,
        free = Infinity;
      for (let i = 1; i < route.length; i++) {
        const a = route[i - 1],
          b = route[i],
          bound = bounds([a, b]);
        for (const other of regional) {
          if (other === rail || other.tags.tunnel || !hits(bound, other.box)) continue;
          for (let j = 1; j < other.p.length; j++) {
            const crossing = intersection(a, b, other.p[j - 1], other.p[j]);
            if (crossing) free = Math.min(free, d + dist(a, crossing.p));
          }
        }
        d += dist(a, b);
        if (stations.has(b)) free = Math.min(free, d);
        if (Number.isFinite(free)) break;
      }
      if (!Number.isFinite(free) || free < 125) continue;
      const overrun = 48 + roll(hash(rail.id, t.s), reverse ? 1 : 0) * 35;
      // A shallow approach may still run parallel to a street for a while.
      // Leave room for the stop and a pair of pavements alongside that road.
      for (const extra of [overrun, 92, 115, 148, 192, 245]) {
        if (extra + 10 > free) break;
        const cut = free - extra,
          p = along(route, cut),
          local = centerBox(p, 12);
        if (
          regional.some(
            f =>
              f !== rail &&
              !f.tags.tunnel &&
              hits(f.box, local) &&
              f.p.some((v, i) => i && segDist2(p, f.p[i - 1], v) < 12 ** 2)
          )
        )
          continue;
        cuts.push({ rail, reverse, cut });
        break;
      }
    }
  }
  // Resolve all junctions before shortening either end of any track.
  for (const { rail, reverse, cut } of cuts) {
    const route = reverse ? rail.p.slice().reverse() : rail.p;
    const p = along(route, cut);
    let d = 0;
    for (let i = 1; i < route.length; i++) {
      d += dist(route[i - 1], route[i]);
      if (d <= cut + 0.001) continue;
      const trace = [p, ...route.slice(i)];
      ends.push(
        point(
          rail.id + '/buffer' + Number(reverse),
          p,
          { railway: 'buffer_stop' },
          { direction: normal(unit(sub(p, route[i]))) }
        )
      );
      rail.p = reverse ? trace.reverse() : trace;
      rail.box = bounds(rail.p);
      break;
    }
  }
  return ends;
}

// Two arterials sometimes select the same village from nearly the same
// direction. Keep the stronger road into town and branch from one of its
// existing vertices where the other alignment has room to turn away.
function villageFork(main, branch, dry, junctions, planning) {
  if (dist(along(main, 100), along(branch, 100)) > 10.5) return;
  const limit = Math.min(2800, length(branch) - 250);
  let at = 0;
  for (let i = 1; i < main.length - 1; i++) {
    const join = main[i];
    at += dist(main[i - 1], join);
    if (at > limit) break;
    if (at < 160 || junctions.some(p => dist2(p, join) < 140 ** 2)) continue;
    const turn = along(branch, at + 85),
      resume = along(branch, at + 170);
    if (
      main.some(
        (p, k) => k && (segDist2(turn, main[k - 1], p) < 38 ** 2 || segDist2(resume, main[k - 1], p) < 30 ** 2)
      )
    )
      continue;
    const tangent = unit(sub(main[i + 1], join)),
      exit = unit(sub(turn, join));
    if (Math.abs(dot(tangent, exit)) > 0.94 || dist(join, turn) > 200) continue;
    let curve = smooth([join, turn, resume], 2);
    if (!contains(main[0], planning) && contains(join, planning)) {
      // Split outside the built-up area when two approaches already cross
      // the outer boundary. Leave room for a real block between them.
      const entry = main
        .slice(1, i)
        .findLast(
          p =>
            !contains(p, planning) &&
            dist(p, main[0]) > 160 &&
            dist(p, join) > 450 &&
            junctions.every(q => dist(p, q) >= 140) &&
            planning.every((q, j) => segDist2(p, q, planning[(j + 1) % planning.length]) > 125 ** 2)
        );
      if (entry) {
        const u = unit(sub(join, entry)),
          v = normal(u);
        const sign = Math.sign(dot(sub(turn, join), v));
        const swing = add(add(entry, u, 88), v, sign * 74),
          middle = add(lerp(entry, join, 0.45), v, sign * 146);
        const outer = smooth([entry, swing, middle, turn, resume], 2);
        if (
          dry(outer) &&
          outer.every(
            q => dist(q, entry) < 70 || main.every((p, k) => !k || segDist2(q, main[k - 1], p) > 26 ** 2)
          )
        )
          curve = outer;
      }
    }
    if (!dry(curve)) continue;
    let d = 0;
    for (let j = 1; j < branch.length; j++) {
      d += dist(branch[j - 1], branch[j]);
      if (d > at + 170.01) {
        junctions.push(curve[0]);
        return curve.concat(branch.slice(j));
      }
    }
  }
}
function shareVillageRoads(arteries, dry, centre, planning) {
  const ends = new Map(),
    junctions = [];
  // The through arteries are two-way. Never collapse a paired carriageway.
  const ordered = arteries
    .filter(f => !f.tags.oneway)
    .sort((a, b) => Number(b.tags.highway === 'trunk') - Number(a.tags.highway === 'trunk'));
  for (const f of ordered) {
    for (const reverse of [false, true]) {
      const branch = reverse ? f.p.slice().reverse() : f.p;
      const k = key(branch[0]),
        others = ends.get(k) ?? [];
      let fork;
      for (const main of others) {
        fork = villageFork(main, branch, dry, junctions, planning);
        if (fork) break;
      }
      if (fork) f.p = reverse ? fork.reverse() : fork;
      else {
        others.push(branch);
        ends.set(k, others);
      }
    }
  }
  for (const f of arteries) {
    f.box = bounds(f.p);
    f.numbering = avenueNumbering(f.p, centre);
  }
}
export function metroLayout(w, t, roadsOnly = false) {
  const model = w.conurbations.get(t.id, () => {
    const ground = metroGround(w, t),
      bay = t.form === 'bay',
      r = random(t.s + 572),
      pr = languageRoads(t.l, profiles);
    const { loc, score, lobes } = ground;
    const hubs = [],
      stops = [],
      stopSites = [],
      roads = [],
      rails = [],
      districts = [],
      names = new Set([t.name]);
    const nearby = findSites(w, centerBox(t.p, 43900), 2).filter(a => !a.metro && dist2(a.p, t.p) < 43900 ** 2);
    if (t.l === 3) for (const a of nearby) names.add(a.name);
    const id = t.id + '/metro',
      hubIndex = new Grid(2300);
    function hub(p, level, space) {
      if (land(w, ...p) < 0.003 || hubIndex.test(centerBox(p, space), q => dist2(q.p, p) < space * space)) return;
      const s = hash(key(p), t.s);
      const h = { p, s, level, name: !hubs.length ? t.name : distinctName(t.l, s, names), i: hubs.length };
      hubs.push(h);
      hubIndex.add(bounds([p]), h);
      return h;
    }
    hub(t.p, 0, 1);
    for (const l of lobes) hub(l.p, 1, 3250);
    const count = bay ? 9 : r.int(6, 9);
    for (let j = 0; j < count; j++) {
      // Stations on through lines function as independent commercial nuclei.
      const angle = bay ? r(-0.86, 0.86) : (j / count) * Math.PI + r(-0.183, 0.183);
      const u = dir(angle + ground.a),
        v = normal(u);
      const origin = add(t.p, v, bay ? r(-15600, 6900) : r(-9500, 9100));
      const phase = r(0, TAU),
        bend = r(580, 2960),
        stopsOnLine = [];
      for (let q = -15; q <= 15; q++) {
        const d = q * r(1650, 1770),
          wave = bend * Math.sin(phase + d / 7280) + 0.31 * bend * Math.cos(phase * 2 + d / 3800);
        const p = add(add(origin, u, d), v, wave);
        stopsOnLine.push(p);
      }
      const smoothPath = smooth(stopsOnLine, 2);
      const kind = j % 4 === 0 ? 'rail' : 'subway',
        ref = (bay ? 'T' : 'M') + (j + 1);
      const parts = bay ? dryParts(w, smoothPath, 0.002, 150) : [smoothPath];
      parts.forEach((ps, index) => {
        if (length(ps) < 1200) return;
        const stem = id + '/transit' + j + '.' + index;
        const tags = {
          railway: kind,
          ref,
          name: labelled(t.l, 'railway', placeName(t.l, hash(stem, t.s))),
          electrified: 'contact_line'
        };
        if (kind === 'subway') {
          tags.layer = '-2';
          tags.tunnel = 'yes';
        }
        const indices = [];
        for (let i = 2; i < ps.length - 1; i += 4) {
          const p = ps[i];
          if (score(p) > 1.05 || land(w, ...p) < 0.005 || stopSites.some(q => dist2(q, p) < 460 ** 2)) continue;
          if (!bay && roll(hash(key(p), t.s), 174) < 0.155) continue;
          stopSites.push(p);
          indices.push(i);
        }
        const served = kind === 'rail' || indices.length >= 2;
        if (served)
          rails.push(
            line(stem, kind === 'rail' ? ps : subwayExtent(ps, indices, hash(stem, t.s)), tags, { tier: 1 })
          );
        // A lone centre can still become a district. Keep its spacing and
        // name allocation so later services retain their stations and IDs.
        for (const i of indices) {
          const p = ps[i],
            seed = hash(key(p), t.s);
          const ph = hub(p, served ? 2 : 3, 2020),
            name = ph ? ph.name : distinctName(t.l, seed, names);
          if (!served) continue;
          const st = {
            name,
            ['name:' + languages[t.l].code]: name,
            public_transport: 'station',
            railway: 'station',
            ref
          };
          if (kind === 'subway') {
            st.station = 'subway';
            st.subway = 'yes';
            st.layer = '-2';
          } else st.train = 'yes';
          stops.push(point(stem + '/stop' + i, p, st));
        }
      });
    }
    // A minimum spacing process fills intervening centres without a square lattice.
    for (let j = 0; j < 2400; j++) {
      const p = loc(r(-32000, 32000), r(-30000, 30000));
      if (score(p) < 1.075) hub(p, 3, r(1540, 2520));
    }
    const delaunay = globalThis.Delaunator.from(
      hubs,
      h => h.p[0],
      h => h.p[1]
    );
    const edges = new Map(),
      tri = delaunay.triangles;
    for (let i = 0; i < tri.length; i += 3)
      for (let k = 0; k < 3; k++) {
        let a = hubs[tri[i + k]],
          b = hubs[tri[i + ((k + 1) % 3)]],
          c = hubs[tri[i + ((k + 2) % 3)]];
        if (a.i > b.i) [a, b] = [b, a];
        const eid = a.i + '-' + b.i,
          d = dist(a.p, b.p);
        if (d > 5460 || score(lerp(a.p, b.p, 0.5)) > 1.108) continue;
        if (!edges.has(eid)) edges.set(eid, { a, b, long: false, s: hash(eid, t.s) });
        if (d > Math.max(dist(a.p, c.p), dist(b.p, c.p)) * 0.99) edges.get(eid).long = true;
      }
    const connections = new Uint16Array(hubs.length);
    for (const [eid, { a, b, long, s }] of edges) {
      if (long && roll(s, 1) < 0.62) continue;
      const p = metroCurve(a.p, b.p, s, bay ? 0.051 : 0.108),
        main = roll(s, 4) < 0.27;
      const tags = {
        highway: main ? 'secondary' : 'tertiary',
        name: streetName(t.l, s, true, b.name),
        lanes: main ? '3' : '2',
        surface: 'asphalt',
        maxspeed: main ? '50' : '40'
      };
      // Each link joins just two nearby hubs. Route numbers belong to the
      // through corridors below, where they can persist across intersections.
      roads.push(line(id + '/connector/' + eid, p, tags, { tier: main ? 1 : 2 }));
      connections[a.i] += main ? 2 : 1;
      connections[b.i] += main ? 2 : 1;
    }
    let survey = alignRiverLinks(w, roads);
    // Rank station districts on the full urban network. A centre survives a
    // pan even if a stronger, nearby district has moved outside the viewport.
    const centres = hubs.filter(h => h.level < 2);
    const junctions = hubs
      .filter(h => h.level === 2 && connections[h.i] >= 3)
      .map(h => {
        const transfer = stops.some(stop => stop.tags.name !== h.name && dist2(stop.p[0], h.p) < 800 ** 2);
        return { h, importance: connections[h.i] + (transfer ? 3 : 0) - score(h.p) };
      });
    const principal = new Set();
    for (const { h } of junctions.sort((a, b) => b.importance - a.importance)) {
      if (centres.some(c => dist2(c.p, h.p) < 6500 ** 2)) continue;
      centres.push(h);
      principal.add(h);
    }
    for (const h of hubs.slice(1)) {
      if (h.level !== 3 || roll(h.s, 3) < 0.28) {
        const tag = {
          name: h.name,
          ['name:' + languages[t.l].code]: h.name,
          place: h.level === 1 ? 'town' : h.level === 2 ? 'suburb' : 'neighbourhood'
        };
        if (h.level === 1) tag.population = String(Math.round(83000 + roll(h.s, 9) * 279000));
        districts.push(point(id + '/centre/' + h.i, h.p, tag, principal.has(h) ? { principal: true } : undefined));
      }
    }
    // Long corridors connect opposite sides, independent of district edges.
    for (let j = 0; j < (bay ? 8 : 7); j++) {
      const angle = (bay ? [-0.33, 0.15, 0.4, -0.1, 0.04, 0.61, 1.3, 1.77][j] : (j / 7) * Math.PI) + ground.a;
      const u = dir(angle + r(-0.135, 0.145)),
        v = normal(u),
        s = hashInt(t.s + 91 * j);
      const offsetDistance = bay ? r(-20500, 4000) : r(-14400, 14400);
      const c = add(t.p, v, offsetDistance),
        ps = [];
      for (let k = -12; k <= 12; k++) {
        const d = k * 2140;
        const p = add(add(c, u, d), v, noise(s, k / 3, 4) * 1420 + noise(s + 1, k / 7, 2) * 2800);
        ps.push(p);
      }
      const fast = j === 0 || j === 3;
      roads.push(
        line(
          id + '/artery' + j,
          simplify(smooth(ps, 2), 6),
          {
            highway: fast ? 'trunk' : 'primary',
            ref: pr.road + (1 + Math.floor(roll(s, 42) * 90)),
            name: streetName(t.l, s, true),
            surface: 'asphalt',
            lanes: fast ? '4' : '3',
            maxspeed: fast ? '70' : '50'
          },
          { tier: 1 }
        )
      );
    }
    // Grow the city towards nearby villages. Rural roads run through the
    // planning envelope and terminate at real centres on both ends.
    const fringeHubs = hubs.filter(h => score(h.p) > 0.661 || dist2(h.p, t.p) > 14600 ** 2);
    const linked = new Set(),
      entries = [];
    const dry = ps =>
      ps.every((a, i) => land(w, ...a) > 0.002 && (i === 0 || land(w, ...lerp(a, ps[i - 1], 0.5)) > 0.002));
    const endpoint = (a, p) => a.rim.reduce((best, q) => (dist2(p, q) < dist2(p, best) ? q : best));
    // Continue the arterial to a settlement beyond the outermost built block.
    const arteries = roads.filter(f => f.id.includes('/artery'));
    for (const rd of arteries) {
      for (const start of [false, true]) {
        const path = start ? rd.p.slice().reverse() : rd.p;
        const tip = path.at(-1),
          dirOut = unit(sub(tip, path.at(-3)));
        const candidates = nearby
          .map(a => {
            const d = dist(a.p, tip),
              heading = dot(unit(sub(a.p, tip)), dirOut);
            return { a, d, heading, cost: d * (1.55 - heading * 0.64) * (a.t === 2 ? 1 : 0.74) };
          })
          .filter(q => q.d < 15100 && q.heading > -0.17)
          .sort((a, b) => a.cost - b.cost);
        for (const { a } of candidates.slice(0, 4)) {
          const continuation = metroCurve(tip, endpoint(a, tip), hash(rd.id + a.id, t.s), 0.062);
          if (!dry(continuation)) continue;
          path.push(...continuation.slice(1));
          linked.add(a.id);
          entries.push(a.p);
          break;
        }
        if (start) rd.p = path.reverse();
      }
    }
    shareVillageRoads(arteries, dry, t.p, ground.planning);
    const approaches = [];
    for (const a of nearby) {
      if (linked.has(a.id) || a.head) continue;
      let h,
        best = Infinity;
      for (const q of fringeHubs) {
        const d = dist2(a.p, q.p);
        if (d < best) {
          best = d;
          h = q;
        }
      }
      if (!h || best > (a.t === 2 ? 8990 : 12500) ** 2) continue;
      approaches.push({ a, h, priority: Math.sqrt(best) * (a.t === 2 ? 1 : 0.55) });
    }
    for (const { a, h } of approaches.sort((a, b) => a.priority - b.priority)) {
      const g = hash(a.id, t.s);
      if (
        entries.some(p => dist2(p, a.p) < (a.t === 2 ? 2170 : 1400) ** 2) ||
        (a.t === 2 && roll(g, 2) < 0.09 && dist2(a.p, h.p) > 5900 ** 2)
      )
        continue;
      const ps = metroCurve(h.p, endpoint(a, h.p), g, 0.12);
      if (!dry(ps)) continue;
      const type = a.t === 2 ? (roll(g, 3) < 0.54 ? 'unclassified' : 'tertiary') : 'secondary';
      const tags = {
        highway: type,
        name: streetName(t.l, g, true, a.l === t.l ? a.name : ''),
        surface: 'asphalt',
        lanes: '2',
        maxspeed: '60'
      };
      roads.push(line(id + '/approach/' + a.id, ps, tags, { tier: 2, from: t.id, to: a.id, approach: true }));
      entries.push(a.p);
    }
    let network = bay ? dryCorridors(w, roads, 120) : roads;
    network = network.concat(rails);
    const water = waterfront(w, t);
    for (const f of water)
      if (f.kind === 'line' && f.tags.highway && f.tags.highway !== 'footway' && !f.quay) network.push(f);
    if (bay) {
      network = coastalArteries(w, t, network);
      survey = bayJunctions(w, t, network, survey);
    }
    return { ground, hubs, stops, districts, network, water, hubIndex, nearby, survey };
  });
  // Expressways ask for the approaches while their own geometry is being
  // planned. Finalise the rail ends only once the regional roads are ready.
  if (!roadsOnly) model.buffers ??= railTermini(w, t, model.network, model.stops, model.ground.planning);
  return model;
}

// Rerouting one bridge can split or remove a small riverside ward.
// The directed first edge uniquely identifies an unaffected face in the
// planar graph. Reserve those original IDs before assigning changed wards,
// so a local detour cannot renumber distant streets or move a landmark.
function retainWardIds(t, parcels, survey) {
  const edge = d => key(d.face.ps[0], 100) + '/' + key(d.face.ps[1], 100);
  const available = new Map(survey.map(d => [edge(d), d]));
  const changed = [];
  for (const d of parcels) {
    const k = edge(d),
      existing = available.get(k);
    if (!existing) changed.push(d);
    else {
      d.id = existing.id;
      available.delete(k);
    }
  }
  let next = survey.length;
  for (const d of changed) {
    let nearest = null;
    for (const old of available.values())
      if (hits(old.box, d.box) && (!nearest || dist2(old.c, d.c) < dist2(nearest.c, d.c))) nearest = old;
    if (nearest) {
      d.id = nearest.id;
      available.delete(edge(nearest));
    } else d.id = t.id + '/ward/' + (next++).toString(36);
  }
}

function metroSubdivision(w, t, model) {
  return w.subdivisions.get(t.id, () => {
    const bay = t.form === 'bay';
    const raw = model.ground.planning,
      surface = bay ? trimShore(w, raw, t.p) : raw;
    const limit = pad(bounds(surface), 320);
    const rim = line(t.id + '/frontier', surface.concat([surface[0]]), {});
    const external = transport(w, limit, 2),
      water = rivers(w, limit, 14),
      hydro = water.filter(f => f.tags.waterway);
    const banks = [];
    for (const f of hydro)
      if (f.width >= 19)
        for (const sign of [-1, 1]) {
          const path = riverEdge(f, sign, 19);
          // Use a complete, continuous bank in the planar subdivision. Only its
          // developed stretches receive street geometry and a name.
          const pts = simplify(path, 4.7),
            s = hash(f.id + sign, t.s);
          const tags = {
            highway: sign === 1 ? 'tertiary' : 'residential',
            name: streetName(t.l, s, true),
            surface: 'asphalt'
          };
          // Measure each bank from the point nearest the city centre.
          // Shoreline and bridge cuts must retain the same datum.
          const roads = [
            line(t.id + '/' + f.id + '/bank' + sign, pts, tags, {
              bank: sign,
              bankRiver: f.id,
              numbering: avenueNumbering(pts, t.p)
            })
          ];
          banks.push(...(bay ? dryCorridors(w, roads, 92) : roads));
        }
    const primary = [
      ...model.network.filter(f => !f.sharedAvenue && f.tags.tunnel !== 'yes'),
      ...external,
      ...anchors(w, t).filter(f => f.kind === 'line'),
      ...banks
    ];
    // A flyover keeps the established reservation as its district boundary.
    // The elevated carriageways themselves still reserve real building space.
    const dividers = primary
      .filter(f => !f.fork)
      .map(f => {
        if (!f.reservation) return f;
        const p = Object.assign(f.p.slice(), f.reservation);
        return { ...f, p, box: bounds(p) };
      });
    const wet = segments(hydro, 242, limit).grid;
    const corridors = segments(
      primary.filter(f => f.tags.highway && f.tags.highway !== 'motorway' && f.tags.highway !== 'motorway_link'),
      380,
      limit
    ).grid;
    function wards(roads) {
      const districtFaces = faces([rim, ...roads], limit);
      const parcels = [];
      let i = 0;
      for (const face of districtFaces) {
        const a = face.ps[0],
          b = face.ps[1],
          m = add(lerp(a, b, 0.5), normal(unit(sub(b, a))), 0.18);
        if (!contains(m, surface)) continue;
        // Leave the narrow land between a slip road and the main carriageway
        // clear, even when the face looks large enough to hold houses.
        if (
          area(face.ps) < 136000 &&
          face.roads.some(f => f.tags.highway === 'motorway_link') &&
          face.roads.some(f => f.tags.highway === 'motorway')
        )
          continue;
        const e = face.roads.findIndex(f => f.bank);
        if (e !== -1) {
          const p = face.ps[e],
            q = face.ps[(e + 1) % face.ps.length],
            mid = lerp(p, q, 0.5);
          const near = wet
            .query(centerBox(mid, 129))
            .filter(g => g.f.width > 19)
            .sort((a, b) => segDist2(mid, a.a, a.b) - segDist2(mid, b.a, b.b))[0];
          if (near && dot(sub(nearest(mid, near.a, near.b), mid), normal(sub(q, p))) > 0) continue;
        }
        const c = centroid(face.ps),
          box = bounds(face.ps);
        if (!Number.isFinite(c[0]) || area(face.ps) < 320) continue;
        parcels.push({ face, c, box, id: t.id + '/ward/' + (i++).toString(36) });
      }
      return parcels;
    }
    const parcels = wards(dividers);
    if (model.survey) {
      const reference = dividers.map(f => model.survey.get(f.id) ?? f);
      retainWardIds(t, parcels, wards(reference));
    }
    const landmarks = reserveLandmarks(
      w,
      t,
      parcels,
      wet,
      water.filter(f => f.tags.natural === 'water'),
      (d, visitPlot) => {
        const { zone, green } = wardZone(t, d, model);
        if (!green) parcelate({ ...zone, minimumCutArea: landmarkCutArea, visitPlot }, d.face, [], [], d.id);
      }
    );
    const university = reserveUniversity(w, t, parcels, model, wet, water, (d, visitPlot) => {
      const { zone, green } = wardZone(t, d, model);
      // Retain the city's normal upper bound on a connected block.
      if (!green) parcelate({ ...zone, minimumCutArea: 195000, visitPlot }, d.face, [], [], d.id);
    });
    return {
      parcels,
      banks,
      wet,
      corridors,
      landmarks,
      university,
      basins: water.filter(f => f.surface === 'basin'),
      barriers: primary.filter(f => f.tags.railway || f.tags.highway?.startsWith('motorway'))
    };
  });
}
// A face can use a local grid, a rotated housing estate or an older irregular
// alignment. It shares its actual enclosing arterial roads with both neighbours.
function wardZone(t, district, model) {
  const { face, c, id } = district,
    s = hash(id, t.s),
    r = random(s),
    bay = t.form === 'bay';
  const hubs = model.hubIndex.query(pad(district.box, 4800));
  const hub = hubs.reduce((best, h) => (!best || dist2(h.p, c) < dist2(best.p, c) ? h : best), null);
  const relative = dist(c, t.p),
    strength = model.ground.score(c);
  const edgeZone = clamp((strength - 0.54) / 0.536);
  const intensity = p => {
    let grade = 0.094 + 0.77 * clamp(dist(p, t.p) / 21500);
    for (const h of hubs) {
      const d2 = dist2(h.p, p);
      if (d2 > 11700000) continue;
      const q = h.level === 1 ? 0.115 : h.level === 2 ? 0.265 : 0.487;
      grade = Math.min(grade, q + Math.sqrt(d2) / (h.level === 1 ? 5400 : 3300));
    }
    return Math.max(grade, 0.12 + 0.72 * edgeZone);
  };
  const scale = (bay ? r(0.86, 1.18) : r(0.902, 1.27)) * (1 + 0.347 * edgeZone);
  function planAt(p) {
    const near = hubs.reduce((best, h) => (!best || dist2(h.p, p) < dist2(best.p, p) ? h : best), null);
    const geometry = districtPlan(t, p, near, model.ground.score(p), bay ? model.ground.a : t.rotation);
    return { ...geometry, stop: near?.p || t.p, blockScale: geometry.scale * scale };
  }
  const zone = { ...t, ...planAt(c), r: 3600, intensity, s, planAt: area(face.ps) > 1830000 ? planAt : null };
  const A = area(face.ps),
    n = roll(s, 81);
  const green = A > 75000 && A < 1200000 && n < 0.072 && relative > 640;
  zone.reserved = district.reserved;
  for (const end of model.buffers) if (hits(pad(end.box, 12), district.box)) (zone.buffers ??= []).push(end.p[0]);
  return { zone, green, hub, relative, strength, A, n };
}
// A side road may support another turn between its end and the next
// surveyed bend. Keep that junction fixed. Otherwise rotating the whole
// segment would strand the streets that depend on it.
function sideAnchors(children, plan) {
  const anchors = [];
  for (const { g, p } of children) {
    const q = p === g.p[0] ? g.p[1] : g.p.at(-2);
    let at, nearest = dist(p, q);
    for (const road of plan) {
      if (road === g || !hits(g.box, road.box)) continue;
      for (const r of [road.p[0], road.p.at(-1)]) {
        if (segDist2(r, p, q) > 1e-6) continue;
        const d = dist(p, r);
        if (d > 0.001 && d < nearest - 0.001) {
          at = r;
          nearest = d;
        }
      }
    }
    if (at) anchors.push({ g, p, at });
  }
  return anchors;
}

// Move the shared subdivision vertices as one transaction. If a junction
// passes a bend in the crossing road, one ring gains the bend and the
// opposite ring loses it. Each road still labels the edge after its vertex.
function riversideBlocks(blocks, replace, tip, { corner, street }, anchors) {
  const shapes = new Map();
  let gained = 0,
    lost = 0;
  for (const bl of blocks) {
    let ring = bl.ps,
      roads = bl.roads;
    // The subdivision on the opposite side need not share this turn.
    // Add the bend to both outlines before moving the common endpoint.
    for (const { g, p, at } of anchors) {
      const i = ring.indexOf(p);
      if (i < 0) continue;
      const j = roads[i] === g ? i : (i + ring.length - 1) % ring.length;
      if (roads[j] !== g) continue;
      const a = ring[j], b = ring[(j + 1) % ring.length];
      if (dist(at, a) < 0.001 || dist(at, b) < 0.001 || segDist2(at, a, b) > 1e-6) continue;
      if (ring === bl.ps) {
        ring = ring.slice();
        roads = roads.slice();
      }
      ring.splice(j + 1, 0, at);
      roads.splice(j + 1, 0, g);
    }
    const ps = ring.map(replace);
    if (corner && ring.includes(tip)) {
      const i = ring.indexOf(tip),
        n = ps.length,
        step = roads[i] === street ? 1 : -1,
        j = (i + step + n) % n;
      if (step < 0 && roads[j] !== street) return;
      roads = roads.slice();
      if (dist(ps[j], corner) < 0.001) {
        const k = (j + step + n) % n;
        // Never slide past another side street.
        if (roads[step > 0 ? j : k] !== street || segDist2(ps[i], corner, ps[k]) > 1e-6 || dist(ps[i], ps[k]) < 4)
          return;
        ps.splice(j, 1);
        roads.splice(j, 1);
        lost++;
      } else {
        const k = step > 0 ? i + 1 : i;
        ps.splice(k, 0, corner);
        roads.splice(k, 0, street);
        gained++;
      }
    }
    const A = area(ps);
    if (A < Math.max(315, bl.A * 0.28)) return;
    // Concave blocks can turn inside out even when the area is sufficient.
    if (
      ps.some((p, i) =>
        ps.some(
          (q, j) =>
            j > i + 1 &&
            (i > 0 || j < ps.length - 1) &&
            intersection(p, ps[(i + 1) % ps.length], q, ps[(j + 1) % ps.length])
        )
      )
    )
      return;
    shapes.set(bl, { ps, roads, A });
  }
  if (corner && (lost !== 1 || gained !== 1)) return;
  return shapes;
}

// A smaller channel does not get a district-scale quayside. A local cut
// can then run along the water between two otherwise valid crossings.
// Slide submerged junctions on their parent roads before creating lots.
function riversideCut(f, ends, plan, blocks, edges, members, parents) {
  const first = f.p[0],
    last = f.p.at(-1);
  const axis = unit(sub(last, first)),
    side = normal(axis);
  const near = (p, margin) =>
    edges.some(g => segDist2(p, g.a, g.b) < (Math.max(g.f.widths[g.i], g.f.widths[g.i - 1]) * 0.5 + margin) ** 2);
  const span = length(f.p);
  if (span < 38) return;
  const tip = near(first, 0) ? first : near(last, 0) ? last : null;
  const partial = tip && members.length === 1 && !near(tip === first ? last : first, 6);
  const curved = partial && f.p.length > 2;
  if (!partial) {
    const samples = Math.ceil(span / 6);
    if (span > 480 || !near(first, 15) || !near(last, 15)) return;
    let immersed = 0;
    for (let j = 0; j <= samples; j++) if (near(along(f.p, (span * j) / samples), 0)) immersed++;
    if (immersed < 0.55 * (samples + 1)) return;
  }
  const streams = [...new Set(edges.map(g => g.f))];
  const bridges = ways => (ways.length ? splitBridges(ways, streams, null, []).filter(g => g.tags.bridge) : []);
  const decks = bridges(ends.filter(Boolean));
  const onDeck = (p, spans) => spans.some(g => g.p.some((q, i) => i && segDist2(p, q, g.p[i - 1]) < 2 ** 2));
  const parentEdge = (street, p) => {
    const i = street.p.findIndex((q, k) => k && segDist2(p, q, street.p[k - 1]) < 1e-6);
    if (i > 0) return { street, i };
  };
  const a = parentEdge(ends[0], first),
    b = ends[1] && parentEdge(ends[1], last);
  if (!a || (ends[1] && !b) || (partial && !onDeck(tip, decks))) return;
  const children = [];
  for (const g of plan)
    if (!members.includes(g) && hits(g.box, f.box))
      for (const p of [g.p[0], g.p.at(-1)]) {
        for (let i = 1; i < f.p.length; i++) {
          const u = f.p[i - 1],
            v = f.p[i];
          if (segDist2(p, u, v) > 1e-6) continue;
          // Independent cuts on opposite sides of a crossing can meet at
          // the same coordinate. They may need to join opposite banks.
          if (ends.some((e, j) => e && dist(p, j ? last : first) < 0.001 && parents.get(g)?.includes(e)))
            continue;
          if (dist(p, first) < 2 || (ends[1] && dist(p, last) < 2)) return;
          children.push({ g, p, u, v, t: dist(p, u) / dist(u, v) });
          break;
        }
      }
  const anchors = sideAnchors(children, plan);
  const affected = blocks.filter(bl =>
    bl.roads.some(g => members.includes(g)) || bl.ps.some(p => children.some(c => c.p === p))
  );
  if (!affected.length || affected.some(bl => bl.kind === 'landmark')) return;
  const shifted = ({ street, i }, p, d) => {
    if (partial && p !== tip) return { at: p };
    const q = add(p, side, d);
    const project = (u, v) => intersection(u, v, add(q, axis, -65), add(q, axis, 65))?.p;
    const usable = (at, u, v) => dist(p, at) <= 65 && dist(u, at) >= 4 && dist(v, at) >= 4 && !onDeck(at, decks);
    const left = street.p[i - 1],
      right = street.p[i],
      at = project(left, right);
    if (at) return usable(at, left, right) ? { at } : null;
    if (!partial) return;
    // A bearing change at the abutment can leave too little dry road
    // to join on this segment. Try the next segment on either side.
    for (const [corner, next] of [[left, street.p[i - 2]], [right, street.p[i + 1]]]) {
      if (!next || dist(p, corner) > 65) continue;
      const at = project(corner, next);
      if (at && usable(at, corner, next)) return { at, corner, street };
    }
  };
  // Retain dry frontage beyond the first usable side-street junction.
  // Using a subdivision vertex as the bend keeps both rings incident on
  // the new alignment without inserting a spurious lot or access road.
  const offsets = new Map();
  let hinges = [span];
  if (curved) {
    // Use the existing bend vertices in order from the wet end. A short
    // taper keeps the untouched section on its original alignment.
    const path = tip === first ? f.p : f.p.slice().reverse();
    let d = 0;
    for (let i = 1; i < path.length; i++) {
      d += dist(path[i - 1], path[i]);
      offsets.set(path[i], d);
    }
    hinges = [...offsets.values()];
  } else if (partial) {
    const distances = children.map(c => dist(c.p, tip)).filter(d => d > 45);
    hinges = [...new Set([...distances, span])].sort((u, v) => u - v);
  }
  for (const reach of hinges) {
    const hinge = partial && !curved && reach < span ? lerp(tip, tip === first ? last : first, reach / span) : null;
    if (hinge && near(hinge, 6)) continue;
    for (let distance = 14; distance <= 42; distance += 2)
      for (const d of [-distance, distance]) {
        const start = shifted(a, first, d);
        const end = b ? shifted(b, last, d) : { at: add(last, side, d) };
        if (!start || !end) continue;
        const u = start.at,
          v = end.at;
        const path = f.p.map(p => {
          if (p === first) return u;
          if (p === last) return v;
          const at = offsets.get(p) || 0;
          return at >= reach ? p : add(p, side, d * Math.min(1, 2 * (1 - at / reach)));
        });
        const len = length(path);
        if (len < span * 0.6 || len > span * 1.45) continue;
        const check = hinge ? [tip === first ? u : v, hinge] : path;
        const checkLen = length(check),
          n = Math.ceil(checkLen / 4);
        let clear = true;
        for (let j = 0; j <= n; j++)
          if (near(along(check, (checkLen * j) / n), 6)) {
            clear = false;
            break;
          }
        if (!clear) continue;
        const move = new Map(f.p.map((p, i) => [p, path[i]]));
        for (const child of children) {
          if (!hinge) move.set(child.p, lerp(move.get(child.u), move.get(child.v), child.t));
          else {
            const t = dist(child.p, tip) / reach;
            move.set(child.p, t >= 1 ? child.p : lerp(move.get(tip), hinge, t));
          }
        }
        const replace = p => move.get(p) || p;
        const bends = anchors.filter(({ p }) => dist(p, replace(p)) > 0.001);
        if (bends.some(({ p, at }) => dist(at, replace(p)) < 3)) continue;
        const attached = new Map(children.map(({ g }) => [g, g.p.slice()]));
        for (const { g, p, at } of bends) {
          const points = attached.get(g);
          if (!points.some(q => dist(at, q) < 0.001)) points.splice(p === points[0] ? 1 : points.length - 1, 0, at);
        }
        const crossings = bridges(Array.from(attached, ([g, ps]) => ({ ...g, p: ps.map(replace) })));
        if (children.some(c => onDeck(move.get(c.p), crossings))) continue;
        const shapes = riversideBlocks(affected, replace, tip, start.corner ? start : end, bends);
        if (!shapes) continue;
        for (const g of [...members, ...attached.keys()]) {
          g.p = (attached.get(g) || g.p).map(replace);
          if (hinge && g === f) g.p.splice(1, 0, hinge);
          g.box = bounds(g.p);
          if (g.turningHead) g.turningHead = replace(g.turningHead);
        }
        for (const bl of affected) {
          Object.assign(bl, shapes.get(bl));
          bl.box = bounds(bl.ps);
          bl.c = centroid(bl.ps);
        }
        return;
      }
  }
}
function fitRiverStreets(plan, blocks, parents, wet, box) {
  const streams = wet
    .query(pad(box, 38))
    .filter(g => g.f.width > 3 && g.f.width <= 17 && hits(pad(g.box, 38), box));
  if (!streams.length) return;
  let verges;
  for (const f of plan) {
    const ends = parents.get(f);
    if (!ends?.[0] || f.tags.highway === 'footway') continue;
    const reach = pad(f.box, 65);
    if (!streams.some(g => hits(g.box, reach))) continue;
    const edges = streams.filter(g => hits(g.box, reach));
    if (ends[1]) riversideCut(f, ends, plan, blocks, edges, [f], parents);
    else if (f.turningHead) {
      // A short footway commonly completes a cul-de-sac. The turning
      // circle and the walk must follow the same bank as its approach.
      const walk = plan.find(g => g.tags.highway === 'footway' && g.id === f.id.slice(0, -2) + '/walk');
      if (!walk) {
        // Against a railway the head meets a reserved verge instead.
        // Translate the head with the street and leave the rail end fixed.
        verges ??= new Map(blocks.flatMap(bl => bl.roads).filter(g => g.reserved).map(g => [g.id, g]));
        const verge = verges.get(f.id.slice(0, -2) + '/verge');
        if (verge) riversideCut(f, ends, plan, blocks, edges, [f, verge], parents);
        continue;
      }
      if (walk.p.length !== 2 || !walk.p.includes(f.turningHead)) continue;
      const tip = walk.p.find(p => p !== f.turningHead);
      const parent = plan.find(
        g => g !== walk && g !== f && g.p.some((q, i) => i && segDist2(tip, q, g.p[i - 1]) < 1e-6)
      );
      if (!parent) continue;
      const p = f.p.concat([tip]);
      riversideCut({ ...f, p, box: bounds(p) }, [ends[0], parent], plan, blocks, edges, [f, walk], parents);
    }
  }
}
function crossesWideRiver(way, wet) {
  return wet.test(
    pad(way.box, 82),
    g =>
      g.f.width > 17 &&
      way.p.some(
        (p, j) =>
          segDist2(p, g.a, g.b) < (g.f.widths[g.i] * 0.5 + 2) ** 2 ||
          (j && intersection(way.p[j - 1], p, g.a, g.b))
      )
  );
}

// A cut normally stops at a large river. Where it is the sole approach
// to a side street, allow one short bridge with clear approaches. The
// topology pass will split the deck at the same distances for every crop.
function localSpan(way, streets, parents, wet) {
  if (way.tags.highway === 'footway') return false;
  const streams = new Set(wet.query(pad(way.box, 82)).map(g => g.f));
  const parts = splitBridges([way], [...streams], way.box, []);
  if (
    parts.length !== 3 ||
    !parts[1].tags.bridge ||
    length(parts[1].p) > 66 ||
    length(parts[0].p) < 30 ||
    length(parts[2].p) < 30
  )
    return false;
  const deck = parts[1],
    keepClear = pad(deck.box, 15);
  let needed = false;
  for (const street of streets) {
    if (street === way || street.tags.highway === 'footway') continue;
    if (
      hits(street.box, keepClear) &&
      [street.p[0], street.p.at(-1)].some(p => deck.p.some((q, i) => i && segDist2(p, deck.p[i - 1], q) < 15 ** 2))
    )
      return false;
    const ends = parents.get(street);
    if (ends && ends[0]?.id === way.id && !ends[1]) needed = true;
  }
  return needed;
}

// A long subdivision cut may serve dozens of dry lots before it reaches
// a channel. Retain the connected portions on either bank. No bridge or
// new junction may be invented to connect an isolated fragment.
function riversideStreets(local, parents, wet) {
  const through = [],
    trimmed = [];
  for (const f of local) {
    if (!crossesWideRiver(f, wet) || localSpan(f, local, parents, wet)) {
      through.push(f);
      continue;
    }
    const edges = wet.query(pad(f.box, 92)).filter(g => g.f.width > 17 && hits(f.box, pad(g.box, 92)));
    const near = p =>
      edges.some(g => segDist2(p, g.a, g.b) < (Math.max(g.f.widths[g.i], g.f.widths[g.i - 1]) / 2 + 5.2) ** 2);
    const tags = { ...f.tags };
    delete tags.oneway;
    if (tags.highway === 'tertiary') tags.highway = 'residential';
    for (const [i, p] of drySections(f.p, near, 5).entries()) {
      if (length(p) < 12) continue;
      const part = { ...f, id: f.id + '/bank/' + i, tags, p, box: bounds(p) };
      if (!crossesWideRiver(part, wet)) trimmed.push(part);
    }
  }
  if (!trimmed.length) return through;
  const base = new Set(through),
    localIds = new Set([...parents.keys()].map(f => f.id));
  for (const ends of parents.values())
    for (const f of ends)
      if (f?.tags.highway && !localIds.has(f.id) && !f.tags.bridge && !f.tags.tunnel) base.add(f);
  const grid = segments([...base, ...trimmed], 130).grid;
  const remaining = new Set(trimmed);
  for (const f of trimmed) {
    if (!remaining.delete(f)) continue;
    const group = [f];
    let served = false;
    for (const street of group)
      for (let i = 1; i < street.p.length; i++) {
        const a = street.p[i - 1],
          b = street.p[i],
          box = pad(bounds([a, b]), 0.05);
        for (const g of grid.query(box)) {
          if (street === g.f || !hits(g.box, box)) continue;
          if (
            !intersection(a, b, g.a, g.b) &&
            segDist2(a, g.a, g.b) > 0.01 ** 2 &&
            segDist2(b, g.a, g.b) > 0.01 ** 2 &&
            segDist2(g.a, a, b) > 0.01 ** 2 &&
            segDist2(g.b, a, b) > 0.01 ** 2
          )
            continue;
          if (base.has(g.f)) served = true;
          else if (remaining.delete(g.f)) group.push(g.f);
        }
      }
    if (served) through.push(...group);
  }
  return through;
}

function overviewCollectors(ways, parents, subdivision) {
  // Parents are emitted before their children. Reject unsupported descendants
  // first, then work back from each collector to retain just its dependencies.
  const available = new Set(),
    selected = new Set(),
    junctions = new Set();
  const connected = p => p && (!parents.has(p) || available.has(p));
  for (const f of ways) {
    const ends = parents.get(f);
    if (!ends || !(ends.every(connected) || (f.turningHead && ends.some(connected)))) continue;
    if (subdivision.basins.length && lakesideStreets([f], subdivision.basins)[0] !== f) continue;
    available.add(f);
  }
  for (let i = ways.length - 1; i >= 0; i--) {
    const f = ways[i];
    if (!available.has(f) || (f.tags.highway !== 'tertiary' && !selected.has(f))) continue;
    selected.add(f);
    for (const p of parents.get(f)) {
      if (!p) continue;
      junctions.add(p.id);
      if (available.has(p)) selected.add(p);
    }
  }
  const plan = [];
  for (const f of ways) {
    if (!selected.has(f)) continue;
    if (f.tags.highway === 'tertiary') {
      plan.push(f);
      continue;
    }
    // Match the detailed bridge spans at minor watercourses, keeping each
    // supporting street's real type and access restrictions.
    const water = new Set();
    for (const g of subdivision.wet.query(f.box))
      if (g.f.width <= 17 && f.p.some((p, j) => j && intersection(f.p[j - 1], p, g.a, g.b))) water.add(g.f);
    const links = water.size ? splitBridges([f], [...water], f.box, []) : [f];
    for (const link of links) plan.push({ ...link, overviewLink: true });
  }
  return { plan, junctions: [...junctions] };
}

function refineFringe(t, b, hub, model, subdivision) {
  const value = model.ground.score(b.c);
  if (value <= 0.473) return true;
  const access = subdivision.corridors.test(centerBox(b.c, 190), g => segDist2(b.c, g.a, g.b) < 166 ** 2);
  const station = hub && hub.level <= 2 && dist2(hub.p, b.c) < 870 ** 2;
  const [x, y] = b.c;
  const fringe = fringeValue(t.s, x, y, value, (access ? 0.123 : 0) + (station ? 0.1 : 0));
  b.fringe = fringe;
  // Correlated patches form fingers of growth and country wedges. The
  // final few houses prefer a road frontage over an isolated clearing.
  if (buildingDemand(t.s, x, y, fringe, 0.2 * (roll(b.s, 981) - 0.5)) < 0) {
    b.kind = roll(b.s, 47) < 0.092 ? 'meadow' : 'open';
    return false;
  }
  if (
    fringe > 0.47 &&
    !station &&
    ['commercial', 'retail', 'hospital'].includes(b.kind) &&
    roll(b.s, 262) < fringe
  )
    b.kind = 'residential';
  if (fringe > 0.48 && b.kind === 'industrial' && !access) b.kind = 'residential';
  return true;
}
function neighbourhoodIndustry(w, t, district, blocks, hub, model, subdivision) {
  const sites = [],
    centres = new Grid(280);
  let shores;
  for (const b of blocks) {
    const waterfront = b.kind === 'residential';
    if (b.kind === 'park' || !refineFringe(t, b, hub, model, subdivision)) continue;
    if (b.kind !== 'industrial' && !waterfront) continue;
    if (t.form === 'bay' && land(w, ...b.c) < 0.045) {
      // A detailed quay can protrude past the generalised shoreline at
      // either city zoom. Show only whole dry plots on the shared preview.
      shores ??= [...sheets(w, district.box, 11, 'sea'), ...sheets(w, district.box, 12, 'sea')];
      if (
        shores.some(
          f => hits(b.box, f.box) && overlaps(b.ps, f.p) && !f.holes?.some(h => b.ps.every(p => contains(p, h)))
        )
      )
        continue;
    }
    if (subdivision.basins.some(f => hits(f.box, b.box) && overlaps(b.ps, f.p))) continue;
    // The overview omits local junctions. As on the coast, reserve plots
    // incident on a small stream for the detailed, bank-fitted street plan.
    if (
      subdivision.wet.test(
        pad(b.box, 16),
        g =>
          g.f.width > 3 &&
          g.f.width <= 17 &&
          b.ps.some(p => segDist2(p, g.a, g.b) < (Math.max(g.f.widths[g.i], g.f.widths[g.i - 1]) / 2 + 1) ** 2)
      )
    )
      continue;
    b.kind = 'industrial';
    centres.add(centerBox(b.c, 0), b);
    sites.push(b);
  }
  // Suppress isolated workshops. The shortlist is computed for each
  // complete ward to keep land use independent of the visible crop.
  return sites.filter(b => {
    let count = 0,
      area = 0;
    for (const other of centres.query(centerBox(b.c, 280))) {
      if (dist2(b.c, other.c) > 280 ** 2) continue;
      count++;
      area += other.A;
      if (count >= 3 && area >= 60000) return true;
    }
    return false;
  });
}
function neighbourhoodParks(t, blocks, hub, model, subdivision) {
  // Give large parks priority over pocket parks when enforcing separation.
  // Only larger plots affect the shortlist, even on the full-detail map.
  const chosen = [];
  for (const b of blocks) {
    if (b.kind !== 'park' || b.A < neighbourhoodParkArea || !refineFringe(t, b, hub, model, subdivision)) continue;
    if (chosen.some(g => dist2(g.c, b.c) < 315 ** 2)) b.kind = 'residential';
    else chosen.push(b);
  }
  return chosen;
}
// Large municipal parks occupy complete street faces, independently of the
// smaller parks made during subdivision. Plan the whole face once, including
// its gates, so adjoining crops and the walking graph share every junction.
function parkClearance(w, { box }, { wet, basins, barriers }) {
  const ponds = basins.filter(f => hits(f.box, box)),
    hazards = barriers.filter(f => hits(f.box, pad(box, 16)));
  return p =>
    land(w, ...p) > 0.005 &&
    !ponds.some(f => contains(p, f.p)) &&
    !wet.test(centerBox(p, 110), g => segDist2(p, g.a, g.b) < (g.f.widths[g.i] * 0.6 + 6) ** 2) &&
    !hazards.some(f => f.p.some((q, i) => i && segDist2(p, f.p[i - 1], q) < 16 ** 2));
}
function municipalPark(w, district, subdivision, park) {
  const {
      face: { ps, roads },
      c
    } = district,
    { corridors } = subdivision;
  const edges = ps.map((a, i) => ({ a, b: ps[(i + 1) % ps.length], road: roads[i] }));
  const clear = parkClearance(w, district, subdivision);
  const paths = [];
  if (!contains(c, ps) || !clear(c)) return paths;
  const gates = edges
    .filter(
      ({ road, a, b }) =>
        road.tags.highway &&
        !road.tags.highway.startsWith('motorway') &&
        !road.tags.bridge &&
        !road.tags.tunnel &&
        road.tags.foot !== 'no' &&
        road.tags.access !== 'private' &&
        dist2(a, b) > 36 ** 2
    )
    .sort((g, h) => dist2(h.a, h.b) - dist2(g.a, g.b));
  for (const { a, b } of gates) {
    const gate = lerp(a, b, 0.5),
      direction = unit(sub(gate, c));
    if (paths.some(f => dot(direction, unit(sub(f.p[0], c))) > 0.77) || dist2(c, gate) < 40 ** 2) continue;
    const control = add(
      lerp(gate, c, 0.56),
      normal(direction),
      Math.min(31, dist(c, gate) * 0.09) * (roll(park.s, paths.length) < 0.5 ? -1 : 1)
    );
    const curve = smooth([gate, control, c], 2);
    let ok = true;
    for (let i = 1; i < curve.length && ok; i++) {
      const a = curve[i - 1],
        b = curve[i],
        n = Math.ceil(dist(a, b) / 9);
      const start = i === 1 ? lerp(a, b, 0.01) : a;
      if (
        edges.some(e => intersection(start, b, e.a, e.b)) ||
        corridors.test(bounds([a, b]), g => intersection(start, b, g.a, g.b))
      )
        ok = false;
      for (let j = 0; j <= n && ok; j++) {
        const p = lerp(a, b, j / n);
        if (((i > 1 || j > 0) && !contains(p, ps)) || !clear(p)) ok = false;
      }
    }
    if (!ok) continue;
    paths.push(
      line(park.id + '/walk/' + paths.length, curve, { highway: 'footway', surface: 'compacted', foot: 'yes' })
    );
    if (paths.length === 5) break;
  }
  return paths.length >= 2 ? paths : [];
}

function parkGroves(w, t, district, subdivision, park) {
  const {
      face: { ps },
      box
    } = district,
    { corridors } = subdivision;
  const clear = parkClearance(w, district, subdivision);
  const r = random(park.s + 515),
    trees = [],
    count = Math.min(46, Math.ceil(area(ps) / 10000));
  // Loose groves leave the middle of the lawn and the path edges open.
  for (let i = 0; i < count; i++) {
    const centre = [r(box[0], box[2]), r(box[1], box[3])];
    for (let j = 0; j < 13; j++) {
      const p = add(centre, dir(r(0, TAU)), r(3, 40));
      if (!contains(p, ps) || ps.some((a, i) => segDist2(p, a, ps[(i + 1) % ps.length]) < 14 ** 2)) continue;
      if (
        trees.some(g => dist2(p, g.p[0]) < 5 ** 2) ||
        park.paths.some(f => f.p.some((q, k) => k && segDist2(p, f.p[k - 1], q) < 4 ** 2))
      )
        continue;
      if (corridors.test(centerBox(p, 14), g => segDist2(p, g.a, g.b) < 14 ** 2) || !clear(p)) continue;
      trees.push(
        point(
          park.id + '/grove/' + i + '/' + j,
          p,
          { natural: 'tree', leaf_type: t.k === 4 ? 'needleleaved' : 'broadleaved' },
          { detail: 16 }
        )
      );
    }
  }
  return trees;
}
function ward(w, t, district, model, subdivision, overview = false, parks = true) {
  const cache = overview ? w.avenues : w.wards;
  return cache.get(parks ? district.id : district.id + '/collectors', () => {
    const { face, c, id } = district,
      bay = t.form === 'bay';
    const { zone, green, hub, relative, strength, A, n } = wardZone(t, district, model),
      { s } = zone;
    const plan = [],
      blocks = [],
      extra = [];
    if (green) {
      const garden = polygon(
        id + '/green',
        face.ps,
        n < 0.041 ? { leisure: 'park', name: facilityName(t.l, s, 'park', t.name) } : { natural: 'wood' }
      );
      garden.surface = 'districtGreen';
      extra.push(garden);
      return { plan, blocks, extra, park: !overview && garden.tags.leisure ? { id: garden.id, s } : null };
    }
    zone.streetNames = streetRegister(face.roads);
    zone.parents = new Map();
    if (overview) {
      // Stop the same sequence of subdivision cuts before minor streets.
      // This retains the real collectors, parks and commercial centres in the
      // regional drawing without allocating every individual house parcel.
      zone.minimumCutArea = parks ? neighbourhoodParkArea : collectorCutArea;
      if (parks) {
        zone.avenueCutArea = collectorCutArea;
        zone.previewIndustry = (p, size) => bay && size > 7400 && land(w, ...p) < 0.026;
      }
      if ((parks || strength < 0.973) && A >= zone.minimumCutArea)
        parcelate(zone, face, strength < 0.973 ? plan : null, blocks, id);
      for (const f of plan) {
        const mid = f.p[Math.floor(f.p.length / 2)];
        if (model.ground.score(mid) > 1 || f.tags.highway === 'service') continue;
        if (bay) {
          const pieces = dryParts(w, f.p, 0.004, 55, true);
          if (pieces.length !== 1 || pieces[0][0] !== f.p[0] || pieces[0].at(-1) !== f.p.at(-1)) continue;
        }
        if (crossesWideRiver(f, subdivision.wet)) continue;
        extra.push(f);
      }
      const collectors = overviewCollectors(extra, zone.parents, subdivision);
      if (A > 8000 && A < 440000 && strength < 0.83) {
        const near = hub && dist2(hub.p, c) < (hub.level < 2 ? 740 : 430) ** 2;
        const style =
          relative < 1340 || near
            ? 'commercial'
            : !parks && noise(s + 77, c[0] / 820, c[1] / 820) > 0.56
              ? 'industrial'
              : null;
        if (style) extra.push(polygon(id + '/district-use', face.ps, { landuse: style }, { surface: 'ward' }));
      }
      const industry = neighbourhoodIndustry(w, t, district, blocks, hub, model, subdivision);
      const overviewBlocks = neighbourhoodParks(t, blocks, hub, model, subdivision);
      overviewBlocks.push(...industry);
      return { ...collectors, blocks: overviewBlocks, extra };
    }
    parcelate(zone, face, plan, blocks, id);
    fitRiverStreets(plan, blocks, zone.parents, subdivision.wet, district.box);
    const sites = { park: neighbourhoodParks(t, blocks, hub, model, subdivision).map(b => b.c) };
    for (const b of blocks) {
      if (b.kind === 'landmark' || (b.kind === 'park' && b.A >= neighbourhoodParkArea)) continue;
      if (!refineFringe(t, b, hub, model, subdivision)) continue;
      const min = { church: 840, hospital: 1720, park: 315, pitch: 520, school: 597 }[b.kind];
      if (min) {
        const ps = (sites[b.kind] ??= []);
        if (ps.some(p => dist2(p, b.c) < min * min)) b.kind = 'residential';
        else ps.push(b.c);
      }
      if (bay && land(w, ...b.c) < 0.026 && b.A > 7400 && b.kind === 'residential') b.kind = 'industrial';
      if (hub && dist2(hub.p, b.c) < 232 ** 2 && b.kind === 'residential')
        b.kind = roll(b.s, 19) < 0.49 ? 'commercial' : 'retail';
    }
    const shore = bay && land(w, ...c) < 0.19;
    const usable = (f, p) => {
      const section = { ...f, p, box: bounds(p) };
      if (crossesWideRiver(section, subdivision.wet)) return false;
      if (subdivision.basins.length && lakesideStreets([section], subdivision.basins)[0] !== section) return false;
      if (!shore) return true;
      const parts = dryParts(w, p, 0.00065, 18, true);
      return parts.length === 1 && parts[0][0] === p[0] && parts[0].at(-1) === p.at(-1);
    };
    const local = trimLocalStreets(plan, blocks, extra, zone.parents, usable);
    let streets = riversideStreets(local, zone.parents, subdivision.wet);
    if (shore) streets = dryCorridors(w, streets, 55, true, 0.00065, true);
    balanceStreetEnds(streets, face.roads);
    nameWorshipSites(t, blocks);
    return { plan: streets, blocks, extra };
  });
}
export function populateMetro(
  w,
  t,
  b,
  z,
  streets,
  plans,
  append,
  { junctionRoads, walkAccess, roadsOnly, poisOnly } = {}
) {
  if (z < 8) {
    if (hits(centerBox(t.p, 36000), b))
      for (const f of settlementCover(w, t, metroGround(w, t), null, z)) append(f);
    return;
  }
  const m = metroLayout(w, t);
  if (z <= 12 && hits(centerBox(t.p, 36000), b)) for (const f of settlementCover(w, t, m.ground, m, z)) append(f);
  const around = pad(b, 2100);
  const port = z >= 11 && t.coast && t.port && hits(centerBox(t.p, 17000), b) ? workingPort(w, t, m) : null;
  if (port) {
    for (const f of port.features) {
      if (f.tags.highway) {
        if (z >= f.detail && hits(f.box, around)) streets.push(f);
      } else append(f);
    }
  }
  if (z >= 11) {
    m.ribbon ??= roadSettlements(w, t, m.network, m.nearby);
    for (const f of m.ribbon.streets) if (hits(around, f.box)) streets.push(f);
    plans.push([t, m.ribbon]);
  }
  if (!hits(pad(b, 2400), bounds(m.ground.planning))) return;
  if (z >= 9) for (const f of m.districts) append(f);
  if (z >= 12) {
    for (const f of m.stops) append(f);
    if (z >= 15) for (const f of m.buffers) append(f);
    for (const f of port?.water || m.water) {
      if (f.tags.natural === 'beach') continue;
      if (!f.tags.highway) append(f);
      else if ((f.tags.highway === 'footway' || f.quay) && hits(f.box, around)) streets.push(f);
    }
  }
  if (z < 10) return;
  const subdivision = metroSubdivision(w, t, m),
    near = z >= 14 || walkAccess ? bankStreetExtent(subdivision.banks, b) : pad(b, 210);
  const campus = subdivision.university;
  if (campus && z >= 11 && hits(around, campus.box)) {
    for (const f of campus.parts) {
      if (f.tags.highway && f.kind === 'line') {
        if ((z >= f.detail || walkAccess) && hits(f.box, around)) streets.push(f);
      } else append(f);
    }
  }
  if (z >= 12 && !roadsOnly && !poisOnly)
    for (const f of m.water) {
      if (f.tags.natural !== 'beach' || !hits(f.box, b)) continue;
      const beaches = (m.beaches ??= new Map());
      if (!beaches.has(f.id)) {
        const ways = [...m.network, ...m.water, ...subdivision.banks],
          blocks = [];
        const strip = pad(f.box, 40);
        for (const district of subdivision.parcels)
          if (hits(strip, district.box)) {
            const part = ward(w, t, district, m, subdivision);
            ways.push(...part.plan);
            blocks.push(...part.blocks);
          }
        beaches.set(f.id, dryBeaches(w, [f], ways, blocks, t));
      }
      for (const piece of beaches.get(f.id)) append(piece);
    }
  if (z >= 11)
    for (const site of subdivision.landmarks)
      if (hits(around, site.box))
        for (const f of site.parts) {
          if (f.kind === 'line' && f.tags.highway) {
            if ((z >= f.detail || walkAccess) && hits(around, f.box)) streets.push(f);
          } else append(f);
        }
  for (const f of subdivision.banks) if (hits(f.box, around)) streets.push(f);
  if (z < 13) {
    for (const district of subdivision.parcels)
      if (hits(district.box, near)) {
        const summary = ward(w, t, district, m, subdivision, true, z >= 11);
        if (z >= 11 && summary.blocks.length) plans.push([t, summary]);
        if (junctionRoads && summary.junctions) for (const id of summary.junctions) junctionRoads.add(id);
        for (const f of summary.extra) {
          if (f.kind === 'area') append(f);
          else if (z >= 12 && hits(f.box, near)) streets.push(f);
        }
        if (z < 12) for (const f of summary.plan) if (hits(f.box, near)) streets.push(f);
      }
    return;
  }
  for (const district of subdivision.parcels)
    if (hits(district.box, near)) {
      const u = ward(w, t, district, m, subdivision);
      if (u.park && (z >= 14 || walkAccess) && !poisOnly) {
        const park = u.park;
        park.paths ??= municipalPark(w, district, subdivision, park);
        for (const path of park.paths) if (hits(near, path.box)) streets.push(path);
        if (z >= 16 && !roadsOnly && park.paths.length) {
          park.trees ??= parkGroves(w, t, district, subdivision, park);
          for (const tree of park.trees) append(tree);
        }
      }
      for (const f of u.plan) if (hits(near, f.box)) streets.push(f);
      for (const f of u.extra) append(f);
      plans.push([t, u]);
    }
}

// An agricultural parcel can run beyond the near wards loaded for streets.
// Resolve each full field against all of its neighbours without extending
// the street graph or changing where a visible frontage connects.
export function metroFieldPlans(w, t, near, visit, overview) {
  const m = metroLayout(w, t);
  if (m.ribbon) visit(m.ribbon);
  if (!near(bounds(m.ground.planning))) return;
  const subdivision = metroSubdivision(w, t, m);
  for (const district of subdivision.parcels)
    if (near(district.box)) visit(ward(w, t, district, m, subdivision, overview));
}

export function metroLandmarks(w, t) {
  return metroSubdivision(w, t, metroLayout(w, t)).landmarks;
}

export function metroUniversity(w, t) {
  return t?.metro ? metroSubdivision(w, t, metroLayout(w, t)).university : null;
}

// Choose actual street locations in this city, so a tour stays meaningful
// after changing seed. Sampling is deterministic and does not inspect cache
// order or depend on which districts the player has previously visited.
export function cityExamples(w, t) {
  const m = metroLayout(w, t),
    subdivision = metroSubdivision(w, t, m);
  if (m.examples) return m.examples;
  const styles = [
    ['historic', 'Old quarter', 'Short lanes and small blocks'],
    ['grid', 'Planned avenues', 'Straight streets and long sightlines'],
    ['terraces', 'Terraced streets', 'Narrow plots and rows of houses'],
    ['lanes', 'Mixed neighbourhood', 'Older streets and newer infill'],
    ['garden', 'Garden suburb', 'Curved streets and footpaths']
  ];
  const entries = new Map();
  const candidates = subdivision.parcels
    .map(d => ({ d, a: area(d.face.ps), score: m.ground.score(d.c) }))
    .filter(e => e.a > 195000 && e.score < 0.86)
    .sort(
      (a, b) => Math.abs(a.a - 1150000) - Math.abs(b.a - 1150000) + 0.05 * (dist2(a.d.c, t.p) - dist2(b.d.c, t.p))
    );
  for (const { d } of candidates.slice(0, 96)) {
    const near = m.hubIndex
      .query(pad(d.box, 4800))
      .reduce((best, h) => (!best || dist2(h.p, d.c) < dist2(best.p, d.c) ? h : best), null);
    const dominant = districtPlan(
      t,
      d.c,
      near,
      m.ground.score(d.c),
      t.form === 'bay' ? m.ground.a : t.rotation
    ).layout;
    if (entries.has(dominant) && area(d.face.ps) < 1830000) continue;
    const district = ward(w, t, d, m, subdivision);
    for (const [layout, name, description] of styles) {
      if (entries.has(layout)) continue;
      const roads = district.plan.filter(
        f => f.layout === layout && f.tags.highway === 'residential' && !f.tags.bridge
      );
      if (roads.length < (layout === 'garden' ? 14 : 22)) continue;
      const pts = roads.map(f => f.turningHead || along(f.p, length(f.p) * 0.5));
      const focus = pts.reduce((a, p) => [a[0] + p[0] / pts.length, a[1] + p[1] / pts.length], [0, 0]);
      const p = pts.reduce((best, q) => (dist2(q, focus) < dist2(best, focus) ? q : best));
      if (land(w, ...p) < 0.004) continue;
      entries.set(layout, {
        layout,
        name,
        description,
        p,
        city: t.name,
        z: layout === 'terraces' ? 16.44 : 15.96
      });
    }
    if (entries.size === styles.length) break;
  }
  return (m.examples = styles.map(([id]) => entries.get(id)).filter(Boolean));
}
