import { formationsIn, formationSample } from './landforms.js';
import { crustalDeflection } from './tectonics.js';
import { islandSample } from './isles.js';
import { karstHeight, karstIn } from './karst.js';
import { waterscapesIn, sampleWaterscape } from './waterscapes.js';
import { canyonHeight, canyonIn } from './canyons.js';
// Climate fields are evaluated in world metres. The raster uses one shared
// sample grid for each resolution and a one-sample halo for slope shading.
import { clamp, noise, gridHash, roll, eachCell, mix, pad, inside, add, dir, pick, point, TAU } from './math.js';
import { languageAt, languages } from './languages.js';
import { continentalField, capeAxis, coastalWater, coastalCeiling } from './geography.js';
export const biomePalette = {
  ice: ['Permanent ice', '#fcfdff'],
  alpine: ['Alpine rock', '#e1deda'],
  tundra: ['Tundra', '#dce4dc'],
  taiga: ['Boreal forest', '#a4d7c8'],
  forest: ['Temperate forest', '#9ad6af'],
  grass: ['Grassland', '#cce9c7'],
  steppe: ['Steppe', '#e7e5ce'],
  desert: ['Desert', '#f5e8d4'],
  dunes: ['Sand desert', '#f8efdF'],
  savanna: ['Savanna', '#e4e8bc'],
  rainforest: ['Rainforest', '#87d5b3'],
  scrub: ['Dry scrub', '#e5e7d2'],
  upland: ['Highland', '#c7d9ba'],
  wetland: ['Wet lowland', '#abe2d4'],
  pond: ['Pond', '#aad3df'],
  lake: ['Lake', '#aad3df'],
  ocean: ['Open water', '#95cfe0']
};
const biomeRGB = Object.fromEntries(
  Object.entries(biomePalette).map(([k, [, hex]]) => [k, [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16))])
);
function easeRange(lo, hi, x) {
  const u = clamp((x - lo) / (hi - lo));
  return u * u * (3 - 2 * u);
}
function mountainHeight(w, x, y, ux, vy, ridge, regional, fine, climate) {
  const s = w.s,
    broad = noise(s + 8807, x / 1340000, y / 921000);
  let belt = 1 - easeRange(0.037, 0.447, Math.abs(noise(s + 208, ux / 742000, vy / 1430000)));
  belt *= easeRange(-0.48, 0.45, noise(s + 894, x / 1140000, y / 1020000));
  const e = w.earth.cape,
    dx = x - e.p[0],
    dy = y - e.p[1];
  if (Math.abs(dx) < 1980000 && Math.abs(dy) < 1810000) {
    const u = dx * e.u[0] + dy * e.u[1],
      v = dx * e.v[0] + dy * e.v[1];
    if (v > -210000 && v < e.len + 75000) {
      const spine = capeAxis(e, clamp(v, 0, e.len)) + regional * e.w * 0.29;
      const cross = Math.abs(u - spine) / e.w;
      belt = Math.max(
        belt,
        (1 - easeRange(0.015, 0.9, cross)) *
          0.82 *
          easeRange(-209000, 0, v) *
          (1 - easeRange(e.len - 20000, e.len + 75000, v))
      );
    }
  }
  if (climate) climate.range = belt;
  const fold = 1 - Math.abs(noise(s + 210, ux / 100200, vy / 213000));
  const crease = 1 - Math.abs(noise(s + 219, ux / 7600, vy / 17000));
  const ramp = Math.max(0, 0.255 + 0.38 * broad + 0.27 * regional);
  let h =
    76 +
    940 * ramp * ramp +
    (0.75 + regional * 0.26) *
      belt *
      (371 + 2320 * fold * fold + 1450 * ridge * ridge * ridge + 665 * crease * crease * crease * crease);
  h += 57 * crease + 36 * fine;
  return h;
}
export function climatePoint(w, x, y, out) {
  const s = w.s;
  const home = easeRange(46000, 277000, Math.sqrt(x * x + y * y));
  const bp = w.earth.bay.p;
  const bay = easeRange(28000, 110000, Math.sqrt((x - bp[0]) ** 2 + (y - bp[1]) ** 2));
  const weight = home * bay;
  const wx = x + noise(s + 159, x / 340000, y / 400000) * 99400 + noise(s + 196, x / 92500, y / 118000) * 20300;
  const wy = y + noise(s + 163, y / 445000, x / 450000) * 114900 + noise(s + 199, x / 135000, y / 83000) * 25500;
  const ux = wx + 0.57 * wy,
    vy = wy - 0.57 * wx;
  const ridge = 1 - Math.abs(noise(s + 211, ux / 30700, vy / 78000));
  const fine = noise(s + 273, x / 3540, y / 3890);
  // At the centre of either lowland, the mountain and rain-shadow fields
  // have zero weight. Keep the exact original blend through the foothills.
  let h = 112 + 47 * fine + 69 * ridge;
  if (!weight && !out) return h;
  const regional = noise(s + 8808, x / 348000, y / 193000);
  if (weight) h = mix(h, mountainHeight(w, x, y, ux, vy, ridge, regional, fine, out), weight);
  // Existing basin elevations are the inherited structure. Only the
  // exposed orogen and former ice caps take a new vertical load. Keep
  // the lowlands that locate established towns and junctions fixed.
  if (!out && h <= 900) return h;
  const continental = noise(s + 1937, x / 2680000, y / 1640000);
  const lat = (y + continental * 741000 + noise(s + 127, x / 912000, y / 606000) * 187000) / 2920000;
  // Sun belts wander longitudinally and have no polar map boundary.
  const summer = Math.sin(lat),
    warm = 0.533 + 0.429 * summer;
  const response = weight * Math.max(easeRange(2640, 3540, h),
    easeRange(900, 1630, h) * easeRange(0.18, 0.095, warm));
  const flexure = response ? response * crustalDeflection(w, x, y) : 0;
  const deformation = flexure >= 0 ? flexure * (0.64 + 0.36 * ridge) : Math.max(-0.64 * h, flexure);
  h += deformation;
  if (!out) return h;
  out.deformation = deformation;
  const rain = noise(s + 1210, wx / 103000, wy / 88500);
  let wet = 0.62 + rain * 0.116;
  if (weight) {
    const wind = noise(s + 1209, wx / 716000, wy / 831000);
    const subtropical = Math.exp(-(((summer - 0.56) / 0.285) ** 2));
    const inland =
      0.553 +
      0.308 * wind -
      0.235 * subtropical +
      0.195 * continental +
      0.147 * regional +
      0.092 * rain +
      0.064 * noise(s + 1211, wx / 25700, wy / 33100) +
      0.044 * fine +
      Math.min(h / 18000, 0.12);
    wet = mix(wet, inland, weight);
  }
  let heat = warm - h / 6500 + regional * 0.058 + fine * 0.024 + 0.037 * rain;
  out.regionalHeat = heat;
  // At the boreal treeline, local shelter varies with the folds of the
  // hills and the prevailing wind. Keep the fine elevation field intact
  // but fade out its repeated grid orientation in the thermal correction.
  const margin = Math.abs(heat - 0.153);
  if (margin < 0.055) {
    const wind = noise(s + 275, (0.93 * x + 0.37 * y) / 3960, (0.93 * y - 0.37 * x) / 3590);
    const shelter = noise(s + 276, (0.65 * ux + 0.35 * x) / 3950, (0.65 * vy + 0.35 * y) / 4420);
    heat += (1 - easeRange(0.021, 0.055, margin)) * (wind * 0.012 + shelter * 0.014 - fine * 0.016);
  }
  const forest = wet + 0.106 * noise(s + 871, wx / 33700, wy / 39000) + 0.045 * ridge + 0.031 * fine;
  out.range = weight ? out.range * weight : 0;
  out.height = h;
  out.heat = heat;
  out.wet = wet;
  out.forest = forest;
  out.biome = climateBiome(out, heat);
  out.fine = fine;
  return out;
}
export function climateBiome({ height: h, forest, wet }, heat) {
  return heat < 0.046
    ? 'ice'
    : (h > 1960 && heat < 0.283) || h > 3070
      ? 'alpine'
      : heat < 0.153
        ? 'tundra'
        : heat < 0.323
          ? forest > 0.379
            ? 'taiga'
            : 'steppe'
          : wet < 0.151
            ? 'dunes'
            : wet < 0.245
              ? 'desert'
              : wet < 0.318
                ? 'scrub'
                : forest < 0.44
                  ? 'steppe'
                  : h > 1780
                    ? 'upland'
                    : heat > 0.707 && forest < 0.56
                      ? 'savanna'
                      : forest > 0.77 && heat > 0.687
                        ? 'rainforest'
                        : h < 167 && wet > 0.778
                          ? 'wetland'
                          : forest > 0.644
                            ? 'forest'
                            : 'grass';
}
// Shorter wavelengths only matter close to the ground. A crosswind field
// builds dune faces, while intersecting ridges break up exposed mountains.
function channelAxis(w, u, v) {
  return u + 317 * noise(w.s + 1550, v / 1070, u / 1730) + 78 * noise(w.s + 1549, v / 287, u / 340);
}

