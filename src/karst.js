import { abbeyOnRock, cutAbbeyLedges } from './abbey.js';
// Solution geology. Only wet, inland limestone can carry one of these
// catchments. Screen the complete envelope once, before carving the bed.
// An alignment or a basin must never depend on the karst it displaces.
import {
  TAU,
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
  length,
  line,
  mix,
  noise,
  normal,
  point,
  polygon,
  random,
  roll,
  sub,
  unit
} from './math.js';
import { continentalField, coastalCeiling } from './geography.js';
import { parentMaterial } from './material.js';
import { regionAt } from './habitat.js';
import { placeName } from './names.js';
import { findSites, transport } from './network.js';
import { climatePoint } from './relief.js';
import { basinTerrain, rivers } from './drainage.js';

const karstCell = 36000,
  karstRadius = 1250;
function limestoneCell(w, i, j) {
  const key = i + '/' + j;
  const stored = w.limestone.map.get(key);
  if (stored !== undefined) return stored;
  return w.limestone.get(key, () => {
    const seed = gridHash(w.s + 137180, i, j);
    if (roll(seed) > 0.6) return null;
    const r = random(seed),
      p = [Math.round((i + r(0.12, 0.88)) * karstCell), Math.round((j + r(0.12, 0.88)) * karstCell)];
    if (parentMaterial(w, ...p, 0) !== 'limestone') return null;
    return { seed, p, id: 'karst/' + key, box: centerBox(p, karstRadius) };
  });
}
function surveyKarst(w, cell) {
  const { p, seed } = cell;
  const a = climatePoint(w, ...p, {});
  if (
    a.height < 124 ||
    a.height > 755 ||
    a.wet < 0.42 ||
    a.heat < 0.25 ||
    continentalField(w, ...p) < 0.045 ||
    coastalCeiling(w, ...p, 1.35 * a.height) < a.height * 1.34
  )
    return null;
  if (
    findSites(w, centerBox(p, 41000), 0).some(s => dist(p, s.p) < s.extent + 3200) ||
    findSites(w, centerBox(p, 8500)).some(s => dist(p, s.p) < s.extent + 2100)
  )
    return null;
  const screen = centerBox(p, karstRadius + 225);
  const crosses = f =>
    hits(f.box, screen) &&
    ((f.kind === 'area' && contains(p, f.p)) || f.p.some((q, i) => i && hits(bounds([f.p[i - 1], q]), screen)));
  if (rivers(w, screen, 15).some(crosses) || transport(w, screen).some(crosses)) return null;
  // Orient the disappearing stream down the broad local slope. The
  // peripheral ramp meets the original ground with zero change of slope.
  const level = basinTerrain(w, ...p).elevation;
  if (level < 90) return null;
  let drop = -Infinity,
    u;
  for (let k = 0; k < 12; k++) {
    const d = dir(((k + roll(seed, 44)) * TAU) / 12),
      sample = add(p, d, 800);
    const t = basinTerrain(w, ...sample);
    if (
      t.ocean ||
      t.water ||
      Math.abs(t.elevation - level) > 55 ||
      parentMaterial(w, ...sample, t.elevation) !== 'limestone'
    )
      return null;
    if (level - t.elevation > drop) {
      drop = level - t.elevation;
      u = d;
    }
  }
  const site = {
    ...cell,
    u,
    level,
    slope: clamp(drop / 800, 0.012, 0.042),
    name: placeName(regionAt(w, p).k, seed)
  };
  carveKarst(site);
  site.abbey = abbeyOnRock(site, p => karstHeight(site, ...p, level));
  return site;
}
function limestoneSite(w, cell) {
  if (cell.site === undefined) cell.site = surveyKarst(w, cell);
  return cell.site;
}
export function karstIn(w, b) {
  const sites = [];
  if (w.limestone)
    eachCell(b, karstCell, (i, j) => {
      const c = limestoneCell(w, i, j);
      if (c && hits(c.box, b) && limestoneSite(w, c)) sites.push(c.site);
    });
  return sites;
}
export function karstAt(w, x, y) {
  if (!w.limestone) return null;
  const i = Math.floor(x / karstCell),
    j = Math.floor(y / karstCell);
  // Almost every height in a relief grid belongs to the same coarse cell.
  let hot = w._limestoneCell;
  if (!hot || hot.i !== i || hot.j !== j) w._limestoneCell = hot = { i, j, cell: limestoneCell(w, i, j) };
  const c = hot.cell;
  return c && Math.abs(c.p[0] - x) < karstRadius && Math.abs(c.p[1] - y) < karstRadius
    ? limestoneSite(w, c)
    : null;
}
function karstRamp(t) {
  const v = clamp(t);
  return v * v * (3 - 2 * v);
}
// The same irregular radial field describes the vertical walls, their
// exported outcrop polygon and the contours in the atlas.
function outcropRadius(f, a) {
  const p = f.phase;
  const flutes = 0.092 * Math.sin(3 * a + p) + 0.06 * Math.sin(5 * a - p) + 0.035 * Math.cos(9 * a + p);
  if (f.rise < 0) return f.radius * (1 + flutes);
  const joints = 0.128 * Math.cos(2 * a - p) + 0.048 * Math.sin(7 * a + 2 * p) + 0.026 * Math.cos(16 * a - p);
  return f.radius * clamp(1 + flutes + joints, 0.68, 1.32);
}
function outcropRing(f, k) {
  return Array.from({ length: 90 }, (_, i) => {
    const a = (i * TAU) / 90,
      r = outcropRadius(f, a) * k;
    return [f.p[0] + r * Math.cos(a), f.p[1] + r * Math.sin(a) * f.ratio];
  });
}
function carveKarst(site) {
  const { p, id, name, seed, u, level, slope } = site,
    v = normal(u),
    r = random(seed + 713);
  const q = (x, y) => add(add(p, u, x), v, y);
  const features = (site.features = []),
    shapes = (site.shapes = []),
    channels = (site.channels = []);
  const rock = { rock: 'limestone', geological: 'karst' };
  const mark = (kind, details = {}) => ({ kind, province: id, name, ...details });
  const sections = ['head', 'cave', 'tail'];
  const s0 = -r(676, 780),
    s1 = -r(197, 264),
    s2 = r(182, 241),
    s3 = r(648, 766);
  const edges = [s0, s1, s2, s3],
    bend = r(-36, 36),
    phase = r(0, TAU);
  const pathAt = x =>
    q(x, bend + 31 * Math.sin(x / 83 + phase) + 13 * Math.cos(x / 42 - phase) + 4 * Math.sin(x / 23));
  const mouths = edges.map(pathAt);
  const depths = [2, 13, 16, 24],
    ends = ['source', 'swallow', 'spring', 'sink'];
  const waterLevel = k => level - slope * edges[k] - depths[k];
  for (let k = 0; k < 3; k++) {
    const buried = k === 1,
      path = [],
      heights = [],
      count = Math.ceil((edges[k + 1] - edges[k]) / 13);
    for (let j = 0; j <= count; j++) {
      const t = j / count;
      const x = mix(edges[k], edges[k + 1], t);
      path.push(j === 0 ? mouths[k] : j === count ? mouths[k + 1] : pathAt(x));
      heights.push(mix(waterLevel(k), waterLevel(k + 1), t));
    }
    const width = buried ? 4 : r.int(7, 10),
      waterName = name + ' Beck';
    const f = line(
      id + '/' + sections[k],
      path,
      {
        waterway: 'stream',
        name: waterName,
        width: String(width),
        ...(buried && { tunnel: 'yes', layer: '-1', location: 'underground' })
      },
      {
        width,
        detail: 12,
        drainsTo: id + '/' + (sections[k + 1] || 'sink'),
        structure: { path, heights },
        karst: mark(buried ? 'conduit' : 'stream', { index: k })
      }
    );
    channels.push(f);
    features.push(f);
  }
  for (let k = 0; k < 4; k++) {
    const spring = k % 2 === 0,
      axis = unit(sub(mouths[k], k === 0 || k === 2 ? channels[k].p[1] : channels[k - 1].p.at(-2)));
    const title = ['Head spring', 'Swallow hole', 'Resurgence', 'Blind valley'][k];
    features.push(
      point(
        id + '/' + ends[k],
        mouths[k],
        {
          ...rock,
          name: name + ' ' + title,
          natural: spring ? 'spring' : 'sinkhole',
          ...(spring ? { spring: 'karst' } : { sinkhole: 'ponor' }),
          ele: String(Math.round(waterLevel(k)))
        },
        {
          detail: 12,
          karst: mark(ends[k], { axis, level: waterLevel(k), stream: channels[k < 2 ? 0 : 2].id })
        }
      )
    );
  }

  const addShape = (p, radius, rise) => shapes.push({ p, radius, rise, ratio: r(0.72, 1.08), phase: r(0, TAU) });
  // Form a central tower over the submerged reach. Satellite towers and
  // dolines leave a continuous flood-free walk along both exposed streams.
  addShape(pathAt((s1 + s2) * 0.5), r(128, 158), r.int(180, 236));
  for (let k = 0; k < 98 && shapes.length < 14; k++) {
    const x = r(-780, 780),
      y = r(215, 720) * (k % 2 ? 1 : -1),
      a = q(x, y),
      radius = r(87, 167);
    if (
      Math.hypot(x, y) + radius * 1.38 > 1020 ||
      Math.abs(y) < 140 + radius ||
      shapes.some(f => dist(f.p, a) < (f.radius + radius) * 1.07)
    )
      continue;
    addShape(a, radius, r.int(71, 184));
  }
  for (let k = 0; k < 76 && shapes.filter(f => f.rise < 0).length < 5; k++) {
    const a = q(r(-794, 794), r(180, 710) * (k % 2 ? 1 : -1)),
      radius = r(58, 118);
    if (
      dist(a, p) + radius * 1.36 > 988 ||
      Math.abs(dot(sub(a, p), v)) < 104 + radius ||
      shapes.some(f => dist(f.p, a) < (f.radius + radius) * 1.12)
    )
      continue;
    addShape(a, radius, -r.int(22, 48));
  }
  for (const [k, f] of shapes.entries()) {
    const tower = f.rise > 0,
      kind = tower ? 'tower' : 'doline',
      key = id + '/' + kind + k;
    const profile = mark(kind, { rise: f.rise, radius: f.radius, ratio: f.ratio, phase: f.phase, centre: f.p });
    features.push(
      polygon(
        key + '/rim',
        outcropRing(f, tower ? 0.83 : 0.94),
        tower
          ? { ...rock, natural: 'bare_rock' }
          : { ...rock, natural: 'sinkhole', sinkhole: 'doline', depth: String(-f.rise) },
        {
          detail: 12,
          ...(tower && { holes: [outcropRing(f, 0.32).reverse()] }),
          karst: { ...profile, kind: kind + '-rim' }
        }
      )
    );
    const elevation = Math.round(karstHeight(site, ...f.p, level));
    features.push(
      point(
        key,
        f.p,
        {
          ...rock,
          natural: tower ? 'peak' : 'sinkhole',
          ele: String(elevation),
          ...(tower ? { height: String(f.rise) } : { sinkhole: 'doline', depth: String(-f.rise) }),
          ...(!k && { name: name + ' Pinnacle' })
        },
        { detail: 12, karst: profile }
      )
    );
  }
}
export function karstContours(f) {
  const a = f.karst;
  return (a.kind === 'tower-rim' ? [0.33, 0.53, 0.68] : [0.41, 0.7]).map(k =>
    outcropRing({ ...a, p: a.centre }, k)
  );
}
function closeToKarstStream(site, x, y, margin) {
  let best = Infinity,
    record = null;
  for (const f of site.channels) {
    if (f.tags.tunnel) continue;
    const extent = margin + f.width / 2;
    if (x < f.box[0] - extent || x > f.box[2] + extent || y < f.box[1] - extent || y > f.box[3] + extent) continue;
    for (let k = 1; k < f.p.length; k++) {
      const a = f.p[k - 1],
        b = f.p[k],
        dx = b[0] - a[0],
        dy = b[1] - a[1];
      const t = clamp(((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy));
      const d = (a[0] + t * dx - x) ** 2 + (a[1] + t * dy - y) ** 2;
      if (d >= best || d > extent * extent) continue;
      best = d;
      record = {
        id: f.id,
        water: 'stream',
        width: f.width,
        name: f.tags.name,
        bankDistance: Math.sqrt(d) - f.width / 2,
        elevation: mix(f.structure.heights[k - 1], f.structure.heights[k], t)
      };
    }
  }
  return record;
}
export function karstWater(w, x, y, margin = 180) {
  const site = karstAt(w, x, y);
  return site && closeToKarstStream(site, x, y, margin);
}
export function karstHeight(site, x, y, base, ground) {
  const dx = x - site.p[0],
    dy = y - site.p[1],
    radius = Math.hypot(dx, dy);
  if (radius >= karstRadius) return base;
  const floor = site.level - (dx * site.u[0] + dy * site.u[1]) * site.slope;
  let h = floor + 1.65 * noise(site.seed + 18, x / 153, y / 153) + 0.46 * noise(site.seed + 37, x / 45, y / 45);
  let form = 'karst';
  for (const f of site.shapes) {
    const a = x - f.p[0],
      b = (y - f.p[1]) / f.ratio;
    if (Math.abs(a) > f.radius * 1.33 || Math.abs(b) > f.radius * 1.33) continue;
    const d = Math.hypot(a, b) / outcropRadius(f, Math.atan2(b, a));
    if (d >= 1) continue;
    if (f.rise > 0) {
      // Vertical joints weather into flutes. Vary the shoulder at the
      // scale of one buttress, then add short ledges in the exposed beds.
      const angle = Math.atan2(b, a),
        shoulder = 0.386 + 0.066 * Math.sin(2 * angle - f.phase) + 0.046 * Math.sin(4 * angle + f.phase);
      const wall = 1 - karstRamp((d - shoulder) / (0.74 - shoulder));
      const crest = 1 - karstRamp((d - 0.12) / 0.68);
      const weather = karstRamp((1 - d) / 0.34) * karstRamp(d / 0.25);
      const fissure = Math.abs(noise(site.seed + 613, x / 17, y / 17));
      const cut = weather * (3.6 * noise(site.seed + 614, x / 34, y / 29) - fissure * 4.7);
      const rise = f.rise * (wall * 0.68 + crest * 0.16 + karstRamp(1 - d) * 0.16);
      const ledge = weather * Math.sin((rise + cut) * 0.62 + f.phase) * 1.16;
      h += rise + cut + ledge;
      if (d < 0.83) {
        form = 'tower';
        if (ground && d >= 0.32) ground.exposed = true;
      }
    } else {
      h += f.rise * karstRamp(1 - d);
      form = 'doline';
    }
  }
  const channel = closeToKarstStream(site, x, y, 92);
  if (channel) {
    const d = Math.max(0, channel.bankDistance);
    const bank = channel.elevation + Math.min(1.65, d * 0.16);
    h = mix(bank, h, karstRamp(d / 92));
    if (d === 0 && ground) ground.water = 'stream';
    if (d < 23) form = 'valley';
  }
  if (ground && radius < 1030) ground.karst = form;
  if (site.abbey) h = cutAbbeyLedges(site.abbey, x, y, h);
  return mix(h, base, karstRamp((radius - 990) / (karstRadius - 990)));
}
// The built-ground spline cannot resolve the narrow beds and rock
// flutes. Restore their continuous analytic surface in the unbuilt core,
// returning to the spline before reaching the regional blend.
export function karstDetail(w, x, y, h) {
  const site = karstAt(w, x, y);
  if (!site) return h;
  const d = Math.hypot(x - site.p[0], y - site.p[1]);
  if (d >= 990) return h;
  return mix(karstHeight(site, x, y, h), h, karstRamp((d - 939) / 51));
}
export function karstProfile(w, id) {
  const match = /^karst\/(-?\d{1,8})\/(-?\d{1,8})\/(head|cave|tail)$/.exec(id);
  if (!match) return null;
  const c = limestoneCell(w, +match[1], +match[2]),
    site = c && limestoneSite(w, c);
  const f = site?.channels.find(f => f.id === id);
  if (!f) return null;
  const k = f.karst.index,
    metres = length(f.p),
    heights = f.structure.heights;
  let at = 0;
  return {
    id,
    name: f.tags.name,
    water: 'stream',
    intermittent: false,
    drainsTo: f.drainsTo,
    metres,
    ...(k === 1 && { underground: true }),
    upstream: k ? [site.channels[k - 1].id] : [],
    fall: heights[0] - heights.at(-1),
    points: f.p.map((p, i) => {
      if (i) at += dist(p, f.p[i - 1]);
      return { p: p.slice(), metres: at, elevation: heights[i], width: f.width };
    })
  };
}
export function primaryKarst(w, withAbbey = false) {
  // Expanding square rings in world coordinates. Opening the tour never
  // creates a province or changes the order in which its neighbours win.
  for (let n = 1; n <= 64; n++)
    for (let i = -n; i < n; i++)
      for (let j = -n; j < n; j++) {
        if (i !== -n && i !== n - 1 && j !== -n && j !== n - 1) continue;
        const c = limestoneCell(w, i, j),
          site = c && limestoneSite(w, c);
        if (site && (!withAbbey || site.abbey)) return site;
      }
  return null;
}
export function karstDestinations(w) {
  const site = primaryKarst(w);
  if (!site) return [];
  const rows = [];
  function row(kind, title, description, p, z, icon = 'water') {
    const feature = site.features.find(f => f.karst.kind === kind);
    if (feature)
      rows.push({
        group: 'Limestone karst',
        name: title,
        description,
        p: p || feature.p[0],
        feature,
        z,
        icon
      });
  }
  const tower = site.shapes[0],
    cave = site.channels[1],
    sink = site.shapes.find(f => f.rise < 0);
  row('tower', site.name + ' Pinnacle', tower.rise + ' m of relief above the valley', tower.p, 14.3, 'terrain');
  row('swallow', 'Swallow hole', site.name + ' Beck disappears below the limestone', null, 17);
  row(
    'conduit',
    'Underground river',
    Math.round(length(cave.p)) + ' m of flooded passage',
    cave.p[cave.p.length >> 1],
    15.4
  );
  row('spring', 'Resurgence', 'Follow the water back into daylight', null, 17);
  if (sink) row('doline', 'Dry doline', -sink.rise + ' m deep · closed depression', sink.p, 16, 'terrain');
  return rows;
}
