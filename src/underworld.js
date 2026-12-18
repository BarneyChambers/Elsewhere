// Passenger demand is separate from the atlas's metro flag. The latter picks
// a settlement growth model, not a transport entitlement. The same calculation
// also admits busy ordinary cities without changing their streets or names.
import { clamp, hash, roll } from './math.js';

export const UNDERWORLD_VERSION = 1;
export function undergroundDemand(t) {
  const residents = t.population || 0;
  const radius = t.metro ? t.extent * 0.54 : t.r;
  const density = residents / Math.max(1, Math.PI * (radius / 1000) ** 2);
  const civic = (t.port ? 0.13 : 0) + (t.prominent ? 0.09 : 0) + (t.stop ? 0.07 : 0);
  const space = clamp(radius / 5000);
  const demand = clamp((density - 2000) / 7800 + civic + space * 0.21);
  const seed = t.s ?? hash(t.id);
  let target = 0;
  if (residents >= 300000) {
    const scale = residents / 1e6;
    target = Math.round((scale < 1 ? 28 : 32) * scale * (0.73 + 0.36 * demand));
  } else if (residents >= 110000 && demand >= 0.74 && roll(seed, 740) < demand * 0.12) {
    target = 3 + Math.floor(demand * 3);
  }
  return { density, demand, target, mode: !target ? null : residents >= 300000 ? 'metro' : 'tram' };
}

import {
  add, bounds, centerBox, dir, dist, dist2, dot, Grid, hits, inside, lerp,
  line, normal, pad, pick, point, sub, TAU, unit
} from './math.js';
import { distinctName } from './names.js';
import { land } from './terrain.js';
import { railwayBranches, railwaySurvey, clearRailwayAccess } from './railway-survey.js';
import { stationReach, subwayEntrance } from './detail.js';
import { metroLayout } from './metro.js';

const undergroundColours = [
  '#cc433b', '#2880bb', '#199063', '#cd8422', '#9258ad', '#137e82', '#c55182',
  '#8f6638', '#484eae', '#989319', '#43587b', '#a3484f', '#ad7724', '#468136'
];

