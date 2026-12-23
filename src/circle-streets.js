import { TAU, add, bounds, centerBox, contains, dir, dist2, hits, intersection, lerp, line, pad, point, polygon, segDist2 } from './math.js';
import { circleStation } from './circle-layout.js';

const circleWalkTags = {
  highway: 'footway', footway: 'sidewalk', width: '1.9', surface: 'paving_stones',
  bicycle: 'designated', foot: 'designated', segregated: 'no', wheelchair: 'yes'
};

// Coordinates increase southward. Descending angle is anticlockwise and
// gives the circulating lane priority in a right-hand traffic network.
function circleWay(id, plan) {
  const { centre, track, arms, lane } = plan;
  const p = [];
  for (let i = arms.length - 1; i >= 0; i--) {
    const a = arms[i], b = arms.at(i - 1);
    const turn = (a.heading - b.heading + TAU) % TAU, n = Math.ceil(track * turn / 1.16);
    p.push(a.join);
    for (let j = 1; j < n; j++) p.push(add(centre, dir(a.heading - turn * j / n), track));
  }
  return line(id, [...p, p[0]], {
    highway: 'tertiary', junction: 'roundabout', lanes: '1', oneway: 'yes', maxspeed: '20',
    surface: 'asphalt', width: String(lane), foot: 'no', bicycle: 'no'
  }, { detail: 12, rotary: { kind: 'ring', centre }, circle: plan });
}

// Crossing links are continuous with both corner paths. A narrow nose
// has a smaller walking offset, so its inside arc never folds over.
function circleFeatures({ id, plan }) {
  const { centre, arms, corners, core } = plan;
  const ring = circleWay(id, plan), features = [ring], walk = [];
  const island = Array.from({ length: 44 }, (_, i) => add(centre, dir(TAU * i / 44), core));
  features.push(polygon(id + '/island', island, { landuse: 'grass', surface: 'grass' },
    { detail: 12, rotary: { kind: 'garden', centre } }));
  for (const [i, a] of arms.entries()) {
    const prev = corners.at(i - 1), next = corners[i];
    const b = arms[(i + 1) % arms.length];
    const stem = id + '/arm/' + i;
    const start = circleStation(a, a.crossing, -a.w - Math.min(0.87, prev.r * 0.7));
    const offset = Math.min(0.87, next.r * 0.7);
    const end = circleStation(a, a.crossing, a.w + offset);
    const join = circleStation(b, b.crossing, -b.w - offset);
    const crossing = [start, circleStation(a, a.crossing), end];
    const arc = next.p.map((p, j) => add(p, next.normals[j], offset));
    const path = [end, ...arc, join].filter((p, j, ps) => !j || dist2(p, ps[j - 1]) > 1e-6);
    walk.push(...crossing.slice(0, 2), ...path.slice(0, -1));
    features.push(line(stem + '/crossing', crossing, {
      ...circleWalkTags, footway: 'crossing', crossing: 'uncontrolled', surface: 'asphalt'
    }, { detail: 13, rotary: { kind: 'walk' } }));
    features.push(line(stem + '/path', path, { ...circleWalkTags }, { detail: 13, rotary: { kind: 'walk' } }));
    features.push(point(stem + '/yield', circleStation(a, a.line), { highway: 'give_way' },
      { detail: 15, rotary: { kind: 'yield' } }));
  }
  return { features, walk, ring: ring.p.slice(0, -1), box: pad(plan.box, 3.5) };
}

