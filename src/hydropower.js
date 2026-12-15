// Impound a single continuous reach. Derive the two sides of every cross
// section independently from the old valley and keep the river graph intact.
import {
  add,
  sub,
  unit,
  dot,
  dist,
  dist2,
  clamp,
  mix,
  area,
  bounds,
  centerBox,
  pad,
  hits,
  contains,
  segDist2,
  line,
  point,
  rectangle,
  polygon,
  length,
  eachCell
} from './math.js';
import { rivers, basinTerrain, naturalProfile, candidateReach } from './drainage.js';
import { transport, findSites } from './network.js';
import { floorFinish } from './grade.js';

const step = 8192,
  halo = 1280;
const ease = t => clamp(t) ** 2 * (3 - 2 * clamp(t));
function damCoords(s, p) {
  const d = sub(p, s.c);
  return [dot(d, s.u), dot(d, s.v)];
}
function damPoint(s, x, y) {
  return add(add(s.c, s.u, x), s.v, y);
}

function crossSections(w, profile, k) {
  const path = profile.points,
    c = path[k].p,
    v = unit(sub(path[k + 3].p, path[k - 3].p)),
    u = [v[1], -v[0]],
    frame = { c, u, v },
    low = path[k + 1].elevation,
    rows = [];
  if (low < 12 || path[k].width > 74) return;
  // Stop where the valley turns back on itself or reaches its natural
  // upstream level. The last row coincides with a real survey station.
  for (let i = k; i > 0 && i >= k - 74; i--) {
    const pt = path[i],
      [x, y] = damCoords(frame, pt.p);
    if ((i < k && rows.at(-1).y - y < 12) || Math.abs(x) > 840 || -y > 1680 || pt.elevation - low > 41) break;
    rows.push({ x, y, r: pt.width / 2, level: pt.elevation });
  }
  const end = rows.at(-1),
    high = end.level,
    head = high - low;
  if (-end.y < 402 || head < 8) return;
  // The outlet needs a straight enough first bend for the generating hall.
  let far = 0;
  for (let i = k; i < path.length && far < 188; i++) {
    const [x, y] = damCoords(frame, path[i].p);
    if (y < far || Math.abs(x) + path[i].width / 2 > 57) return;
    far = y;
  }
  if (far < 188) return;
  const at = (x, y) => damPoint(frame, x, y);
  function bank(row, sign, cap, extra = 0) {
    const { x, y, r } = row;
    // First crossing of the high-water contour. Never flood a disconnected
    // hollow on the far side of a ridge or a channel on another reach.
    let l = r;
    for (let d = r + 10; d < cap; d += 15) {
      const t = basinTerrain(w, ...at(x + d * sign, y));
      if (t.ocean || t.water === 'lake') return;
      if (t.elevation >= high + extra) {
        let h = d;
        for (let j = 0; j < 5; j++) {
          const m = (l + h) / 2;
          if (basinTerrain(w, ...at(x + m * sign, y)).elevation >= high + extra) h = m;
          else l = m;
        }
        return h;
      }
      l = d;
    }
  }
  const left = bank(rows[0], -1, 370, 4),
    right = bank(rows[0], 1, 370, 4);
  if (!left || !right || left + right > 626 || right < 115) return;
  const start = k - rows.length + 1,
    land = path.slice(start, k + 1).map(a => a.p);
  const box = pad(bounds(land), 600);
  // No drowned settlements, motorways or tributary mouths. Work entirely
  // against the unmodified basin so survey order can never move a dam.
  const tight = t => land.some(q => dist2(q, t.p) < (t.extent + 850) ** 2);
  if (
    findSites(w, pad(box, 6800)).some(tight) ||
    findSites(w, pad(box, 42000), 0).some(t => land.some(q => dist(q, t.p) < t.extent + 2100))
  )
    return;
  const crosses = f =>
    hits(f.box, box) &&
    ((f.kind === 'area' && contains(c, f.p)) ||
      f.p.some((q, i) => i && land.some(p => segDist2(p, f.p[i - 1], q) < 522 ** 2)));
  if (
    transport(w, box).some(crosses) ||
    rivers(w, box, 15).some(f => f.id !== profile.id && f.id !== profile.id + '/banks' && crosses(f))
  )
    return;
  for (const row of rows) {
    const a = row === end ? row.r : bank(row, -1, 432),
      b = row === end ? row.r : bank(row, 1, 432);
    if (!a || !b) return;
    const blend = ease((row.y - end.y) / 129);
    row.left = row.x - mix(row.r, a, blend);
    row.right = row.x + mix(row.r, b, blend);
  }
  // The dam abutments have to enclose the whole backed-up section.
  if (rows[0].left < -left || rows[0].right > right) return;
  const ring = [
    ...rows.map(r => at(r.left, r.y)),
    ...rows
      .slice()
      .reverse()
      .map(r => at(r.right, r.y))
  ];
  const surface = Math.abs(area(ring));
  if (surface < 37000) return;
  const crest = high + 3.65;
  const ret = path.slice(k + 1, k + 12).find(pt => damCoords(frame, pt.p)[1] >= 117);
  if (!ret || Math.min(rows[0].right, rows[1].right) < 70) return;
  return {
    ...frame,
    returnPoint: ret.p,
    tailLevel: ret.elevation,
    low,
    high,
    head,
    rows,
    ring,
    start,
    k,
    left,
    right,
    surface,
    crest,
    metres: profile.points[k].metres - profile.points[start].metres
  };
}

