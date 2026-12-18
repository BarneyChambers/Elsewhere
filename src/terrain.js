import { cutCover } from './geometry.js';
import { islandAt } from './isles.js';
import { naturalCovers, coverScores } from './habitat.js';
import { waterscapeAt } from './waterscapes.js';
import { sedimentCoast } from './sediment.js';
import { lowlandFrame } from './lowlands.js';
import { climatePoint, rangeName } from './relief.js';
import {
  basinField,
  continentalField,
  pondSeed,
  shoreStep,
  shoreMarginAt,
  coastalBody,
  lakeSpan
} from './geography.js';
import {
  roll,
  dist2,
  area,
  contains,
  gridHash,
  hits,
  inside,
  lerp,
  eachCell,
  polygon,
  line,
  simplify,
  add,
  dir,
  noise,
  TAU,
  smooth,
  overlaps,
  bounds
} from './math.js';
import { languageAt, languages, placePhrase } from './languages.js';
import { placeName } from './names.js';

// Analytical coastline. The opening settlement has a broad inland catchment.
export const land = continentalField;

const parkTitles = {
  en: '@ National Park',
  fr: 'Parc national de @',
  de: 'Nationalpark @',
  es: 'Parque nacional de @',
  sv: '@ nationalpark',
  pt: 'Parque Nacional de @',
  it: 'Parco nazionale di @',
  tr: '@ Millî Parkı',
  ru: 'Национальный парк «@»',
  ar: 'منتزه @ الوطني',
  ur: '@ قومی پارک',
  hi: '@ राष्ट्रीय उद्यान',
  bn: '@ জাতীয় উদ্যান',
  ja: '@国立公園',
  zh: '@国家公园',
  id: 'Taman Nasional @'
};
// A candidate has room to grow towards its ridges or contiguous forest,
// while always staying inside its cell. Query the same development halo
// even for a tiny crop of the perimeter.
const reservePitch = 32000;
function protectedLandscape(w, i, j, nearby) {
  const seed = gridHash(w.s + 21377, i, j);
  if (roll(seed, 0) > 0.18) return;
  const p = [(i + 0.32 + 0.36 * roll(seed, 1)) * reservePitch, (j + 0.32 + 0.36 * roll(seed, 2)) * reservePitch];
  if (land(w, ...p) < 0.12) return;
  const env = climatePoint(w, ...p, {}),
    high = env.height > 1540;
  if (
    !high &&
    (!['forest', 'taiga', 'rainforest'].includes(env.biome) || env.forest < 0.72 || roll(seed, 3) > 0.53)
  )
    return;
  const towns = nearby(p).filter(t => dist2(t.p, p) < ((t.extent || t.r * 1.6) + 11000) ** 2);
  const settled = q => towns.some(t => dist2(t.p, q) < ((t.extent || t.r * 1.6) + 650) ** 2);
  if (settled(p)) return;
  const radius = 4700 + roll(seed, 4) * 3700;
  const orientation = roll(seed, 5) * TAU;
  const threshold = high ? Math.max(920, env.height - 820) : 0.56;
  const edge = [];
  for (let k = 0; k < 40; k++) {
    const angle = (TAU * k) / 40,
      u = dir(angle);
    const trend =
      0.9 +
      0.17 * Math.cos(2 * (angle - orientation)) +
      0.22 * noise(seed + 1, u[0] * 2, u[1] * 2) +
      0.11 * noise(seed + 2, u[0] * 5, u[1] * 5);
    let d = Math.min(9600, radius * trend);
    const n = Math.ceil(d / 850);
    for (let l = 1; l <= n; l++) {
      const q = add(p, u, (d * l) / n);
      const field = climatePoint(w, ...q, {});
      if (land(w, ...q) < 0.07 || settled(q) || (high ? field.height : field.forest) < threshold) {
        d = (d * (l - 0.9)) / n;
        break;
      }
    }
    if (d < 1650) return;
    edge.push(add(p, u, d));
  }
  const ring = smooth(edge, 1, true),
    b = bounds(ring);
  if (area(ring) < 20e6 || ring.some(settled)) return;
  for (const f of sheets(w, b, 8, 'sea'))
    if (overlaps(ring, f.p) && !f.holes?.some(h => ring.every(q => contains(q, h)))) return;
  const l = languageAt(w, p),
    code = languages[l].code,
    name = placePhrase(l, parkTitles[code], high ? rangeName(code, w.s, i, j) : placeName(l, seed));
  return polygon(
    'protected/' + i + '/' + j,
    ring,
    { boundary: 'protected_area', protect_class: '2', name, ['name:' + code]: name },
    { surface: 'reserve', focus: p }
  );
}
export function protectedAreas(w, b, nearby) {
  const out = [];
  eachCell(b, reservePitch, (i, j) => {
    const f = w.reserves.get(i + '/' + j, () => protectedLandscape(w, i, j, nearby));
    if (f && hits(b, f.box)) out.push(f);
  });
  return out;
}
// Trace a signed scalar field on a fixed triangulation. The edge keys are local
// grid indexes, so neighbouring sheets use exactly the same interpolated vertices.
export function contour(ix, iy, N, step, value, refine, occupied) {
  const stride = N + 1,
    base = stride * stride,
    extra = occupied?.length ? [] : null,
    v = new Float64Array(base + 9 * (occupied?.length || 0));
  let positive = 0,
    cursor = 0;
  for (let j = 0; j <= N; j++)
    for (let i = 0; i <= N; i++) {
      const x = (ix * N + i) * step,
        y = (iy * N + j) * step;
      const a = value(x, y);
      v[cursor++] = a;
      if (a >= 0) positive++;
    }
  if (!positive) return [];
  // A uniform sheet needs only its four corners. Mixed cells materialise
  // coordinates on the rim and at sign changes along triangle edges.
  const xy = k =>
    k >= base ? extra[k - base] : [(ix * N + (k % stride)) * step, (iy * N + Math.floor(k / stride)) * step];
  if (positive === v.length) return [[xy(0), xy(N), xy(v.length - 1), xy(stride * N)]];
  const paths = new Map(),
    edge = new Map();
  const cut = (a, b) => {
    const lo = Math.min(a, b),
      hi = Math.max(a, b),
      id = (lo + 1) * v.length + hi;
    if (!edge.has(id)) {
      const p = xy(lo),
        q = xy(hi);
      const left = refine ? refine(p, v[lo]) : v[lo],
        right = refine ? refine(q, v[hi]) : v[hi];
      edge.set(id, lerp(p, q, left / (left - right)));
    }
    return id;
  };
  const tri = (a, b, c) => {
    const A = v[a] >= 0,
      B = v[b] >= 0,
      C = v[c] >= 0;
    if (A === B && A === C) return;
    if (A !== B && B !== C) A ? paths.set(cut(a, b), cut(b, c)) : paths.set(cut(b, c), cut(a, b));
    else if (B !== C && C !== A) B ? paths.set(cut(b, c), cut(c, a)) : paths.set(cut(c, a), cut(b, c));
    else C ? paths.set(cut(c, a), cut(a, b)) : paths.set(cut(a, b), cut(c, a));
  };
  const rim = (a, b) => {
    const A = v[a] >= 0,
      B = v[b] >= 0;
    if (A && B) paths.set(a, b);
    else if (A) paths.set(a, cut(a, b));
    else if (B) paths.set(cut(a, b), b);
  };
  // Re-sample the centre and two inner rings of each occupied cell.
  // Its four outer edges are unchanged, even across a sheet boundary.
  // Every new sample uses the actual terrain, including little islands.
  const cells = extra ? new Map() : null;
  if (extra)
    for (const { p } of occupied)
      cells.set((Math.floor(p[1] / step) - iy * N) * stride + Math.floor(p[0] / step) - ix * N, p);
  function sample(p) {
    const index = base + extra.length;
    extra.push(p);
    v[index] = value(...p);
    return index;
  }
  function refineCell(p, outer) {
    const centre = sample(p);
    for (const ratio of [0.48, 0.11]) {
      const inner = outer.map(k => sample(lerp(p, xy(k), ratio)));
      for (let k = 0; k < 4; k++) {
        const n = (k + 1) % 4;
        tri(outer[k], outer[n], inner[n]);
        tri(outer[k], inner[n], inner[k]);
      }
      outer = inner;
    }
    for (let k = 0; k < 4; k++) tri(outer[k], outer[(k + 1) % 4], centre);
  }
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const a = j * stride + i,
        b = a + 1,
        c = b + stride,
        d = a + stride;
      if (cells?.has(a)) refineCell(cells.get(a), [a, b, c, d]);
      else if ((i + j) % 2) {
        tri(a, b, c);
        tri(a, c, d);
      } else {
        tri(a, b, d);
        tri(b, c, d);
      }
    }
    rim(j, j + 1);
    rim((j + 1) * stride - 1, (j + 2) * stride - 1);
    rim(stride * N + j + 1, stride * N + j);
    rim((j + 1) * stride, j * stride);
  }
  const rings = [];
  while (paths.size) {
    const start = paths.keys().next().value,
      ps = [];
    let t = start;
    do {
      ps.push(t < v.length ? xy(t) : edge.get(t));
      const next = paths.get(t);
      paths.delete(t);
      t = next;
    } while (t !== start && t !== undefined);
    if (
      t === start &&
      ps.length >= 3 &&
      (Math.abs(area(ps)) > 0.0005 * step * step || occupied?.some(site => contains(site.p, ps)))
    )
      rings.push(ps);
  }
  return rings;
}
// A lone wet vertex creates at most eight triangle cuts. Re-sample only
// these small rings and leave the surrounding coast and its IDs untouched.
function refinedWater(w, f) {
  const [a, b, c, d] = f.box,
    span = 2 * shoreStep;
  if (f.holes || f.p.length > 8 || c - a >= span || d - b >= span) return [f];
  const x = Math.round((a + c) / span) * shoreStep,
    y = Math.round((b + d) / span) * shoreStep;
  if (!inside([x, y], f.box) || !pondSeed(w, x, y)) return [f];
  const rings = contour((x - shoreStep) / span, (y - shoreStep) / span, 50, span / 50, (u, v) => -land(w, u, v));
  return contourAreas(rings, 'pond/' + x + '/' + y, 0.08, { natural: 'water', water: 'pond' }, 'basin');
}
// A simplified shoreline can be several fine cells from the true wet
// sample. Recover a contributing lattice vertex inside the coarse ring.
// Every town-scale sample is also present on the 50 m component grid.
function sheetWaterBody(w, f, step) {
  if (step === shoreStep) return coastalBody(w, ...f.p[0]);
  const [l, t, r, b] = f.box;
  // Allow one crossing cell at either end of the measured component.
  // Larger sheets of open water need no flood fill.
  if (r - l > lakeSpan + 2 * step || b - t > lakeSpan + 2 * step) return;
  for (let y = Math.ceil(t / step) * step; y <= b; y += step)
    for (let x = Math.ceil(l / step) * step; x <= r; x += step) {
      if (land(w, x, y) >= 0) continue;
      const p = [x, y];
      if (contains(p, f.p) && !f.holes?.some(h => contains(p, h))) return coastalBody(w, x, y);
    }
  // A sliver clipped exactly at a tile edge can have only boundary samples.
  return coastalBody(w, ...f.p[0]);
}
// A shoal can offset a nearby shore but cannot create an island of its own.
const coastalShelf = (v, step) => (v > 0 ? 2 : v > -step / 750000 ? 1 : 0);
function fieldSheet(w, x, y, step, type, occupied) {
  const id = type + '/' + step + '/' + x + '/' + y;
  if (type === 'sea') {
    // Sign checks are sufficient inside a uniform cell. Restore exact
    // values on crossing edges so the interpolated coast is unchanged.
    const mask = step >= 3200 && !occupied ? new Uint8Array(33 * 33) : null;
    let index = 0;
    const rings = contour(
      x,
      y,
      32,
      step,
      (a, b) => {
        const m = shoreMarginAt(w, [a, b]);
        if (mask) mask[index++] = coastalShelf(m, step);
        return -m;
      },
      (p, margin) => (Math.abs(margin) > 0.085 ? -land(w, ...p) : margin),
      occupied
    );
    const sea = contourAreas(rings, id, step * 0.015, { natural: 'water', water: 'sea' }, 'sea');
    if (mask) sea.mask = mask;
    // The 100 m town sheets retain local water features. At regional
    // scales a single interpolated patch can merge separate catchments.
    if (step > 2 * shoreStep) return sea;
    for (const f of sea) {
      // A contour vertex lies on a wet/dry edge or on a wet sheet rim.
      // Keep the existing shoreline and islands, with one component ID
      // and a unique piece ID per sheet for clipped exports.
      const body = sheetWaterBody(w, f, step);
      if (!body?.startsWith('lake/')) continue;
      f.id = body + '/' + f.id.slice(4);
      f.coastalLake = body;
      f.surface = 'basin';
      f.tags = { natural: 'water', water: 'lake' };
    }
    return step === shoreStep ? sea.flatMap(f => (f.coastalLake ? [f] : refinedWater(w, f))) : sea;
  }
  const N = 32,
    total = (N + 1) ** 2;
  const layers = naturalCovers.map(() => new Float32Array(total)),
    active = new Set(),
    out = [];
  const climate = {},
    scores = [];
  const coast = sedimentCoast(w);
  const reclaimed = lowlandFrame(w);
  // Sample every climate value once. Winner minus runner-up is positive for
  // exactly one cover and changes sign along the common boundary.
  let cursor = 0;
  for (let j = 0; j <= N; j++)
    for (let i = 0; i <= N; i++) {
      const a = (x * N + i) * step,
        b = (y * N + j) * step;
      coverScores(w, a, b, climatePoint(w, a, b, climate), scores);
      // Tidal sediment has its own mapped vegetation bands. Never drape
      // the mainland forest across them or the intervening seawater.
      if (
        waterscapeAt(w, a, b) ||
        ((coast && a >= coast.box[0] && a <= coast.box[2] && b >= coast.box[1] && b <= coast.box[3]) ||
          (reclaimed &&
            a >= reclaimed.box[0] &&
            a <= reclaimed.box[2] &&
            b >= reclaimed.box[1] &&
            b <= reclaimed.box[3])) &&
        basinField(w, a, b) < 0
      )
        scores.fill(-1);
      let high = 0,
        next = 0,
        winner = -1;
      for (let k = 0; k < scores.length; k++) {
        if (scores[k] > high) {
          next = high;
          high = scores[k];
          winner = k;
        } else if (scores[k] > next) next = scores[k];
      }
      if (winner !== -1) active.add(winner);
      for (let k = 0; k < layers.length; k++) layers[k][cursor] = scores[k] - (k === winner ? next : high);
      cursor++;
    }
  for (const k of active) {
    const natural = naturalCovers[k],
      values = layers[k],
      tags = { natural };
    if (natural === 'wood') {
      const q = climatePoint(w, (x + 0.5) * step * N, (y + 0.5) * step * N, {});
      tags.leaf_type = q.heat < 0.31 ? 'needleleaved' : q.heat > 0.67 ? 'broadleaved' : 'mixed';
    }
    if (natural === 'wetland') tags.wetland = 'marsh';
    cursor = 0;
    const rings = contour(x, y, N, step, () => values[cursor++]);
    out.push(...contourAreas(rings, id + '/' + natural, step * 0.018, tags, 'cover'));
  }
  return out;
}
// Keep islands and interior clearings associated with the smallest containing
// outer ring. The same rule applies to water, vegetation and built-up areas.
export function contourAreas(rings, id, tolerance, tags, surface, minArea = 0) {
  const out = [],
    holes = [];
  for (const ring of rings) {
    const a = area(ring);
    if (Math.abs(a) < minArea) continue;
    if (a < 0) {
      holes.push(ring);
      continue;
    }
    let p = simplify(ring, tolerance);
    if (p.length < 3) p = ring;
    out.push(polygon(id + '/' + out.length, p, tags, { surface }));
  }
  for (const ring of holes) {
    const parent = out
      .filter(f => inside(ring[0], f.box) && contains(ring[0], f.p))
      .sort((a, b) => area(a.p) - area(b.p))[0];
    if (parent) {
      parent.holes ??= [];
      parent.holes.push(ring);
    }
  }
  return out;
}
function shoreSpacing(z) {
  return z >= 14
    ? shoreStep
    : z >= 12
      ? 100
      : z >= 10
        ? 400
        : z >= 9
          ? 800
          : z >= 8
            ? 1600
            : z >= 7
              ? 3200
              : z >= 6
                ? 5800
                : z >= 5
                  ? 10300
                  : 20000;
}
function completeSea(list, size) {
  const f = list[0];
  return (
    list.length === 1 && f.surface === 'sea' && f.p.length === 4 && !f.holes?.length && area(f.p) === size * size
  );
}

