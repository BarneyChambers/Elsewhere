import { isShire, shireSite, shireKey, shireBend, shireLane } from './shires.js';
import { retainSurvey, villageApproach } from './shire-approaches.js';
import { depositAt } from './sediment.js';
import { reclaimedAt } from './lowlands.js';
import { motorwayNumber, motorwayLayout, motorwayFork, terminalBend, motorwayTerminal } from './express.js';
import { Heap } from './path.js';
import { climatePoint } from './relief.js';
import { segments } from './topology.js';
import { alignRoad, alignRail } from './alignment.js';
import { regionAt, settlementSuitability } from './habitat.js';
import { metroOverlap, metroGround } from './growth.js';
import { namingStyle, languages, languageRoads } from './languages.js';
import '../vendor/delaunator.min.js';
import { coastalPlaces, dryCorridors, dryParts, trimShore, waterfront } from './coast.js';
import { coastNear, coastalWater } from './geography.js';
import {
  add,
  sub,
  dist,
  dist2,
  segDist2,
  centerBox,
  dot,
  cross,
  normal,
  dir,
  unit,
  area,
  TAU,
  inside,
  contains,
  intersection,
  hits,
  pad,
  bounds,
  point,
  line,
  polygon,
  gridHash,
  roll,
  hash,
  hashInt,
  noise,
  random,
  lerp,
  smooth,
  simplify,
  eachCell,
  Grid
} from './math.js';
import { profiles, placeName, streetName, waterNameKind } from './names.js';
import { land, sheets } from './terrain.js';
import { riverProximity } from './drainage.js';