// Resolve shallow valleys even where whole-metre terrain samples lose
// them. Follow the same channels as the surrounding landscape, with a
// longer cross slope to avoid corrugating individual lots.
export function settlementFold(w, x, y) {
  const u = x * 0.857 + y * 0.515,
    v = y * 0.857 - x * 0.515;
  return 0.72 * noise(w.s + 1539, channelAxis(w, u, v) / 196, v / 380) +
    0.28 * noise(w.s + 1529, v / 245, u / 309);
}

function channelRelief(w, u, v, ridge, snow) {
  const channels = channelAxis(w, u, v);
  const main = 1 - Math.abs(noise(w.s + 1548, channels / 577, v / 1210));
  return (
    (3 + ridge * 137 + snow * 15) * main * main +
    (1.9 + ridge * 55 + snow * 6) * noise(w.s + 1539, channels / 196, v / 380)
  );
}
function groundHeight(w, x, y, a, step = 0) {
  const { height, wet, heat } = a;
  const ridge = clamp((height - 735) / 1480),
    sand = clamp((0.264 - wet) * 7) * clamp((heat - 0.235) * 11);
  const snow = clamp((0.18 - heat) * 6);
  let local = 0;
  const u = x * 0.857 + y * 0.515,
    v = y * 0.857 - x * 0.515;
  if (sand > 0) {
    const d = v + 383 * noise(w.s + 1477, u / 2917, v / 1160) + 97 * noise(w.s + 1482, u / 476, v / 580);
    const face = noise(w.s + 1493, u / 730, d / 283);
    local += sand * (31 * (1 - Math.abs(face)) ** 2 + 11 * noise(w.s + 1499, u / 301, d / 117));
  }
  local += channelRelief(w, u, v, ridge, snow);
  if (step < 78) local += (0.86 + ridge * 22 + snow * 2.5 + sand * 2.7) * noise(w.s + 1529, u / 71, v / 84);
  if (step < 27) local += (0.38 + ridge * 7.2 + snow * 1.7 + sand * 1.5) * noise(w.s + 1519, u / 29, v / 36);
  if (step < 10) local += (0.14 + ridge * 3.71 + snow * 0.52 + sand * 0.63) * noise(w.s + 1510, u / 11, v / 15);
  return Math.max(0, height + local);
}
// Round the join between the coastal limit and the inland terrain.
// Scale the shorter wavelengths with the underlying land so ridges
// survive on coast-facing hills and the sea meets zero elevation.
function taper(h, c, base) {
  if (c >= base * 1.35) return h;
  const cap = c <= base * 0.65 ? c : base - (1.35 * base - c) ** 2 / (1.4 * base);
  return (h * cap) / base;
}
// Skip sub-78 m surface texture when choosing passes. A broad pass ignores
// channels. Near the coast both passes use the same shore taper as the map.
export function passHeight(w, p, detail = true, coast = false, height = climatePoint(w, p[0], p[1], null)) {
  const x = p[0],
    y = p[1];
  const relief =
    detail && height > 735
      ? channelRelief(w, x * 0.857 + y * 0.515, y * 0.857 - x * 0.515, clamp((height - 735) / 1480), 0)
      : 0;
  if (!coast) return height + relief;
  const shore = coastalCeiling(w, x, y, 1.35 * height);
  return shore <= 0 ? -1 : taper(height + relief, shore, height);
}
export function naturalTerrain(w, x, y) {
  if (!Number.isFinite(x) || !Number.isFinite(y)) throw new TypeError('Expected world coordinates');
  const a = climatePoint(w, x, y, {}),
    shore = coastalCeiling(w, x, y, 1.35 * a.height),
    biome = shore < 0 ? coastalWater(w, x, y) : a.biome;
  return {
    biome,
    name: biomePalette[biome][0],
    color: biomePalette[biome][1],
    elevation: shore < 0 ? 0 : Math.round(taper(groundHeight(w, x, y, a), shore, a.height)),
    moisture: clamp(a.wet),
    temperature: clamp(a.heat),
    ocean: biome === 'ocean'
  };
}
const RELIEF_SIZE = 96;
// Filter the coastal rise on an aligned grid with a two-sample halo.
// Shading uses first differences, so bilinear interpolation would leave a
// visible line at every change in gradient. Cubic B-splines have continuous
// slopes, positive weights and no overshoot below the water surface.
function smoothRise(a, b, c, d, t) {
  const s = 1 - t;
  return (a * s * s * s + b * (4 + t * t * (3 * t - 6)) + c * (4 + s * s * (3 * s - 6)) + d * t * t * t) / 6;
}
function shoreGrid(w, i, j, step, stride) {
  const n = RELIEF_SIZE / stride + 4,
    width = RELIEF_SIZE + 1;
  const row = new Float64Array(n),
    grid = new Float64Array(n * width);
  const x0 = i * RELIEF_SIZE + 0.5,
    y0 = j * RELIEF_SIZE + 0.5;
  let min = Infinity;
  for (let j0 = 0; j0 < n; j0++) {
    const wy = (y0 + (j0 - 2) * stride) * step;
    for (let i0 = 0; i0 < n; i0++) {
      const h = Math.max(0, coastalCeiling(w, (x0 + (i0 - 2) * stride) * step, wy));
      row[i0] = h;
      min = Math.min(min, h);
    }
    for (let x = -1; x < RELIEF_SIZE; x++) {
      const u = x / stride,
        k = Math.floor(u);
      grid[j0 * width + x + 1] = smoothRise(row[k + 1], row[k + 2], row[k + 3], row[k + 4], u - k);
    }
  }
  // The coastal limit never affects terrain this far inland.
  if (min > 9000) return null;
  return (x, y) => {
    const v = y / stride,
      t = Math.floor(v),
      k = (t + 1) * width + x + 1;
    return smoothRise(grid[k], grid[k + width], grid[k + 2 * width], grid[k + 3 * width], v - t);
  };
}
const reliefPigments={sand:[242,212,162],scree:[195,179,151],bare_rock:[182,170,152],
  glacier:[198,227,237],scrub:[182,193,134],grassland:[195,213,155],wetland:[149,179,156],wood:[114,171,136]};