// Only the display may leave blank pixels behind opaque sea sheets. Atlas
// sheets (z4–7) can be refined on demand for settlements in the main worker.
export function seaMask(w, z) {
  if (z < 8) return;
  const step = shoreSpacing(z),
    size = step * 32;
  const covers = (i, j) => {
    const id = 'sea' + i + '/' + j + '/' + step;
    // A separate terrain worker has no sea geometry yet. Reject land with
    // one sample before considering the more expensive contour.
    const cached = w.sheets.map.get(id);
    if (cached) return completeSea(cached, size);
    if (shoreMarginAt(w, [(i + 0.5) * size, (j + 0.5) * size]) >= 0) return false;
    return completeSea(
      w.sheets.get(id, () => fieldSheet(w, i, j, step, 'sea')),
      size
    );
  };
  return (x, y, span, pad) => {
    const right = Math.floor((x + span + pad) / size);
    const bottom = Math.floor((y + span + pad) / size);
    for (let i = Math.floor((x - pad) / size); i <= right; i++)
      for (let j = Math.floor((y - pad) / size); j <= bottom; j++) if (!covers(i, j)) return false;
    return true;
  };
}
// Offset the regional shoreline by roughly 12 nautical miles. A common
// halo lets either sheet trace its half of a bay or island independently.
// The distance is to land, so adjoining islands share an outer limit and
// small inland water bodies cannot contain one.
function maritimeLimit(w, sea, i, j, step) {
  const mask = sea.mask;
  const reach = 22224 / step + 0.35,
    halo = Math.ceil(reach) + 1,
    stride = 33 + 2 * halo,
    rows = new Uint8Array(stride * stride),
    x0 = i * 32 * step,
    y0 = j * 32 * step;
  // Reuse every existing shore sample. Only the thin halo needs new
  // terrain probes. Two row sweeps give the distance to the nearest
  // dry sample on either side, then the vertical search is bounded.
  const neighbours = [];
  for (let y = -1; y <= 1; y++)
    for (let x = -1; x <= 1; x++)
      neighbours.push(w.atlasSheets.map.get('sea' + (i + x) + '/' + (j + y) + '/' + step)?.mask);
  function haloSample(x, y) {
    const a = x < 0 ? -1 : x > 32 ? 1 : 0,
      b = y < 0 ? -1 : y > 32 ? 1 : 0;
    const neighbour = neighbours[4 + a + 3 * b];
    return neighbour
      ? neighbour[(y - 32 * b) * 33 + x - 32 * a]
      : coastalShelf(shoreMarginAt(w, [x0 + x * step, y0 + y * step]), step);
  }
  const sample = (x, y) => (x >= 0 && y >= 0 && x <= 32 && y <= 32 ? mask[33 * y + x] : haloSample(x, y));
  function adjacentLand(x, y) {
    for (let v = y - 1; v <= y + 1; v++) for (let u = x - 1; u <= x + 1; u++) if (sample(u, v) === 2) return true;
    return false;
  }
  for (let y = -halo; y <= 32 + halo; y++) {
    const row = (y + halo) * stride + halo;
    let gap = stride;
    for (let x = -halo; x <= 32 + halo; x++) {
      const value = sample(x, y);
      const dry = value === 2 || (value === 1 && adjacentLand(x, y));
      gap = dry ? 0 : gap + 1;
      rows[row + x] = gap;
    }
    for (let x = 31 + halo; x >= -halo; x--) rows[row + x] = Math.min(rows[row + x], rows[row + x + 1] + 1);
  }
  const rings = contour(i, j, 32, step, (x, y) => {
    const k = ((y - y0) / step + halo) * stride + (x - x0) / step + halo;
    let min = halo ** 2;
    for (let d = -halo; d <= halo; d++) min = Math.min(min, d * d + rows[k + d * stride] ** 2);
    return Math.sqrt(min) - reach;
  });
  const out = [];
  const rim = (a, b) =>
    (a[0] === b[0] && (a[0] === x0 || a[0] === x0 + 32 * step)) ||
    (a[1] === b[1] && (a[1] === y0 || a[1] === y0 + 32 * step));
  // A small headland can be absent from the coarse water mesh. Check
  // actual water under the chord as well, recursing only near land.
  function wet(a, h, b, q) {
    if (h >= 0 || q >= 0) return false;
    const mid = lerp(a, b, 0.5),
      m = shoreMarginAt(w, mid);
    const height = Math.max(h, m, q);
    if (height >= -0.009) return false;
    if (height < -0.08 || dist2(a, b) < (height < -0.043 ? 4900 : height < -0.024 ? 2000 : 850) ** 2) return true;
    return wet(a, h, mid, m) && wet(mid, m, b, q);
  }
  // Closed contours can also enclose isolated pockets of open water
  // between overlapping limits. Require a dry mesh vertex in the visible
  // island, including holes of the sheet's water polygons. A line cut by
  // the sheet rim may be supported entirely by the neighbouring sheet.
  function enclosesIsland(ps) {
    const [l, t, r, b] = bounds(ps);
    for (let y = Math.ceil((t - y0) / step); y <= (b - y0) / step; y++)
      for (let x = Math.ceil((l - x0) / step); x <= (r - x0) / step; x++) {
        if (mask[33 * y + x] !== 2) continue;
        const p = [x0 + x * step, y0 + y * step];
        if (
          contains(p, ps) &&
          !sea.some(f => inside(p, f.box) && contains(p, f.p) && !f.holes?.some(h => contains(p, h)))
        )
          return true;
      }
    return false;
  }
  function trace(arc) {
    if (arc.length < 2) return;
    const ps = simplify(arc, step * 0.18);
    let path = [],
      height = shoreMarginAt(w, ps[0]);
    function emit() {
      if (path.length > 1 && (dist2(path[0], path.at(-1)) > 1 || enclosesIsland(path)))
        out.push(
          line(
            'maritime/' + step + '/' + i + '/' + j + '/' + out.length,
            path,
            { boundary: 'administrative', admin_level: '2', maritime: 'yes' },
            { surface: 'maritime' }
          )
        );
      path = [];
    }
    for (let k = 1; k < ps.length; k++) {
      const a = ps[k - 1],
        b = ps[k];
      const h = shoreMarginAt(w, b),
        clear = wet(a, height, b, h);
      height = h;
      if (!clear) {
        emit();
        continue;
      }
      if (!path.length) path.push(a);
      path.push(b);
    }
    emit();
  }
  for (const ring of rings) {
    // Strip the artificial tile edges before simplifying, so both sheets
    // keep the exact same intersection at each end of an offshore arc.
    const cut = ring.findIndex((a, k) => rim(a, ring[(k + 1) % ring.length]));
    const loop = ring.slice(cut + 1).concat(ring.slice(0, cut + 1));
    loop.push(loop[0]);
    let start = 0;
    for (let k = 1; k < loop.length; k++)
      if (rim(loop[k - 1], loop[k])) {
        if (k > start + 1) trace(loop.slice(start, k));
        start = k;
      }
    trace(loop.slice(start));
  }
  return out;
}
// The continental shore grid is wider than an entire wave-cut pillar.
// Refine only the affected cells, on a shared, world-aligned lattice. A
// neighbouring request at the same zoom gets identical IDs and endpoints.
function islandSheets(w, b, step, x, y, out) {
  const size = step * 32;
  const span = step === shoreStep ? 200 : step === 100 ? 400 : 1600;
  const n = step === shoreStep ? 100 : step === 100 ? 80 : step === 400 ? 80 : 40;
  const left = x * size, top = y * size;
  const box = [Math.max(left, b[0]), Math.max(top, b[1]), Math.min(left + size, b[2]), Math.min(top + size, b[3])];
  eachCell(box, span, (i, j) => {
    if (i * span >= left + size || j * span >= top + size) return;
    const id = 'sea/isles/' + step + '/' + i + '/' + j;
    const list = w.sheets.get(id, () => {
      const a = i * span, c = j * span, tags = { natural: 'water', water: 'sea' };
      if (!w.earth.isles.sites.some(s => hits(s.box, [a, c, a + span, c + span])))
        return [polygon(id + '/0', [[a,c], [a+span,c], [a+span,c+span], [a,c+span]], tags, { surface: 'sea' })];
      const rings = contour(i, j, n, span / n, (u, v) => {
        const site = islandAt(w, u, v);
        return site ? -site.coast(u - site.o[0], v - site.o[1]) : span;
      });
      return contourAreas(rings, id, span / n * .015, tags, 'sea');
    });
    for (const f of list) if (hits(f.box, b)) out.push(f);
  });
}