export const pitches = [53400, 15700, 4180];
// Only compare deterministic name proposals, never call site() recursively
// to break a tie. Major centres and earlier rounds have priority. A latent
// (unsettled) slot may reserve a name but cannot make placement order matter.
const nameDistances = [192000, 48500, 12400];
function settlementName(w, t, i, j, l, s, p, harbour) {
  const original = placeName(l, s);
  const home = !t && !i && !j;
  // Only look up water for candidate names with a geographic qualifier.
  // Reuse the site's actual harbour or take a bounded look around its centre.
  const range = [3600, 1800, 850][t];
  let shore, lake, river;
  function suitable(name) {
    const kind = waterNameKind(l, name);
    if (!kind) return true;
    if (kind === 'river') return (river ??= riverProximity(w, p, 'river')) <= range;
    if (shore === undefined) {
      const near = harbour || coastNear(w, p, range);
      shore = near ? coastalWater(w, ...add(near.shore, near.u, 170)) : null;
    }
    if (kind === 'sea') return shore === 'ocean';
    if (kind !== 'lake' && shore === 'ocean') return true;
    if (shore === 'lake' || (lake ??= riverProximity(w, p, 'lake')) <= range) return true;
    return kind === 'port' && (river ??= riverProximity(w, p, 'river')) < 500;
  }
  if (home && suitable(original)) return original;
  const radius = t === 2 && l === 3 ? 18000 : nameDistances[t],
    rank = roll(s, 134);
  const coast = coastalPlaces(w);
  const proposal = (seed, n) => placeName(l, n === 0 ? seed : hashInt(seed + 2654435769 * n));
  function taken(name, round) {
    if (coast.some(a => a.name === name && dist2(a.p, p) < radius * radius)) return true;
    for (let tier = 0; tier <= t; tier++) {
      // A village can be a full valley away from the larger town that
      // gives its approach roads their signed destination.
      const separation = t === 2 && l === 3 && tier < t ? 38000 : radius;
      const step = pitches[tier],
        d = separation / step + (tier === 2 ? 0.42 : 0.73);
      const x = p[0] / step,
        y = p[1] / step;
      for (let a = Math.ceil(x - d); a <= x + d; a++)
        for (let b = Math.ceil(y - d); b <= y + d; b++) {
          if (tier === t && i === a && j === b) continue;
          // Larger places have already been considered for spacing. Their
          // actual final names are safe to read because tiers only run downward.
          if (tier < t) {
            const parent = site(w, tier, a, b);
            if (parent && parent.name === name && dist2(p, parent.p) < separation ** 2) return true;
            continue;
          }
          const seed = gridHash(w.s + tier * 397, a, b);
          const priority = !tier && !a && !b ? -1 : roll(seed, 134);
          const beats = priority < rank || (priority === rank && (a < i || (a === i && b < j)));
          const max = beats ? round : round - 1;
          for (let n = 0; n <= max; n++) if (proposal(seed, n) === name) return true;
        }
    }
    return false;
  }
  if (suitable(original) && !taken(original, 0)) return original;
  for (let n = 1; n <= 24; n++) {
    const name = proposal(s, n);
    if (suitable(name) && (home || n >= 6 || !taken(name, n))) return name;
  }
  return original;
}
export function townGrid(form, rnd) {
  return form === 'grid' || form === 'seaside' || (form === 'harbour' && rnd() < 0.52);
}
// The older main street shares the town centre with the grid's axial
// avenue. A small seeded bend can leave both centrelines in the same lane.
// Widen just that bend before any regional approach uses it as an anchor.
function separateGridBends(w, rim, v, step, coast) {
  const c = rim[2],
    offset = p => dot(sub(p, c), v);
  // Clip a street segment to the strip within two metres of the avenue.
  // A normal intersection only occupies the strip for a few metres.
  function sharedLength(a, b) {
    const lo = Math.min(offset(a), offset(b)),
      hi = Math.max(offset(a), offset(b));
    if (hi <= -2 || lo >= 2) return 0;
    if (hi - lo < 1e-8) return dist(a, b);
    return (dist(a, b) * (Math.min(hi, 2) - Math.max(lo, -2))) / (hi - lo);
  }
  for (const [i, end] of [
    [1, 0],
    [3, 4]
  ]) {
    const p = rim[i],
      q = rim[end];
    if (sharedLength(c, p) < 65 && sharedLength(p, q) < 65) continue;
    const width = Math.min(104, Math.max(38, step * 0.18));
    // On the coast the positive normal points inland, away from the quay.
    const side = coast ? 1 : Math.sign(offset(q)) || Math.sign(offset(p)) || 1;
    const bend = add(p, v, side * width - offset(p));
    if (coast) {
      const dry = dryParts(w, [c, bend, q], 0.0015, 16, true);
      if (dry.length !== 1 || dry[0][0] !== c || dry[0].at(-1) !== q) continue;
    }
    rim[i] = bend;
  }
}
function makeSite(w, t, i, j) {
  const s = gridHash(w.s + 397 * t, i, j),
    rnd = random(s),
    d = pitches[t],
    id = 'p' + t + '/' + i + '/' + j;
  const home = !t && !i && !j;
  let p = home ? [0, 0] : [(i + rnd(-0.393, 0.393)) * d, (j + rnd(-0.393, 0.393)) * d];
  const region = regionAt(w, p),
    k = region.k;
  if (t > 0 && rnd() < (k === 4 ? 0.29 : t === 1 ? 0.075 : 0.15)) return null;
  let r = t === 0 ? (home ? rnd(2570, 3470) : rnd(1700, 3740)) : t === 1 ? rnd(595, 1370) : rnd(129, 425);
  let coast = null;
  const prominence = roll(s, 134);
  // A sparse, ranked subset of the real city candidates. No preferred rows.
  let metro = home || (!t && prominence < 0.0034 && Math.max(Math.abs(i), Math.abs(j)) >= 3);
  if (metro && !home)
    for (let x = i - 2; x <= i + 2; x++)
      for (let y = j - 2; y <= j + 2; y++) if (roll(gridHash(w.s, x, y), 134) < prominence) metro = false;
  if (!home) {
    if (!metro && t < 2 && roll(s, 408) < 0.82) coast = coastNear(w, p, t === 0 ? 17500 : 5550);
    if (coast) p = add(coast.shore, coast.u, -Math.min(t === 0 ? 388 : 156, r * 0.22));
    const terrain = land(w, ...p);
    if (terrain < (coast ? 0.0001 : 0.014) || (coast && (depositAt(w, ...p) || reclaimedAt(w, ...p)))) return null;
    if (metro && terrain < 0.235) return null;
    if (dist2(p, [0, 0]) > 75000 ** 2) {
      // Retain established capital and regional routes. A market town
      // serves a wider hinterland than an isolated hamlet.
      const hasMarketAccess = () => {
        if (!t || coast) return true;
        const reach = t === 1 ? 60000 : 13200;
        return findSites(w, centerBox(p, reach), 0).some(city => dist2(p, city.p) < reach * reach);
      };
      const viable = settlementSuitability(w, p, hasMarketAccess, region);
      // The coast and river valleys concentrate sparse settlement. Permanent
      // ice and the highest mountain belts still have no cities.
      if (viable < 1) {
        if (!viable || (metro && viable < 0.26)) return null;
        const access = coast || riverProximity(w, p) < 1500;
        if ((!metro || viable < 0.5) && roll(s, 817) > viable * (access ? 1.92 : 1)) return null;
      }
    }
    for (const q of coastalPlaces(w)) {
      if (q.metro && metroOverlap(w, q, p, r)) return null;
      if (q.head && dist(q.p, p) < (metro ? 34200 : 1.56 * (q.r + r))) return null;
    }
    if (!t && !metro && prominence >= 0.0034) {
      // Only ask for higher-priority parents. The dependency is strictly
      // acyclic even when a large city and a regular one share a catchment.
      for (let a = i - 1; a <= i + 1; a++)
        for (let b = j - 1; b <= j + 1; b++) {
          if ((a === i && b === j) || ((a || b) && roll(gridHash(w.s, a, b), 134) >= 0.0034)) continue;
          const parent = site(w, 0, a, b);
          if (parent?.metro && metroOverlap(w, parent, p, r)) return null;
        }
    }
    // The radial shoreline test is expensive in the continental interior.
    // Always check the hand-shaped inlets where the shore gradient is steeper.
    if (
      !coast &&
      (terrain < 0.167 + r * 0.000043 ||
        dist2(p, w.earth.bay.p) < 58500 ** 2 ||
        dist2(p, w.earth.head.p) < 23500 ** 2)
    )
      for (let a = 0; a < 12; a++) {
        const v = dir((a * TAU) / 12);
        for (let j = 1; j <= 3; j++) if (land(w, ...add(p, v, (1.47 * r * j) / 3)) < 0.012) r *= 0.59;
      }
    if (r < (t === 0 ? 670 : t === 1 ? 330 : 110)) return null;
    if (t !== 0)
      for (let t2 = 0; t2 < t; t2++) {
        const x = Math.round(p[0] / pitches[t2]),
          y = Math.round(p[1] / pitches[t2]);
        for (let a = x - 1; a <= x + 1; a++)
          for (let b = y - 1; b <= y + 1; b++) {
            const parent = site(w, t2, a, b);
            if (
              parent &&
              (parent.metro ? metroOverlap(w, parent, p, r) : dist(p, parent.p) < 1.54 * (r + parent.r))
            )
              return null;
          }
      }
    if (riverProximity(w, p) < 115) return null;
  }
  const prominent = !t && (metro || prominence < 0.115);
  const l = namingStyle(w, p, k),
    name = settlementName(w, t, i, j, l, s, p, coast);
  const population = metro
    ? Math.round(8770000 + roll(s, 12) * 5240000)
    : Math.round(
        ((Math.PI * r * r) / 1e6) * (t === 0 ? rnd(3400, 8600) : t === 1 ? rnd(1900, 5100) : rnd(580, 2400))
      );
  const tags = {
    place: ['city', 'town', population > 175 ? 'village' : 'hamlet'][t],
    population: String(population),
    name
  };
  tags['name:' + languages[l].code] = name;
  if (t === 2 && shireSite(w, { t, k, l, r, p, population, metro, coast })) tags[shireKey] = 'english';
  if (home) tags.capital = 'yes';
  const form = metro
    ? 'metro'
    : coast
      ? 'harbour'
      : k === 5
        ? 'grid'
        : ['market', 'valley', 'riverside', 'grid', 'market', 'radial', 'terraces', 'valley', 'crossroads'][
            Math.floor(roll(s, 93) * 9)
          ];
  const angle = coast ? Math.atan2(coast.u[1], coast.u[0]) + Math.PI * 0.5 : rnd(0, TAU);
  const rotation = coast || form === 'valley' ? angle : profiles[k].grid > 0.8 ? rnd(-0.21, 0.21) : rnd(0, 1.57);
  const stop = coast ? add(p, coast.u, -r * 0.36) : add(p, dir(angle + 0.9), r * (k === 5 ? 0.43 : 0.268));
  const interchange = coast ? add(p, coast.u, -r * 1.29) : add(p, dir(angle + 3.12), r * (metro ? 3.65 : 1.26));
  const count = [13, 8, 1][t],
    radius = t === 0 ? r * rnd(0.037, 0.075) : t === 1 ? r * 0.085 : 0;
  let rim = Array.from({ length: count }, (_, m) =>
    add(p, dir(rotation + (m * TAU) / count), radius * rnd(0.73, 1.15))
  );
  if (form !== 'radial' && t < 2) {
    const u = dir(rotation),
      v = normal(u),
      step = metro ? 1080 : r * (form === 'valley' ? 0.317 : 0.196);
    rim = [-1, -0.42, 0, 0.47, 1].map((n, i) =>
      add(add(p, u, n * step), v, i === 2 ? 0 : step * rnd(-0.18, 0.18))
    );
    if (!metro && townGrid(form, random(s + 1021))) separateGridBends(w, rim, v, step, coast);
  }
  return {
    id,
    s,
    t,
    k,
    l,
    r,
    p,
    tags,
    name,
    angle,
    rotation,
    rim,
    stop,
    interchange,
    population,
    prominent,
    metro,
    extent: metro ? 34800 : r * 1.52,
    form,
    coast,
    port: !!coast && t === 0
  };
}
export function site(w, t, i, j) {
  const n = 16777216;
  const id = Math.abs(i) < n && Math.abs(j) < n ? ((i + n) * 2 * n + j + n) * 4 + t : t + ':' + i + ':' + j;
  // Placement is recursive. A single village can revisit the same parents
  // dozens of times. Look them up without reordering the LRU every visit.
  const cached = w.places.map.get(id);
  return cached === undefined ? w.places.get(id, () => makeSite(w, t, i, j)) : cached;
}
export function findSites(w, b, maxTier = 2) {
  const out = coastalPlaces(w).filter(q => q.t <= maxTier && inside(q.p, b));
  for (let tier = 0; tier <= maxTier; tier++)
    eachCell(pad(b, pitches[tier] * 1.1), pitches[tier], (i, j) => {
      const a = site(w, tier, i, j);
      if (a && inside(a.p, b)) out.push(a);
    });
  return out;
}
// Filter by the same seed and significance used by makeSite before doing
// detailed coastal work. Every overview label is an actual settlement.
export function regionalCities(w, b, z) {
  const selected = coastalPlaces(w).filter(a => a.metro && inside(a.p, b)),
    pitch = pitches[0];
  const threshold = z <= 4 ? 0.0058 : 0.022;
  eachCell(pad(b, pitch), pitch, (i, j) => {
    if ((i || j) && roll(gridHash(w.s, i, j), 134) >= threshold) return;
    const a = site(w, 0, i, j);
    if (a && inside(a.p, b)) selected.push(a);
  });
  return selected;
}
export function footprint(w, a, overview = false) {
  return w.shapes.get(overview && a.coast ? a.id + '-overview' : a.id, () => {
    const { s, r, p } = a,
      rnd = random(s + 8324),
      n = a.t === 2 ? 18 : 44;
    const long = a.form === 'valley' ? 1.52 : a.coast ? 1.28 : rnd(1.06, 1.29),
      amp = rnd(0.18, 0.36);
    const ps = Array.from({ length: n }, (_, i) => {
      const t = (TAU * i) / n,
        v = dir(t + a.angle),
        u = dir(t);
      const l =
        r *
        (0.982 +
          amp * noise(s + 1, u[0] * 2, u[1] * 2) +
          0.18 * noise(s + 4, u[0] * 6, u[1] * 6) +
          rnd(-0.087, 0.083)) *
        (1 + (long - 1) * Math.cos(t * 2));
      return add(p, v, Math.min(l, r * 1.49));
    });
    const raw = smooth(ps, 1, true),
      ring = a.coast && !overview ? trimShore(w, raw, p) : raw;
    return polygon(a.id + '/land', ring.length >= 3 ? ring : raw, { landuse: 'residential' }, { town: a.id });
  });
}
function nearRing(a, q) {
  return a.rim.reduce((b, p) => (dist2(q, p) < dist2(q, b) ? p : b), a.rim[0]);
}

