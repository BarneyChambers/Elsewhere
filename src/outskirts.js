// Survey the land left between the last occupied blocks and the first
// farms. Each holding owns its entire drive, including the tie-in. Resolve
// a complete holding before clipping any of its parts to the caller's box.
import {
  add, bounds, centerBox, clamp, dir, dist, dist2, eachCell, gridHash, Grid, hash, hits,
  inside, lerp, line, noise, normal, pad, point, polygon, rectangle, ringsIntersect,
  roll, segDist2, sub, TAU, unit
} from './math.js';
import { clearOfCorridors } from './blocks.js';
import { habitatAt, regionAt } from './habitat.js';
import { namingStyle } from './languages.js';
import { placeName } from './names.js';
import { land } from './terrain.js';
import { weathering } from './weathering.js';
import { holdingTrails, trailScope } from './holding-trails.js';

const holdingPitch = 172;
const approachWays = new Set(['unclassified', 'residential', 'living_street', 'tertiary', 'secondary', 'primary']);
function fringeFade(x) {
  const t = clamp(x);
  return t * t * (3 - 2 * t);
}

// The founding radius includes both undeveloped wedges and street
// frontage. Development pressure extends farther down the main approaches.
// A village has a shorter agricultural apron than a regional centre.
export function settlementPressure(towns, p) {
  let pressure = 0, town;
  for (const t of towns) {
    const radius = t.metro ? 22300 : t.r;
    const d = dist(p, t.p);
    if (d < radius * (t.metro ? 0.39 : 0.42)) return null;
    const apron = t.metro ? 12600 : clamp(radius * 0.49 + 535, 620, 2170);
    const weight = fringeFade(1 - (d - 0.84 * radius) / apron);
    if (weight > pressure || weight && weight === pressure && t.id < town.id) {
      town = t;
      pressure = weight;
    }
  }
  return { pressure, town };
}

// Station each frontage along the whole road. A 65 m claim can face
// either side. Reserve both sides before siting other uses. A higher
// ranked centre within 130 m wins at a bend or a junction even when the
// smaller crop only sees the last corner of the lower ranked property.
function gateSurvey(w, b, towns, corridors) {
  const window = pad(b, 195), index = new Grid(130), ways = new Map();
  for (const g of corridors.query(window)) {
    const f = g.f, t = f?.tags;
    if (!approachWays.has(t?.highway) || t.bridge || t.tunnel || t.access === 'private' ||
        t.junction || t.oneway === 'yes' || t.motorroad === 'yes' || f.pass || f.site ||
        (t.highway === 'primary' && +t.maxspeed >= 70)) continue;
    ways.set(f.id, f);
  }
  for (const street of ways.values()) {
    const seed = hash(street.id, w.s + 9865);
    const pitch = 140 + roll(seed, 2) * 75;
    let next = 25 + roll(seed, 1) * 94, offset = 0, number = 0;
    for (let k = 1; k < street.p.length; k++) {
      const a = street.p[k - 1], q = street.p[k], run = dist(a, q);
      for (; next < offset + run; next += pitch, number++) {
        if (run < 16) continue;
        const u = unit(sub(q, a)), p = add(a, u, clamp(next - offset, 7, run - 7));
        if (!inside(p, window)) continue;
        const near = settlementPressure(towns, p);
        if (!near) continue;
        const s = gridHash(seed, number, 23);
        if (roll(s, 3) > 0.25 + 0.75 * near.pressure) continue;
        const grade = corridors.gradeAccess;
        if (grade?.changed.has(street.id) && !grade.parts.test(centerBox(p, 2),
          g => g.f && (g.f.parent ?? g.f.source ?? g.f.id) === street.id && segDist2(p, g.a, g.b) < 0.04)) continue;
        const axis = s & 1 ? u : [-u[0], -u[1]];
        const id = 'frontage/' + street.id + '/' + number;
        index.add(bounds([p]), { id, p, s, ...near, gate: { street, p, u: axis } });
      }
      offset += run;
    }
  }
  return index;
}

function clearMotorway(corridors, p) {
  return !corridors.test(centerBox(p, 90), g => {
    const t = g.f?.tags;
    return t?.highway && (t.highway.startsWith('motorway') || t.highway === 'trunk' ||
      t.highway === 'primary' && +t.maxspeed >= 70) && segDist2(p, g.a, g.b) < 90 ** 2;
  });
}

const industryBand = (w, p) => noise(w.s + 9864, p[0] / 470, p[1] / 620);

