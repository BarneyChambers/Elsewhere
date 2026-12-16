// The horizontal planner preserves property frontages, exits and river crossings.
// Design the vertical alignment once per complete link, before cropping it into
// atlas ways. A valley can affect the approach several kilometres up the road.
import { bounds, clamp, dist, hits, lerp, mix, length, along, simplify } from './math.js';
import { climatePoint } from './relief.js';
import { rivers } from './drainage.js';
import { splitBridges } from './topology.js';

const passLimits = {
  motorway: 0.065,
  trunk: 0.075,
  primary: 0.08,
  secondary: 0.095,
  tertiary: 0.12,
  unclassified: 0.125
};
const passStep = 28;

function gradeBand(stations, ground, limit, town) {
  const last = stations.length - 1;
  // The road must be able to reach both towns. The upper envelope also
  // keeps a high saddle from pulling the deck hundreds of metres above
  // the valley floor. Prefer boring through rock to an impossible pier.
  // Protect the street approaches. Reserve reachable heights at urban
  // vertices before a distant ravine can pull intersections underground.
  const ceiling = ground.map(h => h + 82);
  const floor = ground.map(() => -Infinity);
  floor[0] = ceiling[0] = ground[0];
  floor[last] = ceiling[last] = ground[last];
  let a = 0,
    b = last;
  while (b - a > 1) {
    // Work from the two town centres towards the middle. A distant
    // hillside must yield to the connected approach at either end.
    let i = a + 1,
      j = b - 1;
    while (i < b && !town[i]) i++;
    while (j > a && !town[j]) j--;
    if (i >= b) break;
    const k = stations[i] <= stations[last] - stations[j] ? i : j;
    const up = limit * (stations[k] - stations[a]),
      down = limit * (stations[b] - stations[k]);
    const h = clamp(
      ground[k],
      Math.max(floor[a] - up, floor[b] - down),
      Math.min(ceiling[a] + up, ceiling[b] + down)
    );
    floor[k] = ceiling[k] = h;
    if (k === i) a = k;
    else b = k;
  }
  for (const direction of [1, -1]) {
    for (let k = 1; k <= last; k++) {
      const i = direction === 1 ? k : last - k,
        j = i - direction;
      const rise = limit * Math.abs(stations[i] - stations[j]);
      ceiling[i] = Math.min(ceiling[i], ceiling[j] + rise);
      floor[i] = Math.max(floor[i], floor[j] - rise);
    }
  }
  for (let i = 0; i <= last; i++) ceiling[i] = Math.max(ceiling[i], floor[i]);
  function trace(direction) {
    const bed = [];
    const start = direction === 1 ? 0 : last;
    bed[start] = ground[start];
    for (let k = 1; k <= last; k++) {
      const i = direction === 1 ? k : last - k,
        j = i - direction;
      const rise = limit * Math.abs(stations[i] - stations[j]);
      bed[i] = clamp(ground[i], Math.max(floor[i], bed[j] - rise), Math.min(ceiling[i], bed[j] + rise));
    }
    return bed;
  }
  const forward = trace(1),
    backward = trace(-1);
  let bed = forward.map((h, i) => (h + backward[i]) / 2);
  // Round changes in grade without rounding the survey or moving a town.
  // The slopes after each pass are convex combinations of adjacent slopes.
  // Lower-speed hill roads have tighter bends and shorter vertical curves.
  for (let lap = 0; lap < (limit >= 0.1 ? 2 : 8); lap++) {
    const next = bed.slice();
    for (let i = 1; i < last; i++) {
      if (town[i]) continue;
      const t = (stations[i] - stations[i - 1]) / (stations[i + 1] - stations[i - 1]);
      next[i] = (bed[i] + mix(bed[i - 1], bed[i + 1], t)) / 2;
    }
    bed = next;
  }
  return bed;
}

