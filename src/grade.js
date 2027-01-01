import { islandSample } from './isles.js';
import { Lowlands } from './countryside.js';
import { settlementFold } from './relief.js';
import { Foothills } from './foothills.js';
import { coastalCeiling } from './geography.js';
import { fallGround, naturalProfile, rivers } from './drainage.js';
import { isShire, shireRiverReach } from './shires.js';
import { canyonDetail } from './canyons.js';
import { karstDetail } from './karst.js';
import { hydroGround } from './hydropower.js';
import { polderGround } from './lowlands.js';
import { utilityAt, utilityGrade } from './utilities.js';
import { ghostGround } from './ghost.js';
import { clamp, mix, dist, dist2, centerBox, centroid, lerp, sub, dot, normal, length } from './math.js';
import { findSites } from './network.js';
import { waterfront } from './coast.js';

export const quayDatum = 2.45;

// A single continuous datum for both clients. Use globally anchored knots
// so a footprint or street does not change at a query or sector boundary.
const gradeStep = 16,
  gradeField = 512,
  contourStep = 160,
  coastStep = 128,
  gradeRegion = 4096;
const gradeEase = x => clamp(x) ** 2 * (3 - 2 * clamp(x));
function gradeBlend(a, b, c, d, t) {
  const s = 1 - t;
  return (a * s * s * s + b * (4 + t * t * (3 * t - 6)) + c * (4 + s * s * (3 * s - 6)) + d * t * t * t) / 6;
}
function gradeCache(map, key, limit, fn) {
  const prior = map.get(key);
  if (prior !== undefined) return prior;
  if (map.size >= limit) map.delete(map.keys().next().value);
  const r = fn();
  map.set(key, r);
  return r;
}
function gradeSpline(fn, x, z, scale) {
  const a = x / scale,
    b = z / scale,
    i = Math.floor(a),
    j = Math.floor(b),
    t = a - i;
  const row = y => gradeBlend(fn(i - 1, y), fn(i, y), fn(i + 1, y), fn(i + 2, y), t);
  return gradeBlend(row(j - 1), row(j), row(j + 1), row(j + 2), b - j);
}
import { formationHeight } from './landforms.js';

// Local surveys are composed at the point of use. Never interpolate a
// new scarp into the 16 m control lattice and then add it a second time.
function referenceElevation(t) {
  return t.referenceElevation ?? t.elevation;
}

// A small village's usual 165 m transition into open country can run
// down one side of the valley and back up the other at the bridge.
// Spread that rise across the pasture. Where a stream drains into a
// lake, its water cannot be lowered to suit the village's street datum.
// Use the natural catchment here. Dams and road grades depend on us.
const shireLevels = new WeakMap();
function shireLevel(w, town, h) {
  if (!isShire(town)) return { h };
  const saved = shireLevels.get(town);
  if (saved) return saved;
  const reach = shireRiverReach(town);
  let relief = 0;
  const banks = [];
  for (const f of rivers(w, centerBox(town.p, reach), 14)) {
    if (!f.tags.waterway || !/^(river|brook)\//.test(f.id) ||
        !f.p.some(p => dist2(p, town.p) <= reach * reach)) continue;
    const channel = naturalProfile(w, f.id);
    if (!channel) continue;
    for (const q of channel.points) {
      if (dist2(q.p, town.p) > reach * reach) continue;
      relief = Math.max(relief, Math.abs(h - q.elevation));
      if (channel.receivingLake || q.spill) banks.push(q);
    }
  }
  // Keep a broad shelf alongside a lake inlet, fading into the street
  // grade at up to 5.5 cm per metre. Do not raise an entire settlement
  // to the elevation of the highest point of a nearby hillside stream.
  // Allow about 17 metres of pasture for each metre of fall. Bound the
  // footprint so the grade cache includes its full area of influence.
  const apron = clamp(17 * relief, banks.length ? 590 : 165, 1150);
  const level = { h, apron, banks: banks.length ? banks : null };
  shireLevels.set(town, level);
  return level;
}

