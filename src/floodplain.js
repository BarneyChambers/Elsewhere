// A floodplain belongs to one gently falling reach. Its discharge and
// downstream route don't change when the flow divides round gravel bars.
import {
  TAU,
  add,
  bounds,
  centerBox,
  clamp,
  contains,
  dist,
  dot,
  eachCell,
  gridHash,
  hits,
  inside,
  length,
  line,
  mix,
  noise,
  normal,
  overlaps,
  pad,
  point,
  polygon,
  roll,
  segDist2,
  sub,
  unit
} from './math.js';
import { climatePoint } from './relief.js';
import { basinTerrain, naturalProfile, riverEdge, rivers } from './drainage.js';
import { findSites, transport } from './network.js';
import { canyonIn } from './canyons.js';
import { karstIn } from './karst.js';
import { damsIn } from './hydropower.js';

const floodCellSize = 40000;
function floodCell(w, i, j) {
  return w.floodplainCells.get(i + '/' + j, () => {
    const seed = gridHash(w.s + 724927, i, j);
    const p = [(i + 0.3 + 0.4 * roll(seed, 1)) * floodCellSize, (j + 0.3 + 0.4 * roll(seed, 2)) * floodCellSize];
    if (Math.hypot(...p) < 110000 || roll(seed, 3) > 0.62) return null;
    return { id: 'floodplain/' + i + '/' + j, seed, p, box: centerBox(p, 10800) };
  });
}
function floodSite(w, c) {
  if (c.site === undefined) {
    // A proposed road can ask for the same cell's terrain while screening
    // this reach. It must see the original basin until the survey succeeds.
    c.site = null;
    c.site = surveyFloodplain(w, c);
  }
  return c.site;
}
export function floodplainIn(w, box) {
  const sites = [];
  if (w.floodplainCells)
    eachCell(box, floodCellSize, (i, j) => {
      const c = floodCell(w, i, j);
      if (c && hits(box, c.box) && floodSite(w, c) && hits(box, c.site.box)) sites.push(c.site);
    });
  return sites;
}
export function floodplainAt(w, x, y) {
  if (!w.floodplainCells) return null;
  const i = Math.floor(x / floodCellSize),
    j = Math.floor(y / floodCellSize);
  let last = w._floodplainCell;
  if (!last || last.i !== i || last.j !== j) w._floodplainCell = last = { i, j, c: floodCell(w, i, j) };
  const c = last.c;
  if (!c || x < c.box[0] || x > c.box[2] || y < c.box[1] || y > c.box[3]) return null;
  const site = floodSite(w, c);
  return site && inside([x, y], site.box) ? site : null;
}
// Both ends of a braid are vertices of the same surveyed trunk. Resolve
// from its cell, even if this is the first query and no map tile is cached.
export function braidProfile(w, id) {
  const key = /^floodplain\/(-?\d{1,8})\/(-?\d{1,8})\/thread[0-3](?:\/banks)?$/.exec(id);
  if (!key || !w.floodplainCells) return null;
  const c = floodCell(w, +key[1], +key[2]);
  const site = c && floodSite(w, c);
  const channel = id.replace(/\/banks$/, '');
  const f = site?.features.find(g => g.id === channel);
  if (!f) return null;
  let metres = 0;
  const points = f.p.map((p, i) => {
    if (i) metres += dist(p, f.p[i - 1]);
    return { p: p.slice(), metres, elevation: f.elevations[i], width: f.widths[i] };
  });
  return {
    id: f.id,
    name: f.tags.name,
    water: 'river',
    intermittent: false,
    drainsTo: f.drainsTo,
    splitIndex: f.splitIndex,
    joinIndex: f.joinIndex,
    metres,
    fall: points[0].elevation - points.at(-1).elevation,
    points
  };
}

export function primaryFloodplain(w) {
  for (let n = 1; n <= 48; n++)
    for (let i = -n; i < n; i++)
      for (let j = -n; j < n; j++) {
        if (i !== -n && i !== n - 1 && j !== -n && j !== n - 1) continue;
        const c = floodCell(w, i, j);
        if (c && floodSite(w, c)) return c.site;
      }
  return null;
}

function floodStation(rows, s) {
  let a = 0,
    b = rows.length - 1;
  while (b - a > 1) {
    const k = (a + b) >> 1;
    if (rows[k].s < s) a = k;
    else b = k;
  }
  const l = rows[a],
    r = rows[b],
    t = clamp((s - l.s) / (r.s - l.s));
  return {
    s,
    offset: mix(l.offset, r.offset, t),
    level: mix(l.level, r.level, t),
    width: mix(l.width, r.width, t)
  };
}
function floodPoint(site, s, t) {
  return add(add(site.p, site.u, s), site.v, t);
}

