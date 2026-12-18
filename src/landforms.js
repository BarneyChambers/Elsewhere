// One survey owner per jittered lattice cell. Full envelopes, including
// the return to the inherited terrain, fit inside that cell. Therefore
// point queries never need a neighbour search and crops never decide
// placement. Only an intersecting query pays for a drainage / route survey.
import {
  TAU,
  add,
  bounds,
  centerBox,
  clamp,
  contains,
  dir,
  dist,
  dot,
  eachCell,
  gridHash,
  hits,
  normal,
  noise,
  roll,
  sub,
  unit
} from './math.js';
import { basinField, continentalField } from './geography.js';
import { climatePoint } from './relief.js';
import { parentMaterial } from './material.js';
import { rockClimate } from './tectonics.js';
import { findSites, transport } from './network.js';
import { basinTerrain, rivers } from './drainage.js';
import { protectedAreas } from './terrain.js';
import { closedChoice, closedModels, closedRelief, closedSurvey, closedChannel } from './closed-water.js';
import { damsIn } from './hydropower.js';
import { karstIn } from './karst.js';
import { canyonIn } from './canyons.js';
import { waterscapesIn } from './waterscapes.js';
import { onIslandShelf } from './isles.js';
import { windChoice, windForms, windRelief } from './aeolian.js';
import { cavityModels, cavityChoice, cavitySurvey, cavityAxis } from './cavities.js';
import { vaultRelief, vaultRoute, vaultDeposits } from './rock-volume.js';
import { weatheredHost, hostRelief } from './outcrops.js';
import { formPoint, formLocal, ramp01, fadeToGround } from './landform-math.js';

import {
  structuralModels,
  structuralChoice,
  structuralAxis,
  structuralSurvey,
  structuralRelief,
  structuralBeds
} from './structures.js';
import { massChoice, massModels, massSurvey, massRelief } from './mass-movement.js';
export const formationModels = { ...windForms, ...cavityModels, ...structuralModels, ...massModels, ...closedModels };
const landformPitch = 9952,
  maxRadius = 1380;
const samplers = { aeolian: windRelief, vault: vaultRelief, structure: structuralRelief, mass: massRelief, basin: closedRelief };

function proposalPoint(w, i, j) {
  const seed = gridHash(w.s + 164533, i, j);
  const p = [i, j].map((k, n) => Math.round((k + 0.15 + 0.7 * roll(seed, n + 1)) * landformPitch));
  return { seed, p, i, j };
}

function landformCell(w, i, j) {
  const last = w._landformCell;
  if (last && last.i === i && last.j === j) return last;
  const key = i + '/' + j;
  const cell = w.landformCells.get(key, () => proposalPoint(w, i, j));
  w._landformCell = cell;
  return cell;
}

function proposalAt(w, cell) {
  if (cell.proposal !== undefined) return cell.proposal;
  const {
    seed,
    p: [x, y]
  } = cell;
  const margin = basinField(w, x, y);
  if (margin < 0.043) return (cell.proposal = null);
  const a = climatePoint(w, x, y, {});
  const rock = parentMaterial(w, x, y, a.height);
  const c = rockClimate(w, x, y, a, rock, false);
  // A weighted race among environmentally admissible processes. Sampling
  // uses a private counter. Looking for one model cannot force it to win.
  let winner,
    score = Infinity,
    n = 10;
  const offer = (model, fitness) => {
    const cost = -Math.log(1 - roll(seed, ++n)) / fitness;
    if (fitness > 0 && cost < score) {
      winner = model;
      score = cost;
    }
  };
  windChoice(c, offer);
  // Where active sand is absent, inspect the bedrock for older openings.
  if (!winner) cavityChoice(c, seed, offer);
  if (!winner) structuralChoice(c, seed, offer);
  if (!winner) massChoice(c, seed, offer);
  if (!winner) closedChoice(c, seed, offer);
  if (!winner) return (cell.proposal = null);
  const m = formationModels[winner],
    [length, width, rise] = m.dimensions;
  const size = 0.72 + 0.49 * roll(seed, 3);
  const cross = width * (0.83 + 0.33 * roll(seed, 4));
  const scale = Math.min(size, maxRadius / Math.max(length, cross));
  const a1 = length * scale,
    b1 = width * scale * (0.83 + 0.33 * roll(seed, 4));
  const h = rise * scale * (0.78 + 0.41 * roll(seed, 5));
  const radius = Math.max(a1, b1);
  const reach = m.engine === 'vault' ? Math.min(maxRadius, radius * 3.63) : radius;
  return (cell.proposal = { model: winner, climate: c, a: a1, b: b1, h, radius, reach });
}