// Apply local limits only on surface approaches that join the settlement
// street network. A motorway or a road passing outside the built edge
// remains a through road. Work on whole sections after bridge placement.
export function townSpeeds(w, ways, roads, towns) {
  const links = new Map(),
    centres = new Map(towns.map(t => [t.id, t])),
    edges = new Map();
  for (const f of ways)
    if (
      f.from &&
      f.tags.highway &&
      Number(f.tags.maxspeed) > 50 &&
      !f.tags.highway.startsWith('motorway') &&
      f.tags.motorroad !== 'yes'
    )
      links.set(f.id, f);
  function ring(id) {
    if (edges.has(id)) return edges.get(id);
    let t = centres.get(id);
    if (!t) {
      const m = /^p([012])\/(-?\d+)\/(-?\d+)$/.exec(id);
      t = m ? site(w, +m[1], +m[2], +m[3]) : coastalPlaces(w).find(p => p.id === id);
    }
    if (!t) return null;
    const ps = t.metro ? metroGround(w, t).planning : footprint(w, t).p;
    const shape = { ps, box: bounds(ps), name: t.name, p: t.p, shire: isShire(t) ? t.id : undefined };
    edges.set(id, shape);
    return shape;
  }
  const out = [];
  for (const f of roads) {
    const link = links.get(f.source || f.id);
    if (!link || f.tags.bridge || f.tags.tunnel) {
      out.push(f);
      continue;
    }
    const zones = [ring(link.from), ring(link.to)].filter(a => a && hits(a.box, f.box));
    if (!zones.length) {
      out.push(f);
      continue;
    }
    const urban = f.tags.highway === 'trunk' ? '60' : '50';
    const signedSection = (section, part) => {
      const tags = { ...f.tags, maxspeed: part.limit };
      if (!part.shire) return { ...section, tags };
      shireLane(tags);
      const flip = part.shire === link.to ? -1 : 1;
      const destination = ring(flip < 0 ? link.from : link.to)?.name;
      const edge = ring(part.shire);
      const inner = flip < 0 ? section.p.at(-1) : section.p[0];
      const outer = flip < 0 ? section.p[0] : section.p.at(-1);
      // A river can split an approach into several distinct ways. The
      // fingers belong only at the centre and a nameboard at the rim.
      const starts = dist2(inner, edge.p) < 1;
      const ends = edge.ps.some((p, i) => segDist2(outer, p, edge.ps.at(i - 1)) < 0.01);
      return { ...section, tags, shireGuide: { village: part.shire, destination, flip, starts, ends } };
    };
    const parts = [];
    for (let i = 1; i < f.p.length; i++) {
      const a = f.p[i - 1],
        b = f.p[i],
        ts = [0, 1],
        box = bounds([a, b]);
      for (const { ps, box: extent } of zones)
        if (hits(extent, box))
          for (let k = 0; k < ps.length; k++) {
            const cross = intersection(a, b, ps[k], ps[(k + 1) % ps.length]);
            if (cross) ts.push(cross.t);
          }
      ts.sort((x, y) => x - y);
      for (let j = 1; j < ts.length; j++) {
        const u = ts[j - 1],
          v = ts[j];
        if (v - u < 1e-9) continue;
        const mid = lerp(a, b, (u + v) / 2),
          zone = zones.find(e => contains(mid, e.ps)),
          limit = zone ? urban : f.tags.maxspeed;
        if (limit !== parts.at(-1)?.limit || zone?.shire !== parts.at(-1)?.shire)
          parts.push({ limit, shire: zone?.shire, p: [u === 0 ? a : lerp(a, b, u)] });
        parts.at(-1).p.push(v === 1 ? b : lerp(a, b, v));
      }
    }
    if (parts.length < 2) out.push(parts[0]?.limit === urban ? signedSection(f, parts[0]) : f);
    else
      for (const [i, { p }] of parts.entries())
        out.push(signedSection({
          ...f,
          id: f.id + '/limit/' + i,
          source: f.source || f.id,
          p,
          box: bounds(p)
        }, parts[i]));
  }
  return out;
}
function curveRoad(a, b, s, scale, fast) {
  const l = dist(a, b),
    u = unit(sub(b, a)),
    v = normal(u);
  const count = Math.ceil(l / (fast ? 1260 : 435));
  const bend = (t, f, m, n) => noise(s + n, (t * l) / f, 0.42) * m;
  const ps = [a];
  for (let i = 1; i < count; i++) {
    const t = i / count,
      f = Math.min(1, Math.min(t, 1 - t) * 6);
    const off =
      (bend(t, Math.max(2000, 0.56 * l), l * 0.091, 3) +
        bend(t, 3900, 415, 6) +
        bend(t, 1300, 199, 13) +
        bend(t, 520, 98, 22)) *
      scale;
    ps.push(add(lerp(a, b, t), v, f * off));
  }
  ps.push(b);
  return simplify(smooth(ps, 2), fast ? 8 : 2);
}
// Dense regions use short Delaunay links and a few local through-roads.
// Across sparsely inhabited ground, retain relative-neighbourhood edges too.
// The lens between two towns must be empty. This test needs only a bounded
// halo: a witness cannot be farther from either endpoint than the edge length.
function edgesNear(w, b, t, expressOnly = false) {
  const d = pitches[t],
    gap = [3.48, 4.15, 5.76][t] * d;
  const buffer = Math.max(0.52 * d, 0.095 * gap + 2230);
  // A fast link must qualify on a short Delaunay triangle. Its empty
  // circumdisk is at most 2.108 pitches wide. The general graph also
  // needs the much larger search lens for isolated rural settlements.
  const sites = findSites(w, pad(b, expressOnly ? 2.12 * d : gap + buffer), t),
    out = new Map(),
    sparse = new Map();
  if (sites.length < 2) return [];
  const { triangles, hull } = globalThis.Delaunator.from(
    sites,
    a => a.p[0],
    a => a.p[1]
  );
  function consider(x, y, short, longest) {
    if (x.t !== t && y.t !== t) return;
    if (x.id > y.id) [x, y] = [y, x];
    const d2 = dist2(x.p, y.p);
    if (d2 > gap * gap) return;
    const reach = Math.max(0.52 * d, 0.095 * Math.sqrt(d2) + 2230);
    if (!hits(pad(bounds([x.p, y.p]), reach), b)) return;
    const id = x.id + '~' + y.id;
    if (!sparse.has(id)) sparse.set(id, { x, y, s: hash(id, w.s), id, d2, longest: false });
    if (short && d2 < (1.86 * d) ** 2) {
      const edge = sparse.get(id);
      if (longest) edge.longest = true;
      if (!edge.longest || roll(edge.s, 8) < [0.27, 0.24, 0.097][t]) out.set(id, edge);
      else out.delete(id);
    }
  }
  if (!triangles.length)
    for (let j = 1; j < hull.length; j++) consider(sites[hull[j - 1]], sites[hull[j]], false, false);
  for (let i = 0; i < triangles.length; i += 3) {
    const A = sites[triangles[i]],
      B = sites[triangles[i + 1]],
      C = sites[triangles[i + 2]];
    const a = dist(B.p, C.p),
      bb = dist(A.p, C.p),
      c = dist(A.p, B.p);
    const short = a * bb * c <= 4 * Math.abs(area([A.p, B.p, C.p])) * 1.054 * d;
    consider(A, B, short, c > Math.max(a, bb) * 1.045);
    consider(B, C, short, a > Math.max(c, bb) * 1.045);
    consider(C, A, short, bb > Math.max(a, c) * 1.045);
  }
  if (expressOnly || out.size === sparse.size) return [...out.values()];
  const nearby = new Grid(d * 1.55);
  for (const q of sites) nearby.add([q.p[0], q.p[1], q.p[0], q.p[1]], q);
  for (const [id, edge] of sparse) {
    if (out.has(id)) continue;
    const { x, y, d2 } = edge,
      r = Math.sqrt(d2);
    const lens = [
      Math.max(x.p[0], y.p[0]) - r,
      Math.max(x.p[1], y.p[1]) - r,
      Math.min(x.p[0], y.p[0]) + r,
      Math.min(x.p[1], y.p[1]) + r
    ];
    if (nearby.test(lens, q => dist2(q.p, x.p) < d2 && dist2(q.p, y.p) < d2)) continue;
    edge.ruralLink = true;
    out.set(id, edge);
  }
  return [...out.values()];
}
// Preserve established numbers. When two nearby motorways claim the
// same shield the larger population keeps it. Apply the rule to original
// proposals only. Results never depend on which sector was requested first.
const referenceReach = 3.5 * pitches[0];
function motorwayReferences(w, plans, links) {
  const proposed = new Map();
  function register(x, y, number) {
    const ref = languageRoads(x.l, profiles).motor + number;
    if (!proposed.has(ref)) proposed.set(ref, []);
    proposed.get(ref).push({
      x, y, number, id: x.id + '~' + y.id,
      p: lerp(x.p, y.p, 0.5), population: x.population + y.population
    });
  }
  // Intercity routes use the third draw, after road and rail eligibility.
  for (const { x, y, s } of links) register(x, y, 1 + Math.floor(roll(s, 3) * 99));
  for (const { town, neighbours } of plans.values()) {
    if (town.metro && neighbours.length > 1)
      register(town, town, 11 + Math.floor(roll(town.s + 9727, 7) * 79));
  }
  for (const group of proposed.values()) {
    for (const f of group) {
      const change = group.some(g =>
        (g.population > f.population || (g.population === f.population && g.id < f.id)) &&
        dist2(g.p, f.p) < referenceReach ** 2
      );
      plans.get(f.x.id).numbers.set(f.y.id, change ? motorwayNumber(w, f.x, f.y) : f.number);
    }
  }
}

