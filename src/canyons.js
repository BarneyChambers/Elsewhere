// The long walls follow the surveyed course of a real river. The narrow
// cuts follow dry washes on gently tilted beds of sandstone or limestone.
// Both use the same signed cross-sections on the atlas and in the game.
import {
  add,
  bounds,
  centerBox,
  clamp,
  contains,
  dir,
  dist,
  dot,
  eachCell,
  gridHash,
  hits,
  inside,
  line,
  mix,
  noise,
  normal,
  pad,
  point,
  roll,
  sub,
  unit
} from './math.js';
import { parentMaterial } from './material.js';
import { regionAt, highlandIsolation } from './habitat.js';
import { climatePoint } from './relief.js';
import { continentalField } from './geography.js';
import { basinTerrain, naturalProfile, rivers } from './drainage.js';
import { damsIn } from './hydropower.js';
import { karstIn } from './karst.js';
import { findSites, transport } from './network.js';
import { placeName } from './names.js';

const canyonCellSize = 48000;
function canyonCell(w, i, j) {
  const key = i + '/' + j;
  return w.canyonCells.get(key, () => {
    const seed = gridHash(w.s + 93751, i, j);
    const p = [
      (i + 0.25 + roll(seed, 1) * 0.5) * canyonCellSize,
      (j + 0.25 + roll(seed, 2) * 0.5) * canyonCellSize
    ];
    if (Math.hypot(...p) < 100000) return null;
    const rock = parentMaterial(w, ...p, 0);
    const slot = (rock === 'sandstone' || rock === 'limestone') && roll(seed, 3) < 0.75;
    if (!slot && roll(seed, 4) > 0.24) return null;
    return { id: 'canyon/' + key, seed, p, kind: slot ? 'slot' : 'gorge', box: centerBox(p, slot ? 850 : 9500) };
  });
}
function canyonEase(t) {
  const v = clamp(t);
  return v * v * (3 - 2 * v);
}

// Index stations in a local downstream frame. A gorge is accepted only
// where the reach stays single-valued in this frame, without a meander
// cutting back across one of its own terraces.
function* gorgeFrames(w, cell) {
  const box = centerBox(cell.p, 5300);
  const candidates = rivers(w, box, 10).filter(
    f => f.kind === 'line' && f.id.startsWith('river/') && f.width >= 14 && !f.tags.intermittent
  );
  candidates.sort((a, b) => b.width - a.width);
  const half = 2080;
  for (const f of candidates) {
    const r = naturalProfile(w, f.id);
    if (!r || r.metres < half * 2 + 750) continue;
    const qs = r.points;
    let k = -1,
      best = Infinity;
    for (let i = 0; i < qs.length; i++) {
      const q = qs[i];
      if (
        q.metres < half + 350 ||
        q.metres > r.metres - half - 350 ||
        q.width < 13 ||
        q.elevation < 90 ||
        !inside(q.p, box)
      )
        continue;
      const d = dist(q.p, cell.p);
      if (d < best) {
        best = d;
        k = i;
      }
    }
    if (k < 0) continue;
    const p = qs[k].p;
    const u = unit(sub(qs[k + 4].p, qs[k - 4].p)),
      v = normal(u),
      knots = [];
    while (k > 0 && dot(sub(qs[k].p, p), u) > -half) k--;
    let valid = true;
    for (let i = k; i < qs.length; i++) {
      const q = qs[i],
        d = sub(q.p, p),
        s = dot(d, u),
        offset = dot(d, v),
        prev = knots.at(-1);
      if (Math.abs(offset) > 780 || (prev && Math.abs(offset - prev.offset) > (s - prev.s) * 0.79)) {
        valid = false;
        break;
      }
      knots.push({ s, offset, width: q.width, level: q.elevation, p: q.p });
      if (s >= half) break;
    }
    if (!valid || knots[0].s > -half || knots.at(-1).s < half) continue;
    const centre = knots.find(q => q.s === 0);
    if (!centre || basinTerrain(w, ...p).water !== 'river') continue;
    yield {
      p,
      u,
      v,
      knots,
      half,
      channel: f.id,
      riverName: r.name,
      level: centre.level,
      rock: parentMaterial(w, ...p, centre.level),
      width: centre.width,
      depth: Math.round(242 + roll(cell.seed, 7) * 187)
    };
  }
}

