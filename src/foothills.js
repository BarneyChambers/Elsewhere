// A middle scale between continental climate and the 16 m street survey.
// Keep it downstream of settlement, drainage and road layout. They choose
// their XY sites before either client asks for the finished ground.
import { clamp, noise, roll, centerBox, segDist2, contains } from './math.js';
import { climatePoint } from './relief.js';
import { coastalCeiling } from './geography.js';
import { rivers } from './drainage.js';
import { transport } from './network.js';
import { facilitiesIn } from './facilities.js';
import { formationsIn } from './landforms.js';
import { karstIn } from './karst.js';
import { canyonIn } from './canyons.js';
import { waterscapesIn } from './waterscapes.js';
import { damsIn } from './hydropower.js';
import { ghostTownsIn } from './ghost.js';
import { utilitiesIn } from './utilities.js';
import { weathering } from './weathering.js';

const hillPitch = 128, hillSide = 32, hillWidth = hillPitch * hillSide;
const wearPitch = 32, wearSide = hillWidth / wearPitch;
const hillPeak = 176, hillFallRate = 0.156;
function hillFade(x) {
  const t = clamp(x);
  return t * t * (3 - 2 * t);
}

// Fold two oblique families of beds through the same bends. Longer waves
// control where ridges die away, shorter ones divide their shoulders into
// spurs. The fixed rotation matters millions of metres from the origin.
function hillShape(field, x, y, climate) {
  const { seed: s, c, d } = field;
  const u = x * c + y * d, v = y * c - x * d;
  const a = u + 390 * noise(s + 1, u / 2960, v / 1910) + 74 * noise(s + 2, u / 910, v / 680);
  const b = v + 315 * noise(s + 3, a / 1900, v / 2860);
  const province = noise(s + 4, a / 8600, b / 6730);
  const strength = 0.48 + 0.70 * hillFade(0.57 + 0.88 * province + 0.43 * noise(s + 5, b / 3180, a / 4190));
  const spine = Math.sin(a / 528 + 1.27 * noise(s + 6, a / 2540, b / 1610));
  const cross = Math.sin(b / 631 - a / 891 + noise(s + 7, b / 1580, a / 1440));
  const divide = 0.63 * spine + 0.37 * cross;
  const arm = noise(s + 8, (b + 0.43 * a) / 544, (a - 0.43 * b) / 848);
  const toe = noise(s + 9, b / 278, a / 370);
  const cut = noise(s + 10, (b - 0.38 * a) / 376, (a + 0.38 * b) / 707);
  const hollow = (1 - Math.abs(cut)) ** 3 * (0.4 + 0.6 * clamp(climate.wet));
  // Rounded valley bottoms, with the most incision on the midslope.
  const t = hillFade(0.48 + 0.53 * divide + 0.13 * arm);
  const rise = 9 + 138 * t + 17 * arm + 9 * toe - 69 * hollow * t * (1 - t);
  return clamp(strength * rise, 0, hillPeak);
}