function survey(w, id, profile) {
  const data = candidateReach(w, id);
  if (!data) return null;
  profile ??= naturalProfile(w, id);
  if (!profile || profile.intermittent) return null;
  const path = profile.points;
  // Rank surveyed sections by available head, then use a short list so
  // difficult valleys do not turn a single tile into a global search.
  const spots = [];
  for (let k = Math.floor(path.length * 0.75); k > path.length * 0.29; k -= 13) {
    const rise = path[Math.max(0, k - 58)].elevation - path[k + 1].elevation;
    if (rise >= 6.5) spots.push({ k, rise });
  }
  for (const { k } of spots.sort((a, b) => b.rise - a.rise).slice(0, 14)) {
    const frame = crossSections(w, profile, k);
    if (frame) return makeWorks({ ...frame, ...data, id: 'hydro/' + id.slice(6), source: id });
  }
  return null;
}

export function damForReach(w, id, profile) {
  if (!w.impoundments) return null;
  return w.impoundments.get(id, () => survey(w, id, profile));
}

function discover(w, b) {
  const found = [];
  const box = pad(b, halo);
  for (const f of rivers(w, box, 9)) {
    if (f.runoff >= 1 && f.drainsTo?.startsWith('river/') && !f.tags.intermittent && hits(f.box, box)) {
      const dam = damForReach(w, f.id);
      if (dam && hits(dam.box, b)) found.push(dam);
    }
  }
  return found;
}
function cell(w, i, j) {
  let hot = w._hydroCell;
  if (!hot || hot.i !== i || hot.j !== j) {
    const sites = w.powerAreas.get(i + '/' + j, () =>
      discover(w, [i * step, j * step, (i + 1) * step, (j + 1) * step])
    );
    w._hydroCell = hot = { i, j, sites };
  }
  return hot.sites;
}
export function damsIn(w, b) {
  if (!w.powerAreas) return [];
  if (b[2] - b[0] > step * 2 || b[3] - b[1] > step * 2) return discover(w, b);
  const out = new Map();
  eachCell(b, step, (i, j) => {
    for (const s of cell(w, i, j)) if (hits(s.box, b)) out.set(s.id, s);
  });
  return [...out.values()];
}
export function damAt(w, x, y) {
  if (!w.powerAreas) return null;
  const list = cell(w, Math.floor(x / step), Math.floor(y / step));
  for (const s of list) {
    const b = s.box;
    if (x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3]) return s;
  }
  return null;
}
export function impoundProfile(s, profile) {
  for (let i = s.start; i <= s.k; i++) profile.points[i].elevation = s.high;
  profile.points[s.k].dam = 'crest';
  profile.points[s.k + 1].dam = 'outlet';
  profile.dam = {
    id: s.id,
    name: s.name,
    head: s.head,
    high: s.high,
    low: s.low,
    crest: s.crest,
    start: s.start,
    end: s.k
  };
  return profile;
}