// Discover possible trail ends before loading the nearby streets. Inland
// centres, open water and empty cells do not need any extra city plans.
export function isolatedSurvey(w, b, towns) {
  const plots = [], window = pad(b, trailScope);
  // Between roads use one sheltered plot per jittered cell at most.
  // A sparse remote tail leaves long stretches without human activity.
  eachCell(window, holdingPitch, (i, j) => {
    const s = gridHash(w.s + 9863, i, j);
    const p = [(i + 0.19 + 0.62 * roll(s, 1)) * holdingPitch,
      (j + 0.19 + 0.62 * roll(s, 2)) * holdingPitch];
    if (!inside(p, window)) return;
    const near = settlementPressure(towns, p);
    if (!near) return;
    const band = industryBand(w, p);
    if (roll(s, 3) > 0.024 + near.pressure * (0.68 + 0.17 * band) || land(w, ...p) < 0.009) return;
    const box = [i * holdingPitch, j * holdingPitch, (i + 1) * holdingPitch, (j + 1) * holdingPitch];
    plots.push({ id: 'fringe/' + i + '/' + j, s, p, box, ...near, district: band });
  });
  return { plots, extent: plots.length ? window : b };
}

export function holdingSurvey(w, b, towns, corridors, isolated = isolatedSurvey(w, b, towns)) {
  const { plots, extent } = isolated;
  const sites = [], fronts = gateSurvey(w, extent, towns, corridors);
  const nearby = pad(extent, 65);
  for (const site of fronts.query(nearby)) {
    const { id, s, p } = site;
    if (!inside(p, nearby) || !clearMotorway(corridors, p)) continue;
    if (fronts.test(centerBox(p, 130), other =>
      (other.s < s || other.s === s && other.id < id) && dist2(p, other.p) < 130 ** 2)) continue;
    sites.push({ ...site, district: industryBand(w, p) });
  }
  for (const site of plots) {
    const { p } = site;
    if (fronts.test(centerBox(p, 103), f => dist2(p, f.p) < 103 ** 2) || !clearMotorway(corridors, p)) continue;
    sites.push(site);
  }
  return sites.length ? { sites, scope: pad(extent, holdingPitch), crop: b } : null;
}

function holdingUse(site, env, soil) {
  const { s, pressure, district, gate, town } = site;
  const n = roll(s, 4), secondary = roll(s, 31);
  const dry = env.wet < 0.29, fertile = env.cultivation > 0.23;
  const high = env.height > 1360 || env.heat < 0.15;
  if (gate) {
    const local = ['residential', 'living_street'].includes(gate.street.tags.highway);
    if (pressure > 0.46 && local && n < 0.63) return n < 0.42 ? 'homes' : 'shop';
    if (pressure > 0.32 && town.t < 2) {
      if (district > 0.12 && n < 0.74) return n < 0.39 ? 'depot' : n < 0.58 ? 'salvage' : 'works';
      if (n < 0.22) return local ? 'shop' : 'fuel';
      if (n < 0.38) return 'shop';
      if (n < 0.52) return 'homes';
      if (n < 0.64) return 'works';
      if (n < 0.82) return 'depot';
      return n < 0.91 ? secondary < 0.42 ? 'substation' : 'salvage' : 'checkpoint';
    }
    if (fertile && n < 0.37) return 'farm';
    if (n < 0.21) return 'fuel';
    if (n < 0.42) return 'cottage';
    if (n < 0.56) return 'layby';
    if (n < 0.68) return 'checkpoint';
    if (n < 0.82) return 'salvage';
    return soil.stone > 0.47 ? 'quarry' : 'relay';
  }
  if (high) return n < 0.4 ? 'camp' : n < 0.72 ? 'ruin' : 'relay';
  if (fertile && pressure > 0.12 && n < 0.31) return 'farm';
  if (dry && soil.wash > 0.18 && n < 0.53) return 'well';
  if (soil.stone > 0.57 && pressure > 0.15 && n < 0.27) return 'quarry';
  if (n < 0.19 + pressure * 0.17) return 'cottage';
  if (n < 0.48) return 'camp';
  if (n < 0.68) return 'ruin';
  if (n < 0.83) return secondary < 0.57 ? 'relay' : 'camp';
  if (dry || pressure > 0.53) return secondary < 0.35 ? 'water' : 'well';
  return 'camp';
}