function isReserved(w, p, r) {
  const box = centerBox(p, r + 130);
  if (
    onIslandShelf(w, box) ||
    karstIn(w, box).length ||
    canyonIn(w, box).length ||
    waterscapesIn(w, box).length ||
    damsIn(w, box).length
  )
    return true;
  if (
    findSites(w, centerBox(p, 42000), 0).some(s => dist(p, s.p) < s.extent + r + 1900) ||
    findSites(w, centerBox(p, 9900)).some(s => dist(p, s.p) < s.extent + r + 530)
  )
    return true;
  function crosses(f) {
    if (!hits(f.box, box)) return false;
    if (f.kind === 'area' && contains(p, f.p)) return true;
    return f.p.some((q, i) => i > 0 && hits(bounds([f.p[i - 1], q]), box));
  }
  return rivers(w, box, 16).some(crosses) || transport(w, box).some(crosses);
}

function immutableSurvey(o) {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    for (const v of Object.values(o)) immutableSurvey(v);
    Object.freeze(o);
  }
  return o;
}

function surveyFormation(w, cell, q) {
  const { seed, p, i, j } = cell;
  const { climate: c, model, radius: r } = q;
  if (continentalField(w, ...p) < 0.042 || isReserved(w, p, r)) return null;
  const t = basinTerrain(w, ...p);
  if (t.ocean || t.water || t.biome === 'pond' || t.elevation < 47) return null;
  const m = formationModels[model],
    family = m.family;
  const level = t.elevation;
  let dx = 0,
    dy = 0,
    departure = 0,
    lo = level,
    hi = level;
  for (let k = 0; k < 12; k++) {
    const d = dir((k * TAU) / 12),
      pos = add(p, d, r);
    const edge = basinTerrain(w, ...pos);
    if (edge.water || edge.ocean || edge.biome === 'pond') return null;
    lo = Math.min(lo, edge.elevation);
    hi = Math.max(hi, edge.elevation);
    departure += edge.elevation - level;
    dx += (level - edge.elevation) * d[0];
    dy += (level - edge.elevation) * d[1];
  }
  const fall = Math.hypot(dx, dy) / (6 * r);
  if (hi - lo > r * 0.32 + 18) return null;
  const downhill = fall > 0.0001 ? unit([dx, dy]) : dir(c.strike);
  const axis =
    m.engine === 'vault'
      ? cavityAxis(c, model, downhill)
      : m.engine === 'structure'
        ? structuralAxis(c, downhill)
        : m.engine === 'mass' || m.engine === 'basin'
          ? downhill
          : c.wind.axis;
  const side = normal(axis);
  const box = centerBox(p, Math.hypot(q.a * axis[0], q.b * side[0]), Math.hypot(q.a * axis[1], q.b * side[1]));
  const id = 'formation/' + i + '/' + j + '/' + model;
  const s = {
    ...q,
    id,
    seed,
    family,
    p,
    axis,
    side,
    downhill,
    fall,
    curvature: clamp(departure / 12, -r * 0.023, r * 0.023),
    box,
    level,
    rock: c.rock,
    phase: TAU * roll(seed, 8)
  };
  if (m.engine === 'vault') {
    if ((model === 'lava-tube' && fall < 0.003) || (model === 'adit' && fall < 0.009)) return null;
    s.volume = cavitySurvey(s, m);
    // Reserve the entire weathering apron. Use a shorter exposure where
    // the wider envelope would disturb a river, road or settlement.
    for (const scale of [3.63, 2.56, 1.82, 1.37, 1]) {
      const radius = Math.min(r * scale, q.reach);
      if (scale > 1 && isReserved(w, p, radius)) continue;
      if (
        scale > 1 &&
        Array.from({ length: 12 }, (_, k) => basinTerrain(w, ...add(p, dir((TAU * k) / 12), radius))).some(
          t => t.water || t.ocean || t.biome === 'pond'
        )
      )
        continue;
      s.a = (radius * q.a) / r;
      s.b = (radius * q.b) / r;
      s.radius = radius;
      s.box = centerBox(s.p, Math.hypot(s.a * axis[0], s.b * side[0]), Math.hypot(s.a * axis[1], s.b * side[1]));
      s.host = weatheredHost(s, q.a, q.b);
      break;
    }
  }
  if (m.engine === 'structure') s.structure = structuralSurvey(s);
  if (m.engine === 'mass' && !massSurvey(s)) return null;
  if (m.engine === 'basin') {
    if (fall > 0.061 || hi - lo > r * 0.17 + 6) return null;
    const nearby = pos => [
      ...findSites(w, centerBox(pos, 19000), 1).filter(t => t.t === 1),
      ...findSites(w, centerBox(pos, 56500), 0)
    ];
    if (protectedAreas(w, box, nearby).length) return null;
    // Check the inherited catchment before excavating the closed bed.
    // The river and road intersection checks above use full lines.
    for (let k = 0; k < 36; k++) {
      const [x,y] = dir(TAU*k/36);
      for (const scale of [0.27,0.49,0.62,0.85,1]) {
        const t = basinTerrain(w,...formPoint(s,scale*s.a*x,scale*s.b*y));
        if (t.water || t.ocean || t.biome === 'pond' || t.elevation < 27) return null;
      }
    }
    s.basin = closedSurvey(s, w.lakeStage);
  }
  return immutableSurvey(s);
}

