// Two marine deposits grow out of the original coast on either side of
// a perennial outlet. Use only the old drainage survey and bedrock field
// to choose the site, even when called from the coast's own contour pass.
import {
  TAU,
  add,
  normal,
  unit,
  dist,
  dot,
  clamp,
  mix,
  random,
  noise,
  bounds,
  pad,
  inside,
  contains,
  area,
  line,
  length,
  polygon
} from './math.js';
import { riverOutlets } from './drainage.js';
import { basinField } from './geography.js';
import { sedimentCoast } from './sediment.js';
import { lowlandFrame } from './lowlands.js';

const tidalReach = 170;

// Each edge belongs to the latitude bands in which it can affect either
// the coast distance or the winding test. Reuse the actual mapped rings
// so even the inside edge of the recurved spit follows the beach exactly.
function tidalBank(f, cover, slope, crest) {
  const range = pad(f.box, tidalReach);
  const bins = Array.from({ length: 1 + Math.floor((range[3] - range[1]) / 96) }, () => []);
  for (let i = 0, j = f.p.length - 1; i < f.p.length; j = i++) {
    const [x, y] = f.p[j],
      [a, b] = f.p[i];
    const edge = { x, y, a, b, dx: a - x, dy: b - y, inv: 1 / ((a - x) ** 2 + (b - y) ** 2 || 1) };
    const end = Math.floor((Math.max(y, b) + tidalReach - range[1]) / 96);
    for (let k = Math.max(0, Math.floor((Math.min(y, b) - tidalReach - range[1]) / 96)); k <= end; k++)
      bins[k].push(edge);
  }
  return { f, range, bins, cover, slope, crest };
}
function tidalGap(bank, x, y) {
  const b = bank.range;
  if (x < b[0] || y < b[1] || x > b[2] || y > b[3]) return -tidalReach;
  let dry = false,
    d2 = tidalReach ** 2;
  for (const e of bank.bins[Math.floor((y - b[1]) / 96)]) {
    if (e.y > y !== e.b > y && x < e.x + (e.dx * (y - e.y)) / e.dy) dry = !dry;
    if ((e.x < x - tidalReach && e.a < x - tidalReach) || (e.x > x + tidalReach && e.a > x + tidalReach)) continue;
    const a = x - e.x,
      c = y - e.y,
      t = clamp((a * e.dx + c * e.dy) * e.inv);
    d2 = Math.min(d2, (a - e.dx * t) ** 2 + (c - e.dy * t) ** 2);
  }
  return (dry ? 1 : -1) * Math.sqrt(d2);
}

function tidalWidth(a) {
  return a < 440 ? 0.48 * a : a < 2510 ? Math.min(a * 1.55, 1140) : 740;
}
function tidalShelf(w, mouth, bend) {
  const { p, seed } = mouth;
  const field = (x, y) => basinField(w, p[0] + x, p[1] + y);
  const a = unit([field(-400, 0) - field(400, 0), field(0, -400) - field(0, 400)]);
  const u = unit(add(a, normal(a), bend));
  if (dot(u, mouth.u) < 0.23) return null;
  const r = random(seed + 30151),
    scale = r(0.95, 1.18);
  const v = normal(u).map(a => a * (seed % 2 ? 1 : -1));
  const q = (x, y) => [p[0] + (x * u[0] + y * v[0]) * scale, p[1] + (x * u[1] + y * v[1]) * scale];
  const h = (x, y) => basinField(w, ...q(x, y));
  // Space for the lagoon and a free outlet. Do not bridge opposite
  // headlands or use the inner bank of a narrow inlet as open sea.
  for (const x of [90, 240, 465, 600, 840, 1250, 1720, 2170, 2750, 3260, 4120, 5340]) {
    const extent = x < 300 ? 0.53 * x : Math.min(x * 1.65, 1570);
    for (const a of [0, -1, 1, -0.54, 0.54]) if (h(x, a * extent) >= -0.00018) return null;
  }
  for (let x = 440; x < 2510; x += x < 1100 ? 69 : 173) {
    const edge = tidalWidth(x);
    for (let i = -8; i <= 8; i++) if (h(x, (edge * i) / 8) >= -0.00016) return null;
  }
  for (let x = 45; x < 440; x += 30)
    for (const y of [-0.48, -0.24, 0, 0.24, 0.48]) if (h(x, y * x) >= 0) return null;
  // A spit has one landward root. Both ends of a tombolo must be
  // attached. Trace each root separately on the irregular mainland.
  function root(y) {
    for (let x = 840; x >= -1680; x -= 80)
      if (h(x, y) > 0 && h(x - 110, y) > 0 && h(x - 220, y) > 0) return x - 170;
  }
  const left = root(-1510),
    right = root(1480);
  if (left === undefined || right === undefined) return null;
  return { u, v, scale, q, left, right };
}