export class BuiltGround {
  constructor(w) {
    this.w = w;
    this.lowlands = new Lowlands(w, gradeBlend);
    // The game also creates a Relief subclass. Both views of one world
    // share the same bounded control lattice.
    this.hills = w.grade?.hills ?? new Foothills(w, gradeSpline, gradeBlend);
    this.sites = new Map();
    this.broad = new Map();
    this.samples = [];
    this.shelf = new Map();
    this.coast = (x, z) =>
      gradeCache(this.shelf, x + ':' + z, 2048, () =>
        Math.max(0, coastalCeiling(w, x * coastStep, z * coastStep))
      );
    this.coarse = (x, z) =>
      gradeCache(this.broad, x + ':' + z, 768, () =>
        referenceElevation(w.terrainAt(x * gradeField, z * gradeField))
      );
    this.contours = new Map();
    this.contour = (i, j) =>
      gradeCache(this.contours, i + ':' + j, 1536, () => {
        // Keep the sign of a local ridge or hollow without reintroducing
        // raw cliff heights. In flat country the channel field dominates.
        const x = i * contourStep,
          z = j * contourStep;
        // Taper on the control lattice, never on individual riverbank
        // vertices. A valley must not acquire the cross slope of a town.
        const water = w.watercourseAt(x, z);
        const distance = water?.closed ? 180 : water?.bankDistance ?? 180;
        const dry = gradeEase((distance - 40) / 140);
        if (!dry) return 0;
        const broad = (a, b) => gradeSpline(this.coarse, a, b, gradeField);
        const delta = referenceElevation(w.terrainAt(x, z)) - broad(x, z);
        const ridge = delta / (17 + Math.abs(delta));
        const fold = settlementFold(w, x, z) * (1 - Math.abs(ridge) * 0.87);
        // Fade the additional rise on large slopes before interpolation.
        const dx = broad(x + contourStep, z) - broad(x - contourStep, z);
        const dz = broad(x, z + contourStep) - broad(x, z - contourStep);
        const slope = Math.hypot(dx, dz) / (contourStep * 2);
        return dry * (ridge + fold) * (1 - 0.8 * gradeEase((slope - 0.056) / 0.113));
      });
    // A shift of the 3 km survey used to evict its own overlapping rows.
    // Keep a rolling 4096 m square of knots. Mask only the address and
    // compare both full signed coordinates, also when the camera teleports.
    // Rows allocate on demand, up to 1.5 MiB per active grade survey.
    this.fine = (x, z) => {
      const row = this.samples[z & 255] ??= new Float64Array(256 * 3).fill(NaN);
      const k = (x & 255) * 3;
      if (row[k] === x && row[k + 1] === z) return row[k + 2];
      const height = this.sample(x * gradeStep, z * gradeStep);
      row[k] = x;
      row[k + 1] = z;
      row[k + 2] = height;
      return height;
    };
  }
  towns(x, z) {
    const i = Math.floor(x / gradeRegion),
      j = Math.floor(z / gradeRegion);
    return gradeCache(this.sites, i + ':' + j, 12, () => {
      const c = [(i + 0.5) * gradeRegion, (j + 0.5) * gradeRegion];
      const nearby = findSites(this.w, centerBox(c, 8900));
      const cities = findSites(this.w, centerBox(c, 43200), 0);
      const places = nearby.filter(s => s.t !== 0).concat(cities);
      // The headland towns supply a radius without a separate development extent.
      return places
        .filter(s => dist(c, s.p) < (s.extent ?? s.r) + gradeRegion * 0.71 + 1700)
        .map(s => ({
          p: s.p,
          ...shireLevel(this.w, s, this.w.terrainAt(...s.p).elevation),
          r: s.extent ?? s.r,
          mean: gradeSpline(this.coarse, ...s.p, gradeField),
          port: !!s.coast,
          quays:
            s.metro && s.port && s.coast
              ? waterfront(this.w, s)
                  .filter(f => f.quay && f.id.includes('/quay-access') && !f.id.endsWith('/loading'))
                  .map(f => f.p[1])
              : null
        }));
    });
  }
  sample(x, z, t = this.w.terrainAt(x, z), rolling = true) {
    const h = this.localGrade(x, z, t, rolling);
    // Site selection precedes both fields. It must never ask either field
    // to build a block while that same block is collecting its constraints.
    if (!rolling || t.island || t.ocean || (t.water && !t.lakeStage) || t.polder || !this.w.grade) return h;
    const gain = this.hillStrength(h);
    return gain ? h + gain * this.hills.at(x, z) +
      this.hills.weather(x, z, h, t.moisture, t.temperature) : h;
  }
  hillStrength(h) {
    return gradeEase((h - 6) / 48) * (1 - gradeEase((h - 1250) / 250));
  }
  localGrade(x, z, t, rolling) {
    const h = referenceElevation(t);
    if (t.island) return h;
    if (t.ocean || h <= 0) return 0;
    let gradeLimit = Infinity;
    let weight = 0,
      coast = 0,
      amplitude = 0,
      value = 0;
    let local;
    for (const s of this.towns(x, z)) {
      const d = Math.hypot(x - s.p[0], z - s.p[1]);
      // The boundary is an extent, not the last flat street. Ease off
      // inside it. A hamlet should not flatten the next mountain road.
      // Keep the longer coastal ramp to meet low quays without a cliff.
      const apron = s.apron ?? (s.port ? (s.r < 600 ? 720 : 1680) : clamp(s.r * 0.41, 165, 1380));
      const k = gradeEase((s.r + apron - d) / (apron + (s.port ? 0 : s.r * 0.39)));
      if (!k) continue;
      // A high city centre must not raise the working waterfront. Set
      // the last approach on a low apron and spread the climb inland.
      if (s.quays && d < 14500) {
        for (const p of s.quays)
          gradeLimit = Math.min(gradeLimit, quayDatum + Math.max(0, Math.hypot(x - p[0], z - p[1]) - 165) * 0.062);
      }
      local ??= gradeSpline(this.coarse, x, z, gradeField);
      // Anchor a town at its actual altitude, retaining broad contours and
      // a little local relief. Avoid large gradients at the edge of a port.
      const slope = s.port ? 0.07 : 0.28;
      let street = s.h + (local - s.mean) * slope + (h - s.h) * 0.038;
      if (s.banks) for (const q of s.banks) {
        const gap = Math.max(0, Math.hypot(x - q.p[0], z - q.p[1]) - q.width / 2 - 36);
        street = Math.max(street, q.elevation + 4.1 - gap * 0.055);
      }
      value += Math.max(0, street) * k;
      weight += k;
      if (s.port) coast += k;
      else {
        // Keep small hamlets gentle and allow longer rises toward the
        // outskirts. The same apron returns both fields to wild terrain.
        const edge = gradeEase((d / s.r - 0.28) / 0.65);
        amplitude += k * gradeEase(s.r / 650) * (8 + 13 * edge);
      }
    }
    const rise = !rolling || weight >= 1 || (t.water && !t.lakeStage) || t.polder ? 0 : this.lowlands.at(x, z, h);
    if (!weight) return h + rise;
    const grade = mix(h, value / weight, Math.min(1, weight));
    let ground = h < 18 ? mix(h, grade, gradeEase(h / 18)) : grade;
    if (coast) {
      // The last few metres of elevation can span just one city block.
      // Use the broad rise of the shore instead of treating those metres
      // as a blend factor for the entire difference to the town centre.
      const rise = gradeSpline(this.coast, x, z, coastStep);
      const limit = quayDatum + Math.max(0, rise - 12) * 0.25;
      const approach = mix(h, Math.min(limit, value / weight), Math.min(1, weight));
      ground = mix(ground, approach, coast / weight);
    }
    if (amplitude && coast < 1 && ground > 14) {
      const contour = gradeSpline(this.contour, x, z, contourStep);
      const inland = gradeEase((ground - 14) / 38) * (1 - gradeEase(coast));
      ground += contour * (amplitude / Math.max(1, weight)) * inland;
    }
    return Math.min(gradeLimit, ground + rise * (1 - gradeEase(weight)));
  }

