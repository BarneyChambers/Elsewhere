import {
  add,
  along,
  bounds,
  clamp,
  dist,
  dist2,
  hits,
  length,
  line,
  mix,
  normal,
  pad,
  point,
  polygon,
  rectangle,
  segDist2,
  sub,
  unit
} from './math.js';
import { metroLayout } from './metro.js';
import { structureAt } from './grade.js';

// Start with the surveyed three-lane avenues, not an arbitrary straight
// flight over rooftops. Reserve one corridor for the suspended service and
// a separate straight section for an upper through lane.
function avenueOptions(t, m) {
  const links = [],
    sections = [];
  for (const f of m.network) {
    if (f.tags.highway !== 'secondary' || !f.id.includes('/connector/') || f.tags.bridge || f.tags.tunnel)
      continue;
    const d = length(f.p);
    const near = Math.min(dist(f.p[0], t.p), dist(f.p.at(-1), t.p));
    if (near > 14500) continue;
    const interchanges = m.stops.filter(
      g => Math.min(dist(g.p[0], f.p[0]), dist(g.p[0], f.p.at(-1))) < 190
    ).length;
    if (d >= 1920 && dist(f.p[0], f.p.at(-1)) > d * 0.91)
      links.push({
        f,
        d,
        score: Math.min(3950, d) + Math.min(interchanges, 2) * 1800 - 0.8 * near - (near < 40 ? 850 : 0)
      });
    for (let i = 1; i < f.p.length; i++) {
      const a = f.p[i - 1],
        b = f.p[i],
        span = dist(a, b);
      // Preserve the founding street lattice in the old centre. The ramps
      // use the longer through avenues beyond its tight junction spacing.
      if (span > 495 && segDist2(t.p, a, b) > Math.max(1200, t.r * 0.43) ** 2)
        sections.push({ f, a, b, span, score: Math.min(span, 1050) - 0.071 * dist(a, t.p) });
    }
  }
  const compare = (a, b) => b.score - a.score;
  const rail = links.sort(compare)[0];
  const streets = sections
    .filter(s => s.f !== rail?.f)
    .sort(compare)
    .slice(0, 7);
  return { rail, streets };
}

// Inspect the same bridge cuts and cross streets as the base city. This is
// a bounded, roads-only query with the extra levels disabled. It never
// depends on the caller's crop, zoom, display preferences or request order.
function clearances(w, f, box) {
  const roads = w.query(pad(box, 28), 14, { roadsOnly: true, baseStreets: true });
  const blocked = [];
  for (const g of roads) {
    if (g.kind !== 'line') continue;
    const same = g.id === f.id || g.id.startsWith(f.id + '/') || g.source === f.id;
    if (same && !g.tags.bridge && !g.tags.tunnel) continue;
    if (!same && (g.tags.tunnel || g.tags.highway === 'footway' || g.tags.highway === 'path')) continue;
    const r = same ? 11 : Math.max(3, (Number(g.tags.lanes) || 2) * 1.77 + 1);
    for (let i = 1; i < g.p.length; i++) blocked.push([g.p[i - 1], g.p[i], r]);
  }
  const clear = (p, space = 0) => !blocked.some(([a, b, r]) => segDist2(p, a, b) < (space + r) ** 2);
  clear.streetName = p => {
    let name,
      nearest = 280 ** 2;
    for (const g of roads) {
      if (!g.tags.name || g.tags.name === f.tags.name || g.tags.bridge || g.tags.tunnel) continue;
      for (let i = 1; i < g.p.length; i++) {
        const d = segDist2(p, g.p[i - 1], g.p[i]);
        if (d < nearest) {
          nearest = d;
          name = g.tags.name;
        }
      }
    }
    return name;
  };
  return clear;
}

function straightRuns(f) {
  let start = 0;
  return f.p.slice(1).map((b, i) => {
    const a = f.p[i],
      d = dist(a, b),
      u = unit(sub(b, a)),
      end = start + d;
    const run = { a, u, start, end };
    start = end;
    return run;
  });
}