function buildTidelands(w, mouth, frame) {
  const { p, seed, name } = mouth,
    { u, v, scale, q, left, right } = frame;
  const id = mouth.id.replace('river/', 'tidelands/'),
    r = random(seed + 51073);
  const features = [],
    banks = [],
    stops = [],
    channels = [];
  const metres = n => Math.round(n) + ' m';
  const km = n => (n / 1000).toFixed(2) + ' km';
  const survey = (key, code, part, centre, tags, ring, extra = {}) => {
    const waterscape = { id, code, part, centre, ...extra };
    const f = polygon(id + '/' + key, ring, tags, { focus: centre, detail: 11, waterscape });
    features.push(f);
    return f;
  };
  const stop = (feature, position, look, description, facts, z, pitch = -0.09) => {
    feature.waterscape.facts = facts;
    stops.push({
      feature,
      p: position,
      look,
      pitch,
      name: feature.tags.name,
      description,
      group: 'Tidelands',
      z,
      icon: 'terrain'
    });
  };
  function reach(key, code, part, title, path, width, centre = path[path.length >> 1]) {
    const f = line(
      id + '/' + key,
      path,
      { name: title, waterway: 'tidal_channel', tidal: 'yes', width: String(width) },
      { width, detail: 12, waterscape: { id, code, part, centre } }
    );
    channels.push(f);
    features.push(f);
    return f;
  }
  // Cross-sections contain a centre and a half-width vector, in the
  // shore frame. One ordered strip defines both sides of a channel.
  const stations = (n, fn) => Array.from({ length: n + 1 }, (_, i) => fn(i / n, i));
  const mid = rows => {
    const [x, y] = rows[rows.length >> 1];
    return q(x, y);
  };
  const axis = rows => rows.map(([x, y]) => q(x, y));
  function strip(rows, lo = -1, hi = 1) {
    const side = f => rows.map(([x, y, a, b]) => q(x + a * f, y + b * f));
    return side(lo).concat(side(hi).slice(1, -1).reverse());
  }
  const ellipse = (x, y, a, b, k) => {
    const ring = [];
    for (let i = 0; i < 72; i++) {
      const t = (i * TAU) / 72,
        c = Math.cos(t),
        s = Math.sin(t);
      const d = 1 + 0.125 * noise(seed + k, c * 2.8, s * 2.8) + 0.057 * noise(seed + k + 1, c * 8, s * 8);
      ring.push(q(x + a * c * d, y + b * s * d));
    }
    return ring;
  };
  const phase = r(0, TAU),
    cape = r(1640, 1810),
    turn = r(0.68, 0.96);
  const beach = { natural: 'beach', surface: 'sand' };
  const taper = (t, a) => Math.sqrt(clamp(Math.min(t, 1 - t) / a));
  // Longshore drift turns the tip back into the inlet. Sections rotate
  // with the tangent, avoiding a pinch where the hook turns landward.
  const spine = stations(80, t => {
    const x = mix(left, cape, t);
    const y = -1510 + Math.sin(t * Math.PI) * (53 * Math.sin(8 * t + phase) + 36 * Math.sin(15 * t));
    return [x, y, 0, (124 + 21 * Math.sin(17 * t + phase) + 13 * Math.sin(27 * t)) * Math.sqrt(clamp(t * 10))];
  });
  for (let i = 1; i <= 60; i++) {
    const t = i / 60,
      a = mix(-Math.PI / 2, turn, t);
    const d = 890 + 38 * Math.sin(t * Math.PI) * Math.sin(t * 9 + phase);
    const h = (132 + 17 * Math.sin(12 * t + phase) + 31 * Math.sin(6 * t)) * Math.sqrt(clamp((1 - t) * 9));
    spine.push([cape + d * Math.cos(a), -620 + d * Math.sin(a), -h * Math.cos(a), -h * Math.sin(a)]);
  }
  const spit = survey(
    'spit',
    'spit',
    'spit',
    mid(spine),
    { ...beach, landform: 'spit', name: name + ' Spit' },
    strip(spine)
  );
  banks.push(tidalBank(spit, 'sand', 0.066, 7.1));
  const ix = r(1980, 2100),
    iy = r(1080, 1170);
  const bar = stations(78, t => {
    const x = mix(right, ix, t);
    const y =
      mix(1480, iy, t * t) + Math.sin(Math.PI * t) * (85 * Math.sin(t * 4 + phase) + 32 * Math.sin(t * 13));
    return [x, y, 0, taper(t, 0.11) * (111 + 20 * Math.cos(t * 15 + phase) + 11 * Math.sin(t * 21))];
  });
  const neck = survey(
    'tombolo',
    'spit',
    'tombolo',
    mid(bar),
    { ...beach, landform: 'tombolo', name: name + ' Tombolo' },
    strip(bar)
  );
  const rock = survey(
    'crag',
    'spit',
    'tied_island',
    q(ix, iy),
    { natural: 'bare_rock', landform: 'tied_island', name: name + ' Crag' },
    ellipse(ix, iy, 346, 339, 205)
  );
  banks.push(tidalBank(neck, 'sand', 0.046, 5.4), tidalBank(rock, 'bare_rock', 0.174, 26));

  // The source still ends at the old surveyed mouth. A separate tidal
  // thalweg starts at that exact point and bends through the open pass.
  const thread = x => {
    const t = clamp((x - 1550) / 780);
    return 35 * Math.sin(x / 192 + phase) * clamp(x / 360) + 423 * t * t * (3 - 2 * t);
  };
  const throat = stations(96, t => {
    const x = 3480 * t;
    return t ? q(x, thread(x)) : p;
  });
  const main = reach('inlet', 'estuary', 'inlet', name + ' Sound', throat, Math.round(mouth.width), throat[30]);
  const basin = stations(64, t => {
    const x = mix(45, 1600, t);
    return [
      x,
      thread(x),
      0,
      taper(t, 0.045) * Math.min((mouth.width * 0.45) / scale + x * 0.139, 114 + x * 0.076)
    ];
  });
  const estuary = survey(
    'estuary',
    'estuary',
    'estuary',
    mid(basin),
    { name: name + ' Estuary', natural: 'bay', bay: 'estuary', tidal: 'yes' },
    strip(basin)
  );
  const lagoon = survey(
    'lagoon',
    'lagoon',
    'lagoon',
    q(1910, -250),
    { name: name + ' Lagoon', natural: 'bay', bay: 'lagoon', tidal: 'yes' },
    ellipse(1910, -250, 323, 591, 217)
  );
  const marshes = [],
    flats = [],
    cuts = [];
  for (const [i, sign] of [-1, 1].entries()) {
    // Two sinuous tidal creeks separate the low mud banks from the
    // higher salt marsh. The protected marsh spine survives high tide.
    const phi = r(0, TAU),
      k = r(0.086, 0.122);
    const bend = x => sign * (533 + k * x + 38 * Math.sin(x / 86 + phi) + 34 * Math.sin(x / 204 + phase));
    const cut = stations(80, t => {
      const x = mix(408, 1704, t),
        a = clamp(Math.min(t, 1 - t) * 8);
      return q(x, mix(thread(x), bend(x), a * a * (3 - 2 * a)));
    });
    cuts.push(
      reach('creek' + i, 'flats', 'tidal_channel', name + ' Creek ' + (i + 1), cut, Math.round(98 * scale))
    );
    for (const high of [false, true]) {
      const start = r(574, 696),
        end = r(1390, 1520),
        beads = r(3, 6);
      const rows = stations(56, t => {
        const x = mix(start, end, t);
        const y = bend(x) + sign * (high ? 221 : -213) + 17 * Math.sin(19 * t + phi);
        const h = high ? 153 : 128;
        const shelves = 1 + 0.09 * Math.cos(15 * t + phi) + 0.07 * noise(seed + i + 59, t * 25, 1);
        const bites = 1 - 0.39 * Math.max(0, Math.sin(t * beads * TAU + phi)) ** 6;
        return [x, y, 0, h * taper(t, 0.25) * shelves * bites];
      });
      const wetland = { natural: 'wetland', tidal: 'yes' };
      if (high) {
        const tags = { ...wetland, wetland: 'saltmarsh', name: name + ' Marsh ' + (i + 1) };
        const f = survey('marsh' + i, 'flats', 'saltmarsh', mid(rows), tags, strip(rows));
        const fringes = [];
        for (const side of [-1, 1]) {
          const [x, y, , b] = rows[rows.length >> 1];
          fringes.push(
            survey(
              'marsh' + i + '/' + (side + 1) / 2,
              'flats',
              'marsh_edge',
              q(x, y + 0.78 * side * b),
              { ...tags, name: tags.name + ' · Tidal fringe' },
              strip(rows, side * 0.56, side),
              { inundation: 0.78 }
            )
          );
        }
        banks.push({ ...tidalBank(f, 'wetland', 0.017, 2.15), fringes });
        marshes.push(f);
      } else {
        const tags = { ...wetland, wetland: 'tidalflat', surface: 'mud', name: name + (i ? ' Flats' : ' Shoal') };
        const f = survey('flats' + i, 'flats', 'mudflat', mid(rows), tags, strip(rows), {
          inundation: i ? 0.43 : 0.31
        });
        banks.push(tidalBank(f, 'mud', 0.008, i ? 0.57 : 0.39));
        flats.push(f);
      }
    }
  }

  // Reject pinched passes and any shelf where an existing island
  // interrupts a mapped tidal creek, lagoon or exposed mud bank.
  const sea = f => f.p.every(a => basinField(w, ...a) < -0.00004);
  for (const f of [...flats, ...marshes, rock, estuary, lagoon, ...cuts]) if (!sea(f)) return null;
  if (throat.slice(1).some(a => basinField(w, ...a) >= 0)) return null;
  for (const f of [estuary, lagoon, ...channels])
    for (const a of f.p) if (banks.some(b => tidalGap(b, ...a) > -15)) return null;

  const marshArea = marshes.reduce((a, f) => a + Math.abs(area(f.p)), 0);
  const flatArea = flats.reduce((a, f) => a + Math.abs(area(f.p)), 0);
  const ha = n => (n / 1e4).toFixed(1) + ' ha';
  stop(
    estuary,
    marshes[0].focus,
    estuary.focus,
    'Follow the freshwater reach out between the salt marshes.',
    [
      ['River', name],
      ['River mouth', metres(mouth.width) + ' wide'],
      ['Tidal reach', km(length(main.p))],
      ['Salt marsh', ha(marshArea)]
    ],
    14.35
  );
  stop(
    lagoon,
    axis(spine)[103],
    lagoon.focus,
    'Look back across the sheltered shallows from the outer dune.',
    [
      ['Open water', ha(Math.abs(area(lagoon.p)))],
      ['Inlet', main.tags.name],
      ['Shelter', spit.tags.name],
      ['Water', 'Brackish']
    ],
    14.3
  );
  stop(
    spit,
    rock.focus,
    spit.focus,
    'See the hook from the tied island, then walk the sand neck to the mainland.',
    [
      ['Spit length', km(length(axis(spine)))],
      ['Tombolo length', km(length(axis(bar)))],
      ['Tied island', rock.tags.name],
      ['Rock summit', metres(26)]
    ],
    13.9
  );
  stop(
    flats[1],
    marshes[1].focus,
    flats[1].focus,
    'Watch the creeks fill the mudflats and reach the salt marsh at high tide.',
    [
      ['Exposed mud', ha(flatArea)],
      ['Tidal creeks', String(cuts.length)],
      ['Creek length', km(cuts.reduce((a, f) => a + length(f.p), 0))],
      ['High water', 'Marsh edges submerged']
    ],
    14.65
  );
  const box = pad(bounds(features.flatMap(f => f.p)), tidalReach);
  return {
    id,
    name: name + ' Estuary',
    source: mouth.id,
    seed,
    p,
    u,
    v,
    scale,
    box,
    features,
    stops,
    banks,
    channels,
    main,
    estuary,
    spit,
    neck,
    rock,
    lagoon,
    marshes,
    flats
  };
}