// Include the full competition radius around each possible midpoint, even
// for a link that leaves a planning block immediately after its first town.
function expressPlan(w, town) {
  const span = 4 * pitches[0],
    x = Math.round(town.p[0] / span),
    y = Math.round(town.p[1] / span);
  const plans = w.expressways.get('terminals/' + x + '/' + y, () => {
    const adjacency = new Map(), links = [];
    const visit = (a, b) => {
      if (!adjacency.has(a.id))
        adjacency.set(a.id, { town: a, neighbours: [], gates: new Map(), numbers: new Map() });
      adjacency.get(a.id).neighbours.push(b);
    };
    const block = centerBox([x * span, y * span], span / 2 + referenceReach + pitches[0]);
    for (const e of edgesNear(w, block, 0, true)) {
      if (e.ruralLink || roll(e.s, 1) >= 0.49) continue;
      visit(e.x, e.y);
      visit(e.y, e.x);
      links.push(e);
    }
    motorwayReferences(w, adjacency, links);
    for (const [id, plan] of adjacency) {
      const [i, j] = plan.town.p;
      if (Math.round(i / span) !== x || Math.round(j / span) !== y) adjacency.delete(id);
    }
    return adjacency;
  });
  const plan = plans.get(town.id);
  if (town.metro && plan && plan.neighbours.length > 1)
    return w.expressways.get(town.id, () => {
      plan.neighbours.sort((a, b) => (a.id < b.id ? -1 : 1));
      const layout = motorwayLayout(w, town, plan.neighbours, curveRoad, plan.numbers.get(town.id));
      if (layout) layout.numbers = plan.numbers;
      return layout || plan;
    });
  return plan;
}
function approach(town, other, rail, plan, s) {
  const gate = plan?.gates.get(other.id);
  if (gate) return gate;
  const hub = rail ? town.stop : town.interchange,
    target = other.p,
    axis = sub(hub, town.p),
    out = unit(axis),
    to = unit(sub(target, hub));
  const sign = dot(normal(out), to) < 0 ? -1 : 1,
    u = normal(out);
  if (rail) {
    const d = town.r;
    return [
      hub,
      add(hub, u, d * 0.11 * sign),
      add(add(hub, u, d * 0.28 * sign), to, d * 0.09),
      add(add(hub, u, d * 0.44 * sign), to, d * 0.32)
    ];
  }
  // A single approach skirts one side of the built-up area. Avoid a succession
  // of constant-radius arcs even where a smaller city has only one interchange.
  const r = Math.min(dist(hub, town.p), dist(hub, target) * 0.28),
    back = -dot(out, to);
  const across = add([0, 0], u, sign),
    lead = unit(add(to, across, 0.63 + roll(s, 141) * 0.72));
  if (back < 0.36) return [hub, add(hub, lead, 0.28 * r), add(add(hub, lead, 0.31 * r), to, r * 0.67)];
  const flank = add(add(town.p, across, r * (1.02 + 0.34 * roll(s, 149))), out, 0.26 * r);
  const onward = unit(sub(target, flank));
  return [hub, add(hub, across, r * 0.65), flank, add(flank, onward, r * 1.18)];
}
function through(x, y, s, rail = false, first, last) {
  const start = approach(x, y, rail, first, s),
    end = approach(y, x, rail, last, s + 1);
  const trunk = curveRoad(start.at(-1), end.at(-1), s, rail ? 0.49 : 0.61, true);
  return simplify(smooth([...start, ...trunk.slice(1, -1), ...end.slice().reverse()], 2), rail ? 2.7 : 5.5);
}
function approachAnchor(w, town, other) {
  const p = nearRing(town, other.p);
  return town.coast && land(w, ...p) < 0.002 ? town.p : p;
}
function surfaceRoute(w, x, y, s, tier) {
  const survey = curveRoad(approachAnchor(w, x, y), approachAnchor(w, y, x), s, tier === 0 ? 0.76 : 1, false);
  if (tier !== 2) return survey;
  let path = isShire(x) ? shireBend(x, survey, s) : survey;
  if (isShire(y)) path = shireBend(y, path.slice().reverse(), s + 1).reverse();
  return retainSurvey(path, survey);
}