function planStops(w, t, m, f, d, clear) {
  const runs = straightRuns(f),
    count = clamp(Math.round(d / 760) + 1, 3, 6);
  const stops = [];
  for (let i = 0; i < count; i++) {
    const desired = mix(104, d - 104, i / (count - 1));
    let best;
    for (let j = 0; j <= 90; j++) {
      const at = desired + Math.ceil(j / 2) * (j % 2 ? 4 : -4);
      const run = runs.find(r => at >= r.start + 23 && at <= r.end - 23);
      if (!run || at < 49 || at > d - 49 || at - (stops.at(-1)?.at ?? -Infinity) < 310) continue;
      const p = add(run.a, run.u, at - run.start),
        v = normal(run.u);
      const y = w.groundAt(...p);
      for (const side of [1, -1]) {
        const entry = add(p, v, side * 6.25);
        if (!clear(entry, 4) || !clear(p, 4)) continue;
        const grade = Math.abs(w.groundAt(...add(p, run.u, -18)) - w.groundAt(...add(p, run.u, 18)));
        if (grade > 1.6) continue;
        const margin = Math.min(at - run.start, run.end - at) - 12;
        let half = 0;
        for (const span of [52, 44, 36, 28]) {
          if (span > margin) continue;
          const end = sign => add(entry, run.u, sign * span);
          if (!clear(end(-1), 3) || !clear(end(1), 3) || !clear(add(p, v, -side * 6.25), 3)) continue;
          // A basement roof must stay buried even on the downhill side.
          if ([-span, 0, span].some(x => Math.abs(w.groundAt(...add(p, run.u, x)) - y) > 1.65)) continue;
          half = span;
          break;
        }
        const score = (half ? 200 : 0) + half - Math.abs(at - desired);
        if (!best || score > best.score) best = { p, u: run.u, side, at, entry, ground: y, half, score };
      }
      if (best?.half && j > 8) break;
    }
    if (!best) continue;
    const [i0, i1] = f.id.split('/connector/')[1].split('-').map(Number);
    const h = m.hubs[i === 0 ? i0 : i1];
    const nearest = m.hubs.reduce((a, b) => (dist2(b.p, best.p) < dist2(a.p, best.p) ? b : a));
    const name = (i === 0 || i === count - 1 ? h?.name : clear.streetName(best.p)) || nearest.name || t.name;
    const suffix =
      stops.some(s => s.name === name) || (i > 0 && i < count - 1 && m.hubs[i1]?.name === name)
        ? ' · ' + (i + 1)
        : '';
    stops.push({
      ...best,
      // The atlas travel target is the pavement in front of the lift,
      // not the centre of the solid shaft.
      entry: add(best.entry, best.u, 1.76),
      name: name + suffix,
      platform: best.ground + 7.75,
      concourse: best.half ? best.ground - 6.25 : null
    });
  }
  return stops;
}

