// The intercity graph fixes the approach directions before streets are
// subdivided. A city with several motorway approaches can carry them on a
// shared, offset corridor with separate exits instead of stacking parallel
// arcs around the centre. Every piece is bounded by the same search halo.
import {
  add,
  sub,
  normal,
  unit,
  dist,
  dist2,
  dot,
  lerp,
  along,
  length,
  intersection,
  bounds,
  hits,
  contains,
  segDist2,
  pad,
  centerBox,
  clamp,
  smooth,
  random,
  roll,
  hash,
  line,
  point,
  simplify
} from './math.js';
import { metroGround } from './growth.js';
import { staysDry } from './alignment.js';
import { profiles, streetName } from './names.js';
import { languageRoads } from './languages.js';

// For duplicate numbers, a grid cell owns its bypass and links east or due
// south of it. Number the half-rings of offsets from nearest to farthest.
// Two distinct links can repeat only after *both* endpoint cells shift by
// a multiple of eight pitches (427 km). This needs no viewport registry.
export function motorwayNumber(w, from, to = from) {
  // The single bay metropolis is not on the grid. Its arms span
  // fewer than four pitches, so reserve one additional band for it.
  if (from.id === 'bay' || to.id === 'bay') {
    if (from === to) return 2000;
    const [, i, j] = (from.id === 'bay' ? to : from).id.split('/').map(Number);
    return 1900 + (i & 7) + 8 * (j & 7);
  }
  let [, x, y] = from.id.split('/').map(Number);
  let [, a, b] = to.id.split('/').map(Number);
  if (a < x || (a === x && b < y)) [x, y, a, b] = [a, b, x, y];
  const dx = a - x, dy = b - y, r = Math.max(dx, Math.abs(dy));
  // One bypass, then 4, 8, 12... possible undirected edges per ring.
  let slot = 0;
  if (r) {
    const offset = dx === r ? 2 * r + 1 - dy : dy > 0 ? dx + 1 : 4 * r + 1 - dx;
    slot = 2 * r * (r - 1) + offset;
  }
  // Shuffle within bands only. The odd multiplier is coprime to 320.
  const code = (x & 7) + 8 * (y & 7) + 64 * slot;
  return 100 + 320 * Math.floor(code / 320) + ((137 * code + (w.s >>> 0)) % 320);
}

function incidentFrame(t, neighbours) {
  const directions = neighbours.map(other => unit(sub(other.p, t.p)));
  let spread = 2,
    a,
    b;
  for (let i = 1; i < directions.length; i++)
    for (let j = 0; j < i; j++) {
      const c = dot(directions[i], directions[j]);
      if (c < spread) {
        spread = c;
        a = directions[i];
        b = directions[j];
      }
    }
  if (!a || spread > 0.65) return;
  const u = t.coast ? normal(t.coast.u) : unit(sub(a, b)),
    v = normal(u);
  // Prefer the bank or side which already has the greatest demand for access.
  const demand = directions.reduce((n, d) => n + dot(d, v), 0);
  const side = t.coast ? 1 : Math.abs(demand) > 0.16 ? Math.sign(demand) : roll(t.s, 499) < 0.5 ? 1 : -1;
  return { u, v: add([0, 0], v, side), spread: Math.sqrt((1 - spread) * 0.5) };
}

