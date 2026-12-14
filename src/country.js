import { metroOverlap } from './growth.js';
import { namingStyle } from './languages.js';
import {
  lerp,
  add,
  sub,
  dir,
  normal,
  unit,
  dot,
  dist,
  dist2,
  segDist2,
  clamp,
  noise,
  random,
  roll,
  hash,
  gridHash,
  TAU,
  area,
  centroid,
  bounds,
  pad,
  hits,
  Grid,
  intersection,
  ringsIntersect,
  rectangle,
  eachCell,
  smooth,
  polygon,
  point,
  line
} from './math.js';
import { habitatAt } from './habitat.js';
import { regionAt, land } from './terrain.js';
import { profiles, placeName } from './names.js';
import { clearOfCorridors } from './blocks.js';

function fields(w, i, j) {
  const unitSize = 899;
  const vertex = (x, y) => {
    const dx = noise(w.s + 870, x * 0.37, y * 0.37) * 0.8 + 0.22 * noise(w.s + 871, x, y);
    const dy = noise(w.s + 885, x * 0.37, y * 0.37) * 0.8 + 0.22 * noise(w.s + 887, x, y);
    return [(x + dx) * unitSize, (y + dy) * unitSize];
  };
  const ps = [vertex(i, j), vertex(i + 1, j), vertex(i + 1, j + 1), vertex(i, j + 1)];
  const c = centroid(ps),
    k = regionAt(w, c).k,
    s = gridHash(w.s + 1013, i, j),
    r = random(s),
    id = 'field/' + i + '/' + j;
  if (land(w, ...c) < -0.087 || area(ps) < 110000) return [];
  const out = [],
    green = noise(w.s + 380, c[0] / 4100, c[1] / 4100) > 0.25;
  function split(p, depth, token) {
    const a = area(p);
    if (a < 0) return;
    if (a < r(31000, 112000) || depth > 5) {
      const m = centroid(p);
      const env = habitatAt(w, ...m);
      if (land(w, ...m) < 0.001 || env.fertile <= 0.012) return;
      // Cultivation forms contiguous patches in lowland, warmer terrain.
      const threshold =
        0.44 + 0.3 * noise(w.s + 907, m[0] / 1860, m[1] / 1860) + 0.22 * noise(w.s + 908, m[0] / 547, m[1] / 547);
      if (env.fertile < threshold) return;
      const f = r(),
        profile = profiles[k];
      let use =
        f < profile.orchard
          ? k === 3 && r() < 0.58
            ? 'vineyard'
            : 'orchard'
          : f < (green ? 0.52 : 0.21) + profile.orchard
            ? 'meadow'
            : 'farmland';
      if (env.fertile < 0.57 || env.height > 1340) use = 'meadow';
      else if (k === 4 && f < 0.17 && env.wet > 0.56) use = 'forest';
      const ratio = 1 - Math.min(0.1, r(1.8, 7) / Math.sqrt(a));
      const ring = p.map(q => lerp(m, q, ratio));
      out.push(polygon(id + token, ring, { landuse: use }, { surface: 'field' }));
      if (f > 0.938 && a > 15000)
        out.push(line(id + token + '/hedge', ring.slice(0, 2), { barrier: 'hedge' }, { detail: 15 }));
      return;
    }
    if (dist(p[0], p[1]) + dist(p[2], p[3]) < dist(p[1], p[2]) + dist(p[3], p[0])) p = [p[1], p[2], p[3], p[0]];
    const t = r(0.31, 0.69),
      a1 = lerp(p[0], p[1], t),
      b1 = lerp(p[3], p[2], clamp(t + r(-0.19, 0.19), 0.26, 0.74));
    split([p[0], a1, b1, p[3]], depth + 1, token + 'a');
    split([a1, p[1], p[2], b1], depth + 1, token + 'b');
  }
  split(ps, 0, '');
  return out;
}

// Limit a whole approach, including its original yard, to the context
// loaded around every query. Neighbouring farms can obstruct the last turn.
const fieldReach = 1650;
const extendedHolding = s => roll(s, 617) <= 0.32;