function slotFrame(w, cell) {
  const { p, seed } = cell;
  const centre = basinTerrain(w, ...p);
  if (centre.water || centre.elevation < 130) return null;
  const rock = parentMaterial(w, ...p, centre.elevation);
  if (rock !== 'sandstone' && rock !== 'limestone') return null;
  let best;
  const half = 480;
  for (let k = 0; k < 8; k++) {
    let u = dir((Math.PI * (k + roll(seed, 5))) / 8);
    const a = basinTerrain(w, ...add(p, u, -half)),
      b = basinTerrain(w, ...add(p, u, half));
    const diff = a.elevation - b.elevation;
    if (a.water || b.water || Math.abs(diff) > 54 || Math.min(a.elevation, b.elevation) < 90) continue;
    if (diff < 0) u = [-u[0], -u[1]];
    const level = (a.elevation + b.elevation) * 0.5;
    const error = Math.abs(level - centre.elevation) + Math.abs(Math.abs(diff) - 18) * 0.33;
    if (!best || best.error > error)
      best = { p, u, v: normal(u), level, error, grade: clamp(Math.abs(diff) / 960, 0.006, 0.053) };
  }
  if (!best || best.error > 45) return null;
  return {
    ...best,
    half,
    rock,
    channel: null,
    width: 5.6 + roll(seed, 7) * 1.4,
    depth: Math.round(37 + roll(seed, 8) * 33)
  };
}

function canyonSurvey(w, cell) {
  const a = climatePoint(w, ...cell.p, {}),
    slot = cell.kind === 'slot';
  if (continentalField(w, ...cell.p) < 0.07 || a.height < 120 || a.heat < 0.06 || (slot && a.wet > 0.61))
    return null;
  // A wider river can fail the clearance survey at a confluence. Check
  // the remaining reaches in the same order before abandoning the cell.
  for (const frame of slot ? [slotFrame(w, cell)] : gorgeFrames(w, cell)) {
    if (!frame) continue;
    const site = clearCanyon(w, cell, frame, slot);
    if (site) return site;
  }
  return null;
}
function clearCanyon(w, cell, frame, slot) {
  const { p } = frame,
    radius = slot ? 680 : 3380;
  const box = centerBox(p, radius);
  const site = { ...cell, ...frame, box };
  // Keep the excavation free of other drainage, towns, railways and roads.
  // Follow the sweep of the channel, including the outer apron. A
  // rectangular test over the whole gorge rejects roads far beyond a rim.
  const screen = pad(box, 90);
  const ribbons = slot
    ? [screen]
    : Array.from({ length: 24 }, (_, i) => centerBox(canyonPoint(site, (i - 11.5) * 173), 1160));
  const near = (t, d) => ribbons.some(b => inside(t.p, pad(b, t.extent + d)));
  const crosses = f =>
    hits(f.box, screen) &&
    ((f.kind === 'area' && contains(p, f.p)) ||
      f.p.some((q, i) => i && ribbons.some(b => hits(bounds([f.p[i - 1], q]), b))));
  if (
    findSites(w, centerBox(p, 43000), 0).some(t => near(t, 900)) ||
    findSites(w, centerBox(p, radius + 8500)).some(t => near(t, 300))
  )
    return null;
  if (
    rivers(w, screen, 12).some(f => f.id !== site.channel && f.id !== site.channel + '/banks' && crosses(f)) ||
    karstIn(w, screen).length ||
    damsIn(w, screen).length ||
    transport(w, screen).some(crosses)
  )
    return null;
  site.reserve = slot
    ? Array.from({ length: 8 }, (_, i) => centerBox(canyonPoint(site, (i - 3.5) * 120), 226))
    : ribbons;
  site.name = (site.riverName || placeName(regionAt(w, p).k, site.seed)) + (slot ? ' Narrows' : ' Gorge');
  canyonFeatures(site);
  return site;
}