// Search the existing avenues for crossings which are close to perpendicular
// and have enough room on both sides of the proposed bridge for slip roads.
function clearForExit(centre, west, east, waters) {
  const box = pad(bounds([west, east]), 250);
  for (const f of waters) {
    if (!hits(f.box, box)) continue;
    if (f.surface === 'basin' && contains(centre, f.p)) return false;
    if (f.surface !== 'basin' && !f.tags.waterway) continue;
    const width = 229 + (f.width || 0) * 0.5;
    for (let i = f.surface === 'basin' ? 0 : 1; i < f.p.length; i++) {
      const p = f.p[(i + f.p.length - 1) % f.p.length],
        q = f.p[i];
      if (
        segDist2(p, west, east) < width ** 2 ||
        segDist2(q, west, east) < width ** 2 ||
        segDist2(west, p, q) < width ** 2 ||
        segDist2(east, p, q) < width ** 2 ||
        intersection(p, q, west, east)
      )
        return false;
    }
  }
  return true;
}
function junctionOptions(avenues, at, u, origin, half, positions, waters) {
  const options = [];
  for (const f of avenues) {
    if (!['primary', 'secondary', 'trunk', 'tertiary'].includes(f.tags.highway)) continue;
    let distance = 0;
    for (let i = 1; i < f.p.length; i++) {
      const a = f.p[i - 1],
        b = f.p[i],
        size = dist(a, b),
        x0 = dot(sub(a, origin), u),
        x1 = dot(sub(b, origin), u);
      const station = distance;
      distance += size;
      if (Math.min(x0, x1) > half || Math.max(x0, x1) < -half || size < 12) continue;
      const p0 = at(x0),
        p1 = at(x1),
        j = intersection(a, b, p0, p1);
      if (!j) continue;
      const x = dot(sub(j.p, origin), u),
        span = 370 + roll(hash(f.id), i) * 105;
      if (positions.some(p => Math.abs(x - p) < span + 260)) continue;
      const west = at(x - span),
        east = at(x + span),
        axis = unit(sub(east, west)),
        q = intersection(a, b, west, east);
      if (!q || q.u < 0.32 || q.u > 0.68 || Math.abs(dot(axis, unit(sub(b, a)))) > 0.52) continue;
      const d = station + size * q.t,
        side = 146,
        mid = q.p;
      const lo = along(f.p, d - side),
        hi = along(f.p, d + side);
      if (dist(lo, mid) < 133 || dist(hi, mid) < 133) continue;
      const left = dot(normal(axis), sub(lo, mid)) < 0;
      const inner = left ? lo : hi,
        outer = left ? hi : lo;
      if (Math.max(Math.abs(dot(axis, sub(inner, mid))), Math.abs(dot(axis, sub(outer, mid)))) > 83) continue;
      const safe = [west, outer, east, inner],
        box = bounds(safe);
      // Reject an exit enclosing a second arterial or railway.
      const busy = avenues.some(h => {
        if (h === f || h.tags.tunnel || !hits(box, h.box)) return false;
        for (let k = 1; k < h.p.length; k++)
          for (let j = 0; j < 4; j++)
            if (intersection(h.p[k - 1], h.p[k], safe[j], safe[(j + 1) % 4])) return true;
        return false;
      });
      if (busy || !clearForExit(mid, west, east, waters)) continue;
      const cost = f.tags.highway === 'tertiary' ? 1830 : f.tags.highway === 'secondary' ? 580 : 0;
      options.push({ x, span, west, east, inner, outer, centre: mid, axis, access: f, cost });
    }
  }
  return options;
}

function rampLine(id, tip, foot, mid, exit, ref, destination) {
  // Leave tangentially, then meet the cross street at a T. Collinear ends
  // could visually overlap an avenue without creating a routable junction.
  const start = add(lerp(tip, mid, 0.293), sub(foot, mid), 0.089);
  const finish = add(foot, sub(tip, mid), 0.17);
  const p = simplify(smooth([tip, start, lerp(start, finish, 0.51), finish, foot], 2), 0.75);
  const tags = { highway: 'motorway_link', oneway: 'yes', surface: 'asphalt', lanes: '1', maxspeed: '50' };
  if (exit) tags.destination = destination;
  else {
    tags['destination:ref'] = ref;
    p.reverse();
  }
  return line(id, p, tags, { tier: 1 });
}