function findTidelands(w) {
  const delta = sedimentCoast(w),
    polder = lowlandFrame(w);
  for (const mouth of riverOutlets(w)) {
    if ((delta && dist(mouth.p, delta.p) < 40000) || (polder && dist(mouth.p, polder.c) < 22000)) continue;
    for (const bend of [0, -0.32, 0.32, -0.59, 0.59]) {
      const frame = tidalShelf(w, mouth, bend);
      if (!frame) continue;
      const site = buildTidelands(w, mouth, frame);
      if (site) return site;
    }
  }
  return null;
}
export function tidelands(w) {
  if (!w.drainage || !w.basin) return null;
  if (w._tidelands === undefined) w._tidelands = findTidelands(w);
  return w._tidelands;
}

function tidalRise(site, b, gap, x, y) {
  // The tied crag rolls up to a single summit. Smaller ribs of hard
  // rock give way to wind-rippled dune faces on both sandy arms.
  if (b.f === site.rock) {
    const [cx, cy] = site.rock.focus;
    const radius = Math.hypot(x - cx, y - cy);
    const ribs = noise(site.seed + 829, x / 35, y / 58);
    return Math.min(gap * b.slope, b.crest - Math.min(16, radius * (0.05 + 0.018 * ribs)));
  }
  const ridge = Math.min(b.crest, gap * b.slope);
  return (
    ridge * (1 + 0.13 * noise(site.seed + 111, x / 78, y / 93) + 0.043 * noise(site.seed + 708, x / 24, y / 16))
  );
}
function tidalSurface(site, x, y, raw, height, info) {
  let best = -tidalReach,
    rise = 0,
    land;
  for (const b of site.banks) {
    const gap = tidalGap(b, x, y);
    best = Math.max(best, gap);
    if (gap <= 0 || !height) continue;
    const h = tidalRise(site, b, gap, x, y);
    if (h > rise) {
      land = b;
      rise = h;
    }
  }
  if (info) {
    if (land) {
      const { f, fringes, cover } = land;
      const edge = fringes?.find(e => contains([x, y], e.p)) || f;
      // At both landward roots the old coastal slope can be higher
      // than the tapering deposit. Keep the approach walkable.
      if (
        cover === 'sand' &&
        raw > rise &&
        (x - site.p[0]) * site.u[0] + (y - site.p[1]) * site.u[1] < 840 * site.scale
      )
        rise = raw;
      return { code: f.waterscape.code, height: rise, water: null, cover, inundation: edge.waterscape.inundation };
    }
    const dx = x - site.p[0],
      dy = y - site.p[1];
    const a = (dx * site.u[0] + dy * site.u[1]) / site.scale,
      b = (dx * site.v[0] + dy * site.v[1]) / site.scale;
    // Only control the surveyed marine wedge. Leave adjoining mainland,
    // the river upstream and the exposed shelf to ordinary terrain.
    if (a <= 0 || a > 3481 || Math.abs(b) > tidalWidth(a)) return null;
    if (a < 440 && a > 50 && !contains([x, y], site.estuary.p)) return null;
    const code = a < 1550 ? (Math.abs(b) < 206 ? 'estuary' : 'flats') : 'lagoon';
    const depth = mix(mix(3.6, 0.96, clamp((Math.abs(b) - 130) / 180)), 1.75, clamp((a - 1370) / 380));
    return { code, height: 0, water: 'sea', cover: 'water', depth: depth * clamp(-best / 130, 0.12, 1) };
  }
  if (best <= -tidalReach) return raw;
  if (height && land) return Math.max(raw, rise);
  const shore = Math.min(0.009, best / 28500);
  return mix(raw, Math.max(raw, shore), clamp((best + tidalReach) / 52));
}
export function tidalMargin(w, x, y, raw, height = false) {
  if (x * x + y * y > 1200000 ** 2) return raw;
  const site = tidelands(w);
  if (!site || x < site.box[0] || y < site.box[1] || x > site.box[2] || y > site.box[3]) return raw;
  return tidalSurface(site, x, y, raw, height, false);
}
export function tidalSample(site, x, y, base) {
  if (!site || !inside([x, y], site.box)) return null;
  return tidalSurface(site, x, y, base, true, true);
}