  clear() {
    this.lowlands.clear();
    this.hills.clear();
    this.sites.clear();
    this.broad.clear();
    this.contours.clear();
    this.samples.length = 0;
    this.shelf.clear();
  }
  height(x, z) {
    const island = islandSample(this.w, x, z);
    if (island) return island.h;
    const s = utilityAt(this.w, x, z);
    const h = ghostGround(this.w, x, z, this.baseHeight(x, z));
    return s ? utilityGrade(s, x, z, h) : h;
  }
  // Select a lease or a company town against the prior regional datum.
  // Only then can the lowland control field reserve its occupied apron.
  // These few siting samples must never enter the final-height cache.
  sitingHeight(x, z) {
    return this.baseHeight(x, z, (i, j) => this.sample(i * gradeStep, j * gradeStep, undefined, false));
  }
  baseHeight(x, z, fine = this.fine) {
    const h = polderGround(
      this.w,
      x,
      z,
      hydroGround(this.w, x, z, karstDetail(this.w, x, z, gradeSpline(fine, x, z, gradeStep)))
    );
    return formationHeight(this.w, x, z, canyonDetail(this.w, x, z, fallGround(this.w, x, z, h)));
  }
  floor(f, ids, ...constraints) {
    if (f.split) return f.split.front - floorFinish;
    if ((f.isle || f.port || f.campus || f.hydro || f.polder || f.abbey || f.ghost) && f.structure)
      return f.structure.start - floorFinish;
    const c = centroid(f.p),
      h = this.height(...c, ...constraints);
    if (f.frontGrade) return h + clamp(this.height(...f.frontGrade,...constraints)-h, -0.94, 0.94);
    const door = ids?.get(f.id + '/door')?.p[0] ?? (/\/lot\d+-\d+$/.test(f.id) ? lerp(f.p[0], f.p[1], 0.5) : null);
    // Grade a street house from the front pavement. Opposite rows then
    // agree on the road height, even on steep hillsides. With a 48 m
    // query halo and 19 m maximum influence every owner sees this door.
    if (!door || Math.max(f.box[2] - f.box[0], f.box[3] - f.box[1]) > 28) return h;
    const d = dist(c, door);
    if (d < 0.01) return h;
    const target = this.height(
      door[0] + ((door[0] - c[0]) * 3.25) / d,
      door[1] + ((door[1] - c[1]) * 3.25) / d,
      ...constraints
    );
    return h + clamp((target - h) * 0.87, -0.94, 0.94);
  }
}
export const floorFinish = 0.085;
export { gradeBlend, gradeStep, gradeEase };
export const buildingHeight = t =>
  t.building === 'ruins' && parseFloat(t.height) > 0
    ? clamp(parseFloat(t.height), 0.05, 560)
    : Math.max(3.12, clamp(parseFloat(t.height) || (+t['building:levels'] || 1) * 3.18 + 0.24, 2.4, 560));