function makeStation(w, features, route, stop, i) {
  const { p, u, side, platform, concourse, entry, name, half } = stop,
    v = normal(u);
  const place = (x, z) => add(add(p, u, x), v, side * z);
  const id = route.id + '/stop/' + i;
  const info = {
    station: id,
    route: route.id,
    name,
    u,
    side,
    platform,
    concourse,
    ground: stop.ground,
    half,
    line: route.tags.name,
    stops: route.transit.stops,
    metres: route.transit.metres
  };
  const station = point(
    id,
    p,
    {
      railway: 'station',
      station: 'monorail',
      monorail: 'yes',
      ref: route.tags.ref,
      name,
      location: 'overground',
      layer: '1',
      level: '1',
      public_transport: 'station',
      wheelchair: 'yes'
    },
    {
      detail: 12,
      focus: entry,
      transit: { ...info, kind: 'station', at: stop.at, entry },
      structure: { start: platform },
      stratum: { level: 1 }
    }
  );
  features.push(station);
  const addLine = (key, path, tags, kind, level, structure, extra = {}) => {
    const f = line(id + '/' + key, path, tags, {
      detail: 15,
      transit: { ...info, kind, ...extra },
      structure,
      ...(level && { stratum: { level } })
    });
    features.push(f);
    return f;
  };
  features.push(
    polygon(
      id + '/deck',
      rectangle(place(0, 3.96), u, 30, 5.08),
      { public_transport: 'platform', monorail: 'yes', name, level: '1', layer: '1', covered: 'yes' },
      { detail: 15, transit: { ...info, kind: 'platform' }, structure: { start: platform }, stratum: { level: 1 } }
    )
  );
  const path = { highway: 'footway', foot: 'yes', wheelchair: 'yes' };
  addLine(
    'platform',
    [place(-13, 3.9), place(0, 3.9), place(13, 3.9)],
    { ...path, level: '1', layer: '1', bridge: 'yes', name },
    'boarding',
    1,
    { start: platform }
  );
  if (half) {
    const passage = {
      ...path,
      name,
      level: '-1',
      layer: '-1',
      tunnel: 'yes',
      location: 'underground',
      indoor: 'corridor',
      width: '6.4'
    };
    addLine('arcade', [place(-half, 3.9), place(0, 3.9), place(half, 3.9)], passage, 'arcade', -1, {
      start: concourse
    });
    addLine('cross', [place(0, 3.9), place(0, -3.9)], { ...passage, width: '4.2' }, 'cross', -1, {
      start: concourse
    });
  }
  function shaft(code, x, z, upper) {
    const street = place(x, 6.25 * z),
      foyer = place(x, 3.9 * z),
      y = w.groundAt(...street);
    const apron = add(street, u, 1.76);
    const levels = [{ level: 0, p: apron, y: w.groundAt(...apron) }];
    if (upper) levels.push({ level: 1, p: foyer, y: platform });
    if (half) levels.push({ level: -1, p: foyer, y: concourse });
    const level = levels
      .map(l => l.level)
      .sort()
      .join(';');
    const lift = point(
      id + '/lift/' + code,
      street,
      { highway: 'elevator', name, ref: code, level, wheelchair: 'yes' },
      {
        detail: 15,
        stationId: id,
        structure: { start: y },
        transit: { ...info, kind: 'lift', code, x, z, levels }
      }
    );
    features.push(lift);
    addLine('access/' + code, [place(x, 0), street], { ...path, level: '0' }, 'access', 0, {
      start: w.groundAt(...place(x, 0)),
      end: y,
      a: place(x, 0),
      b: street
    });
    for (const to of levels.slice(1)) {
      const walk = addLine(
        'lift/' + code + '/' + to.level,
        [street, foyer],
        { highway: 'elevator', foot: 'yes', wheelchair: 'yes', level: to.level > 0 ? '0;1' : '-1;0', ref: code },
        'transfer',
        to.level,
        { a: street, b: foyer, start: y, end: to.y },
        { code }
      );
      walk.stratum.street = [street];
    }
  }
  shaft('A', 0, 1, true);
  if (half) {
    shaft('B', -half, 1, false);
    shaft('C', half, 1, false);
    shaft('D', 0, -1, false);
  }
  return station;
}