function reliefBlock(w, i, j, step) {
  const ceiling = step < 183 ? shoreGrid(w, i, j, step, step < 20 ? 8 : step < 60 ? 4 : 2) : null;
  const scale = RELIEF_SIZE * step;
  const countryside=step<183 ? w.grade?.lowlands?.raster((i*RELIEF_SIZE-.5)*step,(j*RELIEF_SIZE-.5)*step,RELIEF_SIZE,step) : null;
  const local = step < 106 ? formationsIn(w,[i*scale-step,j*scale-step,(i+1)*scale,(j+1)*scale]) : [];
  // At street and district zooms shade the same ridges as the walking
  // survey. Keep the cheap regional overview for continental map sheets.
  const hills = step <= 82 ? w.grade?.hills?.raster(
    (i * RELIEF_SIZE - 0.5) * step, (j * RELIEF_SIZE - 0.5) * step, RELIEF_SIZE, step
  ) : null;
  const wetlands = step < 183 ? waterscapesIn(w, [i * scale - step, j * scale - step, (i + 1) * scale, (j + 1) * scale]) : [];
  const canyons =
    step < 183 ? canyonIn(w, [i * scale - step, j * scale - step, (i + 1) * scale, (j + 1) * scale]) : [];
  const sites =
    step < 106 ? karstIn(w, [i * scale - step, j * scale - step, (i + 1) * scale, (j + 1) * scale]) : [];
  const n = RELIEF_SIZE,
    rgba = new Uint8ClampedArray(n * n * 4),
    heights = new Float64Array(n + 1),
    a = {};
  for (let y = -1; y < n; y++) {
    let last = 0;
    for (let x = -1; x < n; x++) {
      const wx = (i * n + x + 0.5) * step,
        wy = (j * n + y + 0.5) * step;
      climatePoint(w, wx, wy, a);
      const raw = step < 183 ? groundHeight(w, wx, wy, a, step) : a.height,
        above = heights[x + 1],
        left = last;
      let h = ceiling ? taper(raw, ceiling(x, y), a.height) : raw;
      if(countryside)h+=countryside(x,y,h);
      if (hills) h += w.grade.hillStrength(h) * hills(x + 1, y + 1) +
        (step <= 16 ? w.grade.hills.weather(wx, wy, h, a.wet, a.heat) : 0);
      for (const site of sites) h = karstHeight(site, wx, wy, h);
      for (const site of canyons) h = canyonHeight(site, wx, wy, h);
      for (const site of wetlands) h = sampleWaterscape(site, wx, wy, h)?.height ?? h;
      let tint;
      for (const s of local) {
        if (wx<s.box[0] || wx>s.box[2] || wy<s.box[1] || wy>s.box[3]) continue;
        const field=formationSample(s,wx,wy,h);
        if (field) {
          h=field.waterLevel ?? field.top;
          tint=field;
        }
      }
      const island = islandSample(w, wx, wy);
      if (island) {
        h = island.h;
        a.biome = island.water && island.water !== 'sea' ? 'lake' : island.biome;
      }
      heights[x + 1] = h;
      last = h;
      if (x < 0 || y < 0) continue;
      const rgb = biomeRGB[a.biome],
        k = (y * n + x) * 4;
      const base = step < 183 ? step * (0.129 + 0.357 * clamp((h - 600) / 1400)) : 280 + step * 0.144;
      const illumination = clamp((h * 2 - above - left) / base, -1, 1);
      const snow = a.biome === 'ice',
        flora = ['forest', 'rainforest', 'taiga', 'grass'].includes(a.biome);
      const shade =
        illumination * (step < 183 ? (snow ? 24 : 33) : snow ? 10 : 16) +
        a.fine * 3 -
        (flora ? clamp((a.forest - 0.653) * 36, -5, 10) : 0);
      // Slightly desaturate high snow fields. Keep the large plain regions calm.
      rgba[k] = rgb[0] + shade;
      rgba[k + 1] = rgb[1] + shade;
      rgba[k + 2] = rgb[2] + shade;
      rgba[k + 3] = 255;
      if(tint && tint.cover!=='native') {
        const color=tint.water ? biomeRGB.lake : reliefPigments[tint.cover] || reliefPigments.bare_rock;
        for(let c=0;c<3;c++) rgba[k+c]=mix(rgb[c],color[c],tint.coverage*.88)+shade;
      }
    }
  }
  return rgba;
}
export function terrainRaster(w, b, z, hidden) {
  if (
    !Number.isFinite(z) ||
    !Array.isArray(b) ||
    b.length !== 4 ||
    !b.every(Number.isFinite) ||
    b[0] >= b[2] ||
    b[1] >= b[3]
  )
    throw new RangeError('Invalid relief window');

  const level = clamp(Math.floor(z), 4, 19),
    n = RELIEF_SIZE;
  let step = (100000 / 2 ** level) * (level < 7 ? 1.68 : level < 10 ? 1.95 : level < 13 ? 3.32 : 4.3);
  while (((b[2] - b[0]) * (b[3] - b[1])) / (step * step) > 2500000) step *= 1.5;
  const l = Math.floor(b[0] / step) - 1,
    t = Math.floor(b[1] / step) - 1;
  const width = Math.ceil(b[2] / step) - l + 1,
    height = Math.ceil(b[3] / step) - t + 1;
  if (!(width > 0 && height > 0) || width * height > 5e6) throw new RangeError('Invalid relief window');
  const data = new Uint8ClampedArray(width * height * 4);
  eachCell([l, t, l + width - 1, t + height - 1], n, (i, j) => {
    // Allow two samples around the edge for the canvas interpolation filter.
    if (hidden?.(i * n * step, j * n * step, n * step, 2 * step)) return;
    const block = w.relief.get(step + '/' + i + '/' + j, () => reliefBlock(w, i, j, step));
    const x0 = Math.max(i * n, l),
      x1 = Math.min(i * n + n, l + width),
      y0 = Math.max(j * n, t),
      y1 = Math.min(j * n + n, t + height);
    for (let y = y0; y < y1; y++) {
      const p = (y - j * n) * n + x0 - i * n;
      data.set(block.subarray(p * 4, (p + x1 - x0) * 4), ((y - t) * width + x0 - l) * 4);
    }
  });
  return { x: l * step, y: t * step, step, width, height, data };
}
// Pick representative places within continuous stretches of each biome.
// A sparse seeded walk keeps the index independent from the camera or cache.
export function biomeDestinations(w) {
  const examples = new Map();
  const ocean = naturalTerrain(w, ...w.earth.ocean.p);
  examples.set('ocean', { ...ocean, p: w.earth.ocean.p, quality: 15, z: 4.94 });
  for (let n = 0; n < 4200; n++) {
    const a = n * 2.39996322973,
      h = gridHash(w.s + 113, n, 2);
    const r = (n + 1) ** 0.59 * 58300,
      p = [r * Math.cos(a) + roll(h, 37) * 32500, r * Math.sin(a) + roll(h, 46) * 32500];
    if (continentalField(w, ...p) < 0.025) continue;
    const t = naturalTerrain(w, ...p),
      old = examples.get(t.biome);
    if (old?.quality >= 9.5) continue;
    let quality = 2 - r / 5000000;
    for (const d of [21700, 69000])
      for (const [x, y] of [
        [0, d],
        [0, -d],
        [d, 0],
        [-d, 0]
      ]) {
        if (naturalTerrain(w, p[0] + x, p[1] + y).biome === t.biome) quality++;
      }
    if (!old || quality > old.quality)
      examples.set(t.biome, {
        ...t,
        p,
        quality,
        z: t.biome === 'ice' ? 5.21 : t.biome === 'alpine' ? 7.29 : 6.49
      });
  }
  return Array.from(examples.values(), e => ({ ...e, ...w.terrainAt(...e.p) })).sort((a, b) =>
    a.name.localeCompare(b.name, 'en')
  );
}