export function builtFeature(f) {
  const t = f.tags;
  return !!(
    f.structure ||
    t.building ||
    t.entrance ||
    t.bridge ||
    t.railway ||
    t.highway ||
    t.leisure === 'garden' ||
    t.man_made === 'pier' ||
    t.barrier === 'retaining_wall'
  );
}

// A pair of endpoints is kept in world space. Clipping or noding a stair
// cannot put its new start back at the bottom of the original flight.
export function structureAt(structure, p, ground) {
  if (!structure) return ground;
  // An elevated street or a guideway can bend many times. Retain its
  // original survey even when the displayed feature is a short fragment.
  if (structure.path) {
    const { path, heights } = structure;
    let best = Infinity,
      y = heights[0];
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1],
        b = path[i],
        axis = sub(b, a);
      const t = clamp(dot(sub(p, a), axis) / (dot(axis, axis) || 1));
      const d = dist2(p, lerp(a, b, t));
      if (d < best) {
        best = d;
        y = mix(heights[i - 1], heights[i], t);
        if (d < 1e-12) break;
      }
    }
    return y;
  }
  if (structure.end == null) return structure.start;
  const axis = sub(structure.b, structure.a);
  const t = clamp(dot(sub(p, structure.a), axis) / (dot(axis, axis) || 1));
  return mix(structure.start, structure.end, t);
}