function beamService(w, t, m, { f, d }) {
  const clear = clearances(w, f, f.box),
    stops = planStops(w, t, m, f, d, clear);
  if (stops.length < 2) return [];
  const id = t.id + '/metro/suspended',
    name = stops[0].name + ' – ' + stops.at(-1).name;
  const start = stops[0].at - 19,
    end = stops.at(-1).at + 19;
  const knots = new Set([start, end]);
  for (const r of straightRuns(f)) if (r.end > start && r.end < end) knots.add(r.end);
  for (const s of stops) for (const k of [-16, 0, 16]) knots.add(s.at + k);
  for (let a = start + 24; a < end - 6; a += 24) if (![...knots].some(x => Math.abs(a - x) < 6)) knots.add(a);
  const distances = [...knots].sort((a, b) => a - b),
    path = distances.map(a => along(f.p, a));
  const heights = distances.map((at, i) => {
    const station = stops.find(s => Math.abs(at - s.at) <= 16.01);
    return (station?.platform ?? w.groundAt(...path[i]) + 7.75) + 3.85;
  });
  // Keep station crowns level and ease off them over the adjacent spans.
  for (let i = 1; i < path.length - 1; i++) {
    const s = stops.find(s => Math.abs(distances[i] - s.at) < 50);
    if (!s) continue;
    const delta = clamp((Math.abs(distances[i] - s.at) - 16) / 34);
    heights[i] = mix(s.platform + 3.85, heights[i], delta);
  }
  const ref = 'S1';
  const route = line(
    id,
    path,
    {
      railway: 'monorail',
      monorail: 'suspended',
      bridge: 'yes',
      layer: '2',
      ref,
      name,
      from: stops[0].name,
      to: stops.at(-1).name,
      tracks: '1'
    },
    {
      detail: 11,
      transit: {
        kind: 'guideway',
        road: f.id,
        metres: end - start,
        distances: distances.map(a => a - start),
        stops: stops.map((s, i) => ({
          at: s.at - start,
          name: s.name,
          id: id + '/stop/' + i,
          p: s.p,
          entry: s.entry
        }))
      },
      structure: { start: heights[0], path, heights },
      stratum: { level: 2 }
    }
  );
  const features = [route];
  for (const [i, s] of stops.entries()) makeStation(w, features, route, { ...s, at: s.at - start }, i);
  // Cantilever from a kerb. A span is allowed to lengthen across a
  // junction, water crossing or station instead of planting a pier in it.
  let n = 0;
  for (let at = start + 1; at < end - 3; at += 34) {
    let placed = false;
    for (const delta of [0, -5, 5, -10, 10, -15, 15]) {
      const k = at + delta;
      if (k < start || k > end || stops.some(s => Math.abs(s.at - k) < 15.5)) continue;
      const beam = along(f.p, k),
        u = unit(sub(along(f.p, k + 0.25), along(f.p, k - 0.25)));
      for (const side of [1, -1]) {
        const p = add(beam, normal(u), side * 5.85);
        if (!clear(p, 1.55) || features.some(g => g.transit.kind === 'lift' && dist2(g.p[0], p) < 4 ** 2))
          continue;
        features.push(
          point(
            id + '/column/' + n++,
            p,
            { man_made: 'bridge_pier', material: 'concrete' },
            {
              detail: 17,
              transit: { kind: 'column', u, side, beam, route: id },
              structure: { start: structureAt(route.structure, beam) }
            }
          )
        );
        placed = true;
        break;
      }
      if (placed) break;
    }
  }
  return features;
}