// Fit one coordinate frame in which the main channel always flows forward.
// Keep the surveyed vertices at splits and joins, including their true level.
function floodReach(profile, k) {
  const qs = profile.points,
    p = qs[k].p;
  const u = unit(sub(qs[k + 39].p, qs[k - 39].p)),
    v = normal(u);
  let i = k;
  while (i > 0 && dot(sub(qs[i].p, p), u) > -1610) i--;
  const rows = [];
  for (; i < qs.length; i++) {
    const q = qs[i],
      d = sub(q.p, p),
      s = dot(d, u),
      offset = dot(d, v),
      a = rows.at(-1);
    if (
      Math.abs(offset) > 187 ||
      q.width > 91 ||
      q.width < 13 ||
      (a && Math.abs(offset - a.offset) > (s - a.s) * 0.86)
    )
      return;
    rows.push({ s, offset, p: q.p, index: i, width: q.width, level: q.elevation });
    if (s >= 1610) break;
  }
  if (rows[0].s > -1610 || rows.at(-1).s < 1610 || rows[0].level - rows.at(-1).level > 2.15) return;
  return { p, u, v, rows, channel: profile.id, name: profile.name, level: qs[k].elevation };
}

function surveyFloodplain(w, cell) {
  const climate = climatePoint(w, ...cell.p, {});
  if (climate.heat < 0.065 || climate.height < 12 || climate.wet < 0.11) return null;
  const search = centerBox(cell.p, 8500),
    candidates = [];
  for (const f of rivers(w, search, 9)) {
    if (!f.id.startsWith('river/') || f.kind !== 'line' || f.tags.intermittent || f.width < 18) continue;
    const r = naturalProfile(w, f.id);
    if (!r || !r.name) continue;
    for (let k = 58; k < r.points.length - 58; k += 38) {
      const q = r.points[k];
      if (!inside(q.p, search) || q.width < 19 || q.elevation < 4 || q.elevation > 1450) continue;
      const frame = floodReach(r, k);
      if (frame) candidates.push({ ...frame, score: dist(cell.p, q.p) - q.width * 63 });
    }
  }
  for (const frame of candidates.sort((a, b) => a.score - b.score)) {
    const { p, u, v, channel } = frame;
    const site = { id: cell.id, seed: cell.seed, ...frame, features: [], stops: [] };
    const corners = [
      [-1560, -1060],
      [1560, -1060],
      [1560, 1060],
      [-1560, 1060]
    ].map(([x, y]) => floodPoint(site, x, y));
    site.claim = polygon(site.id + '/claim', corners, {});
    site.box = bounds(corners);
    const screen = pad(site.box, 175);
    const near = t => dist(t.p, p) < (t.extent ?? t.r) + 2330;
    if (findSites(w, centerBox(p, 44000), 0).some(near) || findSites(w, centerBox(p, 11900)).some(near)) continue;
    // The unmodified basin is independent of the higher-detail surveys.
    // Never use World.terrainAt or the built grade while selecting a site.
    const crosses = f =>
      hits(f.box, screen) &&
      ((f.kind === 'area' && contains(p, f.p)) || f.p.some((q, i) => i && hits(bounds([f.p[i - 1], q]), screen)));
    if (
      rivers(w, screen, 16).some(f => f.id !== channel && f.id !== channel + '/banks' && crosses(f)) ||
      transport(w, screen).some(crosses) ||
      damsIn(w, screen).length ||
      karstIn(w, screen).length ||
      canyonIn(w, screen).length
    )
      continue;
    let clear = basinTerrain(w, ...p).water === 'river';
    for (const x of [-1200, -600, 0, 600, 1200])
      for (const y of [-830, -360, 360, 830]) {
        const t = basinTerrain(w, ...add(add(p, u, x), v, y));
        if (t.water || t.ocean || t.biome === 'pond' || Math.abs(t.elevation - site.level) > 113) clear = false;
      }
    if (clear && floodFeatures(site)) return site;
  }
  return null;
}