// The original surface settlements grew around surveyed train and metro stops.
// Reuse their identities and follow the same axes. Add later lines outside the
// surface land reservation pass, so no new railway demolishes a city block.
function undergroundLines(w, t, demand) {
  const layout = t.metro ? metroLayout(w, t) : null;
  const prefix = t.id + '/underworld/';
  const stations = [], routes = [], byLocation = new Grid(1400);
  const names = new Set(layout?.stops.map(f => f.tags.name));
  const spacing = t.metro ? 1230 : Math.max(410, Math.min(900, t.r * 1.7 / demand.target));
  const founded = 1875 + Math.floor(roll(t.s, 692) * 107);
  const inner = t.metro ? layout.ground : null;
  function stop(id, p, name) {
    const key = hash(id, t.s);
    if (!name) name = distinctName(t.l, key, names);
    const s = { version: UNDERWORLD_VERSION, kind: 'station', id, name, town: t.id, centre: p, platforms: [], lines: [] };
    stations.push(s);
    byLocation.add(bounds([p]), s);
    return s;
  }
  function service(type, list, existing) {
    const i = routes.length;
    const id = existing?.id || prefix + i;
    const ref = existing?.tags.ref || (demand.mode === 'tram' ? 'L' : 'U') + (i + 1);
    const name = existing?.tags.name || list.at(-1).name + ' · ' + ref;
    const year = Math.floor(founded + (2024 - founded) * (1 - Math.exp(-i / 6)));
    const colour = undergroundColours[(i + t.s) % undergroundColours.length];
    const info = { id, ref, name, year, colour, type };
    const loop = type === 'orbital';
    const stops = list.map(s => s.id);
    routes.push({ info, loop, stops, list, existing });
    for (const s of list) s.lines.push(info);
  }
  for (const track of layout?.network || []) {
    if (track.tags.railway !== 'subway') continue;
    const list = layout.stops.filter(f => f.id.startsWith(track.id + '/stop'))
      .map(f => stop(f.id, f.p[0], f.tags.name));
    if (list.length > 1) service('cross-city', list, track);
  }

  // Match a proposed alignment to the centres it can actually serve. A
  // stronger centre can pull a stop off-axis, but never halfway to the next
  // stop. Keep transfer geometry small by sharing at most three decks.
  function collect(type, targets, reach) {
    const list = [];
    for (const [j, p] of targets.entries()) {
      const near = centerBox(p, reach);
      const candidates = byLocation.query(near)
        .filter(s => s.lines.length < 3 && !list.includes(s) && dist2(s.centre, p) <= reach ** 2)
        .sort((a, b) => dist2(p, a.centre) - dist2(p, b.centre));
      let s = candidates[0];
      if (!s) {
        const hubs = (layout?.hubIndex.query(near) || [])
          .filter(h => dist2(h.p, p) < (reach * 0.8) ** 2)
          .sort((a, b) => a.level - b.level || dist2(a.p, p) - dist2(b.p, p));
        const h = hubs[0], q = h?.p ?? p;
        if (byLocation.test(centerBox(q, 460), other => dist2(q, other.centre) < (t.metro ? 460 : 340) ** 2)) continue;
        if ((inner && inner.score(q) > 1.032) || land(w, ...q) < 0.009) continue;
        const name = h && !names.has(h.name) ? h.name : undefined;
        if (name) names.add(name);
        s = stop(prefix + routes.length + '/stop' + j, q, name);
      }
      list.push(s);
    }
    if (list.length >= 2) service(type === 'orbital' && list.length < 5 ? 'arc' : type, list);
    else if (list.length && !list[0].lines.length) {
      // Don't export an unserved district when a coastal alignment is clipped.
      stations.pop();
    }
  }

  const bearing = inner?.a ?? t.rotation;
  const radial = (angle, from, to, n, index) => {
    const u = dir(angle), v = normal(u);
    const offset = (roll(t.s, index + 914) - 0.5) * (t.metro ? 8500 : 420);
    return Array.from({length: n}, (_, j) => {
      const d = from + (to - from) * j / (n - 1);
      return add(add(t.p, u, d), v, offset + Math.sin(d / 4600 + index) * spacing * 0.6);
    });
  };
  if (t.metro) {
    const bay = t.form === 'bay';
    const centre = bay ? inner.loc(0, -5300) : t.p;
    const rings = demand.target > 380 ? 3 : 2;
    for (let j = 0; j < rings; j++) {
      const radius = 4700 + j * (rings === 2 ? 7100 : 5300);
      const n = Math.round(TAU * radius / spacing);
      const points = Array.from({length: n}, (_, k) => {
        const a = TAU * k / n;
        const r = radius * (1 + 0.069 * Math.sin(3 * a + j + bearing));
        return add(add(centre, inner.axis, r * Math.cos(a)), inner.n, r * 0.89 * Math.sin(a));
      });
      collect(j && bay ? 'arc' : 'orbital', points, spacing * 0.57);
    }
    // Later suburban extensions and radials rotate through high demand
    // destinations. Reach suburban centres without extending indefinitely.
    const centres = layout.hubs.filter(h => h.level === 1);
    for (let i = 0; stations.length < demand.target && i < 24; i++) {
      const hub = centres[i];
      const angle = hub ? Math.atan2(hub.p[1] - t.p[1], hub.p[0] - t.p[0]) : bearing + i * 2.4;
      const end = Math.min(24800, hub ? dist(t.p, hub.p) : 19300);
      const start = i % 3 === 0 ? 0 : -18400;
      const n = Math.round((end - start) / spacing) + 1;
      const points = radial(angle, start, end, n, i);
      if (hub) points[n - 1] = hub.p;
      collect(start === 0 ? 'radial' : 'cross-city', points, spacing * 0.5);
    }
  } else {
    const n = Math.min(demand.target, Math.max(3, Math.floor(1.72 * t.r / spacing)));
    collect(demand.mode === 'tram' ? 'tram' : 'cross-city', radial(bearing, -0.86 * t.r, 0.86 * t.r, n, 0), 220);
  }

  // Join any isolated historical companies by the shortest connecting
  // shuttle. Transfer is a common station, never two crossing track nodes.
  const component = new Map(stations.map(s => [s, s]));
  function join(a, b) {
    const from = component.get(b), to = component.get(a);
    if (from === to) return;
    for (const s of stations) if (component.get(s) === from) component.set(s, to);
  }
  for (const route of routes) for (const s of route.list) join(route.list[0], s);
  while (new Set(component.values()).size > 1) {
    let a, b, distance = Infinity;
    for (const s of stations) for (const other of stations) {
      if (component.get(s) === component.get(other)) continue;
      const d = dist2(s.centre, other.centre) * (s.lines.length + other.lines.length);
      if (d < distance) { distance = d; a = s; b = other; }
    }
    service('shuttle', [a, b]);
    join(a, b);
  }
  return { routes, stations, demand };
}