export function motorwayLayout(w, t, others, curve, number) {
  if (!t.metro || others.length < 2) return;
  const frame = incidentFrame(t, others);
  if (!frame) return;
  const r = random(t.s + 9727),
    { u, v, spread } = frame,
    g = metroGround(w, t);
  const half = r(12800, 16900) * (0.78 + 0.22 * spread),
    offset = t.coast ? r(5300, 8600) : r(4950, 10300);
  const bend = r(-3300, 2900),
    turn = r(1740, 3170) * (r() < 0.5 ? -1 : 1),
    phase = r(-1.4, 1.4);
  function at(x) {
    const d = x / half;
    const y =
      offset + bend * d * d + turn * Math.sin(2.76 * d + phase) + 0.225 * turn * Math.cos(6.27 * d + phase);
    return add(add(t.p, u, x), v, y);
  }
  const ranked = others
    .map(a => ({ a, k: dot(unit(sub(a.p, t.p)), u) }))
    .sort((a, b) => a.k - b.k || (a.a.id < b.a.id ? -1 : 1));
  const gates = new Map(),
    positions = [];
  for (let i = 0; i < ranked.length; i++) {
    const { a, k } = ranked[i],
      first = i === 0,
      last = i === ranked.length - 1;
    const fraction = first
      ? -1
      : last
        ? 1
        : clamp(0.49 * k + 0.51 * ((i * 2) / (ranked.length - 1) - 1), -0.76, 0.76);
    const x = fraction * half,
      p = at(x);
    const tangent = unit(sub(at(x + 180), at(x - 180))),
      outward = unit(sub(a.p, p));
    const sign = first ? -1 : last ? 1 : Math.sign(dot(outward, tangent)) || 1;
    const bearing = unit(add(outward, tangent, (first || last ? 1.09 : 0.24) * sign));
    gates.set(a.id, [p, add(p, bearing, 1240), add(add(p, bearing, 2090), outward, 1270)]);
    positions.push(x);
  }
  const id = t.id + '/bypass',
    pr = languageRoads(t.l, profiles),
    ref = pr.motor + number;
  r(); // Keep junction positions independent of the numbering change.
  const roads = [],
    junctions = [],
    used = new Set(),
    clear = [];
  const waters = w.riversIn(centerBox(t.p, 23100));
  const options = junctionOptions(w.cityNetwork(t, { roadsOnly: true }), at, u, t.p, half, positions, waters);
  // Smooth the line between fixed ramp tips. No interpolation step may
  // move these vertices or the pathfinder will lose the connection.
  const n = half > 14600 ? 3 : 2;
  for (let i = 0; i < n; i++) {
    const target = half * (((i + 0.5) / n) * 2 - 1 + r(-0.105, 0.105));
    const best = options
      .filter(o => Math.abs(o.x - target) < 5100 && clear.every(([a, b]) => o.x < a - 1990 || o.x > b + 1990))
      .sort((a, b) => Math.abs(a.x - target) + a.cost - Math.abs(b.x - target) - b.cost)[0];
    const x = best?.x ?? target;
    if (positions.some(a => Math.abs(a - x) < 760) || clear.some(([a, b]) => x >= a - 1040 && x <= b + 1040))
      continue;
    const span = best?.span ?? r(340, 517),
      west = at(x - span),
      east = at(x + span);
    const centre = best?.centre ?? lerp(west, east, 0.5);
    const tangent = unit(sub(east, west)),
      lateral = normal(tangent);
    const out = dot(lateral, v) > 0 ? lateral : [-lateral[0], -lateral[1]];
    const inner = best?.inner ?? add(centre, out, -r(113, 172)),
      outer = best?.outer ?? add(centre, out, r(113, 172));
    const stem = id + '/exit' + i,
      seed = hash(stem, t.s),
      number = String((t.s % 37) + i + 1);
    let access;
    if (!best) {
      if (!clearForExit(centre, west, east, waters)) continue;
      // Where there is no existing road at the right angle, connect an
      // outlying town directly to an older central street.
      const town = g.lobes
        .map((a, index) => ({ p: a.p, index, d: dist(a.p, outer), heading: dot(unit(sub(a.p, outer)), out) }))
        .filter(a => !used.has(a.index) && a.d > 800 && a.d < 12600 && a.heading > 0.27)
        .sort((a, b) => a.d * (1.43 - a.heading) - b.d * (1.43 - b.heading))[0];
      if (!town) continue;
      const inward = t.rim.reduce((p, q) => (dist2(q, inner) < dist2(p, inner) ? q : p));
      const a = curve(inward, inner, seed, 0.39, false),
        b = curve(outer, town.p, seed + 3, 0.53, false);
      access = line(
        stem + '/avenue',
        [...a, ...b],
        {
          highway: 'primary',
          maxspeed: '60',
          lanes: '3',
          name: streetName(t.l, seed, true),
          surface: 'asphalt',
          ref: pr.road + (140 + (seed % 612))
        },
        { tier: 1 }
      );
      used.add(town.index);
    }
    const side = dot(lateral, sub(outer, centre)) > 0;
    const links = [],
      name = best?.access.tags.name || t.name;
    for (const [j, tip] of [west, east].entries())
      for (const [k, foot] of [inner, outer].entries()) {
        const leave = (j === k) === side;
        links.push(rampLine(stem + '/link' + j + k, tip, foot, centre, leave, ref, name));
      }
    if (!links.every(f => staysDry(w, f.p)) || (access && !staysDry(w, access.p))) continue;
    positions.push(x - span, x + span);
    clear.push([x - span, x + span]);
    junctions.push(
      ...[west, east].map((p, j) =>
        point(
          stem + '/junction' + j,
          p,
          { highway: 'motorway_junction', ref: number, exit_to: name },
          { detail: 11 }
        )
      )
    );
    if (access) roads.push(access);
    roads.push(...links);
  }
  if (!junctions.length) return;
  for (let k = -30; k < 31; k++) {
    const x = (k * half) / 31;
    if (clear.every(([a, b]) => x < a || x > b) && positions.every(d => Math.abs(x - d) > 154)) positions.push(x);
  }
  const spine = positions.sort((a, b) => a - b).map(at);
  if (!staysDry(w, spine)) return;
  const tags = { highway: 'motorway', maxspeed: '100', surface: 'asphalt', lanes: '4', oneway: 'no', ref };
  roads.push(line(id, spine, tags, { tier: 0, junctions }));
  return { gates, roads };
}