function floodFeatures(site) {
  const { id, seed, rows, channel, name, features } = site;
  const side = roll(seed, 12) < 0.5 ? -1 : 1;
  const at = (s, t) => floodPoint(site, s, t + floodStation(rows, s).offset);
  const data = (code, part, centre, extra) => ({ waterscape: { id, code, part, centre, channel, ...extra } });
  function area(key, code, part, ps, centre, tags, extra) {
    const f = polygon(id + '/' + key, ps, tags, data(code, part, centre, extra));
    features.push(f);
    return f;
  }
  const bank = f => riverEdge(f, -1).concat(riverEdge(f, 1).reverse());
  const trunk = polygon(
    channel + '/banks',
    bank({ p: rows.map(q => q.p), widths: rows.map(q => q.width) }),
    { natural: 'water', water: 'river' },
    data('braids', 'river', site.p)
  );
  // Track the outside bank on each side, so the sediment ridges follow
  // the split channels rather than crossing the islands between them.
  for (const q of rows) q.banks = [q.width * 0.56, q.width * 0.56];
  const threads = [],
    bars = [];
  for (const [i, [start, end, sign]] of [
    [-1040, -420, side],
    [-830, 58, -side],
    [-365, 303, side],
    [154, 1010, -side]
  ].entries()) {
    const reach = rows.filter(q => q.s >= start && q.s <= end);
    const a = reach[0].s,
      b = reach.at(-1).s;
    const phase = TAU * roll(seed, 20 + i);
    const path = [],
      widths = [],
      rim = [],
      toe = [];
    const bankIndex = sign < 0 ? 0 : 1;
    for (const q of reach) {
      const t = (q.s - a) / (b - a),
        lobe = Math.sin(Math.PI * t);
      const d = (q.width * 0.67 + 74 + 14 * Math.sin(TAU * t + phase) + 7 * Math.cos(2 * TAU * t + phase)) * lobe;
      const w = clamp(q.width * (0.39 + 0.09 * Math.cos(4 * Math.PI * t + phase)), 12, 34);
      path.push(t === 0 || t === 1 ? q.p : add(q.p, site.v, sign * d));
      widths.push(w);
      q.banks[bankIndex] = Math.max(q.banks[bankIndex], d + w * 0.64);
      const inner = q.width * 0.65 + 10,
        outer = d - w * 0.71 - 10;
      if (outer > inner + 4) {
        const mid = (inner + outer) * 0.5;
        const r = (outer - inner) * (0.4 + 0.08 * Math.sin(1.3 * TAU * t + phase));
        rim.push(add(q.p, site.v, sign * (mid + r)));
        toe.push(add(q.p, site.v, sign * (mid - r)));
      }
    }
    if (toe.length < 4) return false;
    const width = widths[Math.floor(path.length / 2)],
      centre = path[Math.floor(path.length / 2)];
    const f = line(
      id + '/thread' + i,
      path,
      { waterway: 'river', name: name + ' thread ' + (i + 1), width: String(Math.round(width)), braided: 'yes' },
      {
        ...data('braids', 'thread', centre),
        width,
        widths,
        elevations: reach.map(q => q.level),
        splitIndex: reach[0].index,
        joinIndex: reach.at(-1).index,
        drainsTo: channel
      }
    );
    features.push(f);
    const water = area('thread' + i + '/banks', 'braids', 'bank', bank(f), centre, {
      natural: 'water',
      water: 'river',
      name: f.tags.name
    });
    water.surface = 'river';
    threads.push(water);
    const j = Math.floor(rim.length / 2);
    const bar = area(
      'bar' + i,
      'braids',
      'bar',
      rim.concat(toe.reverse()),
      add(rim[j], sub(toe[toe.length - 1 - j], rim[j]), 0.5),
      { natural: 'shingle', surface: 'gravel', landform: 'gravel_bar', name: name + ' gravel bar ' + (i + 1) }
    );
    bars.push(bar);
  }
  for (const f of bars) if ([trunk, ...threads].some(g => overlaps(f.p, g.p))) return false;

  for (const sign of [-1, 1]) {
    const ridge = [],
      foot = [];
    for (const q of rows) {
      if (Math.abs(q.s) > 1120) continue;
      const h = 39 + q.banks[sign < 0 ? 0 : 1] + 7 * noise(seed + 18, q.s / 146, sign);
      ridge.push(add(q.p, site.v, sign * (h - 18)));
      foot.push(add(q.p, site.v, sign * (h + 19)));
    }
    const mid = Math.floor(ridge.length / 2),
      centre = add(ridge[mid], sub(foot[mid], ridge[mid]), 0.5);
    const ring = ridge.concat(foot.reverse());
    area('levee' + sign, 'plain', 'levee', ring, centre, {
      natural: 'grassland',
      landform: 'natural_levee',
      name: name + (sign < 0 ? ' left' : ' right') + ' bank levee'
    });
  }

  // Reconstruct a cut-off bend. The two narrowing horns point back
  // towards the active channel but are plugged by a continuous dry neck.
  const old = 645 + 26 * roll(seed, 40),
    radius = 173 + 24 * roll(seed, 41);
  const bend = (t, offset = 0) => {
    const a = -1.06 + t * (Math.PI + 2.12),
      r = radius + offset + 6 * Math.sin(3 * a + (seed % 7));
    return at(old + 1.16 * r * Math.cos(a), side * (362 + r * Math.sin(a)));
  };
  const outer = [],
    inner = [],
    track = [];
  for (let j = 0; j <= 96; j++) {
    const t = j / 96,
      w = (19 + 5 * Math.sin(TAU * t * 3)) * (0.29 + 0.71 * Math.sin(Math.PI * t) ** 0.45);
    outer.push(bend(t, w));
    inner.push(bend(t, -w));
    track.push(bend(t));
  }
  const oxbow = area('oxbow', 'oxbow', 'oxbow', outer.concat(inner.reverse()), bend(0.5), {
    natural: 'water',
    water: 'lake',
    lake: 'oxbow',
    landform: 'oxbow_lake',
    name: name + ' Oxbow'
  });
  oxbow.centre = oxbow.waterscape.centre;
  oxbow.level = floodStation(rows, old).level - 0.11;
  for (const [i, t] of [0.11, 0.55, 0.83].entries()) {
    const a = [],
      b = [];
    for (let j = 0; j <= 20; j++) {
      const u = t + (j / 20 - 0.5) * 0.14;
      a.push(bend(u, 26));
      b.push(bend(u, 29 + 13 * Math.sin((Math.PI * j) / 20)));
    }
    area('reed' + i, 'oxbow', 'reeds', a.concat(b.reverse()), bend(t, 33), {
      natural: 'wetland',
      wetland: 'reedbed',
      name: name + ' reed bed ' + (i + 1)
    });
  }
  function field(key, part, title, x, y, w, h, inundation) {
    const ps = [];
    for (let j = 0; j < 72; j++) {
      const a = (j / 72) * TAU,
        k = 1 + 0.055 * Math.sin(3 * a + (seed % 19)) + 0.032 * Math.cos(9 * a + (seed % 7));
      ps.push(at(x + w * k * Math.cos(a), side * (y + h * k * Math.sin(a) + 24 * Math.cos(a * 2))));
    }
    const cover =
      part === 'backswamp'
        ? { natural: 'wetland', wetland: 'marsh' }
        : { landuse: 'meadow', meadow: 'flood_meadow' };
    return area(
      key,
      'plain',
      part,
      ps,
      at(x, side * y),
      { ...cover, flood_prone: 'yes', seasonal: 'yes', name: name + ' ' + title },
      { inundation }
    );
  }
  const meadow = field('meadow', 'meadow', 'Flood Meadows', -469, 449, 574, 112, 0.64);
  field('swale', 'backswamp', 'Backswamp', -392, -442, 522, 86, 0.36);
  field('wash', 'meadow', 'Lower meadow', 548, -446, 378, 129, 0.78);

  const group = name + ' floodplain';
  function stop(feature, p, look, pitch, z, description, facts) {
    feature.waterscape.facts = facts;
    site.stops.push({ feature, p, look, pitch, z, name: feature.tags.name, description, group, icon: 'terrain' });
  }
  const island = bars[1].waterscape.centre;
  const braids = point(
    id + '/braids',
    island,
    { name: name + ' Braids', natural: 'landform', landform: 'braided_river' },
    data('braids', 'braids', island)
  );
  features.push(braids);
  stop(
    braids,
    island,
    at(-192, 0),
    -0.072,
    15,
    'Four side channels divide around gravel bars and rejoin the river.',
    [
      ['River', name],
      ['Side channels', String(threads.length)],
      ['Gravel bars', String(bars.length)]
    ]
  );
  stop(
    oxbow,
    at(old, side * 464),
    bend(0.46),
    -0.061,
    15.5,
    'Reeds fringe a former bend cut off from the active river.',
    [
      ['Former course', name],
      ['Bend length', Math.round(length(track)) + ' m'],
      ['Connection', 'Cut off']
    ]
  );
  stop(
    meadow,
    at(-466, side * 283),
    meadow.waterscape.centre,
    -0.043,
    14.8,
    'Natural levees shelter a backswamp and two flood meadows.',
    [
      ['River', name],
      ['Ridges', 'Two natural levees'],
      ['Flooding', 'Backswamp first']
    ]
  );
  indexFloodBanks(site, [trunk, ...features.filter(f => f.kind === 'area')]);
  return true;
}