// On large contiguous holdings, continue a track along adjoining field
// edges. The rings are inset a few metres, so the next boundary need not
// start at precisely the same vertex as the previous plot.
function extendFieldTrack(w, farm, ps) {
  // Only a subset of yards serve the larger holding. Adjacent driveways
  // on a busy stretch must not each continue for another kilometre.
  const origin = ps.at(-1),
    axis = unit(sub(farm.c, farm.p));
  const target = add(origin, axis, 870),
    region = pad(bounds([target]), 675);
  const cultivated = [],
    hedges = [];
  const site = pad(bounds([origin, add(origin, axis, fieldReach)]), 970);
  eachCell(pad(site, 920), 899, (i, j) => {
    const items = w.fields.get(i + '/' + j, () => fields(w, i, j));
    for (const f of items) {
      if (!hits(site, f.box)) continue;
      if (f.tags.barrier) {
        hedges.push(f);
        continue;
      }
      if (f.surface !== 'field' || f.tags.landuse === 'forest') continue;
      cultivated.push(f);
    }
  });
  const count = cultivated.filter(f => hits(f.box, region)).length;
  if (count < 13) return;
  const edges = new Grid(210);
  for (const f of cultivated)
    for (let k = 0; k < f.p.length; k++) {
      const a = f.p[k],
        b = f.p[(k + 1) % f.p.length];
      edges.add(bounds([a, b]), { a, b });
    }
  function follow(path, heading, limit) {
    let prev = path.length > 1 ? unit(sub(path.at(-1), path.at(-2))) : heading,
      remaining = limit;
    for (let turn = 0; turn < 14; turn++) {
      const p = path.at(-1);
      const candidates = [];
      for (const edge of edges.query(pad(bounds([p]), 10))) {
        if (segDist2(p, edge.a, edge.b) > 100) continue;
        for (const q of [edge.a, edge.b]) {
          const span = dist(p, q);
          if (span < 48 || span > remaining || dist(q, farm.c) > fieldReach) continue;
          const d = unit(sub(q, p)),
            forward = dot(d, heading);
          if (forward < 0.32 || dot(prev, d) < -0.32) continue;
          if (
            path !== ps &&
            ps.some(
              (a, i) => i > 0 && (segDist2(q, ps[i - 1], a) < 70 ** 2 || intersection(p, q, ps[i - 1], a, -1e-6))
            )
          )
            continue;
          const score = forward * 2 + dot(prev, d) * 0.48 + span / 1320;
          candidates.push({ q, score, d, span });
        }
      }
      const next = candidates
        .sort((a, b) => b.score - a.score)
        .find(({ q }) => !hedges.some(f => intersection(p, q, f.p[0], f.p[1])));
      if (!next) break;
      path.push(next.q);
      remaining -= next.span;
      prev = next.d;
    }
  }
  follow(ps, axis, fieldReach);
  if (count < 26 || ps.length < 8) return;
  // A sizeable field system may also have one short transverse spur on
  // the side that most reduces field access distances, starting at a
  // real bend on this track.
  const start = ps[3 + Math.floor((ps.length - 3) / 2)],
    side = normal(axis);
  const proximity = (p, path) => {
    let d = 1000 ** 2;
    for (let i = 1; i < path.length; i++) d = Math.min(d, segDist2(p, path[i - 1], path[i]));
    return Math.sqrt(d);
  };
  const plots = cultivated.map(f => centroid(f.p)).filter(q => dist2(q, start) < 1200 ** 2);
  let best,
    score = 1400;
  for (const heading of [side, [-side[0], -side[1]]]) {
    const branch = [start];
    follow(branch, heading, 760);
    if (branch.length < 3) continue;
    const gain = plots.reduce((sum, q) => sum + Math.max(0, proximity(q, ps) - proximity(q, branch)), 0);
    if (gain > score) {
      best = branch;
      score = gain;
    }
  }
  return best;
}
// Carry a farm entrance through the yard, then turn along an actual cultivated
// edge. The ray and the field search depend only on this farm's position.
function fieldTrack(w, farm, obstacles, corridors, reserved, inTown) {
  const { p, c, rd, n, sign, id, yard, s } = farm;
  if (roll(s, 617) > 0.63 || rd.tags.bridge || rd.tags.tunnel) return;
  const start = add(c, n, sign * 48),
    end = add(c, n, sign * 325),
    box = bounds([start, end]);
  let best,
    score = Infinity;
  // Field vertices can be displaced by at most 1.02 times the 899 m pitch.
  eachCell(pad(box, 920), 899, (i, j) => {
    const items = w.fields.get(i + '/' + j, () => fields(w, i, j));
    for (const field of items) {
      if (field.surface !== 'field' || field.tags.landuse === 'forest' || !hits(box, field.box)) continue;
      for (let k = 0; k < field.p.length; k++) {
        const a = field.p[k],
          b = field.p[(k + 1) % field.p.length];
        const hit = intersection(start, end, a, b);
        if (!hit) continue;
        for (const corner of [a, b]) {
          const turn = dist(hit.p, corner),
            extent = dist(c, corner);
          if (turn < 26 || turn > 190 || extent > 335 || dot(sub(corner, c), n) * sign < 40) continue;
          if (dot(sub(corner, hit.p), n) * sign < -0.25 * turn) continue;
          const cost = dist(c, hit.p) + turn * 0.32;
          if (cost < score) {
            score = cost;
            best = [p, c, hit.p, corner];
          }
        }
      }
    }
  });
  if (!best) return;
  function clear(a, b, entry) {
    const span = dist(a, b),
      lane = rectangle(lerp(a, b, 0.5), unit(sub(b, a)), span, 3.5);
    const box = bounds(lane);
    if (reserved?.(lane, box) || !clearOfCorridors(lane, box, corridors, entry)) return false;
    if (obstacles.test(box, f => f.p !== yard && hits(f.box, box) && ringsIntersect(lane, f.p))) return false;
    if (inTown(b) || inTown(lerp(a, b, 0.5))) return false;
    const steps = Math.ceil(span / 15);
    for (let j = 0; j <= steps; j++) if (land(w, ...lerp(a, b, j / steps)) < 0.009) return false;
    return true;
  }
  for (let i = 1; i < best.length; i++)
    if (!clear(best[i - 1], best[i], i === 1 ? { street: rd, p } : undefined)) return;
  let branch;
  if (extendedHolding(s)) {
    // Cache only the survey of nearby plots. Land, water, town, building
    // and road exclusions are checked again in each query's context.
    const layout = w.fields.get(id + '/layout', () => {
      const path = best.slice();
      return { path, spur: extendFieldTrack(w, farm, path) };
    });
    function unobstructed(path, from) {
      for (let i = from; i < path.length; i++) if (!clear(path[i - 1], path[i])) return path.slice(0, i);
      return path;
    }
    best = unobstructed(layout.path, 4);
    if (layout.spur && best.includes(layout.spur[0])) branch = unobstructed(layout.spur, 1);
  }
  const track = line(
    id + '/track',
    best,
    { highway: 'track', tracktype: 'grade3', surface: 'ground', access: 'agricultural' },
    { detail: 13 }
  );
  return branch?.length >= 3
    ? [track, line(track.id + '/spur', branch, { ...track.tags, tracktype: 'grade4' }, { detail: 13 })]
    : [track];
}

