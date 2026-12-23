import { contains, dist, dist2, dot, hash, key, normal, segDist2, sub, unit } from './math.js';
import { nodeLines } from './topology.js';
import { driveDirection, roadWidth } from './traffic-rules.js';
import { circleLayout } from './circle-layout.js';

const circleRanks = { secondary: 4, tertiary: 3, unclassified: 2, residential: 1 };
function circleNodes(roads) {
  const nodes = new Map();
  for (const f of nodeLines(roads).lines) {
    for (let i = 0; i < f.p.length; i++) {
      const p = f.p[i], id = key(p, 100);
      let v = nodes.get(id);
      if (!v) nodes.set(id, v = { p, arms: [] });
      for (const step of [-1, 1]) {
        const q = f.p[i + step];
        if (q && dist2(p, q) > 0.0001) v.arms.push({ f, i, step });
      }
    }
  }
  return nodes;
}

// A small triangle or staggered pair of junctions may represent one
// crossroads. Follow its actual links, never proximity across a median.
function junctionGroup(first, nodes, seen) {
  const group = new Set([first]), outside = [];
  for (const v of group) {
    seen.add(v);
    for (const ray of v.arms) {
      const { f, i, step } = ray;
      const q = f.p[i + step];
      const target = nodes.get(key(q, 100));
      if (dist2(q, v.p) < 5.5 ** 2 && target?.arms.length >= 3) group.add(target);
      else outside.push(ray);
    }
  }
  if (outside.length < 4 || outside.length > 6 || group.size > 6) return;
  const centre = [0, 0];
  for (const { p } of group) {
    if (dist2(p, first.p) > 6 ** 2) return;
    centre[0] += p[0] / group.size;
    centre[1] += p[1] / group.size;
  }
  return { centre, outside, count: group.size };
}

function circleApproach(ray, centre, nodes) {
  const { f, i, step } = ray;
  const p = f.p[i], u = unit(sub(f.p[i + step], p)), n = normal(u);
  let reach = 0, junction = false;
  for (let k = i + step; f.p[k]; k += step) {
    const d = sub(f.p[k], p);
    if (Math.abs(dot(d, n)) > 0.002 || dot(d, u) <= reach) break;
    reach = dot(d, u);
    junction = nodes.get(key(f.p[k], 100))?.arms.length >= 3;
    if (junction || reach > 48) break;
  }
  const limit = dot(sub(p, centre), u) +
    (junction ? Math.min(23, reach > 32 ? reach - 16 : reach * 0.5) : Math.min(23, reach)) - 0.16;
  if (limit < 12.75) return;
  return { p, u, host: f.id, width: roadWidth(f.tags), limit };
}

function circleClear(features, centre, r) {
  return !features.some(f => {
    const b = f.box, gap = r + (f.widths ? Math.max(...f.widths) * 0.5 : 0);
    if (centre[0] < b[0] - gap || centre[0] > b[2] + gap || centre[1] < b[1] - gap || centre[1] > b[3] + gap) return false;
    if (f.kind === 'area' && contains(centre, f.p)) return true;
    return f.p.some((p, i) => dist2(centre, p) < gap * gap ||
      (i || f.kind === 'area') && segDist2(centre, f.p.at(i - 1), p) < gap * gap);
  });
}

// Choose before cutting a viewport. The urban plan owns the local street
// and ring roads. Regional routes, bridges, rail and quays stay independent.
export function townCircles(town, streets, boundary, obstacles = []) {
  if (town.t > 1 || town.metro || town.hill || streets.length < 8) return [];
  const roads = [], keep = [];
  for (const f of [...streets, ...boundary]) {
    const t = f.tags, w = roadWidth(t);
    if (f.kind === 'line' && circleRanks[t.highway] && f.id.startsWith(town.id + '/') &&
      !t.bridge && !t.tunnel && !t.junction && !t.layer && driveDirection(t) === 0 &&
      !f.bank && !f.port && !f.campus && !f.site && w >= 6 && w <= 8 && +t.maxspeed <= 50 &&
      (!t.surface || t.surface === 'asphalt')) roads.push(f);
    else if (t.highway || t.railway || t.waterway) keep.push(f);
  }
  const nodes = circleNodes(roads), seen = new Set(), sites = [];
  for (const v of nodes.values()) {
    if (v.arms.length < 3 || seen.has(v)) continue;
    const candidate = junctionGroup(v, nodes, seen);
    if (!candidate) continue;
    const { centre, outside, count } = candidate;
    const id = town.id + '/circle/' + key(centre, 10);
    const rank = outside.reduce((s, { f }) => s + circleRanks[f.tags.highway], 0);
    const seed = hash(id, town.s);
    if (outside.length === 4 && (rank < 10 || count > 1 || seed % 19 !== 0)) continue;
    if (outside.length === 5 && rank < 10) continue;
    const rays = outside.map(ray => circleApproach(ray, centre, nodes));
    if (rays.some(a => !a)) continue;
    if (!circleClear(keep, centre, 19) || !circleClear(obstacles, centre, 23)) continue;
    const hosts = new Set(rays.map(a => a.host));
    if (!circleClear(roads.filter(f => !hosts.has(f.id)), centre, 18.5)) continue;
    let plan;
    for (const radius of [13.5, 12.55, 11.85, 11.25]) {
      plan = circleLayout(centre, rays, radius);
      if (plan) break;
    }
    if (plan) sites.push({ id, seed, plan, score: outside.length * 100 + count * 6 + rank });
  }
  const result = [];
  for (const site of sites.sort((a, b) => b.score - a.score || a.seed - b.seed)) {
    if (result.some(other => dist(other.plan.centre, site.plan.centre) < 247 ||
        other.plan.arms.some(a => site.plan.arms.some(b => b.host === a.host)))) continue;
    result.push(site);
    if (result.length >= (town.t ? 2 : 5)) break;
  }
  return result;
}