// Rasterise channel constraints once per block. Protect all control points
// within the combined support of the two cubic filters, even when a stream
// threads between knots. An extra halo captures features across the edge.
function hillCorridors(w, box, x0, y0) {
  const limits = new Float32Array(hillSide ** 2).fill(1);
  // One byte per 32 m node. The extra row and column make a sample
  // independent of which of the two adjoining blocks is resident.
  const wear = new Uint8Array((wearSide + 1) ** 2).fill(255);
  function reserve(p, q, radius) {
    const reach = radius + 112;
    const left = Math.max(0, Math.ceil((Math.min(p[0], q[0]) - x0 - reach) / wearPitch));
    const right = Math.min(wearSide, Math.floor((Math.max(p[0], q[0]) - x0 + reach) / wearPitch));
    const top = Math.max(0, Math.ceil((Math.min(p[1], q[1]) - y0 - reach) / wearPitch));
    const bottom = Math.min(wearSide, Math.floor((Math.max(p[1], q[1]) - y0 + reach) / wearPitch));
    for (let j = top; j <= bottom; j++) for (let i = left; i <= right; i++) {
      const k = j * (wearSide + 1) + i;
      if (!wear[k]) continue;
      const d = segDist2([x0 + i * wearPitch, y0 + j * wearPitch], p, q);
      if (d < reach * reach)
        wear[k] = Math.min(wear[k], Math.round(255 * hillFade((Math.sqrt(d) - radius) / 112)));
    }
  }
  function edge(p, q, width, road = 0) {
    // The interpolated mask and the 16 m cubic together can reach
    // just over 90 m from the centreline, even on a diagonal.
    reserve(p, q, width + (road ? 98 : 120));
    const r = road ? 740 : width + 410;
    const left = Math.max(0, Math.ceil((Math.min(p[0], q[0]) - x0 - r) / hillPitch));
    const right = Math.min(hillSide - 1, Math.floor((Math.max(p[0], q[0]) - x0 + r) / hillPitch));
    const top = Math.max(0, Math.ceil((Math.min(p[1], q[1]) - y0 - r) / hillPitch));
    const bottom = Math.min(hillSide - 1, Math.floor((Math.max(p[1], q[1]) - y0 + r) / hillPitch));
    for (let j = top; j <= bottom; j++) for (let i = left; i <= right; i++) {
      const k = j * hillSide + i;
      if (!limits[k]) continue;
      const d = segDist2([x0 + i * hillPitch, y0 + j * hillPitch], p, q);
      if (d <= r * r) {
        const gain = road ? road + (1 - road) * hillFade((Math.sqrt(d) - 125) / (r - 125)) : 0;
        limits[k] = Math.min(limits[k], gain);
      }
    }
  }
  for (const f of rivers(w, box, 16)) {
    const lake = f.kind === 'area' && f.tags.water === 'lake';
    if (!lake && (f.kind !== 'line' || !f.tags.waterway)) continue;
    for (let k = 1; k < f.p.length; k++) {
      const width = Math.max(+f.tags.width || 0, f.widths?.[k - 1] || 0, f.widths?.[k] || 0);
      edge(f.p[k - 1], f.p[k], Math.min(300, width / 2));
    }
    if (!lake) continue;
    edge(f.p.at(-1), f.p[0], 0);
    for (let j = 0; j < hillSide; j++) for (let i = 0; i < hillSide; i++)
      if (contains([x0 + i * hillPitch, y0 + j * hillPitch], f.p)) limits[j * hillSide + i] = 0;
  }
  // Keep the shoulders of through routes lower than the surrounding
  // divides. Use the uncut alignment, before bridges or street clips.
  // Crossings take the gentler of the two grades in either query order.
  for (const f of transport(w, box)) {
    const gain = f.tags.railway ? 0.09 : f.tier === 0 ? 0.15 : f.tier === 1 ? 0.31 : 0.42;
    for (let k = 1; k < f.p.length; k++) edge(f.p[k - 1], f.p[k], 0, gain);
  }
  return { corridors: limits, wear };
}

function hillBlock(w, i, j) {
  const x = i * hillWidth, y = j * hillWidth;
  const centre = [x + hillWidth / 2, y + hillWidth / 2];
  const box = centerBox(centre, hillWidth / 2 + 768);
  const fixed = [...formationsIn(w, box), ...karstIn(w, box), ...canyonIn(w, box), ...waterscapesIn(w, box),
    ...damsIn(w, box), ...ghostTownsIn(w, box), ...utilitiesIn(w, box),
    ...facilitiesIn(w, box).filter(site => site.aviation)].map(site => site.box);
  return {
    i, j, fixed, towns: w.grade.towns(...centre), ...hillCorridors(w, box, x, y),
    raw: new Float32Array(hillSide ** 2).fill(NaN),
    heights: new Float32Array(hillSide ** 2).fill(NaN)
  };
}