// The roads have already been split at distant bridges and speed limits.
// Keep the unaffected pieces, tags and identities. Both ends of a through
// route can lie far outside the crop while its middle crosses the island.
function cutCircleWay(f, boundary, joins) {
  const parts = [], box = bounds(boundary);
  let path;
  for (let i = 1; i < f.p.length; i++) {
    const a = f.p[i - 1], b = f.p[i], cuts = [{ p: a, t: 0 }, { p: b, t: 1 }];
    const near = hits(bounds([a, b]), box);
    if (near) for (let j = 0; j < boundary.length; j++) {
      const hit = intersection(a, b, boundary.at(j - 1), boundary[j]);
      if (hit) cuts.push(hit);
    }
    cuts.sort((a, b) => a.t - b.t);
    const snap = p => joins?.find(a => dist2(a.join, p) < 0.0001)?.join || p;
    for (let j = 1; j < cuts.length; j++) {
      const l = snap(cuts[j - 1].p), r = snap(cuts[j].p);
      if (dist2(l, r) < 1e-8) continue;
      if (near && contains(lerp(l, r, 0.5), boundary)) {
        path = null;
        continue;
      }
      if (!path) parts.push(path = [l]);
      path.push(r);
    }
  }
  return parts.map((p, i) => ({ ...f, id: i ? f.id + '/circle/' + i : f.id, p, box: bounds(p) }));
}

function inCircleMouth(p, plan) {
  if (dist2(p, plan.centre) < (plan.radius + 1.15) ** 2 || contains(p, plan.p)) return true;
  return plan.p.some((q, i) => segDist2(p, plan.p.at(i - 1), q) < 0.8 ** 2);
}

function circleFragments(f, site) {
  const { plan, links } = site, t = f.tags;
  if (f.kind === 'point') {
    if ((t.natural === 'tree' || t.highway || t.barrier === 'kerb' || t.amenity === 'bench') &&
        inCircleMouth(f.p[0], plan)) return [];
  } else if (f.kind === 'line' && t.highway && !t.bridge && !t.tunnel && !+t.layer) {
    const road = (f.parent || f.source || f.id).replace(/:\d+$/, '');
    if (plan.arms.some(a => a.host === road)) return cutCircleWay(f, links.ring, plan.arms);
    // Keep private gates out of the give-way line. A house directly on
    // the corner has a footpath that meets the new walk at its boundary.
    if (t.service === 'driveway' && t.access === 'private' && f.p.some(p => inCircleMouth(p, plan)))
      return cutCircleWay({ ...f, tags: { highway: 'footway', surface: 'paving_stones', access: 'private' } }, links.walk);
    if (t.footway || t.highway === 'cycleway' || t.highway === 'footway' || t.highway === 'path')
      return cutCircleWay(f, links.walk);
  }
  return [f];
}

// Retire the redundant link before pavements, traffic furniture, lamp
// posts and parking are generated. Split only the affected host and keep
// its identity on the approach to the island.
export function circleStreets(town) {
  if (!town.circles.some(s => s.plan.shared)) return town.plan;
  return town.plan.flatMap(f => {
    const link = town.circles.find(s => s.plan.shared?.host === f.id)?.plan.shared;
    if (!link) return f;
    const { index, from, to } = link;
    const a = f.p[index - 1], b = f.p[index];
    const forward = dist2(a, from) < dist2(a, to);
    const l = forward ? from : to, r = forward ? to : from;
    const left = f.p.slice(0, index), right = f.p.slice(index);
    if (dist2(a, l) > 1e-6) left.push(l);
    if (dist2(b, r) > 1e-6) right.unshift(r);
    return (forward ? [left, right] : [right, left]).filter(p => p.length > 1)
      .map((p, i) => ({ ...f, id: i ? f.id + '/continuation' : f.id, p, box: bounds(p) }));
  });
}

export function reserveCircles(corridors, sites, box) {
  for (const { plan: { centre, radius } } of sites) {
    const w = radius + 1.7, buffer = centerBox(centre, w);
    if (hits(buffer, box)) corridors.add(buffer, { a: centre, b: centre, w, buffer });
  }
}

export function joinCircles(out, sites, box, append) {
  for (const site of sites) {
    const links = site.links ??= circleFeatures(site);
    const pieces = [];
    let kept = 0;
    for (const f of out) {
      if (!hits(f.box, links.box)) out[kept++] = f;
      else for (const g of circleFragments(f, site)) {
        if (g === f) out[kept++] = f;
        else if (hits(g.box, box)) pieces.push(g);
      }
    }
    out.length = kept;
    out.push(...pieces);
    if (hits(box, links.box)) for (const f of links.features) append(f);
  }
}