const largeHolding = new Set(['depot', 'homes', 'farm', 'quarry', 'fuel', 'salvage']);
const smallHolding = new Set(['camp', 'relay', 'ruin', 'water', 'well', 'layby']);
function holdingPlan(site, kind, flip) {
  const { gate, s, box } = site;
  const large = largeHolding.has(kind), small = smallHolding.has(kind);
  const w = large ? 50 : small ? 28 : 38, d = large ? 40 : small ? 24 : 32;
  const u = flip ? [-gate.u[0], -gate.u[1]] : gate?.u || dir(roll(s, 5) * TAU), v = normal(u);
  const p = gate ? add(gate.p, v, d / 2 + 14 + roll(s, 8) * (large ? 2 : 9)) : site.p;
  const q = (a, b) => add(add(p, u, a), v, b);
  const claim = rectangle(p, u, w + 5, d + 5);
  if (box && !claim.every(a => inside(a, box))) return;
  const end = q(0, -d / 2 + 4);
  const lane = gate && rectangle(lerp(gate.p, end, 0.5), v, dist(gate.p, end), 15);
  return { ...site, p, kind, w, d, u, q, claim, lane, end };
}

// Compounds need a level building strip. Isolated camps, ruins and
// towers can nestle into steeper ground. Never flatten a cut or shore.
function gradeHolding(w, plot) {
  const { p, q, kind, gate } = plot;
  const h = w.groundAt(...p);
  const limit = smallHolding.has(kind) ? 3.1 : kind === 'fuel' ? 1.05 : 1.82;
  if (!(h > 3)) return false;
  for (const a of [-1, 1]) for (const b of [-1, 1]) {
    const t = q(a * plot.w * 0.39, b * plot.d * 0.39);
    if (Math.abs(w.groundAt(...t) - h) > limit) return false;
  }
  return !gate || Math.abs(w.groundAt(...gate.p) - h) < dist(p, gate.p) * 0.112;
}

export function outlyingHoldings(w, survey, plans, corridors, reserved, rural) {
  const obstacles = new Grid(128);
  for (const [, plan] of plans) {
    for (const block of plan.blocks) {
      if (block.kind === 'open' || block.kind === 'meadow' || !hits(block.box, survey.scope)) continue;
      obstacles.add(block.box, { p: block.ps, box: block.box });
    }
    for (const f of plan.extra || []) if (f.kind === 'area' && hits(f.box, survey.scope)) obstacles.add(f.box, f);
  }
  for (const f of rural) if (f.kind !== 'point') obstacles.add(f.box, f);
  function free(ring, gate) {
    const box = bounds(ring);
    return !reserved?.(ring, box) && clearOfCorridors(ring, box, corridors, gate) &&
      !obstacles.test(box, f => hits(f.box, box) && ringsIntersect(ring, f.p)) &&
      ring.every(p => land(w, ...p) > 0.004);
  }
  const result = [], accepted = [], visible = pad(survey.crop, 24);
  for (const site of survey.sites) {
    const env = habitatAt(w, ...site.p);
    if (env.water || env.height < 3 || env.height > 3040 || env.biome === 'ice' ||
        env.isolation > 0.52 && !site.gate) continue;
    const kind = holdingUse(site, env, weathering(w.s, ...site.p));
    for (let flip = 0; flip <= (site.gate ? 1 : 0); flip++) {
      const plan = holdingPlan(site, kind, flip);
      if (!plan || !free(plan.claim) || plan.lane && !free(plan.lane, plan.gate)) continue;
      const t = w.terrainAt(...plan.p);
      if (t.water || t.ocean || t.biome === 'pond' || !gradeHolding(w, plan)) continue;
      // Out-of-view sites can still stop a trail. Do not resolve names
      // and construct buildings for the rest of the surrounding survey.
      if (hits(visible, bounds(plan.claim)) || plan.lane && hits(visible, bounds(plan.lane)))
        emitHolding(w, plan, result);
      accepted.push(plan);
      break;
    }
  }
  holdingTrails(w, accepted, corridors, survey.crop, free, approachWays, result);
  return result;
}