// Set back an end of the original survey without moving the road beyond
// the first segment. Preserve both the parent identity and junction anchor.
function setBackEnd(f, i, p) {
  (f.terminal ??= {})[i] = f.p[i];
  f.p = f.p.slice();
  f.p[i] = p;
  f.box = bounds(f.p);
}
export function terminalBend(w, branch, atStart, access) {
  const i = atStart ? 0 : branch.p.length - 1,
    corner = branch.p[i],
    next = branch.p[atStart ? 1 : i - 1],
    prev = access.p.at(-2);
  const approach = unit(sub(prev, corner)),
    outward = unit(sub(next, corner));
  const turn = dot(approach, outward);
  if (turn < -0.77) return [];
  const gap = Math.min(28, dist(corner, prev) * 0.77, dist(corner, next) * 0.26);
  if (gap < 7) return [];
  const a = add(corner, approach, gap),
    b = add(corner, outward, gap);
  const end = add(corner, outward, Math.min(228, dist(corner, next) * 0.87));
  const bend = [a];
  for (let j = 1; j < 12; j++) {
    const t = j / 12;
    bend.push(lerp(lerp(a, corner, t), lerp(corner, b, t), t));
  }
  bend.push(b);
  if (!staysDry(w, bend)) return [];
  setBackEnd(access, access.p.length - 1, a);
  setBackEnd(branch, i, end);
  const tags = { ...branch.tags, highway: 'motorway_link' };
  return [
    line(
      access.id + '/bend',
      bend,
      { ...tags, lanes: '2', maxspeed: turn > 0 ? '30' : '40' },
      { tier: 0, parent: branch.id }
    ),
    line(access.id + '/taper', [b, end], { ...tags, maxspeed: '80' }, { tier: 0, parent: branch.id })
  ];
}

// Compact terminals have no continuous bypass. End the fast roads before
// the town, with one shared low-speed circulatory lane. Orient its first
// vertex on the town road so adjacent plans and cropped queries agree.
function terminalIsland(w, access) {
  const c = access.p.at(-1),
    a = access.p.at(-2),
    r = Math.min(22, dist(c, a) * 0.5);
  if (r < 10) return false;
  const u = unit(sub(a, c)),
    v = normal(u),
    ps = [];
  for (let i = 0; i < 28; i++) {
    const angle = (-i * Math.PI) / 14;
    ps.push(add(add(c, u, r * Math.cos(angle)), v, r * Math.sin(angle)));
  }
  ps.push(ps[0]);
  if (!staysDry(w, ps) || !clearForExit(c, ps[0], ps[14], w.riversIn(centerBox(c, 500)))) return false;
  return line(
    access.id + '/roundabout',
    ps,
    {
      highway: 'motorway_link',
      junction: 'roundabout',
      oneway: 'yes',
      maxspeed: '25',
      lanes: '1',
      surface: 'asphalt'
    },
    { tier: 0 }
  );
}
export function motorwayTerminal(w, plan, branch, atStart, access) {
  const ring = (plan.island ??= terminalIsland(w, access));
  const i = atStart ? 0 : branch.p.length - 1,
    c = branch.p[i],
    q = branch.p[atStart ? 1 : i - 1];
  const links = [];
  let entry = c;
  if (ring) {
    for (let k = 1; k < ring.p.length; k++) {
      const hit = intersection(c, q, ring.p[k - 1], ring.p[k]);
      if (hit) {
        entry = hit.p;
        break;
      }
    }
    links.push(ring);
  }
  setBackEnd(access, access.p.length - 1, ring ? ring.p[0] : c);
  access.tags.maxspeed = ring ? '50' : '40';
  // Keep the surveyed route in place across constrained banks. If there
  // is no dry turning island, drop speeds before the at-grade junction.
  const axis = unit(sub(q, c)),
    d = Math.min(206, dist(c, q) * 0.89);
  const slow = add(c, axis, d * 0.48),
    fast = add(c, axis, d);
  setBackEnd(branch, i, fast);
  const tags = { ...branch.tags, highway: 'motorway_link' },
    id = branch.id + (atStart ? '/start' : '/end');
  links.push(
    line(
      id + '/approach',
      [entry, slow],
      { ...tags, maxspeed: ring ? '40' : '30', lanes: '2' },
      { tier: 0, parent: branch.id }
    ),
    line(id + '/taper', [slow, fast], { ...tags, maxspeed: '80' }, { tier: 0, parent: branch.id })
  );
  return links;
}

