// The horizontal planner preserves property frontages, exits and river crossings.
// Design the vertical alignment once per complete link, before cropping it into
// atlas ways. A valley can affect the approach several kilometres up the road.
import { bounds, clamp, dist, hits, lerp, mix } from './math.js';
import { climatePoint } from './relief.js';

const passLimits = {
  motorway: 0.065,
  trunk: 0.075,
  primary: 0.08,
  secondary: 0.095,
  tertiary: 0.105,
  unclassified: 0.11
};
const passStep = 28;

function gradeBand(stations, ground, limit) {
  const last = stations.length - 1;
  // The road must be able to reach both towns. The upper envelope also
  // keeps a high saddle from pulling the deck hundreds of metres above
  // the valley floor. Prefer boring through rock to an impossible pier.
  const ceiling = ground.map(h => h + 82);
  ceiling[0] = ground[0];
  ceiling[last] = ground[last];
  for (const direction of [1, -1]) {
    for (let k = 1; k <= last; k++) {
      const i = direction === 1 ? k : last - k,
        j = i - direction;
      const rise = limit * Math.abs(stations[i] - stations[j]);
      ceiling[i] = Math.min(ceiling[i], ceiling[j] + rise);
    }
  }
  const floor = stations.map(x => Math.max(ground[0] - x * limit, ground[last] - (stations[last] - x) * limit));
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
  for (let lap = 0; lap < 8; lap++) {
    const next = bed.slice();
    for (let i = 1; i < last; i++) {
      const t = (stations[i] - stations[i - 1]) / (stations[i + 1] - stations[i - 1]);
      next[i] = (bed[i] + mix(bed[i - 1], bed[i + 1], t)) / 2;
    }
    bed = next;
  }
  return bed;
}

function passSurvey(w, f, limit) {
  // Skip the hydrology survey entirely in the lowlands. Probe long straights
  // too, since express roads have much sparser shape points.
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
  if (!rugged) return null;
  const path = [f.p[0]],
    stations = [0],
    index = [0];
  for (let k = 1; k < f.p.length; k++) {
    const a = f.p[k - 1],
      b = f.p[k],
      span = dist(a, b),
      n = Math.ceil(span / passStep);
    for (let i = 1; i <= n; i++) {
      path.push(i === n ? b : lerp(a, b, i / n));
      stations.push(stations.at(-1) + span / n);
    }
    index.push(path.length - 1);
  }
  if (stations.at(-1) < 350) return null;
  const ground = path.map((p, i) =>
    i === 0 || i === path.length - 1 ? w.grade.height(...p) : w.grade.sample(...p)
  );
  const net = Math.abs(ground.at(-1) - ground[0]) / stations.at(-1);
  // On a short link the existing exits themselves can demand a steeper
  // average. A straight ramp is the gentlest possible way to connect them.
  limit = Math.max(net, limit);
  if (!ground.some((h, i) => i && Math.abs(h - ground[i - 1]) > (stations[i] - stations[i - 1]) * limit))
    return null;
  const heights = gradeBand(stations, ground, limit);
  const delta = heights.map((h, i) => h - ground[i]);
  const works = passStructures(stations, delta);
  return { path, heights, delta, index, limit, works };
}

const passPortal = { bridge: 7, tunnel: -10 };
function passStructures(stations, delta) {
  const works = delta.map(d => (d > passPortal.bridge ? 'bridge' : d < passPortal.tunnel ? 'tunnel' : null));
  // Short or shallow dips are better handled with fill or a cutting. Assess
  // the entire crossing, including portions on either side of a map seam.
  for (let i = 1; i < works.length - 1; ) {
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
  if (!limit || !f.from || !f.to || f.id !== f.from + '~' + f.to || f.structure) return null;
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
function passSections(section, plan, first, last) {
  const { path, heights, delta, works, limit } = plan;
  const out = [];
  let p = [path[first]],
    h = [heights[first]],
    work = works[first];
  const atStart = first > 0;
  function emit(continuation) {
    if (p.length < 2) return;
    const tags = work ? { ...section.tags, [work]: 'yes', layer: work === 'bridge' ? '1' : '-1' } : section.tags;
    const id = section.id + (out.length ? '/grade/' + out.length : '');
    const pass = { limit };
    if (work) {
      if (out.length || !atStart) pass.entrance = true;
      if (!continuation) pass.exit = true;
    }
    out.push({ ...section, id, p, box: bounds(p), tags, pass, structure: { path: p, heights: h } });
    p = [p.at(-1)];
    h = [h.at(-1)];
  }
  for (let i = first + 1; i <= last; i++) {
    if (work !== works[i]) {
      const portal = job => {
        const t = (passPortal[job] - delta[i - 1]) / (delta[i] - delta[i - 1]);
        if (t > 1e-6) {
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
      p.push(path[i]);
      h.push(heights[i]);
    }
  }
  emit(last + 1 < path.length);
  return out;
}

export function gradedSections(w, f, sections, reach) {
  if (!f.from || !f.tags.highway || !sections.some(s => hits(s.box, reach))) return sections;
  const plan = passPlan(w, f);
  if (!plan) return sections;
  const out = [];
  let i = 0;
  for (const section of sections) {
    const start = plan.index[i];
    i += section.p.length - 1;
    if (hits(section.box, reach)) out.push(...passSections(section, plan, start, plan.index[i]));
  }
  return out;
}