// Only lower a ridge if a nearby valley, quay, street or surveyed work
// requires it. The minimum of cones is slope limited, irrespective of
// mask shape or evaluation order. Beyond this finite radius every cone
// exceeds the largest possible rise. Visit the nearest constraints first.
const hillOffsets = [];
const hillRadius = Math.ceil(hillPeak / (hillFallRate * hillPitch));
for (let j = -hillRadius; j <= hillRadius; j++)
  for (let i = -hillRadius; i <= hillRadius; i++) {
    const fall = Math.hypot(i, j) * hillFallRate * hillPitch;
    if (fall && fall < hillPeak) hillOffsets.push({ i, j, fall });
  }
hillOffsets.sort((a, b) => a.fall - b.fall);

export class Foothills {
  constructor(w, spline, blend) {
    this.w = w;
    this.spline = spline;
    this.blend = blend;
    this.seed = w.s + 6257;
    const a = roll(this.seed) * Math.PI;
    this.c = Math.cos(a);
    this.d = Math.sin(a);
    this.blocks = new Map();
    this.control = (i, j) => this.knot(i, j);
  }
  block(i, j) {
    const u = Math.floor(i / hillSide), v = Math.floor(j / hillSide);
    if (this.last?.i === u && this.last.j === v) return this.last;
    const key = u + ':' + v;
    let block = this.blocks.get(key);
    if (!block) {
      block = hillBlock(this.w, u, v);
      if (this.blocks.size >= 48) this.blocks.delete(this.blocks.keys().next().value);
      this.blocks.set(key, block);
    }
    return this.last = block;
  }
  clear() {
    this.blocks.clear();
    this.last = null;
  }
  rise(x, y, block, k) {
    if (!block.corridors[k]) return 0;
    for (const [a, b, c, d] of block.fixed)
      if (x >= a - 410 && x <= c + 410 && y >= b - 410 && y <= d + 410) return 0;
    let gain = 1;
    for (const town of block.towns) {
      const r = town.r, d = Math.hypot(x - town.p[0], y - town.p[1]);
      if (town.port) {
        if (d < r + (r < 600 ? 720 : 1680)) return 0;
      } else {
        // Keep station and civic cores on their original contours. The
        // development extent includes many kilometres of open farmland.
        const core = clamp(0.21 * r, 140, 1250);
        const streets = hillFade((d - core) / clamp(0.60 * r, 1150, 3600));
        const open = hillFade((d - 0.74 * r) / clamp(0.32 * r, 1320, 0.26 * r + 1600));
        const t = streets * (r > 10000 ? 0.20 + 0.8 * open : 0.46 + 0.54 * open);
        gain = Math.min(gain, t);
      }
    }
    if (!gain) return 0;
    const climate = climatePoint(this.w, x, y, {});
    gain *= 1 - hillFade((climate.height - 680) / 550);
    if (!gain) return 0;
    gain *= hillFade((coastalCeiling(this.w, x, y, 195) - 48) / 146);
    return gain ? Math.min(gain, block.corridors[k]) * hillShape(this, x, y, climate) : 0;
  }
  raw(i, j, block) {
    const k = (j - block.j * hillSide) * hillSide + i - block.i * hillSide;
    if (Number.isNaN(block.raw[k])) block.raw[k] = this.rise(i * hillPitch, j * hillPitch, block, k);
    return block.raw[k];
  }
  knot(i, j) {
    const block = this.block(i, j);
    const k = (j - block.j * hillSide) * hillSide + i - block.i * hillSide;
    if (Number.isNaN(block.heights[k])) {
      let h = this.raw(i, j, block);
      for (const q of hillOffsets) {
        if (q.fall >= h) break;
        const a = i + q.i, b = j + q.j;
        h = Math.min(h, this.raw(a, b, this.block(a, b)) + q.fall);
      }
      block.heights[k] = h;
    }
    return block.heights[k];
  }
  at(x, y) {
    return this.spline(this.control, x, y, hillPitch);
  }
  // Final street-scale relief, downstream of all route and site choices.
  // Evaluate at the same 16 m knots as the terrain under the player's
  // feet. The atlas hillshade also samples this field at local zooms.
  weather(x, y, h, wet, heat) {
    let gain = hillFade((h - 16) / 54) * hillFade((1500 - h) / 250);
    if (!gain) return 0;
    const block = this.block(Math.floor(x / hillPitch), Math.floor(y / hillPitch));
    const a = (x - block.i * hillWidth) / wearPitch, b = (y - block.j * hillWidth) / wearPitch;
    const i = Math.floor(a), j = Math.floor(b), k = i + j * (wearSide + 1);
    const u = a - i, v = b - j, m = block.wear;
    gain *= ((m[k] * (1 - u) + m[k + 1] * u) * (1 - v) +
      (m[k + wearSide + 1] * (1 - u) + m[k + wearSide + 2] * u) * v) / 255;
    if (!gain) return 0;
    for (const [l, t, r, d] of block.fixed)
      gain = Math.min(gain, hillFade((Math.max(l - x, x - r, t - y, y - d) - 64) / 144));
    let open = 1;
    for (const town of block.towns) {
      const r = town.r, distance = Math.hypot(x - town.p[0], y - town.p[1]);
      const core = town.port ? r + (r < 600 ? 720 : 1300) : r * (r < 1300 ? 1 : 0.41);
      const ramp = town.port ? 350 : clamp(r * 0.42, 360, 3300);
      gain = Math.min(gain, hillFade((distance - core) / ramp));
      open = Math.min(open, hillFade((distance - r) / 480));
    }
    if (!gain) return 0;
    const dry = hillFade((0.33 - wet) / 0.12) * hillFade((heat - 0.16) / 0.25);
    const exposed = Math.max(dry, hillFade((0.29 - heat) / 0.18), hillFade((h - 540) / 630));
    // Cultivated belts have already been graded and carry the long
    // lowland folds. Outside them the mantle can break into scarps.
    gain *= 0.18 + 0.82 * Math.max(open, dry);
    const f = weathering(this.w.s, x, y, this.wearSample ??= {});
    const relief = (2.1 + 5.2 * exposed) * f.bench + (0.65 + 0.84 * exposed) * f.stone -
      (1.8 + 2.4 * exposed) * f.wash + 5.7 * dry * f.dune;
    return gain * relief;
  }
  // Atlas hillshade has a one-pixel border for its gradient. Evaluate
  // horizontal rows only once, including the four controls of each cubic.
  raster(x0, y0, n, step) {
    const columns = n + 1;
    const first = Math.floor(x0 / hillPitch) - 1, top = Math.floor(y0 / hillPitch) - 1;
    const width = Math.floor((x0 + n * step) / hillPitch) - first + 3;
    const height = Math.floor((y0 + n * step) / hillPitch) - top + 3;
    const row = new Float64Array(width), rows = new Float64Array(height * columns);
    const blend = this.blend;
    for (let j = 0; j < height; j++) {
      for (let i = 0; i < width; i++) row[i] = this.knot(first + i, top + j);
      for (let i = 0; i <= n; i++) {
        const a = (x0 + i * step) / hillPitch, b = Math.floor(a), k = b - first - 1;
        rows[j * columns + i] = blend(row[k], row[k + 1], row[k + 2], row[k + 3], a - b);
      }
    }
    return (i, j) => {
      const a = (y0 + j * step) / hillPitch, b = Math.floor(a), k = (b - top - 1) * columns + i;
      return blend(rows[k], rows[k + columns], rows[k + 2 * columns], rows[k + 3 * columns], a - b);
    };
  }
}
