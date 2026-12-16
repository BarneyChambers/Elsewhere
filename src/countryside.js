// Soil-covered divides and shallow convergent valleys of the lower country.
// Width and susceptibility vary over a district. Every scale inherits the
// same warped direction of strike. Analytic profiles approximate differential
// weathering and incision, without an iterative erosion solve.
import { clamp, noise, roll, contains, centerBox, segDist2 } from './math.js';
import { climatePoint } from './relief.js';
import { landformShape } from './landform-math.js';
import { coastalCeiling } from './geography.js';
import { rivers } from './drainage.js';
import { findSites } from './network.js';
import { formationsIn } from './landforms.js';
import { karstIn } from './karst.js';
import { canyonIn } from './canyons.js';
import { damsIn } from './hydropower.js';
import { waterscapesIn } from './waterscapes.js';
import { ghostTownsIn } from './ghost.js';
import { utilitiesIn } from './utilities.js';

function hillEase(x) {
  const s = clamp(x);
  return s * s * (3 - 2 * s);
}

// The divide has a rounded crest. A narrow notch beneath it grows into a
// wider footslope as the soil approaches the valley floor.
function divideProfile(v, rounding) {
  const d = Math.sqrt(v * v + rounding);
  return (d - Math.sqrt(rounding)) / (Math.sqrt(1 + rounding) - Math.sqrt(rounding));
}

function lowlandShape(w, x, y, moisture) {
  const s = w.s;
  // A world-fixed bedding direction and a second oblique set of folds.
  // Rotate world positions only once. Slowly varying the *angle* itself
  // would increase the gradient without bound far from the world origin.
  const a = roll(s, 8331) * Math.PI,
    c = Math.cos(a),
    d = Math.sin(a);
  const east = x * c + y * d,
    south = y * c - x * d;
  const framework = noise(s + 8311, east / 9310 + 4.17, south / 6800 - 8.53);
  const transport = hillEase(
    0.51 + 1.37 * noise(s + 8312, (east + south * 0.31) / 5160, (south - east * 0.31) / 7210)
  );
  const wet = hillEase((moisture - 0.19) / 0.52);
  const district = 0.23 + 0.51 * hillEase((framework + 0.72) / 1.08) + 0.56 * transport;
  const along = south + 371 * noise(s + 8313, east / 2360, south / 3200);
  const across =
    east + 498 * noise(s + 8314, along / 2460, east / 3310) + 83 * noise(s + 8315, along / 780, east / 1090);
  const warp = across + 44 * noise(s + 8316, across / 650, along / 438);
  // Interference between dipping beds produces saddles and alternating
  // long and short spurs. A partly eroded bed can end within a district.
  const strand = Math.sin(across * 0.00159 + roll(s, 8332) * 6.28);
  const cross = Math.sin(along * 0.00127 + across * 0.00072 + roll(s, 8333) * 6.28);
  const flexure = 0.68 * strand + 0.32 * cross;
  const divide = divideProfile(flexure, 0.078 - 0.041 * wet);
  const shoulder = Math.sin(warp * 0.00338 + along * 0.00118 + roll(s, 8334) * 6.28);
  const nose = Math.sin(along * 0.0039 - warp * 0.00163 + roll(s, 8335) * 6.28);
  const foot = 0.53 * shoulder + 0.47 * nose;
  // Tributary hollows lengthen on the flanks. The high and low ends
  // flatten, maintaining broader crests and gentler valley bottoms.
  const lower = 1 - hillEase(divide * 1.46);
  const flanks = 1 - (2 * divide - 1) ** 2;
  const outlet = warp * 0.0033 + along * 0.00591 + 0.53 * foot + roll(s, 8336) * 6.28;
  const notch = divideProfile(Math.sin(outlet), 0.083 - 0.05 * wet);
  const scour = (1 - notch) * (1 - notch) * (0.18 + 0.82 * flanks);
  const main = 57 * divide + 17 * foot + 9 * lower * foot - 8.6 * scour + 3.6;
  const bench = noise(s + 8317, warp / 283, along / 228);
  const folds = noise(s + 8318, (warp + along * 0.7) / 131, (along - warp * 0.7) / 213);
  const saddle = (4.27 * bench + 1.89 * folds) * (0.56 + 0.44 * flanks);
  return district * (main + saddle);
}

// Clearance controls cover a 6.1 km district. Resolve bank distances in
// batches along the actual channel polylines. Include the full influence of
// every segment on both sides of a crop and both ends of a tributary.
const hillCount = 32,
  hillStep = 192,
  hillSpan = hillCount * hillStep,
  hillHalo = 1296;