function passSurvey(w, f, limit, low = false, checkStreams = true) {
  // Separate whole mountain passes from shorter lowland earthworks.
  // Probe long straights too. Express roads have sparser shape points.
  let rugged = false;
  for (let k = 1; k < f.p.length && !rugged; k++) {
    const a = f.p[k - 1],
      b = f.p[k],
      n = Math.ceil(dist(a, b) / 580);
    for (let i = 0; i <= n; i++)
      if (climatePoint(w, ...lerp(a, b, i / n), null) > 825) {
        rugged = true;
        break;
      }
  }
  if (low ? rugged : !rugged) return null;
  const urban = p => f.tags.highway !== 'motorway' && w.grade.towns(...p).some(t => dist(t.p, p) < t.r + 120);
  // Keep the original street and one segment past its last frontage.
  // Only solve the remaining dry, rural reaches. Intermediate streets on
  // long links are also protected by the station survey below.
  if (low) {
    const street = f.p.map(urban);
    if (street.some(Boolean)) return ruralReaches(w, f, limit, street, checkStreams);
  }
  const path = [f.p[0]],
    stations = [0],
    index = [0];
  for (let k = 1; k < f.p.length; k++) {
    const a = f.p[k - 1],
      b = f.p[k],
      span = dist(a, b),
      n = Math.max(1, Math.ceil(span / passStep));
    for (let i = 1; i <= n; i++) {
      path.push(i === n ? b : lerp(a, b, i / n));
      stations.push(stations.at(-1) + span / n);
    }
    index.push(path.length - 1);
  }
  if (stations.at(-1) < 350) return null;
  // A straight can cross an entire town before its first bend. Protect
  // intermediate street heights in both lowland and mountain surveys.
  const town = path.map(urban);
  if (low) {
    let change = 0;
    for (let i = 0; i < path.length; i += 4) {
      if (town[i]) continue;
      change = Math.max(change, Math.abs(w.grade.lowlands.at(...path[i], 132)));
      if (change > 0.55) break;
    }
    if (change <= 0.55) return null;
  }
  const ground = path.map((p, i) =>
    i === 0 || i === path.length - 1 ? w.grade.height(...p) : w.grade.sample(...p)
  );
  const net = Math.abs(ground.at(-1) - ground[0]) / stations.at(-1);
  // On a short link the existing exits themselves can demand a steeper
  // average. A straight ramp is the gentlest possible way to connect them.
  limit = Math.max(net, limit);
  if (!ground.some((h, i) => i && Math.abs(h - ground[i - 1]) > (stations[i] - stations[i - 1]) * limit))
    return null;
  // A through crossing has its own crown, side roads, approaches and
  // water clearance. Test the original section, never the query crop.
  if (low && checkStreams) {
    const pieces = splitBridges([f], rivers(w, f.box, 16));
    if (pieces.some(part => part.tags.bridge)) return approachPlans(w, f, pieces, limit);
  }
  const heights = gradeBand(stations, ground, limit, town);
  const delta = heights.map((h, i) => h - ground[i]);
  const works = passStructures(stations, delta);
  // Preserve original bends and section boundaries. A straight climbing
  // lane can drop intermediate stations only where it has no town to meet.
  const compact = f.tier === 2 && !works.some(Boolean);
  if (!compact && !town.some(Boolean)) return { path, heights, delta, index, limit, works };
  const keep = [0],
    ends = [0];
  for (let k = 1; k < index.length; k++) {
    const a = index[k - 1],
      b = index[k];
    if (b > a + 1 && town.slice(a, b + 1).some(Boolean)) streetStations(keep, a, b, stations, heights, works);
    else if (compact) keep.push(b);
    else for (let i = a + 1; i <= b; i++) keep.push(i);
    ends.push(keep.length - 1);
  }
  const pick = array => keep.map(i => array[i]);
  return { path: pick(path), heights: pick(heights), delta: pick(delta), index: ends, limit, works: pick(works) };
}

// Simplify the elevation profile to 15 cm on open streets. Preserve the
// stations on both sides of every portal for the interpolation below.
function streetStations(keep, start, end, stations, heights, works) {
  for (let i = start + 1; i <= end; i++) {
    if (i < end && !works[i - 1] && !works[i] && !works[i + 1]) continue;
    if (i === start + 1) keep.push(i);
    else {
      const profile = [];
      for (let j = start; j <= i; j++) profile.push([stations[j], heights[j], j]);
      for (const [, , index] of simplify(profile, 0.15).slice(1)) keep.push(index);
    }
    start = i;
  }
}

const passPortal = { bridge: 7, tunnel: -10 };
function passStructures(stations, delta) {
  const works = delta.map(d => (d > passPortal.bridge ? 'bridge' : d < passPortal.tunnel ? 'tunnel' : null));
  // Short or shallow dips are better handled with fill or a cutting. Assess
  // the entire crossing, including portions on either side of a map seam.
  for (let i = 1; i < works.length - 1;) {
    const job = works[i];
    if (!job) {
      i++;
      continue;
    }
    const edge = passPortal[job];
    const span = k => mix(stations[k - 1], stations[k], (edge - delta[k - 1]) / (delta[k] - delta[k - 1]));
    let end = i,
      peak = 0;
    while (works[end] === job) {
      peak = Math.max(peak, Math.abs(delta[end]));
      end++;
    }
    if (peak < (job === 'bridge' ? 22 : 28) || span(end) - span(i) < (job === 'bridge' ? 34 : 56))
      works.fill(null, i, end);
    i = end;
  }
  return works;
}