function resolveFormation(w, cell, q) {
  if (cell.site === undefined) cell.site = surveyFormation(w, cell, q);
  return cell.site;
}

export function formationAt(w, x, y, basinOnly = false) {
  if (!w.landformCells) return null;
  const cell = landformCell(w, Math.floor(x / landformPitch), Math.floor(y / landformPitch));
  const dx = x - cell.p[0],
    dy = y - cell.p[1];
  if (Math.abs(dx) > maxRadius || Math.abs(dy) > maxRadius) return null;
  const q = proposalAt(w, cell);
  if (!q || (basinOnly && !Object.hasOwn(closedModels, q.model)) || dx * dx + dy * dy > q.reach * q.reach) return null;
  const s = resolveFormation(w, cell, q);
  if (!s) return null;
  const [u, v] = formLocal(s, x, y);
  return (u / s.a) ** 2 + (v / s.b) ** 2 < 1 ? s : null;
}

export function formationsIn(w, b) {
  if (
    !Array.isArray(b) ||
    b.length !== 4 ||
    b.some(x => !Number.isFinite(x) || Math.abs(x) > 2 ** 40) ||
    b[2] < b[0] ||
    b[3] < b[1] ||
    Math.max(b[2] - b[0], b[3] - b[1]) > 185000
  )
    throw new RangeError('Invalid landform window');
  const out = [];
  if (w.landformCells)
    eachCell(b, landformPitch, (i, j) => {
      const cell = landformCell(w, i, j);
      if (!hits(centerBox(cell.p, maxRadius), b)) return;
      const q = proposalAt(w, cell);
      if (!q || !hits(centerBox(cell.p, q.reach), b)) return;
      const s = resolveFormation(w, cell, q);
      if (s && hits(s.box, b)) out.push(s);
    });
  return out;
}