function valleyMargins(w, bounds, x0, y0) {
  const mask = new Float64Array(hillCount * hillCount).fill(1);
  function visit(a, b, radius, width) {
    const reach = radius + width;
    const l = Math.max(0, Math.ceil((Math.min(a[0], b[0]) - reach - x0) / hillStep));
    const r = Math.min(hillCount - 1, Math.floor((Math.max(a[0], b[0]) + reach - x0) / hillStep));
    const t = Math.max(0, Math.ceil((Math.min(a[1], b[1]) - reach - y0) / hillStep));
    const end = Math.min(hillCount - 1, Math.floor((Math.max(a[1], b[1]) + reach - y0) / hillStep));
    for (let j = t; j <= end; j++)
      for (let i = l; i <= r; i++) {
        const k = j * hillCount + i;
        if (!mask[k]) continue;
        const metres = Math.sqrt(segDist2([x0 + i * hillStep, y0 + j * hillStep], a, b));
        mask[k] = Math.min(mask[k], hillEase((metres - radius) / width));
      }
  }
  for (const f of rivers(w, bounds, 16)) {
    const lake = f.kind === 'area' && f.tags.water === 'lake';
    if (!lake && (f.kind !== 'line' || !f.tags.waterway)) continue;
    const stream = f.tags.waterway === 'stream';
    const width = stream ? 563 : 786;
    for (let k = 1; k < f.p.length; k++) {
      const bank = Math.max(f.widths?.[k - 1] ?? 0, f.widths?.[k] ?? 0, +f.tags.width || 0) / 2;
      visit(f.p[k - 1], f.p[k], 224 + Math.min(bank, 244), width);
    }
    if (lake) {
      visit(f.p.at(-1), f.p[0], 224, width);
      for (let j = 0; j < hillCount; j++)
        for (let i = 0; i < hillCount; i++) {
          const k = j * hillCount + i;
          if (mask[k] && contains([x0 + i * hillStep, y0 + j * hillStep], f.p)) mask[k] = 0;
        }
    }
  }
  return mask;
}
function hillDistrict(w, u, v) {
  const x0 = u * hillSpan,
    y0 = v * hillSpan,
    c = [x0 + hillSpan / 2, y0 + hillSpan / 2],
    b = centerBox(c, hillSpan / 2 + hillHalo);
  // Keep planned streets and quays anchored. No height or parcel query
  // is necessary to compute a town's outer margin.
  const towns = findSites(w, centerBox(c, 9700))
    .filter(p => p.t !== 0)
    .concat(findSites(w, centerBox(c, 44600), 0))
    .map(s => {
      const radius = s.extent ?? s.r;
      const apron = s.coast ? (radius < 600 ? 720 : 1680) : clamp(0.068 * radius, 70, 640);
      return { p: s.p, r: radius + apron };
    })
    .filter(s => Math.hypot(c[0] - s.p[0], c[1] - s.p[1]) < s.r + hillSpan * 0.71 + 720);
  const buffers = [
    ...formationsIn(w, b),
    ...karstIn(w, b),
    ...canyonIn(w, b),
    ...damsIn(w, b),
    ...waterscapesIn(w, b),
    ...ghostTownsIn(w, b),
    ...utilitiesIn(w, b)
  ].map(site => site.box);
  return {
    mask: valleyMargins(w, b, x0, y0),
    towns,
    buffers,
    heights: new Float64Array(hillCount * hillCount).fill(NaN)
  };
}
function hillControl(w, x, y, gain, zone) {
  if (!gain) return 0;
  const regional = climatePoint(w, x, y, {});
  gain *= (1 - hillEase((regional.height - 545) / 624)) * hillEase((regional.wet - 0.18) / 0.21);
  gain *= hillEase((regional.heat - 0.11) / 0.16);
  if (!gain) return 0;
  gain *= hillEase((coastalCeiling(w, x, y, 215) - 49) / 152);
  if (!gain) return 0;
  let distance = Infinity;
  for (const site of zone.towns) distance = Math.min(distance, Math.hypot(x - site.p[0], y - site.p[1]) - site.r);
  gain *= hillEase(distance / 707);
  if (!gain) return 0;
  let clearance = Infinity;
  for (const [x0, y0, x1, y1] of zone.buffers)
    clearance = Math.min(clearance, Math.hypot(Math.max(0, x0 - x, x - x1), Math.max(0, y0 - y, y - y1)));
  gain *= hillEase((clearance - 226) / 792);
  if (!gain) return 0;
  const raw = lowlandShape(w, x, y, regional.wet);
  // Thick mantles round off high local divides before interpolation.
  return gain * 77 * Math.tanh(raw / 77);
}
function taperHills(h, rise) {
  if (!rise || h < 8 || h > 1340) return 0;
  return Math.max(-0.56 * h, rise * hillEase((h - 8) / 46) * (1 - hillEase((h - 1160) / 180)));
}
export class Lowlands {
  constructor(w, blend) {
    this.w = w;
    this.blend = blend;
    this.zones = new Map();
  }
  clear() {
    this.zones.clear();
    this.last = null;
  }
  knot(i, j) {
    const u = Math.floor(i / hillCount),
      v = Math.floor(j / hillCount);
    let zone = this.last;
    if (!zone || this.u !== u || this.v !== v) {
      const key = u + ':' + v;
      zone = this.zones.get(key);
      if (!zone) {
        if (this.zones.size >= 32) this.zones.delete(this.zones.keys().next().value);
        zone = hillDistrict(this.w, u, v);
        this.zones.set(key, zone);
      }
      this.u = u;
      this.v = v;
      this.last = zone;
    }
    const k = (j - v * hillCount) * hillCount + i - u * hillCount;
    const heights = zone.heights;
    if (Number.isNaN(heights[k])) heights[k] = hillControl(this.w, i * hillStep, j * hillStep, zone.mask[k], zone);
    return heights[k];
  }
  at(x, y, h) {
    if (h < 8 || h > 1340) return 0;
    const a = x / hillStep,
      b = y / hillStep,
      i = Math.floor(a),
      j = Math.floor(b),
      t = a - i,
      blend = this.blend;
    const row = k => blend(this.knot(i - 1, k), this.knot(i, k), this.knot(i + 1, k), this.knot(i + 2, k), t);
    return taperHills(h, blend(row(j - 1), row(j), row(j + 1), row(j + 2), b - j));
  }
  // Rasterise the same separable spline horizontally once per control
  // row. A sub-metre pixel does not warrant sixteen new world lookups.
  raster(x0, y0, n, step) {
    const offset = y0 / hillStep,
      top = Math.floor(offset) - 1;
    const width = n + 1,
      count = Math.floor(offset + (n * step) / hillStep) - top + 3;
    const buf = new Float64Array(count * width);
    const blend = this.blend;
    for (let k = 0; k < count; k++) {
      const j = top + k;
      for (let x = 0; x < width; x++) {
        const phase = (x0 + x * step) / hillStep,
          i = Math.floor(phase);
        buf[k * width + x] = blend(
          this.knot(i - 1, j),
          this.knot(i, j),
          this.knot(i + 1, j),
          this.knot(i + 2, j),
          phase - i
        );
      }
    }
    return (x, y, h) => {
      const phase = (y0 + (y + 1) * step) / hillStep,
        j = Math.floor(phase);
      const k = (j - top - 1) * width + x + 1;
      return taperHills(h, blend(buf[k], buf[k + width], buf[k + 2 * width], buf[k + 3 * width], phase - j));
    };
  }
}