// A capital can refine the sea contour, so cache against the actual
// pair of sheets. Neither cache keeps an evicted world or sheet alive.
const iceEdges = new WeakMap();
function groundedIce(cover, sea, size) {
  if (!sea?.length || !cover.some(f => f.tags.natural === 'glacier')) return cover;
  let cache = iceEdges.get(sea);
  if (!cache) iceEdges.set(sea, (cache = new WeakMap()));
  if (cache.has(cover)) return cache.get(cover);
  const submerged = completeSea(sea, size);
  const pieces = cover.flatMap(f => {
    if (f.tags.natural !== 'glacier') return [f];
    if (submerged) return [];
    return cutCover(f, sea.filter(s => s.surface === 'sea' && hits(f.box, s.box)));
  });
  cache.set(cover, pieces);
  return pieces;
}

export function sheets(w, b, z, mode = null, atlas, maritime = false) {
  const step = shoreSpacing(z);
  // A view of an ocean can span a thousand simple polygons. Keep these
  // separate so that panning never expands the cache for detailed land cover.
  const display = mode === 'display',
    only = display ? (z < 9 ? 'sea' : null) : mode;
  const cache = only === 'sea' && z < 8 ? w.atlasSheets : w.sheets;
  const out = [];
  const ponds = new Set();
  const size = step * 32,
    layers = only ? [only] : ['sea', 'cover'];
  const occupied = atlas ? new Map() : null;
  if (atlas)
    for (const site of atlas.sites) {
      const k = Math.floor(site.p[0] / size) + '/' + Math.floor(site.p[1] / size);
      if (!occupied.has(k)) occupied.set(k, []);
      occupied.get(k).push(site);
    }
  eachCell(b, size, (x, y) => {
    if (z >= 8 && w.earth?.isles && hits(w.earth.isles.box, [x*size, y*size, (x+1)*size, (y+1)*size])) {
      if (layers.includes('sea')) islandSheets(w, b, step, x, y, out);
      return;
    }
    let ocean;
    for (const t of layers) {
      const id = t + x + '/' + y + '/' + step;
      let list = cache.get(id, () => fieldSheet(w, x, y, step, t));
      if (maritime && list.mask && list.length) {
        list.limits ??= maritimeLimit(w, list, x, y, step);
        for (const f of list.limits) if (hits(f.box, b)) out.push(f);
      }
      if (atlas && list.length && t === 'sea') {
        const sites = occupied.get(x + '/' + y);
        if (sites) {
          const wet = ({ p }) =>
            list.some(f => inside(p, f.box) && contains(p, f.p) && !f.holes?.some(h => contains(p, h)));
          const missed = sites.filter(wet);
          if (missed.length) {
            const cacheKey = id + '/occupied/' + missed.map(t => t.id).join(',');
            list = cache.get(cacheKey, () => fieldSheet(w, x, y, step, t, missed));
            // Keep an unresolvable speck out of labels and hit tests only.
            for (const site of sites) if (wet(site)) atlas.hidden.add(site.id);
          }
        }
      }
      // Display requests below zoom 9 never request cover at all.
      // Above it use the same full sheet for both clients and exports.
      if (t === 'sea') ocean = list;
      else if (t === 'cover') list = groundedIce(list, ocean, size);
      for (const f of list)
        if (hits(f.box, b)) {
          if (f.tags.water === 'pond') {
            if (ponds.has(f.id)) continue;
            ponds.add(f.id);
          }
          out.push(f);
        }
      // Opaque water hides the land layer. Keep any partial shore,
      // including a sheet with even one small island or exposed bank.
      if (display && !only && t === 'sea' && completeSea(list, size)) break;
    }
  });
  return out;
}