// A third intercity approach meets the middle of the bypass. Retain both
// through lanes and fan the branch into four directional carriageways.
// The far-side pair crosses above the spine, clear of ordinary local bridges.
export function motorwayFork(w, layout, branch, atStart, other) {
  const spine = layout.roads.at(-1),
    ps = branch.p;
  const end = atStart ? 0 : ps.length - 1,
    p = ps[end],
    q = ps[atStart ? 1 : end - 1];
  const k = spine.p.findIndex(a => dist2(a, p) < 0.01);
  if (k < 1 || k === spine.p.length - 1 || dist(p, q) < 193) return [];
  const axis = unit(sub(spine.p[k + 1], spine.p[k - 1])),
    toward = unit(sub(q, p));
  if (Math.abs(dot(axis, toward)) > 0.73) return [];
  if (spine.junctions.some(j => dist2(p, j.p[0]) < 950 ** 2)) return [];
  for (const gate of layout.gates.values()) {
    const d = dist2(gate[0], p);
    if (d > 0.01 && d < 680 ** 2) return [];
  }
  const station = length(spine.p.slice(0, k + 1)),
    start = add(p, toward, 171);
  if (
    !clearForExit(p, along(spine.p, station - 207), along(spine.p, station + 207), w.riversIn(centerBox(p, 680)))
  )
    return [];
  const ramps = [];
  for (const side of [-1, 1]) {
    for (const flyover of [false, true]) {
      const tip = along(spine.p, station + side * (flyover ? 207 : 169));
      const u = unit(sub(tip, p)),
        exit = dot(normal(u), toward) < 0 !== flyover;
      // The cubic controls let opposite traffic diverge gradually. The
      // outside curve swings out on the far side before crossing back.
      const entry = add(add(p, u, 88), toward, flyover ? -44 : 16);
      const merge = add(add(p, u, flyover ? 4 : 18), toward, flyover ? 80 : 90);
      const points = [];
      for (let i = 0; i <= 20; i++) {
        const a = i / 20,
          m = lerp(entry, merge, a);
        points.push(lerp(lerp(lerp(tip, entry, a), m, a), lerp(m, lerp(merge, start, a), a), a));
      }
      if (!staysDry(w, points)) return [];
      if (!exit) points.reverse();
      const tags = {
        highway: 'motorway_link',
        oneway: 'yes',
        lanes: '1',
        surface: 'asphalt',
        maxspeed: '50',
        bridge: 'yes',
        layer: flyover ? '2' : '1',
        'destination:ref': exit ? branch.tags.ref : spine.tags.ref
      };
      if (exit) tags.destination = other.name;
      ramps.push(line(spine.id + '/fork/' + other.id + '/' + ramps.length, points, tags, { tier: 0, fork: true }));
    }
  }
  // The original highway reservation still partitions the neighbourhoods
  // below these ramps, including the land between the two diverging lanes.
  (branch.reservation ??= {})[end] = p;
  branch.p = ps.slice();
  branch.p[end] = start;
  branch.box = bounds(branch.p);
  return ramps;
}