// Summit names describe the mountain rather than borrowing a town's suffix.
// Keep the two parts independent so related names can recur along a range.
const mountainNames = {
  en: [
    'Silver|Storm|Red|White|Raven|High|Pine|Copper|Long|Frost|Iron|Wolf|Eagle|Slate|Black|Windy',
    ' Peak| Mountain| Fell| Crag| Top| Tor| Summit| Ridge'
  ],
  fr: [
    'Pic|Mont|Sommet|Roc|Dôme|Grand Pic',
    ' des Aigles| des Glaces| de la Lune| des Chamois| des Mélèzes| du Berger| de la Brume| des Sources| des Neiges| de la Croix| des Trois Vents| du Lac Noir'
  ],
  de: [
    'Schnee|Falken|Adler|Rot|Tannen|Bären|Wolfs|Silber|Wetter|Eis|Königs|Raben|Drachen|Sonnen',
    'spitze|kopf|kogel|stein|horn|berg|gipfel|wand'
  ],
  es: [
    'Pico|Alto|Cerro|Peñón|Puntal|Pico Alto',
    ' de la Nieve| del Sol| de las Águilas| de las Nubes| del Oso| del Viento| de la Luna| de los Caballos| del Roble| de los Pinos| de la Cruz| del Alba'
  ],
  it: [
    'Monte|Cima|Corno|Punta|Torre|Cima Alta|Pizzo|Rocca',
    ' delle Aquile| del Gelo| del Vento| della Luna| delle Nevi| dei Camosci| delle Nuvole| della Croce| dei Larici| della Stella| dei Corvi| del Ferro| delle Fonti| delle Rocce| del Falco'
  ],
  pt: [
    'Pico|Alto|Morro|Penhasco|Monte',
    ' do Vento| do Sol| das Nuvens| dos Pinhais| dos Corvos| do Lobo| das Águias| da Pedra Branca| das Estrelas| dos Pastores| da Lua| da Cruz'
  ],
  sv: [
    'Silver|Varg|Örn|Snö|Sten|Storm|Björk|Frost|Hök|Järn|Kungs|Gran|Svart',
    'toppen|berget|klippen|fjället|spetsen|tinden'
  ],
  tr: [
    'Kartal|Şahin|Bulut|Yıldız|Duman|Gümüş|Kaya|Kar|Çam|Kuzey|Demir|Ay',
    ' Dağı| Tepesi| Zirvesi| Kayası| Dorukları'
  ],
  ru: [
    'Гора|Пик|Вершина|Скала',
    ' Орла| Солнца| Снегов| Ледников| Ветров| Ворона| Волка| Туманов| Сокола| Звезды| Семи Вершин| Облаков| Рассвета'
  ],
  ar: [
    'جبل|قمة|رأس|ذروة',
    ' النسور| الريح| القمر| الغيوم| الصقر| الضباب| الجليد| الصنوبر| النور| الشمس| الفضة| الفجر| الثلوج'
  ],
  hi: ['हिम|सूर्य|चंद्र|नील|स्वर्ण|मेघ|देव|पवन|अग्नि|कंचन|तारा|शिव', ' शिखर| पर्वत| चोटी| गिरि'],
  ur: ['کوہِ|چوٹیِ|جبلِ', ' نور| مہتاب| برف| شاہین| سحر| آفتاب| ستارہ| بادل| عقاب| بادِ شمال| سیماب| کہسار'],
  bn: ['সোনার|মেঘের|নীল|রূপার|সূর্য|চাঁদের|তুষার|পাথর|সবুজ|আকাশ|শীতল', ' পাহাড়| চূড়া| শিখর| পর্বত'],
  ja: ['白雪|青岩|高森|大石|白鳥|赤松|雲海|朝日|天狗|黒岩|月見|金峰|夕日|北星', '山|岳|ヶ峰|ノ峰|ヶ岳'],
  zh: ['青云|白龙|金石|天池|红松|白雪|玉泉|青石|飞云|紫霞|黑石|望月|天柱|双鹰', '山|峰|岭|顶|崖'],
  id: [
    'Gunung|Puncak|Bukit|Puncak Gunung',
    ' Awan| Angin| Merah| Putih| Elang| Bulan| Selatan| Cahaya| Emas| Batu| Rimba| Langit| Kabut| Harapan'
  ]
};
// Use the geographic roots of the mountain vocabulary. A feature noun
// precedes or follows the local descriptor according to the language.
const cascadePatterns = {
  en: '@ Falls',
  fr: 'Cascade@',
  de: '@fall',
  es: 'Cascada@',
  sv: '@fallet',
  ja: '@の滝',
  zh: '@瀑布',
  hi: '@ जलप्रपात',
  ar: 'شلال@',
  bn: '@ জলপ্রপাত',
  pt: 'Cachoeira@',
  id: 'Air Terjun@',
  ur: 'آبشارِ@',
  ru: 'Водопад@',
  tr: '@ Şelalesi',
  it: 'Cascata@'
};
export function cascadeName(code, seed) {
  const pattern = cascadePatterns[code];
  const words = mountainNames[code][pattern.startsWith('@') ? 0 : 1];
  return pattern.replace('@', pick(words.split('|'), seed, 37));
}