export function formationById(w, id) {
  if (typeof id !== 'string') return null;
  const match = /^formation\/(-?\d{1,9})\/(-?\d{1,9})\/([a-z0-9-]+)$/.exec(id);
  if (!match || !Object.hasOwn(formationModels, match[3])) return null;
  const cell = landformCell(w, +match[1], +match[2]);
  const q = proposalAt(w, cell);
  if (q?.model !== match[3]) return null;
  const site = resolveFormation(w, cell, q);
  return site?.id === id ? site : null;
}

export function formationExamples(
  w,
  model,
  { around = [0, 0], limit = 1, attempts = 16000, radius = 6800000 } = {}
) {
  if (
    !Object.hasOwn(formationModels, model) ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 16 ||
    !Number.isInteger(attempts) ||
    attempts < 1 ||
    attempts > 150000 ||
    !Number.isFinite(radius) ||
    radius < 0 ||
    radius > 30000000 ||
    !Array.isArray(around) ||
    around.length !== 2 ||
    around.some(t => !Number.isFinite(t) || Math.abs(t) + radius > 2 ** 40)
  )
    throw new RangeError('Invalid landform search');
  const found = [],
    seen = new Set();
  const origin = gridHash(
    w.s + 24872,
    Math.floor(around[0] / landformPitch),
    Math.floor(around[1] / landformPitch)
  );
  for (let k = 0; k < attempts && found.length < limit; k++) {
    const bearing = k * 2.399963229728653 + roll(origin, 1) * TAU;
    const r = Math.min(
      radius * Math.sqrt(roll(origin, k + 1)),
      landformPitch * Math.sqrt(k) * 0.64 * (1 + k * 0.004)
    );
    const x = around[0] + r * Math.cos(bearing),
      y = around[1] + r * Math.sin(bearing);
    const i = Math.floor(x / landformPitch),
      j = Math.floor(y / landformPitch);
    const key = i + '/' + j;
    if (seen.has(key)) continue;
    seen.add(key);
    // Reject nonmatches in scratch space. A long survey must never evict
    // the local working set or hide the fact that it found no matches.
    const cell = proposalPoint(w, i, j);
    if (dist(cell.p, around) > radius || proposalAt(w, cell)?.model !== model) continue;
    const site = formationAt(w, ...cell.p);
    if (site) found.push(site);
  }
  return found;
}

export function formationSample(s, x, y, base) {
  const [u, v] = formLocal(s, x, y);
  const r2 = (u / s.a) ** 2 + (v / s.b) ** 2;
  if (r2 >= 1) return null;
  // Outside the chart, feather the contact along a weathered margin
  // while keeping the value and the first derivative fixed on both ends.
  const t = clamp((1 - r2) / 0.5);
  const scuff = t < 1 ? 0.91 * noise(s.seed + 802, u / 66, v / 73) : 0;
  const weight = ramp01(t + t * (1 - t) * scuff);
  const field = s.host
    ? hostRelief(s, u, v, base)
    : samplers[formationModels[s.model].engine ?? s.family](s, u, v);
  let coverage = weight * (field.coverage ?? 1);
  if (s.family === 'aeolian') {
    const along = (x - s.p[0]) * s.downhill[0] + (y - s.p[1]) * s.downhill[1];
    // Fit the bed of deposition to the surveyed dip and mean departure
    // around the rim. This keeps the interdunes on the regional gradient.
    const rise = Math.abs(field.level - s.level);
    field.level += -along * Math.min(s.fall, 0.047) + s.curvature * ((u * u + v * v) / (s.radius * s.radius));
    const fringe = noise(s.seed + 804, u / 37, v / 41);
    coverage *= clamp(0.35 + 0.33 * fringe + 0.9 * ramp01(rise / (s.h * 0.18)));
  }
  const floor = fadeToGround(base, field.level, weight);
  const waterLevel = field.waterLevel;
  const water = Number.isFinite(waterLevel) && waterLevel > floor;
  const top = field.roof == null ? floor : Math.max(floor, field.roof);
  return { ...field, floor, top, weight, coverage, water, waterLevel: water ? waterLevel : null };
}