// Endpoints well inside a settlement cannot be served by a field track.
export function mayReachFarm(towns, p) {
  return !towns.some(t => dist2(p, t.p) < (t.metro ? 8600 : Math.max(0, t.r * 1.47 - 230)) ** 2);
}

export function countryside(w, b, z, towns, roads, corridors, reserved, tracksOnly = false) {
  const out = [];
  const reach = z >= 13 ? pad(b, fieldReach + 240) : b,
    obstacles = new Grid(170);
  const inTown = (p, margin = 170) =>
    towns.some(t => (t.metro ? metroOverlap(w, t, p, margin) : dist2(p, t.p) < (t.r * 1.47 + 90) ** 2));
  if (!tracksOnly && z >= 12)
    eachCell(pad(b, 1040), 899, (i, j) => {
      const items = w.fields.get(i + '/' + j, () => fields(w, i, j));
      for (const f of items)
        if ((!f.detail || f.detail <= z) && hits(f.box, b)) {
          const c = centroid(f.p);
          if (towns.some(t => t.t < 2 && dist2(c, t.p) < (t.metro ? 9580 : t.r * 0.47) ** 2)) continue;
          if (
            f.kind === 'line' &&
            (reserved?.(f.p, f.box) || inTown(c) || !clearOfCorridors(f.p, f.box, corridors))
          )
            continue;
          out.push(f);
        }
    });
  // Isolated water bodies have their own island rings. Larger, more frequent
  // lakes are characteristic of the northern region.
  if (z >= 10)
    eachCell(pad(reach, z >= 13 ? 1180 : 1700), 3320, (i, j) => {
      const s = gridHash(w.s + 889, i, j),
        r = random(s);
      const c = [(i + r(0.1, 0.9)) * 3320, (j + r(0.1, 0.9)) * 3320],
        k = regionAt(w, c).k;
      const env = habitatAt(w, ...c);
      const water = clamp((env.wet - 0.155) * 2.48) * clamp((env.heat - 0.041) * 12);
      if (r() > (k === 4 ? 0.76 : 0.25) * water || land(w, ...c) < 0.062 || inTown(c)) return;
      const size = (k === 4 ? 690 : 389) * r(0.21, 1),
        aspect = r(0.19, 0.8),
        rot = r(0, TAU);
      const u = dir(rot),
        v = normal(u);
      const ps = smooth(
        Array.from({ length: 29 }, (_, j) => {
          const a = (j * TAU) / 29,
            t = r(0.62, 1.18);
          return add(add(c, u, Math.cos(a) * size * t), v, size * aspect * t * Math.sin(a));
        }),
        1,
        true
      );
      const box = bounds(ps);
      if (!hits(box, reach) || reserved?.(ps, box) || !clearOfCorridors(ps, box, corridors)) return;
      if (z >= 13) obstacles.add(box, { p: ps, box });
      if (tracksOnly || !hits(box, b)) return;
      const tags = { natural: 'water', water: size < 145 ? 'pond' : 'lake' };
      if (size > 235) tags.name = placeName(namingStyle(w, c, k), s);
      const extra =
        size > 320 && r() < 0.42
          ? { holes: [smooth(rectangle(add(c, u, size * 0.34), u, size * 0.23, size * aspect * 0.29), 2, true)] }
          : null;
      out.push(polygon('pond/' + i + '/' + j, ps, tags, extra));
    });
  if (z < 13) return out;
  // Collect neighbouring yards before testing tracks. A farm beyond the
  // viewport is still an obstacle when only the end of a lane is visible.
  const farms = [];
  for (const rd of roads) {
    if (rd.approach || rd.id.includes('/artery')) continue;
    if (!['unclassified', 'tertiary', 'secondary', 'primary'].includes(rd.tags.highway)) continue;
    let d = 0;
    for (let i = 1; i < rd.p.length; i++) {
      const a = rd.p[i - 1],
        q = rd.p[i],
        l = dist(a, q),
        s = hash(rd.id + '/' + i, w.s),
        r = random(s);
      d += l;
      if (r() > l / 522 || !hits(pad(bounds([a, q]), 146), reach)) continue;
      const p = lerp(a, q, r(0.17, 0.83)),
        u = unit(sub(q, a)),
        n = normal(u),
        sign = r() < 0.5 ? 1 : -1,
        c = add(p, n, r(39, 70) * sign);
      if (inTown(c) || land(w, ...c) < 0.011 || inTown(p, 100) || habitatAt(w, ...c).fertile < 0.28) continue;
      const id = rd.id + '/farm' + i,
        yard = rectangle(c, u, 67, 48),
        box = bounds(yard);
      if (reserved?.(yard, box) || reserved?.([p, c], bounds([p, c])) || !clearOfCorridors(yard, box, corridors))
        continue;
      obstacles.add(box, { p: yard, box });
      if (hits(pad(box, extendedHolding(s) ? fieldReach : 410), b))
        farms.push({ id, p, c, u, n, sign, rd, d, r, s, yard, box });
    }
  }
  for (const farm of farms) {
    const { id, p, c, u, n, sign, rd, d, r, yard, box } = farm;
    const tracks = fieldTrack(w, farm, obstacles, corridors, reserved, inTown);
    // A short spur can reach the trip endpoint while its parent track
    // lies outside the endpoint box. Keep the entire connection in that case.
    if (tracksOnly) {
      if (tracks?.some(f => hits(f.box, b))) out.push(...tracks);
      continue;
    }
    if (tracks) for (const f of tracks) if (hits(f.box, b)) out.push(f);
    if (z < 14 || !hits(pad(box, 70), b)) continue;
    out.push(polygon(id, yard, { landuse: 'farmyard' }));
    out.push(
      polygon(id + '/house', rectangle(add(c, u, -17), u, 17, 12), {
        building: 'farm',
        'building:levels': '2',
        'addr:street': rd.tags.name,
        'addr:housenumber': String(Math.round(d / 16) + 1)
      })
    );
    out.push(polygon(id + '/barn', rectangle(add(c, u, 16), u, 21, 33), { building: 'barn' }));
    if (!tracks)
      out.push(
        line(id + '/drive', [p, c], {
          highway: 'service',
          service: 'driveway',
          access: 'private',
          surface: 'gravel'
        })
      );
    if (z >= 16)
      for (let o = 0; o < 8; o++) {
        const offset = r(-32, 32);
        if (!tracks || Math.abs(offset) > 3)
          out.push(point(id + '/t' + o, add(add(c, u, offset), n, 20 * sign), { natural: 'tree' }));
      }
  }
  return out;
}