// Inspect the approaches before motorway ramps ask for the finished
// district network. Calling transport here would start the same plan twice.
export function avenueApproaches(w, town) {
  const paths = [],
    box = bounds(town.rim);
  for (let tier = 0; tier <= 2; tier++) {
    for (const { x, y, s, id, ruralLink } of edgesNear(w, box, tier)) {
      if (x.id !== town.id && y.id !== town.id) continue;
      if (!tier && !ruralLink && roll(s, 1) < 0.49) continue;
      const p = alignRoad(w, surfaceRoute(w, x, y, s, tier), s, tier, false);
      if (p) paths.push({ id, p });
    }
  }
  return paths;
}

// Compare against fixed regional highways and the original survey lines
// for minor roads. Request order cannot decide who gets the hillside.
function clearAscent(w, id, before, after) {
  const a = before[0],
    b = before.at(-1);
  const centre = lerp(a, b, 0.5),
    span = dist(a, b) < 11500 ? 12000 : 20000;
  const x = Math.floor(centre[0] / span),
    y = Math.floor(centre[1] / span);
  const grid = w.hillCorridors.get(span + ':' + x + ':' + y, () => {
    // Account for half the longest link in this bucket and the largest
    // possible deflection. The unmodified survey lines of neighbouring
    // minor roads keep two adjacent climbs off one another.
    const margin = span === 12000 ? 9000 : 16000;
    const box = pad([x * span, y * span, (x + 1) * span, (y + 1) * span], margin);
    const paths = transport(w, box, 1);
    for (const edge of edgesNear(w, box, 2)) {
      const { x, y } = edge;
      const raw = surfaceRoute(w, x, y, edge.s, 2);
      const p = alignRoad(w, raw, edge.s, 2, false);
      if (p && hits(box, bounds(p))) paths.push({ id: edge.id, p });
    }
    return segments(paths, 300, box).grid;
  });
  function crossings(ps) {
    const map = new Map();
    for (let i = 1; i < ps.length; i++) {
      const p = ps[i - 1],
        q = ps[i],
        box = bounds([p, q]);
      for (const g of grid.query(box)) {
        if (g.f.id === id || !hits(box, g.box)) continue;
        const hit = intersection(p, q, g.a, g.b);
        if (!hit || dist2(hit.p, a) < 16 || dist2(hit.p, b) < 16) continue;
        const f = g.f;
        let points = map.get(f.id);
        if (!points) map.set(f.id, (points = []));
        if (points.some(o => dist2(o.p, hit.p) < 1)) continue;
        points.push({ p: hit.p, grazes: Math.abs(dot(unit(sub(q, p)), unit(sub(g.b, g.a)))) > 0.93 });
      }
    }
    return map;
  }
  const newer = crossings(after);
  if (!newer.size) return true;
  const older = crossings(before);
  for (const [id, points] of newer) {
    const prior = older.get(id) || [];
    if (points.length > prior.length) return false;
    if (points.some(p => p.grazes) && !prior.some(p => p.grazes)) return false;
  }
  return true;
}
function routePair(w, { id, x, y, s, ruralLink = false }, t, includeRail) {
  const rnd = random(s),
    result = [],
    pr = languageRoads(x.l, profiles);
  const isFast = t === 0 && !ruralLink && rnd() < 0.49,
    rail = t === 0 && !ruralLink && rnd() < 0.63;
  const type =
    t === 0
      ? isFast
        ? 'motorway'
        : rnd() < 0.58
          ? 'trunk'
          : 'primary'
      : t === 1
        ? rnd() < 0.41
          ? 'primary'
          : 'secondary'
        : rnd() < 0.41
          ? 'tertiary'
          : 'unclassified';
  const first = isFast ? expressPlan(w, x) : null,
    last = isFast ? expressPlan(w, y) : null;
  const initial = isFast ? through(x, y, s, false, first, last) : surfaceRoute(w, x, y, s, t);
  // An approach through a settlement also divides its blocks. Keep it
  // intact while choosing a mountain pass beyond the last houses.
  const leadIn = (place, other, express, p) =>
    isFast
      ? express?.gates.has(other.id)
        ? 2300
        : 208
      : (place.t === 0 || t === 2) && !place.metro
        ? Math.max(208, place.extent + 125 - dot(sub(p, place.p), unit(sub(other.p, place.p))))
        : 208;
  const path = alignRoad(
    w,
    initial,
    s,
    t,
    isFast,
    leadIn(x, y, first, initial[0]),
    leadIn(y, x, last, initial.at(-1)),
    t === 2 ? (w, ps, path) => clearAscent(w, id, ps, path) : null
  );
  if (!path) return [];
  // Hindi village approaches carry a district number. Preserve the
  // historical numeric suffix, street name and through-road hierarchy.
  const prefix = type === 'tertiary' && languages[x.l].code === 'hi' ? 'MDR ' : pr.road;
  const ref = isFast
    ? pr.motor + (first?.numbers.get(y.id) ?? motorwayNumber(w, x, y))
    : prefix + rnd.int(1, t === 0 ? 99 : t === 1 ? 499 : 998);
  const tags = {
    highway: type,
    surface: 'asphalt',
    lanes: t === 0 && isFast ? '4' : '2',
    maxspeed: String(t === 0 ? (isFast ? 120 : 100) : t === 1 ? 80 : 60)
  };
  // The carriageway keeps its width into the countryside. Only the town
  // section receives the lower speed and the village street treatment.
  if (t === 2 && (isShire(x) || isShire(y))) tags.width = '5.6';
  if (type !== 'unclassified') tags.ref = ref;
  if (!isFast) tags.name = streetName(x.l, s, true, x.l === y.l ? y.name : '');
  else tags.oneway = 'no';
  result.push(line(id, path, tags, { tier: t, from: x.id, to: y.id, ruralLink, detour: initial !== path }));
  if (rail && includeRail) {
    const p = through(x, y, s + 3854, true);
    const track = p.every(a => land(w, ...a) > 0.014) && alignRail(w, p);
    if (track)
      result.push(
        line(
          id + '/rail',
          track.p,
          {
            railway: 'rail',
            usage: 'main',
            gauge: '1435',
            electrified: 'contact_line',
            name: x.name + ' – ' + y.name
          },
          { tier: 0, from: x.id, to: y.id, terminalNames: [x.name, y.name], ...track }
        )
      );
  }
  if (isFast)
    for (const town of [x, y]) {
      const layout = town === x ? first : last;
      if (layout?.gates.has(town === x ? y.id : x.id)) {
        result.push(...motorwayFork(w, layout, result[0], town === x, town === x ? y : x));
        result.push(...layout.roads);
        continue;
      }
      const p = nearRing(town, town.interchange);
      const access = line(
        town.id + '/access',
        curveRoad(p, town.interchange, town.s, 0.38, false),
        {
          highway: 'primary',
          name: streetName(town.l, town.s, true),
          maxspeed: '70',
          lanes: '2',
          surface: 'asphalt'
        },
        { tier: 1 }
      );
      result.push(access);
      if (layout?.neighbours?.length === 1) result.push(...terminalBend(w, result[0], town === x, access));
      else if (layout?.neighbours?.length > 1)
        result.push(...motorwayTerminal(w, layout, result[0], town === x, access));
    }
  return result;
}
function linkGeometry(w, edge, tier, includeRail) {
  // The continental display hides railways. Avoid laying a second
  // parallel alignment, keeping a full route if it is already cached.
  const key = !includeRail && tier === 0 && !w.routes.map.has(edge.id) ? edge.id + '/road-only' : edge.id;
  return w.routes.get(key, () => routePair(w, edge, tier, includeRail));
}