const yardUse = {
  homes: 'residential', cottage: 'residential', farm: 'residential', relay: 'industrial',
  water: 'utility', well: 'utility', camp: 'recreation_ground', ruin: 'brownfield', quarry: 'quarry',
  substation: 'industrial', shop: 'retail', fuel: 'retail', layby: 'highway',
  works: 'construction', depot: 'industrial', salvage: 'industrial', checkpoint: 'highway'
};
function emitHolding(world, site, out) {
  const { id, s, p, q, u, w, d, kind, town, gate, end } = site;
  const style = town?.l ?? namingStyle(world, p, regionAt(world, p).k);
  const name = placeName(style, s);
  const common = { id, kind, centre: p, u, w, d, name, road: gate?.street.id };
  const part = role => ({ fringe: { ...common, part: role } });
  const lot = { landuse: yardUse[kind], name, 'elsewhere:site': kind };
  if (kind === 'farm') lot.residential = 'rural';
  if (kind === 'substation') lot.power = 'substation';
  if (kind === 'camp') lot.tourism = 'camp_site';
  if (kind === 'salvage') lot.industrial = 'scrap_yard';
  if (kind === 'ruin') lot.historic = 'ruins';
  if (kind === 'layby') lot.amenity = 'parking';
  if (kind === 'fuel') lot.amenity = 'fuel';
  out.push(polygon(id, rectangle(p, u, w, d), lot, { ...part('yard'), focus: end }));
  if (gate) {
    const sealed = kind === 'fuel' || kind === 'homes' || kind === 'shop' || kind === 'depot';
    out.push(line(id + '/lane', [gate.p, end], {
      highway: 'service', service: 'driveway', surface: sealed ? 'asphalt' : 'gravel',
      width: sealed ? '5.6' : '4.6', maxspeed: '20', access: 'destination'
    }, part('lane')));
    if (kind !== 'layby' && kind !== 'checkpoint' && (sealed || kind === 'substation' || roll(s, 23) < 0.74)) {
      const side = roll(s, 27) < 0.5 ? -1 : 1;
      const a = add(add(gate.p, normal(u), 10.5), u, side * 5.8);
      const c = q(side * (w / 2 - 2), -d / 2 + 4);
      const height = String(8 + s % 3);
      out.push(line(id + '/supply', [a, c], { power: 'minor_line', cables: '3' }, part('wire')),
        point(id + '/supply/road', a, { power: 'pole', height }, part('pole')),
        point(id + '/supply/yard', c, { power: 'pole', transformer: 'distribution', height }, part('pole')));
    }
  }
  function house(key, x, y, width, depth, use, trade, levels = 1) {
    const ref = id + '/' + key, centre = q(x, y), door = q(x, y - depth / 2);
    const tags = { building: use, 'building:levels': String(levels), name };
    if (use === 'warehouse' || use === 'industrial' || use === 'barn') {
      tags.height = String(5.2 + roll(s, 20) * 2.6);
      tags['building:material'] = 'metal';
      tags['roof:shape'] = 'gabled';
    }
    out.push(polygon(ref, rectangle(centre, u, width, depth), tags, part('building')),
      point(ref + '/door', door, { entrance: 'main' }, part('door')));
    if (trade) out.push(point(ref + '/business', centre, { name, ...trade }, { ...part('business'), focus: door }));
  }
  if (kind === 'homes') {
    for (let i = 0; i < 3; i++)
      house('home' + i, (i - 1) * 15.4, 5 + roll(s, 11 + i) * 3, 10.6, 11, 'house', null, roll(s, 15 + i) < 0.36 ? 2 : 1);
  } else if (kind === 'farm') {
    house('house', -11.5, 7, 13, 11, 'house');
    house('barn', 10, 6.5, 14.5, 17, 'barn');
  } else if (kind === 'depot') {
    house('store', -8, 6, 23, 17, 'warehouse');
    house('office', 13, 8, 10, 9, 'commercial', { office: 'logistics' });
  } else if (kind === 'fuel') {
    house('kiosk', 0, 10, 15, 9, 'retail', { shop: 'convenience' });
    out.push(polygon(id + '/carpark', rectangle(q(0, -7), u, 32, 16),
      { amenity: 'parking', access: 'customers', surface: 'asphalt' }, part('forecourt')));
  } else if (kind === 'shop') house('store', 0, 6, 17, 11, 'retail', { shop: roll(s, 9) < 0.5 ? 'hardware' : 'convenience' });
  else if (kind === 'salvage') house('shop', -9, 8, 15, 13, 'industrial');
  else if (kind === 'cottage') house('house', -3, 5, 12, 11, 'house');
  else if (kind === 'checkpoint') house('post', 8, 4, 8, 7, 'guardhouse');
  else if (kind === 'quarry') house('office', -14, 10, 9, 7, 'industrial');
  else if (kind === 'works') house('office', -10, 7, 9, 6, 'industrial');
  else if (kind === 'substation') house('switchroom', -8, 7, 11, 7, 'service');
  else if (kind === 'well') out.push(point(id + '/pump', q(3, 3), { name, man_made: 'water_well' }, part('pump')));
  if (kind === 'relay' || kind === 'water') {
    const relay = kind === 'relay';
    const tags = relay ? { man_made: 'mast', 'tower:type': 'communication', height: String(31 + s % 20) } :
      { man_made: 'water_tower', height: String(13 + s % 7) };
    out.push(point(id + '/tower', q(3, 3), { name, ...tags }, part('tower')));
  }
}