// Floor as a function of position along the fall line. The middle strip is
// a clear stair with a wall on either side. Collision uses a smooth ramp.
export function splitFloor(s, p) {
  const d = dot(sub(p, s.origin), normal(s.u));
  return mix(s.front, s.rear, clamp((d - s.start) / (s.end - s.start)));
}

function streetOffset(t) {
  if (t.layer != null && Number.isFinite(+t.layer)) return +t.layer * (t.railway ? 6 : 4.8);
  if (t.tunnel || t.location === 'underground') return -4.8;
  if (t.bridge) return 4.8;
  return 0;
}

export function elevationProfile(grade, f, index) {
  if (!f?.p?.length || !f.tags) throw new TypeError('Expected an Elsewhere feature');
  const t = f.tags,
    isHouse = f.kind === 'area' && !!t.building;
  const parent = t.entrance && index?.get(f.entranceFor ?? f.id.replace(/\/door$/, ''));
  const owner = isHouse ? f : parent?.tags.building ? parent : null;
  const base = owner ? grade.floor(owner, index) + floorFinish : null;
  const offset = streetOffset(t);
  const samples = [];
  const sample = (p, metres) => {
    const ground = grade.height(...p);
    const structure = f.structure
      ? structureAt(f.structure, p, ground)
      : owner?.split
        ? splitFloor(owner.split, p)
        : (base ?? ground + offset);
    samples.push({ p, ground, structure, ...(metres != null && { metres }) });
  };
  if (f.kind === 'line') {
    // Sample the centre of a two-vertex bridge too. Bound work on trunk
    // roads while keeping every original vertex and both ends of ramps.
    let s = 0;
    const step = Math.max(12, length(f.p) / 256);
    sample(f.p[0], 0);
    for (let k = 1; k < f.p.length; k++) {
      const a = f.p[k - 1],
        b = f.p[k],
        span = dist(a, b);
      const count = Math.max(1, Math.ceil(span / step), t.bridge || t.tunnel ? 2 : 1);
      for (let j = 1; j <= count; j++) {
        sample(j === count ? b : lerp(a, b, j / count), s + (span * j) / count);
      }
      s += span;
    }
    // Legacy bridge and tunnel tags have a stacking order, but no design
    // survey. Blend their estimated clearance to grade at each abutment.
    if (offset && !f.structure && (t.bridge || t.tunnel) && !t.railway) {
      for (const q of samples)
        q.structure = q.ground + offset * clamp(Math.min(q.metres, s - q.metres) / Math.min(60, s / 2 || 1));
    }
  } else for (const p of f.p) sample(p);
  const first = samples[0];
  const ground = isHouse ? grade.height(...centroid(f.p)) : first.ground;
  const height = isHouse ? buildingHeight(t) : 0;
  return {
    ground,
    structure: f.structure ? first.structure : (base ?? first.structure),
    ...(isHouse && { height, top: (f.split?.rear ?? base) + height }),
    ...(f.split && { split: f.split }),
    samples,
    estimated: !f.structure && !owner?.split && offset !== 0
  };
}