// A city with no viable direct highway may still be connected through
// several market towns. Select one corridor in a fixed neighbourhood so
// a pan over its middle agrees with the view at either end.
const cityReach = 200000,
  corridorMargin = 32000;
function atlasPeer(w, source, connected) {
  if (connected(source)) return null;
  const peers = findSites(w, pad(bounds([source.p]), cityReach), 0)
    .filter(t => t.id !== source.id && dist(source.p, t.p) < cityReach - corridorMargin)
    .sort((a, b) => dist2(source.p, a.p) - dist2(source.p, b.p));
  for (const peer of peers) {
    if ([0.25, 0.5, 0.75].some(f => land(w, ...lerp(source.p, peer.p, f)) < -0.03)) continue;
    if (connected(peer)) return peer;
  }
  return null;
}
function townCorridor(w, source, peer, reach) {
  const adjacency = new Map();
  for (const edge of edgesNear(w, reach, 1)) {
    if (!inside(edge.x.p, reach) || !inside(edge.y.p, reach)) continue;
    for (const site of [edge.x, edge.y]) {
      if (!adjacency.has(site.id)) adjacency.set(site.id, []);
      adjacency.get(site.id).push(edge);
    }
  }
  // Rank on the cheap neighbourhood graph. Only lay out the winning
  // chain. A failed coastal crossing invalidates that edge on the retry.
  const blocked = new Set();
  for (let attempt = 0; attempt < 8; attempt++) {
    const queue = new Heap(),
      seen = new Set();
    queue.put({ town: source, distance: 0, via: null }, 0);
    let winner;
    while (queue.items.length) {
      const q = queue.pop();
      if (seen.has(q.town.id)) continue;
      seen.add(q.town.id);
      if (q.town.id === peer.id) {
        winner = q;
        break;
      }
      for (const edge of adjacency.get(q.town.id) || []) {
        const town = edge.x.id === q.town.id ? edge.y : edge.x;
        if (!town.t && town.id !== peer.id) continue;
        // A town crossing costs about as much as 4.5 km of open road.
        const distance = q.distance + Math.sqrt(edge.d2) + 4500;
        if (!seen.has(town.id) && distance <= cityReach && !blocked.has(edge.id))
          queue.put({ town, distance, edge, via: q }, distance);
      }
    }
    if (!winner) return [];
    const roads = [];
    for (let q = winner; q.via; q = q.via) {
      const [road] = linkGeometry(w, q.edge, 1, false);
      if (!road || road.p.some(p => !inside(p, reach))) {
        blocked.add(q.edge.id);
        break;
      }
      roads.push(road);
      if (!q.via.via) return roads;
      for (const f of anchors(w, q.via.town)) {
        if (!f.tags.highway) continue;
        if (!f.p.every(p => inside(p, reach))) return [];
        roads.push({ ...f, atlasConnector: true });
      }
    }
  }
  return [];
}
export function transport(w, b, maxTier = 2, includeRail = true, connectCities = false) {
  const map = new Map();
  for (let t = 0; t <= maxTier; t++) {
    for (const edge of edgesNear(w, b, t)) {
      const paths = linkGeometry(w, edge, t, includeRail);
      for (let f of paths) {
        if (t === 2 && f.tier === 2 && (isShire(edge.x) || isShire(edge.y))) {
          for (const town of [edge.x, edge.y]) if (isShire(town)) {
            f = villageApproach(w, town, f, () => edgesNear(w, centerBox(town.p, 2), 2)
              .filter(e => e.x.id === town.id || e.y.id === town.id)
              .flatMap(e => linkGeometry(w, e, 2, false)),
              reach => transport(w, reach, 1, true),
              stub => { if (hits(stub.box, b)) map.set(stub.id, stub); });
          }
        }
        if (hits(f.box, b)) map.set(f.id, f);
      }
    }
  }
  if (connectCities && maxTier === 0) {
    const served = new Map();
    for (const f of map.values())
      if (f.from) {
        served.set(f.from, true);
        served.set(f.to, true);
      }
    const connected = t => {
      if (!served.has(t.id)) {
        const direct = edgesNear(w, bounds([t.p]), 0).filter(e => e.x.id === t.id || e.y.id === t.id);
        served.set(t.id, false);
        for (const e of direct) {
          if (!linkGeometry(w, e, 0, false).length) continue;
          served.set(e.x.id, true);
          served.set(e.y.id, true);
          break;
        }
      }
      return served.get(t.id);
    };
    for (const town of findSites(w, pad(b, cityReach), 0)) {
      if (served.get(town.id)) continue;
      const peer = w.atlasRoads.get(town.id, () => atlasPeer(w, town, connected));
      if (!peer) continue;
      const reach = pad(bounds([town.p, peer.p]), corridorMargin);
      if (!hits(b, reach)) continue;
      const roads = w.atlasRoads.get(town.id + '/path', () => townCorridor(w, town, peer, reach));
      for (const f of roads) if (hits(f.box, b)) map.set(f.id, f);
    }
  }
  return [...map.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}
// Both ends of one inner-road segment can be clipped onto a different
// island. Only discard it when a complete shore ring proves isolation.
// Keep every original anchor, even where it serves a single dead end.
function emptyIslandCut(w, t, f) {
  if (f.kind !== 'line' || f.p.length !== 2 || f.p.some(p => t.rim.includes(p))) return false;
  const island = sheets(w, f.box, 14, 'sea')
    .flatMap(g => g.holes || [])
    .find(h => f.p.every(p => contains(p, h)));
  if (!island || [t.p, t.stop, t.coast.shore].some(p => p && contains(p, island))) return false;
  const box = bounds(island);
  if (findSites(w, box).some(a => contains(a.p, island))) return false;
  const [a, b] = f.p;
  const serves = g =>
    hits(g.box, box) &&
    (g.p.some(p => contains(p, island)) || g.p.some((p, i) => i && intersection(a, b, g.p[i - 1], p)));
  return !waterfront(w, t).some(serves) && !transport(w, box).some(serves);
}
// Pick a frame on a real road. Sum heading changes over a short distance
// so a single smooth hairpin counts once, regardless of vertex density.
function passCamera(f) {
  const ps = f.p;
  const turns = [];
  for (let i = 1; i < ps.length - 1; i++) {
    const a = unit(sub(ps[i], ps[i - 1])),
      b = unit(sub(ps[i + 1], ps[i]));
    const theta = Math.atan2(cross(a, b), dot(a, b));
    const previous = turns.at(-1);
    if (previous && previous.theta * theta > 0 && dist(previous.p, ps[i]) < 136) {
      previous.theta += theta;
      previous.p = ps[i];
      previous.last = i;
    } else turns.push({ theta, p: ps[i], start: i, last: i });
  }
  const steep = turns.filter(t => Math.abs(t.theta) > 1.94);
  let score = 0,
    p;
  for (const t of steep) {
    const q = ps[Math.round((t.start + t.last) / 2)];
    const coverage = steep.reduce((n, b) => n + 1 / (1 + dist2(q, b.p) / 980 ** 2), 0);
    if (coverage > score) {
      score = coverage;
      p = q;
    }
  }
  return p && { score, p, hairpins: steep.length };
}

export function slopeSamples(w, attempts, low, high, minGrade, target) {
  const samples = [];
  for (let i = 0; i < attempts; i++) {
    const a = i * 2.39996322973,
      r = 255000 + Math.sqrt(i + 1) * 107000;
    const p = [Math.cos(a) * r, Math.sin(a) * r];
    const h = climatePoint(w, ...p, null);
    if (h < low || h > high || land(w, ...p) < 0.106) continue;
    const dx = climatePoint(w, p[0] + 400, p[1], null) - climatePoint(w, p[0] - 400, p[1], null);
    const dy = climatePoint(w, p[0], p[1] + 400, null) - climatePoint(w, p[0], p[1] - 400, null);
    const grade = Math.hypot(dx, dy) / 800;
    if (grade < minGrade) continue;
    samples.push({ p, score: Math.abs(grade - 0.17) + Math.abs(h - target) / 25000 });
  }
  return samples.sort((a, b) => a.score - b.score);
}
export function scenicRoads(w) {
  const samples = slopeSamples(w, 1050, 330, 1680, 0.06, 1230);
  const options = [];
  let checked = 0;
  for (const { p } of samples.slice(0, 32)) {
    const box = pad(bounds([p]), 6500);
    const sites = findSites(w, box, 2);
    if (sites.filter(t => t.t === 2).length < 3) continue;
    const roads = transport(w, box, 2, false);
    for (const f of roads) {
      if (f.tier !== 2 || !f.from || !f.detour) continue;
      const info = passCamera(f);
      if (!info) continue;
      const elevation = w.terrainAt(...info.p).elevation;
      if (elevation < 220) continue;
      const count = info.hairpins;
      options.push({
        id: f.id,
        p: info.p,
        z: count > 2 ? 14.48 : 14.95,
        score: info.score,
        name: [f.tags.ref, f.tags.name].filter(Boolean).join(' · '),
        description:
          count + ' hairpin' + (count === 1 ? '' : 's') + ' · ' + elevation.toLocaleString('en-GB') + ' m at bend'
      });
    }
    if (options.length >= 2 || ++checked >= 4) break;
  }
  options.sort((a, b) => b.score - a.score);
  const out = [];
  for (const { score, ...view } of options) {
    if (!out.some(v => dist2(view.p, v.p) < 1150 ** 2)) out.push(view);
    if (out.length === 6) break;
  }
  return out;
}

export function anchors(w, town) {
  const a = town,
    out = [point(a.id, a.p, a.tags, { region: a.k })];
  if (a.t < 2)
    out.push(
      line(
        a.id + '/inner',
        a.form === 'radial' ? a.rim.concat([a.rim[0]]) : a.rim,
        {
          highway: a.t ? 'residential' : 'tertiary',
          name: streetName(a.l, a.s + 100, true),
          maxspeed: '30',
          surface: 'asphalt'
        },
        { tier: 2 }
      )
    );
  // An indented coast can reach through the inner avenue. Clip before
  // using it as a block boundary, a route or the baseline for pavements.
  if (!a.coast || a.metro) return out;
  return dryCorridors(w, out, 16, true, 0.0015).filter(f => !emptyIslandCut(w, a, f));
}