// Exact 32 m portal offsets keep rail beds out of the passenger halls. The
// two short tangent sections at either end provide square joints for both
// collision and rendering. Between them retain surveyed legacy vertices or
// ease a new alignment into its neighbouring platforms with cubic controls.
function undergroundBore(a, b, source) {
  const p = add(a.centre, a.u, 32), q = add(b.centre, b.u, -32);
  const x = add(p, a.u, 16), z = add(q, b.u, -16);
  const path = [p, x];
  if (source) {
    // At an old terminal the surveyed overrun and its first controls can
    // be shorter than a modern platform. Drop anything behind the tangent
    // joint rather than folding the bore back through the station wall.
    for (const c of source) {
      if (dot(sub(c, x), a.u) > 12 && dot(sub(z, c), b.u) > 12) path.push(c);
    }
  } else {
    const d = dist(x, z);
    const first = add(x, a.u, d / 3), last = add(z, b.u, -d / 3);
    const count = Math.ceil(d / 115);
    for (let i = 1; i < count; i++) {
      const t = i / count;
      const m = lerp(first, last, t);
      path.push(lerp(lerp(lerp(x, first, t), m, t), lerp(m, lerp(last, z, t), t), t));
    }
  }
  path.push(z, q);
  return path;
}
function undergroundGeometry(w, t, { routes, stations, demand }) {
  const lines = [], tunnels = [], survey = [], features = [];
  const index = new Grid(620);
  for (const { info, loop, stops, list, existing } of routes) {
    const indices = list.map(s => existing?.p.indexOf(s.centre));
    const decks = list.map((s, j) => {
      const prev = list[j - 1] ?? (loop ? list.at(-1) : null);
      const next = list[j + 1] ?? (loop ? list[0] : null);
      const before = existing?.p[indices[j] - 1] ?? prev?.centre ?? s.centre;
      const after = existing?.p[indices[j] + 1] ?? next?.centre ?? s.centre;
      const u = unit(add(unit(sub(s.centre, before)), unit(sub(after, s.centre))));
      const deck = { centre: s.centre, u, line: info, open: [!!prev, !!next], next: [prev?.name ?? null, next?.name ?? null] };
      s.platforms.push(deck);
      return deck;
    });
    const map = [list[0].centre], bores = [];
    for (let j = 0; j < list.length - (loop ? 0 : 1); j++) {
      const k = (j + 1) % list.length;
      const source = existing?.p.slice(indices[j] + 1, indices[k]);
      const p = undergroundBore(decks[j], decks[k], source);
      const id = info.id + '/bore' + j;
      const lining = info.year < 1907 ? 'brick' : pick(['concrete','bored','box','rock'], hash(id, t.s));
      const meta = { version: UNDERWORLD_VERSION, kind: 'tunnel', id, line: info, from: stops[j], to: stops[k], lining };
      const f = line(id, p, { location: 'underground', tunnel: 'yes', layer: '-2', ref: info.ref }, { underworld: meta });
      f.box = pad(f.box, 7);
      for (let n = 1; n < p.length; n++) index.add(pad(bounds([p[n-1], p[n]]), 7), f);
      tunnels.push(f);
      bores.push(f);
      map.push(...p, list[k].centre);
    }
    if (!existing) {
      features.push(line(info.id, map, {
        railway: 'subway', tunnel: 'yes', layer: '-2', electrified: 'contact_line',
        ref: info.ref, name: info.name, colour: info.colour
      }));
    }
    survey.push({ decks, bores });
    lines.push({ ...info, loop, stops });
  }
  for (const s of stations) {
    const key = hash(s.id, t.s);
    const history = pick(['shelter','evacuation','checkpoint','clinic','overrun','camp','barricade','disused','fire','flood','derailment','horde'], key, 2);
    const year = s.lines[0].year;
    const styles = year < 1919 ? ['brick','tile','palace'] : year < 1950 ? ['tile','deco','palace'] :
      year < 1988 ? ['concrete','steel','cavern'] : ['steel','glass','cavern'];
    const central = clamp(1 - dist(t.p, s.centre) / (t.metro ? 21000 : t.r));
    const capacity = Math.round((635 + central * 1120 + 1080 * (s.lines.length - 1) + 370 * roll(key)) * (demand.mode === 'tram' ? 0.45 : 1));
    Object.assign(s, { year, style: pick(styles, key, 4), capacity, history, u: s.platforms[0].u });
    const f = point(s.id, s.centre, { railway: 'station', station: 'subway', subway: 'yes', public_transport:'station', name: s.name, ref: s.lines[0].ref, layer: '-2' });
    if (s.id.startsWith(t.id + '/underworld/')) features.push(f);
    index.add(centerBox(s.centre, stationReach + 35), { stop: f, station: s });
  }
  const network = { id: t.id + '/underworld', version: UNDERWORLD_VERSION, stations, lines, tunnels, demand };
  return { features, index, survey, network, colours: new Map(lines.map(l => [l.id, l.colour])) };
}
function undergroundPlan(w, t) {
  const demand = undergroundDemand(t);
  if (!demand.target) return null;
  return w.railSurveys.get(t.id, () => undergroundGeometry(w, t, undergroundLines(w, t, demand)));
}
export function undergroundNetwork(w, t) {
  const plan = undergroundPlan(w, t);
  if (!plan || !plan.network.stations.length) return null;
  plan.branches ??= railwayBranches(t.s, plan.network, plan.index);
  const solver = plan.solver ??= railwaySurvey(w, plan.survey);
  for (const s of plan.network.stations) solver.station(s);
  for (const f of plan.network.tunnels) solver.tunnel(f);
  return plan.network;
}

