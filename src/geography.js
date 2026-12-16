import { islandAt, islandChain } from './isles.js';
import { fjordMargin } from './fjord.js';
import { tidalMargin } from './tidelands.js';
import { sedimentMargin } from './sediment.js';
import { reclaimedMargin } from './lowlands.js';
// Continent-scale relief and guaranteed sample landscapes. Dimensions below are
// metres. Seeded frames are combined with the same continuous continental field.
// These are points in the world, never templates loaded when the camera jumps.
import { dir, normal, add, noise, clamp, mix, random } from './math.js';

function frame(p, angle) {
  const u = dir(angle),
    v = normal(u);
  return {
    p,
    u,
    v,
    angle,
    at: (x, y) => add(add(p, u, x), v, y),
    local: (x, y) => [(x - p[0]) * u[0] + (y - p[1]) * u[1], (x - p[0]) * v[0] + (y - p[1]) * v[1]]
  };
}
export function makeGeography(s) {
  const r = random(s + 83339),
    a = r(-0.36, 0.36),
    base = frame([0, 0], a);
  const ocean = frame(base.at(-r(2280000, 2660000), r(-250000, 250000)), a + r(-0.18, 0.18));
  ocean.w = r(1680000, 2030000);
  ocean.h = r(2500000, 3400000);
  const cape = frame(base.at(r(890000, 1220000), r(-290000, -120000)), a + r(-0.18, 0.43));
  cape.len = r(848000, 1220000);
  cape.w = r(82000, 153000);
  cape.bend = r(-198000, 211000);
  cape.phase = r(-0.9, 0.9);
  cape.lean = r(-0.47, 0.47);
  cape.islands = [];
  for (let i = 0; i < r(15, 28); i++) {
    const major = i < 4,
      side = i % 3 === 0 ? -1 : 1;
    const v = i === 0 ? cape.len * 1.28 : r(0.21, 1.39) * cape.len;
    const u = capeAxis(cape, v) + side * (i === 0 ? r(43000, 85000) : r(235000, 539000));
    cape.islands.push({
      u,
      v,
      w: major ? r(48000, 103000) : r(19000, 50000),
      h: major ? r(70000, 178000) : r(26000, 77000),
      shear: r(-0.45, 0.51)
    });
  }
  const bay = frame(base.at(r(-155000, 40000), r(245000, 350000)), a + r(-0.64, 0.49));
  bay.depth = r(10200, 19400);
  bay.width = r(17900, 32000);
  bay.skew = r(-0.25, 0.25);
  const head = frame(base.at(r(208000, 335000), r(-171000, -28000)), a + r(-0.55, 0.55));
  head.w = r(4680, 6140);
  head.h = r(3590, 5170);
  head.slope = r(-0.14, 0.14);
  return { base, ocean, cape, bay, head, isles: islandChain(s, ocean) };
}
export function capeAxis(c, y) {
  const t = y / c.len;
  return c.lean * y + c.bend * Math.sin((t * 1.65 + c.phase) * Math.PI) + c.w * 0.49 * Math.sin(t * 8.2 + 1.7);
}
const easing = t => {
  t = clamp(t);
  return t * t * (3 - 2 * t);
};
function promontory(w, x, y, thresholdOnly = false) {
  const a = w.earth.head,
    [u, v] = a.local(x, y);
  const offset = v - u * a.slope;
  const side =
    a.h +
    0.6 * Math.max(0, -u - 8900) +
    520 * noise(w.s + 931, u / 4320, v / 4130) +
    164 * noise(w.s + 938, u / 1320, v / 1580);
  const distance = (1 - Math.sqrt((Math.max(0, u) / a.w) ** 2 + (offset / side) ** 2)) * a.h;
  // The last three octaves move this coast by at most 165 metres.
  if (thresholdOnly && Math.abs(distance) > 854) return distance;
  return distance + ninety(w.s + 304, x, y);
}
function ninety(s, x, y) {
  return (
    noise(s, x / 612, y / 612) * 101 + noise(s + 2, x / 206, y / 206) * 47 + noise(s + 8, x / 70, y / 70) * 17
  );
}
function bayDistance(w, x, y, thresholdOnly = false) {
  const a = w.earth.bay,
    [u, v] = a.local(x, y),
    d = Math.min(1.6, Math.abs(u) / a.width);
  const distance = 2200 + a.skew * u + a.depth * d ** 1.75 - v;
  // The remaining terms can shift the shore by 2,464 m. Retain another
  // 2,890 m either side for the largest road tolerance.
  if (thresholdOnly && Math.abs(distance) > 5355) return distance;
  return (
    distance +
    1620 * noise(w.s + 991, u / 8410, v / 8410) +
    477 * noise(w.s + 992, u / 2680, v / 2680) +
    202 * noise(w.s + 993, u / 970, v / 970) +
    ninety(w.s + 303, x, y)
  );
}
// A connected ocean has no closed outer rim. In the ocean frame the spine is
// a continuous, single-valued function of northing. The inner reach stays
// submerged even where a continental noise maximum tries to close the shelf.
export function oceanSection(w, y) {
  const s = w.s,
    o = w.earth.ocean,
    t = y / o.h,
    open = easing(Math.abs(t) * 0.93);
  const swing = 1680000 * noise(s + 1097, y / 3180000, 1.15) + 951000 * noise(s + 1098, y / 1620000, 3);
  const meander = 367000 * noise(s + 1099, y / 813000, 2.32) + 193000 * noise(s + 1100, y / 461000, 4.18);
  const centre = open * swing + meander * (0.28 + 0.72 * open);
  const inner = o.w * (1 - 0.275 * t * t);
  if (Math.abs(t) <= 0.31) return { centre, width: inner };
  const throat =
    395000 + 555000 * (noise(s + 1102, y / 1120000, 1.12) + 1) + 283000 * noise(s + 1103, y / 611000, 1.1);
  const width = mix(inner, Math.max(340000, throat), easing((Math.abs(t) - 0.31) / 0.68));
  return { centre, width };
}
// Threshold queries only use comparisons within ±0.085 of the shore.
// Full height and contour queries still evaluate the complete field.
// The same sample can also return a height limit in metres on dry land.
// Headlands and the bay have their own metre-based distances, so the
// inner stretches use a 1 in 8 or 1 in 10 rise from the waterline.
function continentalSample(w, x, y, thresholdOnly, terrain = false, limit = Infinity) {
  const s = w.s,
    e = w.earth,
    r2 = x * x + y * y;
  // At the coast a continuous signed distance controls the settlement as well as the shore.
  const dh = (x - e.head.p[0]) ** 2 + (y - e.head.p[1]) ** 2,
    db = (x - e.bay.p[0]) ** 2 + (y - e.bay.p[1]) ** 2;
  if (dh < 14700 ** 2) return promontory(w, x, y, thresholdOnly) / (terrain ? 8 : 8100);
  if (db < 46200 ** 2) return bayDistance(w, x, y, thresholdOnly) / (terrain ? 10 : 34000);
  // The protected starting plain grades into the same fractured shore as
  // the rest of the continent. A smooth radial maximum produces round coasts.
  let ridge = 0;
  if (r2 < 292000 ** 2) {
    const distance = Math.sqrt(r2),
      margin = easing((distance - 53500) / 64800);
    const bend =
      margin * (44500 * noise(s + 790, x / 147000, y / 127000) + 19100 * noise(s + 791, x / 70500, y / 87000));
    ridge = 1 - easing((distance + bend - 54000) / 174000);
  }
  let m =
    0.027 +
    0.89 * noise(s + 802, x / 2010000 + 1.32, y / 2010000 + 2.4) +
    0.42 * noise(s + 803, (x - 0.46 * y) / 787000, (y + 0.46 * x) / 787000);
  m = Math.max(m, 0.86 * ridge - 0.17);
  const ocean = e.ocean,
    [ox, oy] = ocean.local(x, y);
  let channel = Infinity,
    core = 0;
  if (Math.abs(ox) < 5900000) {
    const { centre, width } = oceanSection(w, oy);
    const cross = Math.abs(ox - centre);
    channel = cross - width;
    core = Math.min(420000, width * 0.48);
    if (cross < core) return -1;
    if (channel < 1080000) {
      // Keep continental flanks near the centre. At the ends the open water
      // blends into the surrounding oceans instead of growing a ring of land.
      const flank =
        (1 - easing((Math.abs(oy) / ocean.h - 0.27) / 0.92)) * (1 - easing((channel - 115000) / 940000));
      const shelf = channel / 635000 + 0.224 * noise(s + 940, x / 652000, y / 652000);
      m = mix(m, clamp(shelf, -1, 1), flank);
    }
  }
  const c = e.cape,
    [cx, cy] = c.local(x, y);
  if (cy > -595000 && cy < c.len + 967000 && Math.abs(cx) < 1510000) {
    const axis = capeAxis(c, clamp(cy, -60000, c.len));
    const breadth =
      c.w *
      (1 +
        0.21 * Math.sin((15 * cy) / c.len) +
        0.13 * Math.sin((22 * cy) / c.len) +
        0.13 * Math.sin((32 * cy) / c.len + 2));
    const dx = cx - axis;
    const distToSpine = breadth - Math.sqrt(dx * dx + Math.max(0, cy - c.len) ** 2);
    let height = Math.max(distToSpine, -cy + 85000 + 93000 * noise(s + 51, cx / 251000, 2.3));
    for (const isle of c.islands) {
      const v = cy - isle.v,
        u = cx - isle.u - v * isle.shear;
      if (Math.abs(v) < isle.h * 2.7 && Math.abs(u) < isle.w * 2.7) {
        // Reach the floor of the shelf before leaving the search box. A
        // narrow island used to leave a rectangular wall in a coastal blend.
        const r = Math.sqrt((u / isle.w) ** 2 + (v / isle.h) ** 2);
        if (r < 2.7) height = Math.max(height, mix((1 - r) * isle.w, -116000, easing((r - 1.45) / 1.25)));
      }
    }
    const mask =
      (1 - easing((Math.abs(cx) - 635000) / 511000)) *
      easing((cy + 464000) / 245000) *
      (1 - easing((cy - c.len - 392000) / 475000));
    m = mix(m, clamp(height / 117000, -0.99, 0.92), mask);
  }
  // Outside local blends, the remaining octaves can only move a sample
  // by 0.589, 0.242 and 0.069 at these successive cutoffs. Leave 0.085
  // for every threshold used by roads and shoreline checks.
  const plain = channel >= 703000 && ridge <= 0 && dh >= 85200 ** 2 && db >= 177000 ** 2;
  const bounded = thresholdOnly && plain;
  // The coarsest coastal ceiling is 21,800 times the available rise.
  // Its remaining noise amplitudes sum to 0.589, then 0.242. Once that
  // lower bound clears the taper there is no need to sample tiny coves.
  if (plain && terrain && m > 0.59 + limit / 21800) return limit;
  if (bounded && Math.abs(m) > 0.675) return m;
  const coarse =
    0.204 * noise(s + 3, x / 302000 + 3.1, y / 302000 + 2.3) +
    0.143 * noise(s + 6, (x - y * 0.35) / 116000, (y + x * 0.35) / 116000);
  if (bounded && Math.abs(m + coarse) > 0.328) return m + coarse;
  if (plain && terrain && m + coarse > 0.243 + limit / 21800) return limit;
  const rise = 0.071 * noise(s + 16, x / 14200, y / 14200),
    broadShore = 0.102 * noise(s + 13, x / 41500, y / 41500) + rise;
  if (bounded && Math.abs(m + coarse + broadShore) > 0.155) return m + coarse + broadShore;
  const hill = 0.037 * noise(s + 18, x / 4150, y / 4150),
    foot = 0.019 * noise(s + 22, x / 1370, y / 1370),
    cove = 0.009 * noise(s + 28, x / 370, y / 370),
    beach = 0.004 * noise(s + 31, x / 118, y / 118);
  const shoreDetail = broadShore + hill + foot + cove + beach;
  const main = m + coarse + shoreDetail;
  let sea = Infinity,
    edge = Infinity,
    shelfRise = 0,
    inland = -Infinity,
    weight = 1;
  if (channel < 703000) {
    const margin = 0.175 * noise(s + 564, x / 794000, y / 794000) + 0.128 * noise(s + 567, x / 189000, y / 189000);
    shelfRise = 0.034 * noise(s + 569, x / 14800, y / 14800);
    sea = channel / 519000 + margin + coarse + 0.083 * noise(s + 568, x / 34500, y / 34500) + shelfRise;
    // Approach the guaranteed open channel continuously on both sides of
    // its safety margin so the outer shore can follow local coves.
    edge = (channel + 135000) / 127000 + 0.85 * shoreDetail;
  }
  // The ocean and peninsula blends can overlap the inland catchment. Reserve
  // the central river plain after those blends as well, with a noisy watershed.
  if (ridge > 0) inland = 0.396 + 0.54 * coarse + shoreDetail - 1.87 * (1 - ridge);
  const bare = Math.max(inland, Math.min(main, sea, edge));
  let v = bare;
  if (dh < 85200 ** 2) {
    const [u, t] = e.head.local(x, y),
      peninsula = promontory(w, x, y);
    const marine = 1 - easing((Math.sqrt(dh) - 14700) / 70500);
    const merge = easing((Math.sqrt(dh) - 14700) / 13000);
    const profile = mix(
      peninsula / 8100,
      clamp((-u - 16800 + 0.42 * Math.abs(t) + 3700 * noise(s + 711, x / 6200, y / 6200)) / 28900, -0.72, 0.86),
      merge
    );
    v = mix(v, profile, marine);
    weight *= 1 - marine;
  }
  if (db < 177000 ** 2) {
    const local = 1 - easing((Math.sqrt(db) - 46200) / 130800);
    v = mix(v, clamp(bayDistance(w, x, y) / 34000, -0.87, 0.96), local);
    weight *= 1 - local;
  }
  if (!terrain || v <= 0) return v;
  const localScale = dh < 85200 ** 2 ? 8100 / 8 : 34000 / 10;

  // The raw shoreline field includes 118 m coves. Treating it as distance
  // lets a single cove raise a mountain hundreds of metres. Estimate the
  // available rise at successive wavelengths instead. A band can contribute
  // only if the land would stay dry even at the lowest possible value of
  // every omitted octave. The multipliers convert each band's dimensionless
  // clearance to a rise in metres, increasing as the slopes get broader.
  const band = (d, alsoShelf = 0) => {
    if (sea === Infinity) return v - weight * d;
    const value = Math.max(inland - d, Math.min(main - d, sea - alsoShelf, edge - 0.85 * d));
    return v + weight * (value - bare);
  };
  const shore1 = beach + 0.004;
  const shore2 = shore1 + (cove + 0.009);
  const shore3 = shore2 + (foot + 0.019);
  const shore4 = shore3 + (hill + 0.037);
  const shore5 = shore4 + (rise + 0.071);
  const riseLimit = Math.max(
    1500 * v,
    2550 * band(shore1),
    4200 * band(shore2),
    7300 * band(shore3),
    13200 * band(shore4),
    21800 * band(shore5, shelfRise + 0.034)
  );
  if (weight >= 1) return riseLimit;
  // Blend inverse gradients where the local and regional fields meet.
  const local = v * localScale;
  return (riseLimit * local) / mix(riseLimit, local, weight);
}
// Apply the same shoreline to altitude, sea polygons and point queries.
function surveyedMargin(w, x, y, raw, height = false) {
  const site = islandAt(w, x, y);
  if (site) {
    const margin = site.coast(x - site.o[0], y - site.o[1]);
    return height ? margin : margin / 35000;
  }
  const coast = reclaimedMargin(w, x, y, sedimentMargin(w, x, y, raw, height), height);
  return fjordMargin(w, x, y, tidalMargin(w, x, y, coast, height), height);
}
// Preserve the sign of the original shore. Negative values denote water.
export function coastalCeiling(w, x, y, limit) {
  return surveyedMargin(w, x, y, continentalSample(w, x, y, false, true, limit), true);
}
export function continentalField(w, x, y) {
  return surveyedMargin(w, x, y, basinField(w, x, y));
}
// Compute runoff and the old mouth before adding any alluvial islands.
export function basinField(w, x, y) {
  return continentalSample(w, x, y, false);
}
// One isolated wet sample at street scale can be a pond or the end of
// a narrow inlet. Require a dry perimeter well beyond the coarse triangle,
// even when the grid point sits on a sheet edge or a corner of four sheets.
export const shoreStep = 50;
export const lakeSpan = 2200;
export function pondSeed(w, x, y) {
  return w.poolRims.get(x + '/' + y, () => {
    if (continentalField(w, x, y) >= 0) return false;
    const d = shoreStep;
    for (let i = -d; i <= d; i++) {
      if (
        continentalField(w, x + i, y - d) <= 0 ||
        continentalField(w, x + i, y + d) <= 0 ||
        continentalField(w, x - d, y + i) <= 0 ||
        continentalField(w, x + d, y + i) <= 0
      )
        return false;
    }
    return true;
  });
}
// A flooded lattice alone can miss an outlet narrower than one cell.
// Check for a dry rim at 2.5 m intervals. A wider rim can include
// another small, isolated pool when the coast curves inward.
function dryLakeRim(w, x0, y0, x1, y1) {
  function dry(d, step) {
    for (let a = x0 - d; a <= x1 + d; a += step)
      if (continentalField(w, a, y0 - d) <= 0 || continentalField(w, a, y1 + d) <= 0) return false;
    for (let b = y0 - d; b <= y1 + d; b += step)
      if (continentalField(w, x0 - d, b) <= 0 || continentalField(w, x1 + d, b) <= 0) return false;
    return true;
  }
  return [50, 65, 100, 150, 200, 300].some(d => dry(d, 10) && dry(d, 2.5));
}

