// Water elevation stays in the existing datum. The negative bed is sampled
// separately, so ships, bridges and the coast never inherit the ocean depth.
import { clamp, gridHash, LRU, mix, noise, roll } from './math.js';
import { oceanSection, continentalField, coastalWater, basinField } from './geography.js';
import { plateMotion } from './tectonics.js';

const abyssPitch = 16384,
  hotspotPitch = 348000;
function abyssRamp(x) {
  const t = clamp(x);
  return t * t * (3 - 2 * t);
}

function abyssNode(w, i, j) {
  return (w._abyss ??= new LRU(2048)).get(i + '/' + j, () => {
    const x = i * abyssPitch,
      y = j * abyssPitch,
      m = plateMotion(w, x, y);
    return { margin: -basinField(w, x, y), compression: m.compression, extension: m.extension };
  });
}
function basinShape(w, x, y) {
  const e = x / abyssPitch,
    n = y / abyssPitch;
  const i = Math.floor(e),
    j = Math.floor(n);
  let a = w._abyssLast;
  if (!a || a.i !== i || a.j !== j)
    w._abyssLast = a = {
      i,
      j,
      nw: abyssNode(w, i, j),
      ne: abyssNode(w, i + 1, j),
      sw: abyssNode(w, i, j + 1),
      se: abyssNode(w, i + 1, j + 1)
    };
  const u = e - i,
    v = n - j;
  const value = k => mix(mix(a.nw[k], a.ne[k], u), mix(a.sw[k], a.se[k], u), v);
  return { margin: value('margin'), compression: value('compression'), extension: value('extension') };
}

// The plate carries older cones away from the melt source. Their tops are
// bevelled before subsequent subsidence. Each track fits its owning cell.
export function volcanicTrack(w, i, j) {
  return (w._hotspots ??= new LRU(128)).get(i + '/' + j, () => {
    const s = gridHash(w.s + 715331, i, j);
    if (roll(s, 1) > 0.56) return [];
    const cx = (i + 0.4 + 0.2 * roll(s, 2)) * hotspotPitch,
      cy = (j + 0.4 + 0.2 * roll(s, 3)) * hotspotPitch;
    const {
      drift: [dx, dy]
    } = plateMotion(w, cx, cy);
    const a = Math.atan2(dy, dx),
      c = Math.cos(a),
      d = Math.sin(a);
    const cones = [];
    for (let k = 0; k < 5; k++) {
      const along = (k - 2) * 38200,
        cross = 15000 * (roll(s, 4 + k) - 0.5);
      const p = [cx + c * along - d * cross, cy + d * along + c * cross];
      const radius = 17700 + 11500 * roll(s, 11 + k);
      cones.push({
        id: 'hotspot/' + i + '/' + j + '/' + k,
        p,
        radius,
        age: k / 4,
        height: radius * (0.102 + 0.104 * roll(s, 17 + k)),
        cap: 1 - 0.39 * abyssRamp((k - 1) / 3)
      });
    }
    return cones;
  });
}

const ventPitch = 16000;
function axialCracks(s, u, v) {
  return noise(s + 18646, (u + 0.18 * v) / 152000, (v - 0.18 * u) / 24400);
}

// Leave the ends of each axial interval clear. Even the widest mound fits
// wholly inside its interval. Prefer fractured patches of young axial rock.
// Geological setting https://oceanservice.noaa.gov/facts/vents.html
function ventSite(w, row) {
  return (w._vents ??= new LRU(128)).get(row, () => {
    const s = gridHash(w.s + 18649, 0, row);
    if (roll(s, 0) < 0.23) return null;
    let best = Infinity,
      p;
    for (let k = 0; k < 12; k++) {
      const v = ventPitch * (row + 0.05 + 0.9 * roll(s, 10 + k));
      const u = oceanSection(w, v).centre + (roll(s, 22 + k) - 0.5) * 6300;
      const score = Math.abs(axialCracks(w.s, u, v));
      if (score >= best) continue;
      best = score;
      p = w.earth.ocean.at(u, v);
    }
    const [x, y] = p;
    if (continentalField(w, x, y) > -0.48 || basinShape(w, x, y).margin < 0.5) return null;
    const cones = volcanicTrack(w, Math.floor(x / hotspotPitch), Math.floor(y / hotspotPitch));
    if (cones.some(c => Math.hypot(x - c.p[0], y - c.p[1]) <= c.radius + 100)) return null;
    return { id: 'vent/' + row, p, radius: 36 + roll(s, 1) * 35, height: 9 + roll(s, 2) * 17 };
  });
}

export function hydrothermalVentsIn(w, box) {
  if (!Array.isArray(box) || box.length !== 4 || !box.every(n => Number.isFinite(n) && Math.abs(n) <= 2 ** 40))
    throw new RangeError('Expected four finite coordinates in world bounds');
  const [l, t, r, b] = box;
  if (r < l || b < t || r - l + b - t > 32000000) throw new RangeError('Invalid or oversized vent search');
  const { local } = w.earth.ocean;
  const vs = [local(l, t)[1], local(l, b)[1], local(r, t)[1], local(r, b)[1]];
  const start = Math.floor(Math.min(...vs) / ventPitch),
    end = Math.floor(Math.max(...vs) / ventPitch);
  const result = [];
  for (let row = start; row <= end; row++) {
    const site = ventSite(w, row);
    if (!site) continue;
    const [x, y] = site.p;
    if (l <= x && x <= r && t <= y && y <= b) result.push({ ...site, p: [x, y] });
  }
  return result;
}

