import { clamp, dot, segDist2, sub, unit } from './math.js';
import { sampleWaterscape, waterCycle, waterStage, waterscapeAt } from './waterscapes.js';
import { surveyWater } from './boat-water.js';

// The outer contour first wets the surface, then deepens towards the
// highest stand. It remains a wading margin throughout the cycle.
export function stageDepth(level, contour) {
  if (level + 1e-9 < contour) return 0;
  const peak = 0.31 * 0.89;
  if (level >= 1) return peak;
  return 0.012 + (peak - 0.012) * clamp((level - contour) / (1 - contour));
}

// Signed metres per second along a surveyed axis. The seaward axis of a
// tidal inlet reverses on the flood. Supply on a river never runs uphill.
// Keep a swimmer able to make headway against the deepest flood.
export function currentAtStage(kind, depth, stage, ebb = false) {
  if (!(depth > 0) || kind === 'lake') return 0;
  const drag = clamp(depth / 0.72);
  const section = drag * (0.27 + 0.5 * Math.sqrt(clamp(depth / 4)));
  if (kind === 'river') return section * (1 + 0.59 * stage);
  if (kind !== 'sea' || stage <= 0 || stage >= 1) return 0;
  return (ebb ? 1 : -1) * section * 2 * Math.sqrt(stage * (1 - stage));
}

export function currentSpeed(kind, depth, minutes) {
  const phase = minutes % 744;
  const { tide, flood } = waterCycle(minutes);
  return currentAtStage(kind, depth, kind === 'river' ? flood : tide, phase > 372 || (phase < 0 && phase > -372));
}

// A floodplain is surveyed in station order, including bends. Smooth the
// tangent over the adjacent two stations. Estuary distances are in local
// metres. Let tidal exchange weaken towards the outer shelf and margins.
export function waterCurrentAxis(site, p) {
  const { u, v, rows } = site;
  if (!u || !v) return null;
  const d = sub(p, site.p), s = dot(d, u);
  if (site.channel && rows?.length > 1) {
    let a = 0, b = rows.length - 1;
    while (b - a > 1) {
      const k = (a + b) >> 1;
      if (rows[k].s < s) a = k;
      else b = k;
    }
    return unit(sub(rows[Math.min(rows.length - 1, b + 1)].p, rows[Math.max(0, a - 1)].p));
  }
  if (!site.banks) return null;
  const offshore = s / site.scale;
  const lateral = Math.abs(dot(d, v)) / site.scale;
  const k = clamp((3481 - offshore) / 1950) * clamp(offshore / 128) * clamp((1170 - lateral) / 890);
  return [u[0] * k, u[1] * k];
}

// A gauge belongs to the waterway. All stops on the same floodplain
// or tidal plan use it, including dry overlooks and the oxbow.
export function currentGauge(site) {
  if (!site || !(site.channel && site.rows || site.banks)) return null;
  const stations = site.rows
    ? [0.5, 0.39, 0.61, 0.28, 0.72].map(t => site.rows[Math.floor(site.rows.length * t)].p)
    : [1080, 900, 730, 1260, 580].map(m => [
      site.p[0] + site.u[0] * m * site.scale,
      site.p[1] + site.u[1] * m * site.scale
    ]);
  for (const p of stations) {
    const sample = sampleWaterscape(site, ...p);
    if (!(sample?.depth > 0) || !['river', 'sea'].includes(sample.water)) continue;
    const axis = waterCurrentAxis(site, p);
    if (axis) return { p: p.slice(), axis, kind: sample.water, depth: sample.depth };
  }
  return null;
}

function chartReachAxis(w, p) {
  const reach = w.watercourseAt(...p);
  if (!(reach?.bankDistance <= 0) || !/^(river|brook)\//.test(reach.id)) return null;
  const path = w.riverProfile(reach.id)?.points;
  let nearest = Infinity, axis;
  if (path) for (let i = 1; i < path.length; i++) {
    const a = path[i - 1].p, b = path[i].p;
    const distance = segDist2(p, a, b);
    if (distance < nearest && (a[0] !== b[0] || a[1] !== b[1])) {
      nearest = distance;
      axis = unit(sub(b, a));
    }
  }
  return axis;
}

// Null on dry land, [0,0] for a slack channel, enclosed pool or open
// water without a charted current. Supplying a time never advances a save.
export function surveyCurrent(w, p, minutes = 0) {
  if (!Number.isFinite(minutes) || !Array.isArray(p) || p.length !== 2 ||
    !p.every(n => Number.isFinite(n) && Math.abs(n) <= 2 ** 40)) throw new RangeError('Expected a finite point and time');
  const site = waterscapeAt(w, ...p);
  const sample = sampleWaterscape(site, ...p);
  if (sample?.inundation != null) {
    const level = waterStage(sample.code, waterCycle(minutes));
    return stageDepth(level, sample.inundation) ? [0, 0] : null;
  }
  const water = surveyWater(w, p);
  if (!water) return null;
  if (water.kind === 'lake') return [0, 0];
  const axis = sample?.water ? waterCurrentAxis(site, p) : water.kind === 'river' ? chartReachAxis(w, p) : null;
  const speed = axis && currentSpeed(water.kind, water.depth, minutes);
  return speed ? [speed * axis[0], speed * axis[1]] : [0, 0];
}