// Terrain positions use the measured surface, including any existing
// earthworks. Interpret the curvature at a hill-slope scale and the local
// gradient over a shorter walking transect. These are observations, not
// independent feature placements.
export function hillsideAt(w, x, y) {
  if (!Number.isFinite(x) || !Number.isFinite(y)) throw new TypeError('Expected finite coordinates');
  const t = w.terrainAt(x, y);
  if (t.ocean || t.water || t.formation || t.island || t.canyon || t.karst || t.polder) return null;
  if (Math.abs(w.grade.lowlands.at(x, y, t.elevation)) < 0.06) return null;
  const sample = (x, y) => w.groundAt(x, y);
  const hill = landformShape(sample, x, y, 164);
  const local = landformShape(sample, x, y, 26);
  const rise = -(hill.profile + hill.across) * 164 * 164 * 0.25;
  const slope = hill.slope;
  const profile = hill.profile,
    across = hill.across;
  const part =
    slope < 0.034 && profile * across < -0.000000022
      ? 'saddle'
      : slope < 0.038 && rise > 3.5
        ? 'ridge'
        : slope < 0.03 && rise < -3
          ? 'valley floor'
          : across < -0.00021 && rise > 1.27
            ? 'spur'
            : across > 0.00021 && rise < -1.27
              ? 'hollow'
              : profile < -0.00019
                ? 'shoulder'
                : profile > 0.00019
                  ? 'footslope'
                  : slope < 0.019
                    ? 'plain'
                    : 'backslope';
  return {
    ...local,
    position: part,
    relative: rise,
    regionalSlope: slope,
    profileCurvature: profile,
    planCurvature: across,
    radius: 164
  };
}