function canyonSite(w, c) {
  if (c.site === undefined) c.site = canyonSurvey(w, c);
  return c.site;
}
export function canyonIn(w, b) {
  const out = [];
  if (w.canyonCells)
    eachCell(b, canyonCellSize, (i, j) => {
      const c = canyonCell(w, i, j);
      if (c && hits(c.box, b) && canyonSite(w, c) && hits(c.site.box, b)) out.push(c.site);
    });
  return out;
}
export function canyonAt(w, x, y) {
  if (!w.canyonCells) return null;
  const i = Math.floor(x / canyonCellSize),
    j = Math.floor(y / canyonCellSize);
  let hot = w._canyonCell;
  if (!hot || hot.i !== i || hot.j !== j) w._canyonCell = hot = { i, j, c: canyonCell(w, i, j) };
  const c = hot.c;
  if (!c || x < c.box[0] || y < c.box[1] || x > c.box[2] || y > c.box[3]) return null;
  const site = canyonSite(w, c);
  return site && inside([x, y], site.box) ? site : null;
}
export function primaryCanyon(w, kind) {
  if (kind === 'gorge') {
    for (let k = 0; k < 93000; k++) {
      const s = gridHash(w.s + 39644, k, 13),
        i = Math.round((roll(s, 19) - 0.5) * 844),
        j = Math.round((roll(s, 39) - 0.5) * 844);
      const c = canyonCell(w, i, j);
      if (!c || c.kind !== kind) continue;
      const t = climatePoint(w, ...c.p, {});
      if (t.height < 140 || t.heat < 0.085 || t.wet < 0.1 || highlandIsolation(w, ...c.p, t) < 0.01) continue;
      if (canyonSite(w, c)) return c.site;
    }
  }
  // Search outward without reference to the camera or discovery order.
  for (let n = 1; n <= 52; n++)
    for (let i = -n; i < n; i++)
      for (let j = -n; j < n; j++) {
        if (i !== -n && i !== n - 1 && j !== -n && j !== n - 1) continue;
        const c = canyonCell(w, i, j);
        if (c?.kind === kind && canyonSite(w, c)) return c.site;
      }
  return null;
}

function canyonStation(site, s) {
  if (site.kind === 'slot') {
    const phase = roll(site.seed, 24) * 6.28;
    const offset =
      14 * Math.sin(s * 0.026) +
      5.6 * (Math.sin(s * 0.081 + phase) - Math.sin(phase)) +
      1.25 * Math.sin(s * 0.167);
    return {
      offset,
      width: site.width + 1.65 * Math.sin(s * 0.052) ** 2 + 1.1 * Math.sin(s * 0.124) ** 2,
      level: site.level - s * site.grade
    };
  }
  const qs = site.knots;
  let lo = 0,
    hi = qs.length - 1;
  while (hi - lo > 1) {
    const i = (lo + hi) >> 1;
    if (qs[i].s < s) lo = i;
    else hi = i;
  }
  const a = qs[lo],
    b = qs[hi],
    t = clamp((s - a.s) / (b.s - a.s));
  return { offset: mix(a.offset, b.offset, t), width: mix(a.width, b.width, t), level: mix(a.level, b.level, t) };
}
export function canyonPoint(site, along, lateral = 0) {
  const { offset } = canyonStation(site, along);
  return add(add(site.p, site.u, along), site.v, offset + lateral);
}