// Give each square only the edges that can affect a bank distance or an
// eastward containment ray. Sector meshes can ask this at every grid point.
const floodBin = 96;
function indexFloodBanks(site, areas) {
  const index = (site.index = new Map());
  for (const f of areas) {
    const wet = f.tags.water,
      reach = wet ? 180 : 0;
    const edges = f.p.map((b, i) => {
      const a = f.p.at(i - 1);
      return { a, b, box: bounds([a, b]) };
    });
    eachCell(pad(f.box, reach), floodBin, (i, j) => {
      const box = [i * floodBin, j * floodBin, (i + 1) * floodBin, (j + 1) * floodBin];
      const key = i * 1048576 + j;
      if (!index.has(key)) index.set(key, []);
      const near = pad(box, reach || 22);
      const rays = edges.filter(e => e.box[2] >= box[0] && e.box[1] <= box[3] && e.box[3] >= box[1]);
      index.get(key).push({ f, wet, rays, nearby: edges.filter(e => hits(e.box, near)) });
    });
  }
}
function floodEase(t) {
  t = clamp(t);
  return t * t * (3 - 2 * t);
}
export function floodplainSample(site, x, y, base) {
  const p = [x, y],
    d = sub(p, site.p),
    s = dot(d, site.u),
    t = dot(d, site.v);
  const weight = floodEase((1560 - Math.abs(s)) / 420) * floodEase((1060 - Math.abs(t)) / 310);
  if (!weight) return null;
  const layers = site.index.get(Math.floor(x / floodBin) * 1048576 + Math.floor(y / floodBin));
  let land = null,
    water = null,
    gap = Infinity,
    margin = 0;
  if (layers)
    for (const { f, wet, rays, nearby } of layers) {
      let within = false;
      if (inside(p, f.box)) {
        for (const { a, b } of rays)
          if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) within = !within;
      }
      if (!within && !wet) continue;
      let best = Infinity;
      for (const { a, b } of nearby) best = Math.min(best, segDist2(p, a, b));
      if (!wet) {
        land = f.waterscape;
        margin = Math.sqrt(best);
      } else {
        const distance = (within ? -1 : 1) * Math.sqrt(best);
        if (distance < gap && distance <= 180) {
          gap = distance;
          water = f;
        }
      }
    }
  const axis = floodStation(site.rows, s),
    level = axis.level;
  const lake = water?.tags.water === 'lake';
  const elevation = lake ? water.level : level;
  const sample = { code: 'plain', cover: 'grassland', water: null, depth: 0, height: level };
  if (water) {
    sample.channel = lake ? water.id : site.channel;
    sample.bankDistance = gap;
    sample.bankWater = water.tags.water;
    sample.bankLevel = elevation;
    if (gap <= 0) {
      sample.height = elevation;
      sample.code = water.waterscape.code;
      sample.water = sample.bankWater;
      sample.cover = 'water';
      sample.depth = Math.min(lake ? 4.1 : 5.8, 0.38 - gap * 0.24);
      return sample;
    }
  }
  let h =
    level + 1.54 + 0.36 * noise(site.seed + 81, s / 141, t / 106) + 0.095 * noise(site.seed + 83, s / 27, t / 24);
  if (land) {
    const part = land.part;
    sample.code = land.code;
    sample.part = part;
    if (land.inundation) sample.inundation = land.inundation;
    const ridge = part === 'levee',
      bar = part === 'bar',
      wet = part === 'reeds' || part === 'backswamp';
    sample.cover = bar ? 'gravel' : wet ? 'wetland' : 'grassland';
    const target = ridge ? 3.85 : bar ? 0.86 : wet ? 0.33 : 0.93;
    h = mix(
      h,
      level + target + 0.14 * noise(site.seed + 99, s / 32, t / 16),
      floodEase(margin / (ridge ? 15 : 21))
    );
  }
  if (gap < 23) h = mix(elevation, h, floodEase((gap - 2.9) / 20));
  sample.height = mix(base ?? level, h, weight);
  return sample;
}