export function marineRelief(w, x, y, margin) {
  const s = w.s,
    bed = basinShape(w, x, y);
  const [u, v] = w.earth.ocean.local(x, y),
    { centre } = oceanSection(w, v);
  const cross = u - centre;
  const axial = abyssRamp(1 - Math.abs(cross) / 174000);
  const spreading = Math.max(axial, bed.extension);
  const slope = abyssRamp((bed.margin - 0.116) / 0.267);
  const trench = bed.compression * abyssRamp((bed.margin - 0.08) / 0.19);
  const shelf = clamp(bed.margin / 0.13);
  // Temperature and subsidence both increase the contrast between young,
  // cracked axial basalt and the sedimented plains. Breaks in the ridge
  // are oblique, offset scarps. Median valley incises the centre line.
  const cracks = axialCracks(s, u, v);
  const rift = abyssRamp(1 - Math.abs(cross) / 16100);
  const fracture = spreading * abyssRamp(1 - Math.abs(cracks) / 0.086);
  const rough = noise(s + 18632, x / 4740, y / 5080);
  const abyss =
    4730 +
    504 * noise(s + 18631, x / 399000, y / 418000) +
    82 * rough -
    spreading * (2120 + 314 * noise(s + 18647, x / 9160, y / 13800)) +
    rift * 488 +
    fracture * 403 +
    trench * 3440;
  // Confined sediment flows incise the slope, lose confinement on the
  // rise, and spread a prograding lobe at its foot.
  const course = noise(s + 18633, x / 65900, y / 83700) + 0.045 * rough;
  const incision = abyssRamp(1 - Math.abs(course) / (0.041 + 0.07 * slope));
  const fan = abyssRamp(1 - Math.abs(course) / 0.265) * abyssRamp(1 - Math.abs(bed.margin - 0.395) / 0.091);
  const cut = incision * abyssRamp(1 - Math.abs(bed.margin - 0.24) / 0.15);
  const forms = [
    slope < 0.04
      ? 'continental-shelf'
      : slope < 0.87
        ? 'continental-slope'
        : bed.margin < 0.416
          ? 'continental-rise'
          : 'abyssal-plain'
  ];
  let depth = mix(32 + 128 * shelf + 14 * rough, abyss, slope) + 773 * cut - 336 * fan;
  // The break straddles the change from shelf to slope on the regional
  // depth curve. A superimposed canyon can cut through both sides.
  if (slope >= 0.012 && slope < 0.076) forms.push('shelf-break');
  if (cut > 0.23) forms.push('submarine-canyon');
  if (fan > 0.28) forms.push('submarine-fan');
  if (spreading * slope > 0.37) forms.push('mid-ocean-ridge');
  if (rift * slope > 0.35) forms.push('median-valley');
  if (fracture * slope > 0.19) forms.push('fracture-zone');
  if (trench > 0.24 && slope > 0.62) forms.push('ocean-trench');
  let edifice = null;
  if (slope > 0.22) {
    const cones = volcanicTrack(w, Math.floor(x / hotspotPitch), Math.floor(y / hotspotPitch));
    let high = 0;
    for (const cone of cones) {
      const q = Math.hypot(x - cone.p[0], y - cone.p[1]) / cone.radius;
      if (q >= 1) continue;
      const h = Math.min(cone.cap, (1 - q) * (1 - q * 0.36)) * cone.height;
      if (h > high) {
        edifice = cone;
        high = h;
      }
    }
    if (edifice) {
      const rise = abyssRamp((slope - 0.22) / 0.6) * high;
      depth = Math.max(29 + edifice.age * 327, depth - rise);
      if (rise > 220) forms.push(edifice.cap < 0.87 ? 'guyot' : 'seamount');
    }
  }
  let vent = null;
  if (rift > 0 && slope > 0.5) {
    const site = ventSite(w, Math.floor(v / ventPitch));
    if (site) {
      const q = Math.hypot(x - site.p[0], y - site.p[1]) / site.radius;
      if (q < 1) {
        depth -= site.height * (0.32 * abyssRamp(1 - q) + 0.68 * abyssRamp(1 - 6 * q));
        vent = site.id;
        forms.push('hydrothermal-vent');
      }
    }
  }
  // Fine bays affect only their own shore ramp. Do not multiply the
  // kilometre-scale abyssal depth by the last metre-scale coast octave.
  const wet = Math.max(0, -margin);
  depth = Math.max(0, Math.min(depth, wet * (580 + abyssRamp((wet - 0.044) / 0.24) * 39800)));
  const rock = edifice || spreading > 0.48 ? 'basalt' : slope < 0.15 ? 'sandstone' : 'basalt';
  const sediment =
    edifice || spreading > 0.48
      ? 'pillow basalt'
      : fan > 0.28
        ? 'turbidite'
        : slope < 0.15
          ? 'shelf sand'
          : 'pelagic mud';
  return {
    elevation: -depth,
    depth,
    waterLevel: 0,
    forms,
    rock,
    sediment,
    vent,
    edifice: edifice?.id || null,
    age: edifice?.age ?? clamp(1 - spreading)
  };
}

export function seafloorAt(w, x, y) {
  if (!Number.isFinite(x) || !Number.isFinite(y) || Math.max(Math.abs(x), Math.abs(y)) > 2 ** 40)
    throw new RangeError('Expected finite coordinates in world bounds');
  const margin = continentalField(w, x, y);
  if (margin >= 0 || coastalWater(w, x, y) !== 'ocean') return null;
  return marineRelief(w, x, y, margin);
}