export function canyonSample(site, x, y) {
  const dx = x - site.p[0],
    dy = y - site.p[1],
    s = dx * site.u[0] + dy * site.u[1];
  if (Math.abs(s) >= site.half) return null;
  const { offset, width, level } = canyonStation(site, s);
  const lateral = dx * site.v[0] + dy * site.v[1] - offset,
    d = Math.abs(lateral);
  const slot = site.kind === 'slot',
    side = lateral < 0 ? -1 : 1;
  const limit = slot ? 165 : 1060;
  if (d >= limit) return null;
  const scale = slot ? 1 : 12;
  const irregular = noise(site.seed + 134, s / (36 * scale), side * 2.43);
  const wall = slot
    ? 13.5 + irregular * 3.1 + Math.sin(s * 0.093 + side) * 0.9
    : 555 + irregular * 137 + Math.sin(s * 0.006 + side) * 40;
  const depth = site.depth * (1 + 0.08 * irregular + 0.062 * Math.sin(s / (59 * scale) + side));
  const end = canyonEase((site.half - Math.abs(s)) / (site.half * 0.33));
  const weight = end * canyonEase((limit - d) / (limit - wall - (slot ? 31 : 114)));
  return { along: s, lateral, width, level, depth, wall, weight };
}
// Continuous terrace ramps leave two walkable shelves and a steeper
// upper rim. The first metres above the water are a gently rising beach.
function canyonRise(site, q) {
  const d = Math.abs(q.lateral),
    bank = d - q.width * 0.5;
  if (bank <= 0) return 0;
  const t = clamp(bank / (q.wall - q.width * 0.5));
  if (site.kind === 'slot') {
    const lower = canyonEase(t / 0.34);
    return 0.44 * lower + 0.25 * canyonEase((t - 0.34) / 0.13) + 0.31 * canyonEase((t - 0.57) / 0.43);
  }
  // Vary the setback of the cliff faces along each bank. Small ravines
  // nibble into the upper wall, while spurs survive closer to the water.
  // Fade the displacement out on the surveyed bench, beach and rim.
  const bankSeed = site.seed + (q.lateral < 0 ? 113 : 211);
  const spur = noise(bankSeed, q.along / 108, t * 3.7);
  const cleft = Math.abs(noise(bankSeed + 1, q.along / 49, t * 4.2));
  const retreat = 0.115 * spur - 0.078 * Math.exp(-cleft * 9) + 0.018 * noise(bankSeed + 2, q.along / 14, t * 13);
  const free = Math.min(t - 0.046, 1 - t, Math.abs(t - 0.43) - 0.037);
  const face = clamp(t + retreat * canyonEase(free / 0.18));
  return (
    0.035 * t +
    0.036 * canyonEase(t / 0.14) +
    0.225 * canyonEase((face - 0.1) / 0.09) +
    0.14 * canyonEase((face - 0.25) / 0.115) +
    0.32 * canyonEase((face - 0.49) / 0.12) +
    0.06 * canyonEase((face - 0.71) / 0.12) +
    0.184 * canyonEase((face - 0.905) / 0.095)
  );
}
export function canyonHeight(site, x, y, h) {
  const q = canyonSample(site, x, y);
  if (!q) return h;
  const slot = site.kind === 'slot',
    rise = canyonRise(site, q);
  const rough =
    rise > 0
      ? Math.sin(rise * 34) * Math.sin(q.along / (slot ? 7 : 95)) * (slot ? 0.29 : 1.45) * Math.sin(rise * Math.PI)
      : 0;
  return mix(h, q.level + q.depth * rise + rough, q.weight);
}
export function canyonDetail(w, x, y, h) {
  const site = canyonAt(w, x, y);
  return site ? canyonHeight(site, x, y, h) : h;
}
function canyonFeatures(site) {
  const { id, p, v, half, kind, name, rock, width, channel } = site;
  const slot = kind === 'slot';
  const along = slot
    ? Array.from({ length: 321 }, (_, k) => k * 3 - half)
    : site.knots.map(q => clamp(q.s, -half, half));
  const axis = (site.axis = along.map(s => canyonPoint(site, s)));
  const section = [];
  // Both ends of the survey sit on the rim, before the blend into the
  // unmodified landscape. A bent gorge often has unequal rim offsets.
  const step = slot ? 0.25 : 3;
  const end = side => (slot ? 34 : Math.ceil(canyonSample(site, ...add(p, v, side)).wall / step + 19) * step);
  const last = end(1);
  for (let k = -end(-1); k <= last; k += step) {
    const at = add(p, v, k);
    section.push([k, canyonHeight(site, ...at, site.level)]);
  }
  const depth = Math.round(Math.max(...section.map(q => q[1])) - site.level);
  const widths = along.map(s => canyonStation(site, s).width);
  const common = {
    id,
    kind,
    name,
    rock,
    depth,
    width,
    channel,
    section,
    axis,
    widths,
    sectionOrigin: p,
    sectionAxis: v
  };
  const features = (site.features = []);
  function addLine(part, path, tags, side = 0) {
    const canyon = { ...common, part, side };
    const extra = part === 'rim' ? { box: bounds([...path, ...axis]) } : {};
    features.push(line(id + '/' + part + '/' + side, path, tags, { canyon, ...extra }));
  }
  const sidePosition = (s, side, t) => {
    const q = canyonSample(site, ...canyonPoint(site, clamp(s, -half + 0.001, half - 0.001), side));
    return canyonPoint(site, s, side * mix(q.width * 0.5, q.wall, t));
  };
  for (const side of [-1, 1]) {
    addLine(
      'rim',
      along.map(s => sidePosition(s, side, 1)),
      { natural: 'cliff', geological: rock },
      side
    );
    if (!slot)
      addLine(
        'ledge',
        along.map(s => sidePosition(s, side, 0.43)),
        { natural: 'cliff', geological: rock },
        side
      );
  }
  if (slot) {
    addLine('wash', axis, { waterway: 'stream', intermittent: 'yes', seasonal: 'yes', name: name + ' Wash' });
    addLine(
      'trail',
      along.map(s => canyonPoint(site, s, 1.12)),
      { route: 'hiking', surface: 'sand', name: name + ' Trail' }
    );
  }
  function stop(part, at, title) {
    const tags = { name: title, tourism: 'viewpoint', ele: canyonHeight(site, ...at, site.level).toFixed(1) };
    features.push(point(id + '/' + part, at, tags, { canyon: { ...common, part } }));
  }
  if (slot) {
    stop('trail', canyonPoint(site, -303, 1.12), 'Upper bend');
    stop('floor', p, name);
    stop('lookout', add(sidePosition(0, -1, 1), v, -5), 'The slot rim');
  } else {
    stop('lookout', add(sidePosition(0, 1, 1), v, 8), name);
    stop('terrace', sidePosition(0, -1, 0.43), 'The middle terrace');
    stop('bank', add(p, v, width * 0.5 + 11), 'The river bench');
  }
}

export function canyonDestinations(w) {
  const rows = [];
  for (const kind of ['slot', 'gorge']) {
    const site = w.canyon(kind);
    if (!site) continue;
    for (const feature of site.features) {
      if (feature.kind !== 'point') continue;
      const slot = kind === 'slot',
        c = feature.canyon;
      rows.push({
        group: slot ? 'Slot canyons' : 'Grand river gorges',
        name: feature.tags.name,
        icon: 'terrain',
        feature,
        p: feature.p[0],
        description: site.name + ' · ' + c.rock + ' · ' + feature.tags.ele + ' m',
        z: slot ? (c.part === 'lookout' ? 16.8 : 18) : c.part === 'lookout' ? 13.6 : 15.4
      });
    }
  }
  return rows;
}