// Map lines are light enough for a city overview. The more expensive volume
// solver is only started by a street query actually touching a bore or stop.
export function undergroundWindow(w, t, box, zoom, stationBox, append, stations, walkPoints) {
  if (!inside(t.p, pad(box, t.metro ? 38000 : t.r * 1.4))) return;
  const plan = undergroundPlan(w, t);
  if (!plan) return;
  // A regional walking route needs just the approach paths at its two
  // endpoints, even if hundreds of other stations lie along the trip.
  if (walkPoints) {
    const stops = new Set();
    for (const p of walkPoints) {
      const reach = centerBox(p, stationReach + 35);
      for (const f of plan.index.query(bounds([p])))
        if (f.station && inside(f.station.centre, reach)) stops.add(f);
    }
    if (stops.size) plan.branches ??= railwayBranches(t.s, plan.network, plan.index);
    for (const f of stops) stations.push({ ...f, plan });
    return;
  }
  for (const f of plan.features) if (f.kind === 'line' || zoom >= 12) append(f);
  if (stationBox) {
    plan.branches ??= railwayBranches(t.s, plan.network, plan.index);
    for (const f of plan.index.query(box)) {
      if (f.station) {
        if (inside(f.station.centre, stationBox)) stations.push({ ...f, plan });
      } else if (hits(f.box, box) && (
        (plan.branches.has(f) && hits(plan.branches.get(f), box)) ||
        f.p.some((p, i) => i && hits(pad(bounds([p, f.p[i - 1]]), 7), box))
      )) {
        const solver = plan.solver ??= railwaySurvey(w, plan.survey);
        append(solver.tunnel(f));
      }
    }
  }
  return plan.colours;
}

export function undergroundEntrance(w, { plan, station, stop }, roads, corridors, plans, append) {
  const solver = plan.solver ??= railwaySurvey(w, plan.survey);
  solver.station(station);
  const { exit, walk } = subwayEntrance(w, stop, roads, corridors, plans,
    p => clearRailwayAccess(plan, station, p) && w.groundAt(...p) - station.y >= 12);
  const entry = exit?.p[0];
  const s = { ...station, ...(entry ? { entry } : { access: 'no_street' }), ground: w.groundAt(...(entry ?? station.centre)) };
  if (exit) {
    exit.underworld = { version: UNDERWORLD_VERSION, kind: 'entrance', station: s };
    exit.tags.name = station.name;
    append(exit);
  }
  if (walk) append(line(s.id + '/approach', walk.path,
    { highway: 'footway', foot: 'yes', vehicle: 'no', surface: 'paving_stones' },
    { detail: 17, roadAnchor: walk.anchor }));
  const platform = point(s.id + '/platforms', s.centre, {
    public_transport: 'platform', location: 'underground', layer: '-2', ref: s.lines[0].ref
  }, { underworld: s, structure: { start: s.y } });
  platform.box = pad(bounds(entry ? [s.centre, entry] : [s.centre]), 48);
  append(platform);
}
export function undergroundDiagram(w, t) {
  const plan = undergroundPlan(w, t);
  if (!plan?.network.stations.length) return null;
  const { id, version, lines, stations } = plan.network;
  return plan.diagram ??= {
    id, version, lines,
    stations: stations.map(s => ({
      id: s.id, name: s.name, centre: s.centre, lines: s.lines.map(l => l.id)
    }))
  };
}