export function formationHeight(w, x, y, h) {
  const s = formationAt(w, x, y);
  return s ? formationSample(s, x, y, h).top : h;
}

export function formationWater(w, x, y) {
  const s = formationAt(w, x, y, true);
  if (!s?.basin?.shore) return null;
  const f = formationSample(s, x, y, s.level);
  return f.weight === 1 ? closedChannel(s, x, y, f) : null;
}

export function formationTerrain(w, x, y, t) {
  const s = formationAt(w, x, y);
  if (!s || t.ocean || t.water) return t;
  const a = formationSample(s, x, y, t.elevation);
  return {
    ...t,
    formation: s.id,
    model: s.model,
    landform: formationModels[s.model].name,
    bedrock: s.rock,
    material: a.material,
    unit: a.unit,
    cover: a.cover === 'native' ? t.cover : a.cover,
    ...(s.structure && { markerElevation: a.marker, bedIndex: a.layer, fillThickness: a.fill }),
    ...(a.roof != null && { floorElevation: a.floor, ceiling: a.ceiling, roofElevation: a.top }),
    referenceElevation: t.elevation,
    elevation: Math.round(a.top),
    ...(s.basin && { lakeStage:s.basin.stage, bedElevation:a.floor }),
    ...(s.basin && a.catchment && { closedBasin:{
      id:s.id, first:null, outlet:null, mapped:true, loss:s.basin.loss,
      stage:s.basin.stage, level:s.basin.level, spill:s.basin.spill.elevation
    }}),
    ...(s.basin && a.water && {
      water:'lake', biome:'lake', cover:'water', name:formationModels[s.model].name,
      waterLevel:a.waterLevel, elevation:a.waterLevel, depth:a.waterLevel-a.floor,
      bankDistance:closedChannel(s,x,y,a).bankDistance
    }),
    exposed: a.cover === 'bare_rock'
  };
}

export function formationSection(w, id, { samples = 129, offset = 0, across = false } = {}) {
  const s = formationById(w, id);
  if (!s) return null;
  if (
    !Number.isInteger(samples) ||
    samples < 2 ||
    samples > 1025 ||
    !Number.isFinite(offset) ||
    Math.abs(offset) > s.radius
  )
    throw new RangeError('Invalid landform section');
  const rows = [];
  for (let k = 0; k < samples; k++) {
    const t = (2 * k) / (samples - 1) - 1,
      u = across ? offset : t * s.a,
      v = across ? t * s.b : offset,
      p = formPoint(s, u, v);
    const top = w.groundAt(...p);
    const f = formationSample(s, ...p, top);
    rows.push({
      p,
      u,
      v,
      top,
      floor: f?.ceiling > f?.floor ? f.floor : top,
      ceiling: f?.ceiling > f?.floor ? f.ceiling : null,
      waterLevel: f?.waterLevel ?? null,
      ...(f && s.structure && { beds: structuralBeds(s, f), fill: f.fill, layer: f.layer }),
      ...(f &&
        s.slide && { previous: top - f.change, change: f.change, eroded: f.eroded, deposited: f.deposited, mobile: f.mobile }),
      material: f?.material ?? s.rock,
      unit: f?.unit ?? 'country-rock'
    });
  }
  return rows;
}

export function formationRoute(w, id) {
  return vaultRoute(formationById(w, id));
}

export function subsurfaceAt(w, x, y) {
  const s = w.formationAt(x, y);
  if (!s?.volume) return null;
  const q = formationSample(s, x, y, s.level);
  if (q.ceiling == null || q.ceiling <= q.floor) return null;
  return {
    id: s.id,
    model: s.model,
    rock: s.rock,
    unit: q.unit,
    floor: q.floor,
    ceiling: q.ceiling,
    roof: q.top,
    clearance: q.ceiling - q.floor,
    thickness: q.top - q.ceiling,
    deposits: vaultDeposits(s, [x, y, x, y])
      .filter(d => Math.hypot(x - d.p[0], y - d.p[1]) <= Math.max(d.r0, d.r1))
      .map(d => d.id)
  };
}