function summitName(code, seed) {
  const [head, tail] = mountainNames[code];
  return pick(head.split('|'), seed, 46) + pick(tail.split('|'), seed, 41);
}
// Assign distinct mountain names within a five-cell neighbourhood.
// All packs have at least 39 combinations. A stride of six keeps nearby
// cells distinct before the seeded permutation of head and tail.
export function rangeName(code, seed, i, j) {
  const [heads, tails] = mountainNames[code].map(v => v.split('|'));
  const n = heads.length * tails.length;
  const k = (((seed + 101 * (i + 6 * j)) % n) + n) % n;
  return heads[k % heads.length] + tails[Math.floor(k / heads.length)];
}
// Summit candidates are compared with a halo of neighbouring samples, then
// refined in metres. IDs and labels are independent of which tile loads first.
const summitRays = Array.from({ length: 8 }, (_, i) => dir((i * TAU) / 8));
const summitPitch = 1080;
function summitProbe(w, i, j) {
  const s = gridHash(w.s + 5183, i, j);
  const p = [(i + roll(s, 9) * 0.51 + 0.245) * summitPitch, (j + roll(s, 4) * 0.51 + 0.245) * summitPitch];
  const a = climatePoint(w, ...p, {});
  return { p, h: a.height > 640 ? groundHeight(w, ...p, a) : a.height, s };
}
function findSummit(w, i, j) {
  const { s, p, h } = summitProbe(w, i, j);
  if (h < 880 || continentalField(w, ...p) < 0.015) return;
  let relief = 0;
  for (let y = j - 1; y <= j + 1; y++)
    for (let x = i - 1; x <= i + 1; x++) {
      if (x === i && y === j) continue;
      const other = summitProbe(w, x, y).h;
      if (other >= h) return;
      relief += h - other;
    }
  if (relief < 480) return;
  let top = p,
    ele = Math.round(naturalTerrain(w, ...p).elevation);
  for (const step of [310, 140, 65, 27, 12, 5]) {
    const from = top;
    for (const ray of summitRays) {
      const q = add(from, ray, step),
        height = naturalTerrain(w, ...q).elevation;
      if (height > ele) {
        ele = height;
        top = q;
      }
    }
  }
  if (ele < 820) return;
  const field = w.terrainAt(...top);
  if (field.water || field.elevation !== ele) return;
  const tags = { natural: 'peak', ele: String(ele) };
  if (relief > 1740 || roll(s, 72) < 0.38) {
    const k = languageAt(w, top);
    tags.name = summitName(languages[k].code, s);
    tags['name:' + languages[k].code] = tags.name;
  }
  const detail = relief > 1250 && ele >= 1700 ? 8 : relief > 1850 ? 10 : relief > 950 ? 11 : 12;
  return point('peak/' + i + '/' + j, top, tags, { detail });
}
// A regional cell owns a fixed rectangle of the detailed sampling lattice.
// Climb the two highest coarse probes in that cell. Refine only probable
// maxima, using exactly the same routine, neighbours and seed as close-ups.
const ridgeSize = 36;
function ridgeSummit(w, x, y) {
  const l = x * ridgeSize,
    t = y * ridgeSize;
  const probes = [];
  function sample(i, j) {
    const { h } = summitProbe(w, i, j);
    return { i, j, h };
  }
  for (let dj = 3; dj < ridgeSize; dj += 6)
    for (let di = 3; di < ridgeSize; di += 6) {
      const p = sample(l + di, t + dj);
      if (p.h > 1420) probes.push(p);
    }
  probes.sort((a, b) => b.h - a.h);
  let best;
  for (let at of probes.slice(0, 2)) {
    for (const step of [4, 2, 1, 1, 1]) {
      const { i, j } = at;
      for (let a = i - step; a <= i + step; a += step)
        for (let b = j - step; b <= j + step; b += step) {
          if ((a === i && b === j) || a < l || a >= l + ridgeSize || b < t || b >= t + ridgeSize) continue;
          const candidate = sample(a, b);
          if (candidate.h > at.h) at = candidate;
        }
      if (step === 1 && at.i === i && at.j === j) break;
    }
    const { i, j } = at;
    const peak = w.peaks.get(i + '/' + j, () => findSummit(w, i, j));
    if (peak?.detail === 8 && (!best || +peak.tags.ele > +best.tags.ele)) best = peak;
  }
  return best;
}
export function summits(w, b, z) {
  const out = [];
  if (z < 8) return out;
  if (z < 10) {
    eachCell(pad(b, 580), ridgeSize * summitPitch, (i, j) => {
      const f = w.ridges.get(i + '/' + j, () => ridgeSummit(w, i, j));
      if (f && inside(f.p[0], b)) out.push(f);
    });
    return out;
  }
  eachCell(pad(b, 580), summitPitch, (i, j) => {
    const f = w.peaks.get(i + '/' + j, () => findSummit(w, i, j));
    if (f && z >= f.detail && inside(f.p[0], b)) out.push(f);
  });
  return out;
}