function interval(s, y) {
  const rows = s.rows;
  if (y > 1e-6 || y < rows.at(-1).y - 1e-6) return;
  y = clamp(y, rows.at(-1).y, 0);
  let a = 0,
    b = rows.length - 1;
  while (b - a > 1) {
    const m = (a + b) >> 1;
    if (rows[m].y >= y) a = m;
    else b = m;
  }
  const l = rows[a],
    r = rows[b],
    t = (y - l.y) / (r.y - l.y);
  return [mix(l.left, r.left, t), mix(l.right, r.right, t)];
}
// Signed distance and level at the closest point of a surveyed line.
// Work on complete paths so a tile boundary never alters the gradient.
function design(f, x, y) {
  const { heights } = f.structure,
    points = f.p;
  let distance = Infinity,
    h;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i],
      dx = b[0] - a[0],
      dy = b[1] - a[1];
    const t = clamp(((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy));
    const d = (x - a[0] - t * dx) ** 2 + (y - a[1] - t * dy) ** 2;
    if (d < distance) {
      h = mix(heights[i - 1], heights[i], t);
      distance = d;
    }
  }
  return { gap: Math.sqrt(distance), h };
}
export function poolWater(w, x, y, margin = 180) {
  const s = damAt(w, x, y);
  if (!s) return;
  return poolWaterAt(s, x, y, margin);
}
function poolWaterAt(s, x, y, margin = 0) {
  const [u, v] = damCoords(s, [x, y]),
    banks = interval(s, v);
  if (v > 1e-6) {
    if (v <= 35.000001 && Math.abs(u) <= 8.4) {
      const f = s.spillway;
      return {
        id: f.id,
        source: s.source,
        dam: s.id,
        water: 'river',
        name: f.tags.name,
        bankDistance: Math.abs(u) - 8.4,
        elevation: design(f, x, y).h
      };
    }
    if (u > -57 && u <= 54.000001 && v <= 186) {
      const f = s.outlet,
        { gap, h } = design(f, x, y);
      if (gap <= 5.5)
        return {
          id: f.id,
          source: s.source,
          dam: s.id,
          water: 'canal',
          name: f.tags.name,
          bankDistance: gap - 5.5,
          elevation: h
        };
    }
    return;
  }
  if (!banks) return;
  const gap = Math.max(banks[0] - u, u - banks[1]);
  if (gap > margin) return;
  return {
    id: s.pool.id,
    source: s.source,
    dam: s.id,
    water: 'reservoir',
    name: s.pool.tags.name,
    bankDistance: gap,
    elevation: s.high
  };
}
export function impoundTerrain(s, x, y, t) {
  const water = poolWaterAt(s, x, y);
  if (water) return { ...t, water: water.water, elevation: water.elevation, dam: s.id, name: water.name };
  const h = basinGrade(s, x, y, t.elevation);
  return h === t.elevation ? t : { ...t, elevation: h, dam: s.id };
}
function basinGrade(s, x, y, h) {
  const { crest, high, low, bench, right, left } = s;
  const [u, v] = damCoords(s, [x, y]);
  const banks = interval(s, v);
  if (banks) {
    const gap = Math.max(banks[0] - u, u - banks[1]);
    if (gap <= 0) h = high;
    else if (gap < 57) h = mix(Math.max(h, high + Math.min(3.7, gap * 0.21)), h, ease(gap / 57));
  }
  if (v < -49 || v > 206) return h;
  // A bed behind the upstream face and a stilling basin at its foot.
  // The deck remains a separate surface above the water.
  if (u >= -left && u <= right && v > 1e-6 && v < 47) {
    const slope = clamp((v - 4) / 22);
    const floor = mix(high, low, slope);
    // Excavate the dry side behind the concrete face. The central three
    // bays keep their longer spillway grade, clear of the penstocks.
    const side = 1 - ease((Math.abs(u) - 9.2) / 3.2);
    const foundation = mix(high, Math.min(h, low + 1.3 + Math.abs(u) * 0.019), ease((v - 1.8) / 5.3));
    const bed = mix(foundation, floor, side);
    h = mix(bed, h, ease((v - 35) / 12));
  }
  const lip = Math.min(
    Math.hypot(Math.max(0, u + left - 11, -left - u), v),
    Math.hypot(Math.max(0, right - 11 - u, u - s.startX), v)
  );
  if (lip < 43) {
    h = mix(crest, h, ease((lip - 8) / 35));
  }
  const distance = Math.hypot(Math.max(58 - u, 0, u - 159), Math.max(43 - v, 0, v - 146));
  if (distance < 32) h = mix(bench, h, ease(distance / 32));
  // The covered conduit under the apron discharges through a headwall.
  // Cut an open channel only on the river side of the headwall.
  if (u >= -73 && u < 58 && v > 35 && v <= 192) {
    const { gap, h: tail } = design(s.outlet, x, y);
    h = mix(tail, h, Math.max(ease((gap - 5.65) / 8), ease((u - 54) / 4)));
  }
  if (u > 37 && v <= 175) {
    const { h: road, gap } = design(s.approach, x, y);
    if (gap < 47) h = mix(road, h, ease((gap - 7.3) / 39.7));
  }
  return h;
}