// Work across sheet boundaries on the same wet vertices as the street
// contours. The bound limits the work near open water, where the lattice
// is unbounded. Cache both outcomes for every connected vertex visited.
function enclosedWater(w, x, y) {
  const cache = w.waterBodies,
    d = shoreStep;
  const id = x + '/' + y;
  if (cache.map.has(id)) return cache.map.get(id);
  const first = continentalField(w, x, y);
  if (first >= 0) return null;
  if (first < -0.08) return 'ocean';
  const queue = [[x, y, id]],
    pending = [queue[0]],
    seen = new Set([id]);
  function save(result) {
    for (const p of queue) cache.get(p[2], () => result);
    return result;
  }
  let x0 = x,
    y0 = y,
    x1 = x,
    y1 = y,
    anchor = queue[0];
  // A deep walk usually reaches an open-sea limit before exploring the
  // whole near-shore patch. An enclosed lake still visits every vertex.
  while (pending.length) {
    const [u, v] = pending.pop();
    for (let a = u - d; a <= u + d; a += d)
      for (let b = v - d; b <= v + d; b += d) {
        const key = a + '/' + b;
        if (seen.has(key)) continue;
        seen.add(key);
        if (cache.map.has(key)) return save(cache.map.get(key));
        const h = continentalField(w, a, b);
        if (h >= 0) continue;
        const p = [a, b, key];
        queue.push(p);
        pending.push(p);
        if (a < anchor[0] || (a === anchor[0] && b < anchor[1])) anchor = p;
        x0 = Math.min(x0, a);
        y0 = Math.min(y0, b);
        x1 = Math.max(x1, a);
        y1 = Math.max(y1, b);
        if (h < -0.08 || queue.length > 1100 || x1 - x0 > lakeSpan || y1 - y0 > lakeSpan) return save('ocean');
      }
  }
  if (queue.length === 1) return save(pondSeed(w, x, y) ? 'pond' : 'ocean');
  return save(dryLakeRim(w, x0, y0, x1, y1) ? 'lake/' + anchor[2] : 'ocean');
}
export function coastalBody(w, x, y) {
  const a = Math.floor(x / shoreStep) * shoreStep,
    b = Math.floor(y / shoreStep) * shoreStep;
  return (
    enclosedWater(w, a, b) ||
    enclosedWater(w, a + shoreStep, b) ||
    enclosedWater(w, a, b + shoreStep) ||
    enclosedWater(w, a + shoreStep, b + shoreStep)
  );
}
export function coastalWater(w, x, y) {
  let body = coastalBody(w, x, y);
  // The analytical waterline can include a small finger between all four
  // dry samples. Follow wet ground to a neighbouring sampled lake only.
  if (!body) {
    const a = Math.round(x / shoreStep) * shoreStep,
      b = Math.round(y / shoreStep) * shoreStep;
    for (let u = a - shoreStep; u <= a + shoreStep; u += shoreStep)
      for (let v = b - shoreStep; v <= b + shoreStep; v += shoreStep) {
        if (!enclosedWater(w, u, v)?.startsWith('lake/')) continue;
        let wet = true;
        for (let i = 1; i < 32; i++)
          if (continentalField(w, mix(x, u, i / 32), mix(y, v, i / 32)) >= 0) {
            wet = false;
            break;
          }
        if (wet) return 'lake';
      }
    return 'ocean';
  }
  return body.startsWith('lake/') ? 'lake' : body;
}
export function shoreMarginAt(w, p) {
  return surveyedMargin(w, p[0], p[1], continentalSample(w, p[0], p[1], true));
}
// Find the first dry-to-wet crossing on a ray. Used for promenades, headlands,
// fishing villages and harbour structures independently of the display zoom.
export function coastRay(w, p, u, limit = 12000, step = 150) {
  let prev = 0;
  if (continentalField(w, ...p) < 0) return;
  for (let d = step; d <= limit; d += step) {
    if (continentalField(w, ...add(p, u, d)) < 0) {
      let lo = prev,
        hi = d;
      for (let k = 0; k < 16; k++) {
        const t = (lo + hi) / 2;
        if (continentalField(w, ...add(p, u, t)) > 0) lo = t;
        else hi = t;
      }
      const shore = add(p, u, (lo + hi) * 0.5);
      return { shore, u, d: (lo + hi) * 0.5 };
    }
    prev = d;
  }
}
export function coastNear(w, p, r) {
  const e = continentalField(w, ...p);
  if (Math.abs(e) > 0.145) return;
  const gx = continentalField(w, p[0] - 560, p[1]) - continentalField(w, p[0] + 560, p[1]);
  const gy = continentalField(w, p[0], p[1] - 560) - continentalField(w, p[0], p[1] + 560);
  const a = Math.atan2(gy, gx);
  for (let theta of [0, -0.64, 0.64, 1.56, -1.56, 3.14]) {
    const n = dir(a + theta),
      start = e < 0 ? add(p, n, -r) : p;
    const hit = coastRay(w, start, n, e < 0 ? r * 1.5 : r, clamp(r / 10, 58, 650));
    if (!hit) continue;
    if (
      [80, 170, 320].every(
        d => continentalField(w, ...add(hit.shore, n, d)) < 0 && continentalField(w, ...add(hit.shore, n, -d)) > 0
      )
    )
      return hit;
  }
}
