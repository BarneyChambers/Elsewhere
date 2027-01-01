import { isShire } from './shires.js';
import { shireField, shireFolds, shireHedges } from './shire-gardens.js';
import { karstIn } from './karst.js';
import { waterscapesIn } from './waterscapes.js';
import { canyonIn } from './canyons.js';
import { sedimentCoast } from './sediment.js';
import { metroOverlap } from './growth.js';
import { cutCover, subtractLand } from './geometry.js';
import { metroFieldPlans } from './metro.js';
import { footprint } from './network.js';
import { townMargin } from './fringe.js';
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
import { habitatAt, regionAt } from './habitat.js';
import { land } from './terrain.js';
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
      if (land(w, ...m) < 0.001) return;
      // Cultivation forms contiguous patches in lowland, warmer terrain.
      const threshold =
        0.44 + 0.3 * noise(w.s + 907, m[0] / 1860, m[1] / 1860) + 0.22 * noise(w.s + 908, m[0] / 547, m[1] / 547);
      if (env.cultivation <= 0.012 || env.cultivation < threshold) {
        // Grazing can occupy old grass clearings too poor for arable
        // crops. Keep these candidates out of the farm/track survey and
        // consume none of its shared random stream. Leave woods intact.
        if (k < 5 && env.biome === 'grass' && env.strength < 0.057 && env.height < 870 &&
            env.heat >= 0.33 && env.heat < 0.69 && env.wet > 0.37 && namingStyle(w, m, k) === 2) {
          const inward = 1 - Math.min(0.079, 2.53 / Math.sqrt(a));
          out.push(polygon(id + token + '/lea', p.map(q => lerp(m, q, inward)), { landuse: 'meadow' },
            { surface: 'common' }));
        }
        return;
      }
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
    woodland = [],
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
      if (farm.gate && f.tags.landuse === 'forest') woodland.push(f);
      if (f.surface !== 'field' || f.tags.landuse === 'forest') continue;
      cultivated.push(f);
    }
  });
  const holdings = cultivated.filter(f => hits(f.box, region));
  const count = holdings.length;
  if (count < 13) return;
  // A new roadside entrance must serve a concentration of crops. Meadows
  // can also carry the approach, but cannot justify it by themselves.
  if (farm.gate && holdings.filter(f => f.tags.landuse === 'farmland').length < 13) return;
  const crossed = (a, b) =>
    hedges.some(f => intersection(a, b, f.p[0], f.p[1])) ||
    woodland.some(f => hits(bounds([a, b]), f.box) && ringsIntersect([a, b], f.p));
  if (farm.gate && ps.some((p, i) => i && crossed(ps[i - 1], p))) return;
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
      const next = candidates.sort((a, b) => b.score - a.score).find(({ q }) => !crossed(p, q));
      if (!next) break;
      path.push(next.q);
      remaining -= next.span;
      prev = next.d;
    }
  }
  follow(ps, axis, fieldReach);
  if (farm.gate || count < 26 || ps.length < 8) return;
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
  const { p, c, rd, n, sign, id, s } = farm;
  if ((!farm.gate && roll(s, 617) > 0.63) || rd.tags.bridge || rd.tags.tunnel) return;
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
    if (obstacles.test(box, f => f.id !== id && hits(f.box, box) && ringsIntersect(lane, f.p))) return false;
    if (inTown(b) || inTown(lerp(a, b, 0.5))) return false;
    if (farm.gate) {
      const samples = Math.ceil(span / 65);
      for (let i = 0; i < samples; i++) {
        const cover = habitatAt(w, ...lerp(a, b, (i + 0.5) / samples));
        if (cover.natural === 'wood' && cover.strength > 0.12) return false;
      }
    }
    const steps = Math.ceil(span / 15);
    for (let j = 0; j <= steps; j++) if (land(w, ...lerp(a, b, j / steps)) < 0.009) return false;
    return true;
  }
  for (let i = 1; i < best.length; i++)
    if (!clear(best[i - 1], best[i], i === 1 ? { street: rd, p } : undefined)) return;
  let branch;
  if (farm.gate || extendedHolding(s)) {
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
  if (farm.gate && dist(c, best.at(-1)) < 740) return;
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

// Keep the road entrance and the axis into the fields fixed. On fertile
// lowlands a holding can use a deeper machinery court. Marginal sites
// favour a smaller yard and a single barn.
function farmPlot(c, p, roadAxis, sign, s, env, compact = false) {
  const r = random(hash('farm plot', s)),
    size = clamp(0.82 * r() + 0.42 * (env.fertile - 0.4) - 0.22 * clamp((env.height - 650) / 950)),
    scale = compact ? size * 0.23 : size,
    w = compact ? r(23, 24.5) : r(27, 31) + 13 * scale,
    h = compact ? r(19, 20) : r(20, 24) + 8 * scale,
    u = sign > 0 ? roadAxis : [-roadAxis[0], -roadAxis[1]],
    v = normal(u),
    at = (x, y) => add(add(c, u, x), v, y);
  const back = [];
  for (const side of [1, -1]) {
    const x = side * w;
    if (r() < 0.46) back.push(at(x, h));
    else {
      const trim = r(3, 8);
      const corner = [at(x, h - trim), at(x - side * trim, h)];
      back.push(...(side > 0 ? corner : corner.reverse()));
    }
  }
  const yard = [at(-w, -h), at(w, -h), ...back],
    apron = [at(-4, -h), add(p, u, -4), add(p, u, 4), at(4, -h)];
  const reserve = [yard[0], ...apron, ...yard.slice(1)];
  return { w, h, scale, u, at, yard, apron, reserve, box: bounds(reserve), wet: env.wet };
}

function farmBuildings(farm, tracks, z, out) {
  const { id, p, c, s, rd, d, plot } = farm;
  const { w, h, scale, u, at, yard, wet } = plot,
    r = random(hash('farm buildings', s));
  out.push(polygon(id, yard, { landuse: 'farmyard' }));
  // Two rows around the original drive. Leave four metres either side
  // of it, four at the front and room for a windbreak behind the sheds.
  const houseSide = r() < 0.5 ? -1 : 1;
  function building(suffix, side, width, depth, front, tags) {
    const offset = r(4 + width / 2, w - 4 - width / 2);
    const shape = rectangle(at(side * offset, front + depth / 2), u, width, depth);
    out.push(polygon(id + suffix, shape, tags));
    return front + depth;
  }
  const house = building('/house', houseSide, r(13, Math.min(22, w - 8)), r(9, 14), -h + r(4, 6), {
    building: 'farm',
    'building:levels': r() < 0.42 ? '1' : '2',
    'addr:street': rd.tags.name || rd.tags.ref,
    'addr:housenumber': String(Math.round(d / 16) + 1)
  });
  const transverse = r() < 0.4;
  const barnWidth = transverse ? w - r(8, 10) : r(14, Math.min(24, w - 8));
  const barnDepth = transverse ? r(12, 16) : r(20, Math.min(40, 2 * h - 13));
  const barn = building('/barn', -houseSide, barnWidth, barnDepth, -h + r(4, 6), { building: 'barn' });
  function shed(side, behind, suffix) {
    const space = h - 7 - behind - 4;
    if (space >= 6)
      building(suffix, side, r(9, Math.min(21, w - 8)), r(6, Math.min(14, space)), behind + 4, {
        building: 'shed'
      });
  }
  if (scale > 0.42) shed(houseSide, house, '/shed');
  if (scale > 0.68 && transverse) shed(-houseSide, barn, '/store');
  if (!tracks) {
    const path = [p];
    if (r() < 0.55) path.push(add(lerp(p, c, 0.56), u, r(-2, 2)));
    path.push(c);
    out.push(
      line(id + '/drive', path, {
        highway: 'service',
        service: 'driveway',
        access: 'private',
        surface: wet < 0.37 ? 'compacted' : scale > 0.8 ? 'asphalt' : 'gravel'
      })
    );
  }
  if (z < 16) return;
  const step = r(5.4, 8.3),
    start = r(4, 6),
    plant = clamp(0.31 + wet * 0.9);
  let i = 0;
  for (const side of [1, -1]) {
    for (let x = start; x < w - 7; x += step) {
      const tree = id + '/t' + i++;
      if (r() < plant) out.push(point(tree, at(side * x, h - r(1.8, 2.9)), { natural: 'tree' }));
    }
  }
}

// Endpoints well inside a settlement cannot be served by a field track.
export function mayReachFarm(towns, p) {
  return !towns.some(t => dist2(p, t.p) < (t.metro ? 8600 : Math.max(0, t.r * 1.47 - 230)) ** 2);
}

// Resolve a whole canopy once. Using only the fields inside a viewport
// would give a different outer ring or set of holes with every pan.
// Overview fields have different development masks from local fields.
const woodEdges = [new WeakMap(), new WeakMap()];
export function woodlandClearings(features, b, z, fieldBox = b) {
  if (z < 12) return;
  const cache = woodEdges[z === 12 ? 0 : 1];
  const extent = fieldBox.slice(), pending = [];
  let any = false;
  for (const f of features) {
    if (f.surface !== 'cover' || f.tags.natural !== 'wood') continue;
    any = true;
    if (cache.has(f)) continue;
    pending.push(f);
    for (let axis = 0; axis < 2; axis++) {
      extent[axis] = Math.min(extent[axis], f.box[axis]);
      extent[axis + 2] = Math.max(extent[axis + 2], f.box[axis + 2]);
    }
  }
  if (!any) return;
  return {
    extent,
    resolve(crops) {
      if (!pending.length) return;
      const grid = new Grid(380);
      for (const f of crops)
        if (f.surface === 'field' && f.tags.landuse !== 'forest') grid.add(f.box, f);
      for (const f of pending) {
        const cuts = grid.query(f.box).filter(c => hits(c.box, f.box) && ringsIntersect(c.p, f.p));
        cuts.sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
        cache.set(f, cutCover(f, cuts));
      }
    },
    apply(list) {
      const result = [];
      for (const f of list) {
        const pieces = cache.get(f);
        if (pieces) {
          for (const piece of pieces) if (hits(piece.box, b)) result.push(piece);
        } else result.push(f);
      }
      return result;
    }
  };
}

// The uncut polygons remain the input to track and hedge planning. Only
// the visible crop is displaced by development. Include complete plots
// beyond the view so a field keeps its identity as the player pans.
export function cultivatedLand(w, features, z, towns, roads, water, sites, yards) {
  const clipped = new Map(),
    pending = new Grid(380),
    cuts = [];
  for (const f of features) {
    if (f.surface !== 'field') continue;
    const id = z === 12 ? 'overview/' + f.id : f.id;
    if (w.fieldCuts.map.has(id)) clipped.set(f, w.fieldCuts.get(id));
    else {
      const item = { f, id, cover: [] };
      cuts.push(item);
      pending.add(f.box, item);
    }
  }
  if (cuts.length) {
    const near = box => pending.test(box, item => hits(item.f.box, box));
    const addMask = (f, ring = f.p) => {
      if (!near(f.box)) return;
      for (const item of pending.query(f.box))
        if (hits(item.f.box, f.box) && ringsIntersect(item.f.p, ring))
          item.cover.push({ id: f.id, p: ring, holes: f.holes });
    };
    const visit = plan => {
      for (const block of plan.blocks)
        if (block.kind !== 'meadow' && block.kind !== 'open' && (block.kind !== 'grass' || block.shireGreen)) addMask(block, block.ps);
      for (const f of plan.extra || [])
        if (f.kind === 'area' && (f.surface === 'ward' || f.surface === 'districtGreen')) addMask(f);
    };
    for (const t of towns) {
      if (t.metro) metroFieldPlans(w, t, near, visit, z === 12);
      else if (near(pad(footprint(w, t).box, townMargin))) visit(w.townPlan(t, roads, water));
    }
    for (const site of sites) if (site.zone) addMask(site.zone);
    for (const yard of yards) addMask(yard);
    for (const { f, id, cover } of cuts) {
      cover.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
      clipped.set(
        f,
        w.fieldCuts.get(id, () => subtractLand(f, cover, false))
      );
    }
  }
  return clipped.size ? features.flatMap(f => clipped.get(f) || f) : features;
}

import { formationsIn } from './landforms.js';

export function countryside(w, b, z, towns, roads, corridors, reserved, mode = 'map', yards, fieldBox = b, survey) {
  const tracksOnly = mode !== 'map';
  const villages = !tracksOnly && z >= 12 ? towns.filter(isShire) : [];
  const edges = villages.length && z >= 16 ? new Grid(92) : null;
  const shireFields = edges && new Set();
  // A boundary is resolved in groups at most 55 m long. Index the
  // tracks that could cross either end even on a very narrow crop.
  const farmBox = edges ? pad(b, 62) : b;
  const out = [];
  const limestone = karstIn(w, pad(b, fieldReach + 3300));
  const canyons = canyonIn(w, pad(b, fieldReach + 3300));
  // A field centred on a dry ridge is still cut off by tidal water.
  // Reserve the full survey, including salt grass, for every crop.
  const delta = sedimentCoast(w);
  const wetlands = waterscapesIn(w, pad(b, fieldReach + 3300));
  const surveys = z>=12 ? formationsIn(w,pad(b,fieldReach+3300)) : [];
  const occupied = box =>
    surveys.some(site=>hits(site.box,box)) ||
    wetlands.some(site => hits(site.claim?.box || site.box, box)) ||
    canyons.some(site => site.reserve.some(b => hits(b, box))) ||
    (delta && hits(delta.box, box) && delta.deposits.some(d => hits(d.range, box))) ||
    limestone.some(({ p }) => dist2(p, [clamp(p[0], box[0], box[2]), clamp(p[1], box[1], box[3])]) < 1090 ** 2);
  if (surveys.length || wetlands.length || canyons.length || limestone.length || (delta && hits(delta.box, pad(b, fieldReach + 3300)))) {
    const built = reserved;
    reserved = (ps, box) => occupied(box) || built?.(ps, box);
  }
  if (survey) survey.reserved = reserved;
  const reach = z >= 13 ? pad(b, fieldReach + 240) : b,
    obstacles = new Grid(170);
  const inTown = (p, margin = 170) =>
    towns.some(t => (t.metro ? metroOverlap(w, t, p, margin) : dist2(p, t.p) < (t.r * 1.47 + 90) ** 2));
  if (!tracksOnly && z >= 12)
    eachCell(pad(fieldBox, 1040), 899, (i, j) => {
      const items = w.fields.get(i + '/' + j, () => fields(w, i, j));
      for (const f of items)
        if ((!f.detail || f.detail <= z) && (f.surface !== 'common' || villages.length) &&
            hits(f.box, f.kind === 'area' ? fieldBox : b) && !occupied(f.box)) {
          const c = centroid(f.p);
          if (towns.some(t => t.t < 2 && dist2(c, t.p) < (t.metro ? 9580 : t.r * 0.47) ** 2)) continue;
          if (
            f.kind === 'line' &&
            (reserved?.(f.p, f.box) || inTown(c) || !clearOfCorridors(f.p, f.box, corridors))
          )
            continue;
          const field = villages.length && f.kind === 'area' && namingStyle(w, c, regionAt(w, c).k) === 2
            ? shireField(f, villages, c) : f;
          if (field !== f) {
            if (edges) shireFields.add(f.id);
            out.push(...shireFolds(field));
          } else if (f.surface !== 'common' && (!edges || f.kind !== 'line' || !shireFields.has(f.id.slice(0, -6)))) {
            out.push(f);
          }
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
      if (z<12 && formationsIn(w,box).length) return;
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
  const farms = [],
    gates = [],
    plots = new Grid(170);
  for (const rd of roads) {
    if (rd.approach || rd.id.includes('/artery')) continue;
    if (!['unclassified', 'tertiary', 'secondary', 'primary'].includes(rd.tags.highway)) continue;
    let d = 0;
    let next =
      mode === 'plots' || rd.tags.bridge || rd.tags.tunnel ? Infinity : 210 + 670 * roll(hash(rd.id, w.s), 176);
    for (let i = 1; i < rd.p.length; i++) {
      const a = rd.p[i - 1],
        q = rd.p[i],
        l = dist(a, q),
        s = hash(rd.id + '/' + i, w.s),
        r = random(s);
      d += l;
      // Where no yard fronts a large group of fields, reserve a shared
      // entrance on a real rural lane. Distances are measured on the whole
      // way so a small crop sees exactly the same entry and turning points.
      if (d >= next) {
        const along = clamp((next - d + l) / l, 0.12, 0.88);
        next = d + 800 + roll(s, 577) * 540;
        const p = lerp(a, q, along);
        if (hits(pad(bounds([p]), fieldReach + 24), farmBox) && !inTown(p) && habitatAt(w, ...p).cultivation > 0.42) {
          const n = normal(unit(sub(q, a)));
          for (const sign of [1, -1]) {
            const goal = add(p, n, 1180 * sign);
            if (inTown(goal) || habitatAt(w, ...goal).cultivation < 0.55) continue;
            if (
              corridors.test(
                pad(bounds([goal]), 520),
                g => g.f?.tags.highway && segDist2(goal, g.a, g.b) < 520 ** 2
              )
            )
              continue;
            gates.push({
              gate: true,
              p,
              c: add(p, n, 20 * sign),
              rd,
              n,
              sign,
              id: rd.id + '/gate' + i + '/' + sign,
              s
            });
          }
        }
      }
      if (r() > l / 522 || !hits(pad(bounds([a, q]), 146), reach)) continue;
      const p = lerp(a, q, r(0.17, 0.83)),
        u = unit(sub(q, a)),
        n = normal(u),
        sign = r() < 0.5 ? 1 : -1,
        c = add(p, n, r(39, 70) * sign);
      if (inTown(c) || land(w, ...c) < 0.011 || inTown(p, 100) || rd.tags.bridge || rd.tags.tunnel) continue;
      const env = habitatAt(w, ...c);
      if (env.cultivation < 0.28) continue;
      const id = rd.id + '/farm' + i,
        plot = farmPlot(c, p, u, sign, s, env);
      const farm = { id, p, c, u, n, sign, rd, d, s, plot, env };
      plots.add(plot.box, farm);
      farms.push(farm);
    }
  }
  function blocked({ yard, apron, box, reserve }, rd, p) {
    return (
      reserved?.(reserve, box) ||
      reserve.some(q => land(w, ...q) <= 0) ||
      !clearOfCorridors(yard, bounds(yard), corridors) ||
      !clearOfCorridors(apron, bounds(apron), corridors, { street: rd, p }) ||
      obstacles.test(box, f => hits(box, f.box) && ringsIntersect(reserve, f.p))
    );
  }
  // Survey both neighbours at full size first. Each can retreat from a
  // stream or a shared boundary without moving the entrance to its fields.
  const conflict = (a, b) => hits(a.box, b.box) && ringsIntersect(a.reserve, b.reserve);
  const constrained = farms.filter(
    f => plots.test(f.plot.box, g => g !== f && conflict(f.plot, g.plot)) || blocked(f.plot, f.rd, f.p)
  );
  for (const f of constrained) {
    const plot = farmPlot(f.c, f.p, f.u, f.sign, f.s, f.env, true);
    f.plot = blocked(plot, f.rd, f.p) ? null : plot;
  }
  // Resolve adjacent yards in stable ID order, independent of which road
  // entered the query first. Reserve all accepted yards before any tracks.
  const accepted = [];
  for (const farm of farms) {
    if (!farm.plot) continue;
    const {
      id,
      s,
      plot: { reserve, box }
    } = farm;
    if (plots.test(box, f => f.id < id && f.plot && conflict(farm.plot, f.plot))) continue;
    obstacles.add(box, { id, p: reserve, box });
    if (yards) yards.push({ id, p: farm.plot.yard, box });
    if (hits(pad(box, extendedHolding(s) ? fieldReach : 410), farmBox)) accepted.push(farm);
  }
  if (mode !== 'plots')
    for (const farm of accepted.concat(gates)) {
      const tracks = fieldTrack(w, farm, obstacles, corridors, reserved, inTown);
      // A short spur can reach the trip endpoint while its parent track
      // lies outside the endpoint box. Keep the entire connection in that case.
      if (tracksOnly) {
        if (tracks?.some(f => hits(f.box, b))) out.push(...tracks);
        continue;
      }
      if (tracks) for (const f of tracks) {
        if (hits(f.box, b)) out.push(f);
        if (edges) for (let i = 1; i < f.p.length; i++) {
          const a = f.p[i - 1], z = f.p[i], ring = rectangle(lerp(a, z, 0.5), unit(sub(z, a)), dist(a, z) + 5, 5.3);
          edges.add(bounds(ring), ring);
        }
      }
      if (!farm.gate && z >= 14 && hits(farm.plot.box, b)) farmBuildings(farm, tracks, z, out);
    }
  if (shireFields?.size) {
    const clear = ps => {
      const [a, z] = ps;
      const ring = rectangle(lerp(a, z, 0.5), unit(sub(z, a)), dist(a, z) + 1.5, 1.76), box = bounds(ring);
      return !reserved?.(ring, box) && !edges.test(box, path => ringsIntersect(ring, path)) &&
        !obstacles.test(box, g => hits(g.box, box) && ringsIntersect(ring, g.p)) &&
        clearOfCorridors(ring, box, corridors);
    };
    out.push(...shireHedges(out, towns, clear, b));
  }
  // Reserve the entire service apron, including the run through a built-up
  // roadside frontage. Wait until all tracks have tested their own yards.
  if (mode !== 'tracks') {
    const near = pad(b, 240);
    for (const {
      plot: { box, reserve }
    } of accepted)
      if (hits(box, near)) corridors.add(box, { area: reserve, buffer: box, farm: true });
  }
  return out.filter(
    f => !f.tags.barrier || !obstacles.test(f.box, g => g.id && hits(f.box, g.box) && ringsIntersect(f.p, g.p))
  );
}