function upperLane(w, t, { a, b, span, f }) {
  const u = unit(sub(b, a)),
    v = normal(u),
    pos = k => add(a, u, k);
  const clear = clearances(w, f, bounds([a, b]));
  const ramp = 82,
    raise = 6.15;
  // A ramp occupies the former middle lane. Keep the low part of each
  // approach out of cross streets. The two outside lanes stay at grade.
  const free = (k, sign) => {
    for (let j = 0; j <= 64; j += 8) {
      const p = pos(k + sign * j);
      if (!clear(p, 3) || Math.abs(w.groundAt(...p) - w.groundAt(...pos(k))) > 1.45) return false;
    }
    return true;
  };
  let start = 42,
    end = span - 42;
  while (start < span * 0.37 && !free(start, 1)) start += 7;
  while (end > span * 0.63 && !free(end, -1)) end -= 7;
  if (start >= span * 0.37 || end <= span * 0.63 || end - start < 290) return [];
  const d = end - start,
    knots = [0, ramp, d - ramp, d];
  for (let k = 9; k < d - 4; k += 9) if (knots.every(x => Math.abs(k - x) > 3)) knots.push(k);
  knots.sort((x, y) => x - y);
  const path = knots.map(k => add(pos(start + k), v, 0.21 * clamp(Math.min(k, d - k) / 24)));
  const heights = path.map((p, i) => w.groundAt(...p) + raise * clamp(Math.min(knots[i], d - knots[i]) / ramp));
  for (let i = 1; i < path.length; i++)
    if (Math.abs(heights[i] - heights[i - 1]) > dist(path[i], path[i - 1]) * 0.115) return [];
  const id = t.id + '/metro/upper',
    name = f.tags.name + ' · Upper';
  const deck = line(
    id,
    path,
    {
      highway: 'secondary',
      bridge: 'yes',
      layer: '1',
      level: '1',
      name,
      ref: 'U1',
      maxspeed: '50',
      surface: 'asphalt',
      lanes: '1',
      width: '3.9',
      oneway: 'yes',
      foot: 'no'
    },
    {
      detail: 12,
      transit: { kind: 'viaduct', road: f.id, roadName: f.tags.name, u, raise, ramp, metres: d, distances: knots },
      stratum: { level: 1, street: [path[0], path.at(-1)] },
      structure: { start: heights[0], path, heights }
    }
  );
  const features = [deck];
  for (let k = ramp; k <= d - ramp; k += 32) {
    for (const side of [1, -1]) {
      const beam = along(path, k),
        p = add(beam, v, side * 5.85);
      if (!clear(p, 1.3)) continue;
      features.push(
        point(
          id + '/pier/' + k,
          p,
          { man_made: 'bridge_pier', material: 'concrete' },
          {
            detail: 17,
            transit: { kind: 'pier', u, side, beam, route: id },
            structure: { start: structureAt(deck.structure, beam) }
          }
        )
      );
      break;
    }
  }
  return features;
}

// Defer street surveys outside the candidate bounds. A partial request
// must never choose a different candidate from the full city survey.
export function cityLevels(w, t = w.home, box, zoom = 19) {
  if (!t?.metro || zoom < 13) return [];
  const m = metroLayout(w, t),
    plan = (m.vertical ??= avenueOptions(t, m)),
    out = [];
  const near = b => !box || hits(pad(b, 25), box);
  if (plan.rail && near(plan.rail.f.box)) out.push(...(plan.line ??= beamService(w, t, m, plan.rail)));
  if (zoom >= 12 && plan.streets.some(s => near(bounds([s.a, s.b])))) {
    if (!plan.upper) {
      plan.upper = [];
      for (const s of plan.streets) {
        plan.upper = upperLane(w, t, s);
        if (plan.upper.length) break;
      }
    }
    out.push(...plan.upper);
  }
  return out;
}

export function interchangeTour(w) {
  const fs = cityLevels(w),
    rows = [];
  const station =
    fs.find(f => f.transit.kind === 'station' && f.transit.half) || fs.find(f => f.transit.kind === 'station');
  const row = (f, name, description, p, z) =>
    rows.push({ id: f.id, name, description, p, z, icon: 'road', feature: f });
  if (station) {
    const { name, entry } = station.transit;
    row(station, name, 'Suspended monorail · ' + w.home.name, entry, 18);
    const concourse = fs.find(f => f.transit.kind === 'arcade' && f.transit.station === station.id);
    if (concourse) row(concourse, name + ' · Arcade', 'Underground passages · four lifts', entry, 19);
  }
  const deck = fs.find(f => f.transit.kind === 'viaduct');
  if (deck) row(deck, deck.tags.name, 'Multi-level street · one-way upper road', deck.p[0], 17);
  return rows;
}