export function hydroGround(w, x, y, base) {
  const s = damAt(w, x, y);
  return s ? basinGrade(s, x, y, base) : base;
}

// The crest crosses the river at station k. The hillside road descends to a
// bench above tail water. The same section elevations are consumed by the
// terrain sampler, walk planner, road profile and the 3D scene.
function makeWorks(s) {
  const { id, source, name, high, low, head, ring, crest, runoff, c, u, v, left, right, surface, metres } = s;
  const at = (x, y) => damPoint(s, x, y),
    parts = [];
  const common = { id, name, source, head, high, low, crest, runoff, metres, surface };
  const meta = (kind, h, detail, info = {}) => ({
    detail,
    hydro: { ...common, kind, ...info },
    structure: { start: h }
  });
  const emit = f => {
    parts.push(f);
    return f;
  };
  const span = left + right;
  const intakeX = clamp(Math.min(...s.rows.slice(0, 3).map(r => r.right)) - 24, 33, 84);
  const pool = emit(
    polygon(
      id + '/pool',
      ring,
      { natural: 'water', water: 'reservoir', name: name + ' Reservoir', usage: 'power' },
      {
        ...meta('pool', high, 10),
        surface: 'reservoir',
        centre: at(s.rows[3].x, s.rows[3].y)
      }
    )
  );
  const dam = emit(
    line(
      id,
      [at(-left, 0), c, at(right, 0)],
      {
        waterway: 'dam',
        name: name + ' Dam',
        height: head.toFixed(2),
        material: 'concrete'
      },
      meta('dam', crest, 11, { c, u, v, left, right, span, intakeX })
    )
  );
  const bench = low + 2.93;
  const start = right + 24,
    turn = start + clamp(head * 4.9, 55, 175);
  const room = at(84, 73),
    door = at(84, 89);
  // A cleared stone apron separates the retaining wall from the woodland.
  // Keep the centre open for flowing water, including at distant zooms.
  emit(
    polygon(
      id + '/apron',
      [
        at(-left, 0),
        at(-left, 26),
        at(-left * 0.5, 33),
        at(-12, 33),
        at(-12, 3),
        at(12, 3),
        at(12, 30),
        at(58, 55),
        at(112, 55),
        at(right, 22),
        at(right, 0)
      ],
      { natural: 'bare_rock', surface: 'rock', embankment: 'yes' },
      { detail: 12, hydro: { ...common, kind: 'apron' } }
    )
  );
  const zone = emit(
    polygon(
      id + '/yard',
      rectangle(at(109, 94), u, 102, 104),
      {
        landuse: 'industrial',
        power: 'plant',
        'plant:source': 'hydro',
        name: name + ' Hydroelectric Station',
        surface: 'concrete'
      },
      meta('yard', bench, 12)
    )
  );
  const crossing = emit(
    line(
      id + '/crest',
      [at(-left, 0), c, at(intakeX, 0), at(right, 0), at(start, 0)],
      {
        highway: 'service',
        surface: 'concrete',
        name: name + ' Dam Road',
        width: '8.6',
        bridge: 'yes',
        foot: 'yes',
        layer: '1'
      },
      meta('crest', crest, 12, { span })
    )
  );
  const bend = [];
  for (let i = 0; i <= 6; i++) {
    const a = (i * Math.PI) / 12;
    bend.push(at(turn - 24 + 24 * Math.sin(a), 24 - 24 * Math.cos(a)));
  }
  for (let i = 0; i <= 6; i++) {
    const a = (i * Math.PI) / 12;
    bend.push(at(turn - 24 + 24 * Math.cos(a), 104 + 24 * Math.sin(a)));
  }
  const end = Math.min(turn - 25, 174);
  const path = [at(start, 0), ...bend, at(end, 128), at(124, 128), at(84, 128)];
  // End the descent outside the switchyard before turning to the hall.
  const run = length(path.slice(0, -2));
  const heights = path.map((p, i) => mix(crest, bench, clamp(length(path.slice(0, i + 1)) / run)));
  const approach = emit(
    line(
      id + '/approach',
      path,
      {
        highway: 'service',
        name: name + ' Power Station Road',
        surface: 'asphalt',
        width: '7.2',
        access: 'destination',
        foot: 'yes'
      },
      { ...meta('approach', crest, 12, { run, grade: (crest - bench) / run }), structure: { path, heights } }
    )
  );
  const points = [at(84, 128), at(84, 111), door];
  emit(
    line(
      id + '/path',
      points,
      { highway: 'footway', surface: 'paving_stones', width: '3.6' },
      meta('path', bench, 14)
    )
  );
  const walk = emit(
    line(
      id + '/walk',
      [at(84, 111), at(60, 111), at(60, 88)],
      { highway: 'footway', surface: 'paved', width: '3.2', name: 'Tailrace Walk' },
      meta('walk', bench, 14)
    )
  );
  const hall = emit(
    polygon(
      id + '/hall',
      rectangle(room, u, 44, 32),
      {
        building: 'industrial',
        'building:material': 'concrete',
        power: 'generator',
        'generator:source': 'hydro',
        'generator:method': 'water-storage',
        'building:levels': '3',
        height: '12.00',
        name: name + ' Turbine Hall'
      },
      meta('hall', bench + floorFinish, 13, { centre: room, door, u, v })
    )
  );
  emit(
    point(
      hall.id + '/door',
      door,
      { entrance: 'main' },
      { ...meta('door', bench + floorFinish, 16), entranceFor: hall.id }
    )
  );
  const grid = emit(
    polygon(
      id + '/substation',
      rectangle(at(134, 76), u, 34, 42),
      {
        power: 'substation',
        substation: 'transmission',
        name: name + ' Switchyard',
        surface: 'concrete'
      },
      meta('grid', bench, 13, { c: at(134, 76), u, v })
    )
  );
  const spillway = emit(
    line(
      id + '/spillway',
      [at(0, -12), at(0, 4), at(0, 26), at(0, 35)],
      {
        waterway: 'spillway',
        name: name + ' Spillway',
        width: '16.8',
        incline: 'down'
      },
      {
        ...meta('spillway', high, 13, { c, u, v }),
        structure: { path: [at(0, -12), at(0, 4), at(0, 26), at(0, 35)], heights: [high, high, low, low] }
      }
    )
  );
  const platform = emit(
    polygon(
      id + '/platform',
      rectangle(at(intakeX, -23), u, 22, 8.46),
      { man_made: 'pier', material: 'concrete', layer: '1' },
      meta('platform', crest, 14, { u, v })
    )
  );
  const catwalk = emit(
    line(
      id + '/catwalk',
      [at(intakeX, 0), at(intakeX, -18.77)],
      { highway: 'footway', bridge: 'yes', layer: '1', surface: 'metal', width: '2.4', name: 'Intake Walk' },
      meta('catwalk', crest, 14, { u, v })
    )
  );
  const intake = emit(
    point(
      id + '/intake',
      at(intakeX, -23),
      { man_made: 'water_intake', name: name + ' Intake' },
      meta('intake', high, 14, { u, v })
    )
  );
  const turbines = clamp(Math.round(Math.sqrt(runoff) * 1.7), 2, 4);
  for (let i = 0; i < turbines; i++) {
    const offset = (i - (turbines - 1) * 0.5) * 8;
    const pipe = [
      at(intakeX + offset * 0.52, -22),
      at(intakeX + offset * 0.52, 6),
      at(84 + offset, 41),
      at(84 + offset, 57)
    ];
    emit(
      line(
        id + '/pipe/' + i,
        pipe,
        { man_made: 'pipeline', substance: 'water', ref: String(i + 1) },
        {
          ...meta('penstock', high - 2, 14, { u, v }),
          structure: { path: pipe, heights: [high - 2, high - 2, bench + 1.5, bench + 1.5] }
        }
      )
    );
  }
  const channel = [at(54, 72), at(37, 72), at(15, 88), s.returnPoint];
  const outlet = emit(
    line(
      id + '/outlet',
      channel,
      { waterway: 'canal', usage: 'tailrace', name: name + ' Tailrace', width: '11' },
      { ...meta('outlet', low, 13, { u, v }), structure: { path: channel, heights: [low, low, low, s.tailLevel] } }
    )
  );
  const works = polygon(
    id + '/works',
    [at(-left - 10, -11), at(turn + 15, -11), at(turn + 15, 155), at(35, 155), at(35, 32), at(-left - 10, 32)],
    {}
  );
  const box = pad(bounds([...ring, ...works.p]), 110);
  return Object.assign(s, {
    pool,
    dam,
    approach,
    crossing,
    zone,
    grid,
    hall,
    intake,
    platform,
    catwalk,
    spillway,
    outlet,
    walk,
    bench,
    works,
    turn,
    startX: start,
    box,
    parts
  });
}