function passPlan(w, f) {
  const limit = passLimits[f?.tags?.highway];
  if (!limit || !f.from?.startsWith('p') || !f.to?.startsWith('p') || f.id !== f.from + '~' + f.to || f.structure)
    return null;
  return w.passGrades.get(f.id, () => passSurvey(w, f, limit));
}

// A coarse query retains the original centreline. Only inspect the whole
// profile when the user actually opens it, not when painting a continent.
export function surveyedRoad(w, f) {
  const plan = passPlan(w, f);
  if (!plan) return f;
  const { path, heights, limit } = plan;
  return { ...f, structure: { path, heights }, pass: { limit } };
}

// Locate both ends of a structure between survey stations. A steep shelf
// may need a bore and a viaduct on the same straight. Keep the short open
// section between them so both portals meet the earth at road level.
function passSections(section, plan, first, last, base) {
  const { path, heights, delta, works, limit } = plan;
  const out = [];
  let p = [path[first]],
    h = [heights[first]],
    work = works[first],
    segment = 1,
    markers = [0];
  const atStart = first > 0;
  function emit(continuation) {
    if (p.length < 2) return;
    const tags = work ? { ...section.tags, [work]: 'yes', layer: work === 'bridge' ? '1' : '-1' } : section.tags;
    const id = section.id + (out.length ? '/grade/' + out.length : '');
    const pass = { limit };
    // Furniture follows the original street, even if a distant ravine
    // inserts a portal earlier in this section.
    if (!work) {
      pass.section = section.id;
      pass.segments = markers;
    }
    if (work) {
      if (out.length || !atStart) pass.entrance = true;
      if (!continuation) pass.exit = true;
    }
    out.push({ ...section, id, p, box: bounds(p), tags, pass, structure: { path: p, heights: h } });
    p = [p.at(-1)];
    h = [h.at(-1)];
    markers = [0];
  }
  for (let i = first + 1; i <= last; i++) {
    while (i > plan.index[base + segment]) segment++;
    if (work !== works[i]) {
      const portal = job => {
        const t = (passPortal[job] - delta[i - 1]) / (delta[i] - delta[i - 1]);
        if (t > 1e-6) {
          markers.push(segment);
          p.push(t > 1 - 1e-6 ? path[i] : lerp(path[i - 1], path[i], t));
          h.push(t > 1 - 1e-6 ? heights[i] : mix(heights[i - 1], heights[i], t));
        }
        emit(false);
      };
      if (work) {
        portal(work);
        work = null;
      }
      if (works[i]) {
        portal(works[i]);
        work = works[i];
      }
    }
    if (p.at(-1) !== path[i]) {
      markers.push(segment);
      p.push(path[i]);
      h.push(heights[i]);
    }
  }
  emit(last + 1 < path.length);
  return out;
}

// Split only at original, rural vertices. A street retains every bend
// through a settlement and one complete segment beyond the last frontage.
// Plan rivers against the whole link first so abutment IDs never depend on
// this additional partition. The shorter calls do not recurse into town.
function ruralReaches(w, f, limit, street, checkStreams) {
  const reaches = [];
  function fragment(a, b) {
    const p = f.p.slice(a, b + 1);
    return { ...f, id: a ? f.id + '/rural/' + a : f.id, parent: f.parent ?? f.id, p, box: bounds(p) };
  }
  let prev = 0;
  for (let a = 0; a < street.length; a++) {
    if (street[a]) continue;
    let b = a;
    while (b + 1 < street.length && !street[b + 1]) b++;
    if (b > a) {
      const part = fragment(a, b);
      if (length(part.p) >= 350) {
        const design = passSurvey(w, part, limit, true, false);
        if (design) {
          if (a > prev) reaches.push({ part: fragment(prev, a) });
          reaches.push({ part, design });
          prev = b;
        }
      }
    }
    a = b;
  }
  if (!reaches.length) return null;
  if (checkStreams) {
    const parts = splitBridges([f], rivers(w, f.box, 16));
    if (parts.some(part => part.tags.bridge)) return approachPlans(w, f, parts, limit);
  }
  if (prev < street.length - 1) reaches.push({ part: fragment(prev, street.length - 1) });
  return { reaches };
}