export function findHydroStation(w) {
  const checked = new Set();
  // Prefer high relief in the nearer catchments. Return every detail of
  // one installation together, even if its tailrace falls in another tile.
  for (let radius = 124000; radius <= 995000; radius += 145000) {
    const found = [];
    for (const f of rivers(w, centerBox([0, 0], radius), 9)) {
      if (
        !f.id.startsWith('river/') ||
        checked.has(f.id) ||
        !f.drainsTo?.startsWith('river/') ||
        f.runoff < 1 ||
        f.tags.intermittent
      )
        continue;
      checked.add(f.id);
      const s = damForReach(w, f.id);
      if (!s) continue;
      found.push(s);
      if (found.length >= 3) break;
    }
    if (found.length) return found.sort((a, b) => b.head - a.head)[0];
  }
  return null;
}

export function hydroDestinations(s) {
  if (!s) return [];
  const { dam, pool, hall, walk, grid, spillway, c, head, surface, metres } = s;
  const rows = [];
  function row(feature, description, p, z, icon = 'road') {
    rows.push({
      id: feature.id,
      group: 'Hydroelectric power',
      name: feature.tags.name,
      description,
      p,
      feature,
      z,
      icon
    });
  }
  row(dam, Math.round(s.left + s.right) + ' m crest · ' + head.toFixed(1) + ' m head', c, 16.1);
  const mid = s.rows[Math.floor(s.rows.length * 0.46)];
  row(
    pool,
    (surface / 10000).toFixed(1) + ' ha · ' + (metres / 1000).toFixed(2) + ' km upstream',
    damPoint(s, mid.x, mid.y),
    14.65,
    'water'
  );
  row(spillway, 'Three gates above the stilling basin', spillway.p[2], 18.8, 'water');
  row(s.catwalk, 'Footbridge from the crest to the intake', s.catwalk.p.at(-1), 18.8, 'walk');
  row(
    hall,
    s.parts.filter(f => f.hydro.kind === 'penstock').length + ' penstocks · Main entrance',
    damPoint(s, 84, 98),
    18.65,
    'building'
  );
  row(walk, 'Follow the discharge back to the river', walk.p.at(-1), 18.4);
  row(grid, 'Transformers at the foot of the access road', grid.hydro.c, 18.6);
  return rows;
}