// A rolling lowland approach requires a cut only where its measured
// stations exceed the design slope. The parent intercity link may cross
// dozens of districts. Reuse the atlas's fixed sections and hold their ends
// to the smooth ground, independent of any requesting crop.
function approachPlans(w, f, pieces, limit) {
  // Retain the original bridge ID and the plan view of both abutments.
  // The floodplain may interrupt a long road cutting. Re-run the grade
  // solve on each dry reach with both ends pinned to the actual ground.
  const reaches = [];
  for (const [i, piece] of pieces.entries()) {
    const part = { ...piece, parent: f.parent ?? f.id, from: f.from, to: f.to };
    const total = length(part.p);
    // A bridge ramp influences the first 16 m of land. Leave another
    // ramp length and a terrain sample for lane and shoulder blending.
    const a = pieces[i - 1]?.tags.bridge ? 34 : 0;
    const b = pieces[i + 1]?.tags.bridge ? total - 34 : total;
    if (part.tags.bridge || b - a < 350) {
      reaches.push({ part });
      continue;
    }
    const chain = [0];
    for (let k = 1; k < part.p.length; k++) chain.push(chain.at(-1) + dist(part.p[k - 1], part.p[k]));
    function pieceOfRoad(lo, hi, suffix) {
      const p = [lo === 0 ? part.p[0] : along(part.p, lo)];
      for (let j = 1; j < chain.length - 1; j++)
        if (chain[j] > lo + 0.0001 && chain[j] < hi - 0.0001) p.push(part.p[j]);
      p.push(hi === total ? part.p.at(-1) : along(part.p, hi));
      return { ...part, id: part.id + suffix, p, box: bounds(p) };
    }
    const core = pieceOfRoad(a, b, '');
    const design = passSurvey(w, core, limit, true, false);
    if (!design) {
      reaches.push({ part });
      continue;
    }
    if (a) reaches.push({ part: pieceOfRoad(0, a, '/approach/0') });
    if (design.reaches) reaches.push(...design.reaches);
    else reaches.push({ part: core, design });
    if (b < total) reaches.push({ part: pieceOfRoad(b, total, '/approach/1') });
  }
  return reaches.some(q => q.design) ? { reaches } : null;
}

function countryPlan(w, f) {
  if (
    !['motorway', 'trunk', 'primary', 'secondary'].includes(f.tags.highway) ||
    f.tier > 1 ||
    !f.from?.startsWith('p') ||
    !f.to?.startsWith('p') ||
    f.structure ||
    f.tags.bridge ||
    f.tags.tunnel
  )
    return null;
  const parent = f.from + '~' + f.to;
  if (f.id !== parent && f.parent !== parent) return null;
  return w.passGrades.get('country/' + f.id, () => passSurvey(w, f, passLimits[f.tags.highway], true));
}

export function profileRoad(w, f, sections) {
  const surveyed = surveyedRoad(w, f);
  if (surveyed !== f || !f?.tags?.highway || f.structure) return surveyed;
  const pieces = sections(f);
  const plans = pieces.flatMap(part => {
    const design = countryPlan(w, part);
    return design?.reaches ?? [{ part, design }];
  });
  if (!plans.some(q => q.design)) return f;
  const path = [],
    heights = [];
  for (const [i, { part, design }] of plans.entries()) {
    const points = design?.path ?? part.p;
    for (let k = i ? 1 : 0; k < points.length; k++) {
      path.push(points[k]);
      heights.push(design ? design.heights[k] : w.grade.height(...points[k]));
    }
  }
  return { ...f, structure: { path, heights }, pass: { limit: passLimits[f.tags.highway] } };
}

export function gradedSections(w, f, sections, reach) {
  if (!f.from || !f.tags.highway || !sections.some(s => hits(s.box, reach))) return sections;
  const plan = passPlan(w, f);
  if (!plan)
    return sections.flatMap(s => {
      if (!hits(s.box, reach)) return [s];
      const low = countryPlan(w, s);
      if (!low) return [s];
      const reaches = low.reaches ?? [{ part: s, design: low }];
      return reaches.flatMap(({ part, design }) =>
        design ? passSections(part, design, 0, design.path.length - 1, 0) : [part]
      );
    });
  const out = [];
  let i = 0;
  for (const section of sections) {
    const base = i,
      start = plan.index[i];
    i += section.p.length - 1;
    if (hits(section.box, reach)) out.push(...passSections(section, plan, start, plan.index[i], base));
  }
  return out;
}

// Place crossings, lamps and stops along the original straight, regardless
// of changes in slope. Independently clipped water crossings no longer
// have a one-to-one correspondence between vertices and survey markers.
export function streetFrontage(f) {
  const markers = !f.source && f.pass?.segments;
  if (!markers || !markers.some((s, i) => s === markers[i + 1])) return f;
  const end = (_, i) => markers[i] !== markers[i + 1];
  return { ...f, p: f.p.filter(end), pass: { ...f.pass, segments: markers.filter(end) } };
}
