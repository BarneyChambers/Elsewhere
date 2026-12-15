// A terminal reach supplies sediment. The fan grows into the original
// ocean, then alongshore drift builds a separate, broken sand barrier.
// All dry land here belongs to the analytic coast and to its sea sheets.
import {
  TAU,
  add,
  normal,
  dir,
  dist,
  dot,
  clamp,
  mix,
  random,
  noise,
  line,
  point,
  polygon,
  bounds,
  pad,
  inside,
  length,
  segDist2
} from './math.js';
import { riverOutlets } from './drainage.js';
import { basinField } from './geography.js';

function shelfFor(w, mouth) {
  let best = 0,
    frame;
  const { p } = mouth;
  for (let k = 0; k < 18; k++) {
    const u = dir((k * TAU) / 18),
      v = normal(u),
      alignment = dot(u, mouth.u);
    if (alignment < -0.3) continue;
    let reach = 0;
    for (const d of [350, 760, 1250, 1920, 2690, 3550, 4520, 5600, 7170, 8880]) {
      const a = add(p, u, d);
      if ([0, -0.83, 0.83, -0.39, 0.39].some(q => basinField(w, ...add(a, v, d * q)) > -0.0012)) break;
      reach = d;
    }
    if (reach < 4520) continue;
    const score = reach * (1 + 0.3 * alignment);
    if (score <= best) continue;
    best = score;
    frame = { u, v, reach };
  }
  return frame;
}
function buildShelf(w, mouth, frame) {
  const { u, v, reach } = frame,
    { p, seed, name, runoff } = mouth;
  const id = mouth.id.replace('river/', 'delta/'),
    r = random(seed + 90803);
  const span = Math.min(reach * 0.645, 2540 + Math.sqrt(runoff) * 531) * r(0.91, 1.02);
  const q = (x, y) => [p[0] + x * u[0] + y * v[0], p[1] + x * u[1] + y * v[1]];
  const count = r.int(4, 6),
    n = Math.ceil(span / 43);
  const phase = r(-1, 1),
    spread = r(0.518, 0.676),
    skew = r(-0.089, 0.089);
  const deposits = [],
    arms = [],
    features = [];
  const meta = (kind, extra = {}) => ({ kind, id, name, source: mouth.id, ...extra });
  // Preserve ordering between branches even where the entire fan bends.
  // Vary flow by branch. The branch shares add up to the source discharge.
  const middle = count >> 1,
    weights = Array.from({ length: count }, (_, k) => (k === middle ? 1.8 : r(0.54, 1.28)));
  const total = weights.reduce((a, b) => a + b);
  const branches = weights.map((weight, k) => {
    const path = [],
      samples = [],
      f = (k / (count - 1)) * 2 - 1;
    const fraction = weight / total;
    const width = Math.round(clamp(mouth.width * 1.73 * Math.sqrt(fraction), 36, 132));
    for (let i = 0; i <= n; i++) {
      const t = i / n,
        x = span * t;
      const centre = skew + 0.057 * Math.sin(9 * t + phase) + 0.021 * Math.sin(19 * t - 2 * phase);
      const offset = spread * f + 0.045 * Math.sin(7 * t + k * 3) + 0.016 * Math.sin(17 * t + k);
      const y = x * (centre + offset);
      samples.push(y);
      path.push(i ? q(x, y) : p);
    }
    const ref = String.fromCharCode(65 + k),
      title = name + ' · ' + ref;
    const way = line(
      id + '/' + ref,
      path,
      { name: title, waterway: 'river', tidal: 'yes', distributary: 'yes', width: String(width) },
      {
        detail: k === middle ? 4 : 10,
        width,
        widths: path.map(() => width),
        runoff: runoff * fraction,
        drainsTo: null,
        delta: meta('branch', { ref, fraction })
      }
    );
    arms.push(way);
    features.push(way);
    return { samples, width };
  });
  // Allocate rounding remainders once so whole percentages shown in
  // either client still add up to 100. Runoff retains full precision.
  let remainder = 100;
  for (const { delta } of arms) {
    delta.percent = Math.floor(100 * delta.fraction);
    remainder -= delta.percent;
  }
  const residual = f => 100 * f.delta.fraction - f.delta.percent;
  for (const f of arms
    .slice()
    .sort((a, b) => residual(b) - residual(a))
    .slice(0, remainder))
    f.delta.percent++;
  // Each row is a measured section [station, centre, half-width]. The
  // coast function, habitat bands and chart all use this same survey.
  function deposit(rows, barrier, index) {
    if (rows.length < 5) return;
    const shape = (scale, shift = 0) => {
      const side = sign =>
        rows.map(([s, c, r]) =>
          barrier ? q(c + r * (shift + scale * sign), s) : q(s, c + r * (shift + scale * sign))
        );
      return side(-1).concat(side(1).slice(1, -1).reverse());
    };
    const primary = barrier ? 'barrier' : 'marsh';
    const key = id + '/' + primary + index;
    const centre = rows.reduce((a, b) => (a[2] > b[2] ? a : b)),
      anchor = barrier ? q(centre[1], centre[0]) : q(centre[0], centre[1]);
    const extent = rows.at(-1)[0] - rows[0][0];
    const label = name + (barrier ? ' Sands ' : ' Marsh ') + index;
    const tags = barrier
      ? { natural: 'beach', surface: 'sand' }
      : { natural: 'wetland', wetland: 'saltmarsh', tidal: 'yes' };
    const land = polygon(
      key,
      shape(0.97),
      { ...tags, name: label, place: 'islet' },
      {
        detail: 11,
        focus: anchor,
        delta: meta(primary, { span: extent, anchor })
      }
    );
    deposits.push({ rows, barrier, land, range: pad(land.box, 260) });
    features.push(land);
    const core = barrier ? { natural: 'sand', sand: 'dune' } : { natural: 'grassland' };
    features.push(
      polygon(key + '/ridge', shape(barrier ? 0.48 : 0.41, barrier ? 0.2 : 0.09), core, {
        detail: 12,
        focus: anchor,
        delta: meta(barrier ? 'dune' : 'levee', { span: extent, anchor })
      })
    );
  }
  for (let k = 1; k < count; k++) {
    const a = branches[k - 1],
      b = branches[k],
      rows = [];
    const end = Math.floor(r(0.74, 0.97) * n),
      len = r(3.8, 7);
    // Local creeks eat into one bank at a time. Keep the opposing bank
    // and the channel clearance intact. The same setbacks carve the
    // analytic height field, habitat bands and sea polygons.
    const backwaters = random(seed + 91249 + k);
    const creeks = Array.from({ length: backwaters.int(4, 7) }, () => ({
      centre: backwaters(0.31, 0.98) * end,
      reach: backwaters(0.22, 0.72),
      spread: backwaters(0.86, 2.65),
      bank: backwaters() < 0.5 ? 1 : -1
    }));
    for (let i = 1; i <= end; i++) {
      const lo = a.samples[i] + Math.max(44, a.width * 0.88),
        hi = b.samples[i] - Math.max(44, b.width * 0.88);
      if (hi - lo < 15 && !rows.length) continue;
      const limit = Math.min(1, Math.sqrt(rows.length * 0.51), Math.sqrt((end - i) / len));
      const half = Math.max(0, (hi - lo) * 0.5) * limit;
      let left = 0,
        right = 0;
      for (const c of creeks) {
        const cut = c.reach * Math.exp(-(((i - c.centre) / c.spread) ** 2));
        if (c.bank < 0) left = Math.max(left, cut);
        else right = Math.max(right, cut);
      }
      const bank = (offset, depth) =>
        half *
        (1 - depth) *
        clamp(0.94 + 0.15 * noise(seed + offset, i / 4, k) + 0.066 * noise(seed - offset, i / 1.63, k), 0.68, 1);
      const aWidth = bank(23, left),
        bWidth = bank(47, right);
      rows.push([(span * i) / n, (lo + hi + bWidth - aWidth) * 0.5, (aWidth + bWidth) * 0.5]);
    }
    deposit(rows, false, k);
  }
  // The shelf-facing beach is convex. Cuts divide the sandy ridge into
  // separate islands and leave both the lagoon and the estuary tidal.
  const first = r(-0.53, -0.23),
    second = r(0.12, 0.52);
  const cuts = [
    [-1.02, first - 0.042],
    [first + 0.042, second - 0.047],
    [second + 0.047, 1.02]
  ];
  for (const [k, [a, b]] of cuts.entries()) {
    const rows = [],
      steps = Math.ceil(((b - a) * span) / 38),
      aspect = r(0.031, 0.047);
    for (let j = 0; j <= steps; j++) {
      const t = j / steps,
        z = mix(a, b, t);
      const x = span * (1.42 - 0.215 * z * z + 0.047 * Math.sin(4 * z + phase) + 0.011 * Math.sin(15 * z + phase));
      const width = span * aspect * (1 + 0.19 * Math.sin(z * 21 + phase) + 0.19 * noise(seed + 327, z * 13, 3));
      rows.push([z * span, x, width * Math.sqrt(clamp(Math.min(j, steps - j) / 6))]);
    }
    deposit(rows, true, k + 1);
  }
  if (deposits.length !== count + 2) return null;
  // No existing island, spit or opposite bank may close an outlet.
  const wet = a => basinField(w, ...a) < -0.00045;
  for (const f of arms) if (f.p.some((a, i) => i && !wet(a))) return null;
  for (const d of deposits) {
    if (d.land.p.some(a => !wet(a))) return null;
    for (let i = 0; i < d.rows.length; i += 4) {
      const [s, c] = d.rows[i];
      if (!wet(d.barrier ? q(c, s) : q(s, c))) return null;
    }
  }
  const apex = point(
    id,
    p,
    { name: name + ' Delta', place: 'locality', landform: 'delta' },
    { detail: 10, delta: meta('delta') }
  );
  const lagoon = point(
    id + '/lagoon',
    q(1.135 * span, 0.046 * span),
    { name: name + ' Lagoon', natural: 'bay', bay: 'lagoon', tidal: 'yes' },
    {
      detail: 11,
      delta: meta('lagoon')
    }
  );
  features.push(apex, lagoon);
  const box = pad(bounds(features.flatMap(f => f.p)), 350);
  return {
    id,
    name,
    p,
    u,
    v,
    box,
    span,
    source: mouth.id,
    rank: mouth.rank,
    runoff,
    arms,
    main: arms[middle],
    features,
    deposits,
    apex,
    lagoon
  };
}
function findShelf(w) {
  for (const mouth of riverOutlets(w)) {
    const frame = shelfFor(w, mouth);
    if (!frame) continue;
    const shelf = buildShelf(w, mouth, frame);
    if (shelf) return shelf;
  }
  return null;
}
export function sedimentCoast(w) {
  if (!w.drainage || !w.basin) return null;
  if (w._sediment === undefined) w._sediment = findShelf(w);
  return w._sediment;
}
function nearbyShelf(w, x, y) {
  // The bounded survey covers the founding basin and its neighbours.
  if (x * x + y * y > 1160000 ** 2) return null;
  const k = sedimentCoast(w);
  if (k && x >= k.box[0] && y >= k.box[1] && x <= k.box[2] && y <= k.box[3]) return k;
  return null;
}
function depositDistance(rows, s, c) {
  const [a] = rows[0],
    last = rows.length - 1,
    [b] = rows[last];
  if (s <= a) return -Math.hypot(s - a, c - rows[0][1]);
  if (s >= b) return -Math.hypot(s - b, c - rows[last][1]);
  const t = ((s - a) / (b - a)) * last,
    i = Math.min(last - 1, Math.floor(t)),
    m = rows[i],
    n = rows[i + 1];
  return mix(m[2], n[2], t - i) - Math.abs(c - mix(m[1], n[1], t - i));
}
function sedimentSample(w, x, y, raw, height, info) {
  const site = nearbyShelf(w, x, y);
  if (!site) return raw;
  const dx = x - site.p[0],
    dy = y - site.p[1];
  const a = site.u[0] * dx + site.u[1] * dy,
    b = site.v[0] * dx + site.v[1] * dy;
  let best = -210,
    land;
  for (const d of site.deposits) {
    if (x < d.range[0] || x > d.range[2] || y < d.range[1] || y > d.range[3]) continue;
    const gap = d.barrier ? depositDistance(d.rows, b, a) : depositDistance(d.rows, a, b);
    if (gap > best) {
      best = gap;
      land = d;
    }
  }
  if (!land) return raw;
  if (info && best > 0) {
    info.delta = site.id;
    info.landform = land.barrier ? 'barrier island' : 'delta';
    info.cover = land.barrier ? (best > 65 ? 'sand' : 'beach') : best > 125 ? 'grassland' : 'wetland';
  }
  if (best > 0 && height) {
    const crest = land.barrier
      ? 8.9 + 2.9 * noise(w.s + 928, x / 182, y / 182)
      : 3.3 + 1.22 * noise(w.s + 163, x / 238, y / 238);
    return Math.min(crest, best * (land.barrier ? 0.069 : 0.032));
  }
  // Keep shallow fields below the settlement threshold. Approach zero
  // continuously on both sides so the shore interpolator finds the rim.
  const m = Math.max(raw, Math.min(0.009, best / 28500));
  return best < -160 ? mix(raw, m, (best + 210) / 50) : m;
}
export function sedimentMargin(w, x, y, raw, height = false) {
  return raw >= 0 ? raw : sedimentSample(w, x, y, raw, height);
}
export function depositAt(w, x, y) {
  const k = nearbyShelf(w, x, y);
  if (!k) return null;
  const result = {};
  sedimentSample(w, x, y, -1, true, result);
  return result.delta ? result : null;
}
export function distributaryAt(w, x, y, margin = 180) {
  const site = nearbyShelf(w, x, y);
  if (!site) return null;
  const p = [x, y];
  let selected = null,
    best = Infinity;
  for (const f of site.arms) {
    if (!inside(p, pad(f.box, margin + 72))) continue;
    let d = Infinity;
    for (let i = 1; i < f.p.length; i++) d = Math.min(d, segDist2(p, f.p[i - 1], f.p[i]));
    const bankDistance = Math.sqrt(d) - f.width / 2;
    if (bankDistance > margin || bankDistance >= best || dist(p, f.p.at(-1)) < 8) continue;
    best = bankDistance;
    selected = {
      water: 'river',
      bankDistance,
      name: f.tags.name,
      id: f.id,
      width: f.width,
      tidal: true,
      elevation: 0,
      intermittent: false
    };
  }
  return selected;
}
export function distributaryProfile(w, id) {
  const site = sedimentCoast(w);
  const f = site?.arms.find(g => g.id === id);
  if (!f) return null;
  let metres = 0;
  const points = f.p.map((p, i) => {
    if (i) metres += dist(f.p[i - 1], p);
    return { p: p.slice(), metres, elevation: 0, width: f.width };
  });
  return {
    id,
    name: f.tags.name,
    water: 'river',
    intermittent: false,
    tidal: true,
    upstream: [site.source],
    drainsTo: null,
    runoff: f.runoff,
    points,
    metres,
    fall: 0
  };
}
export function coastalDestinations(w) {
  const s = sedimentCoast(w);
  if (!s) return [];
  const list = [];
  function addPlace(f, description, z, icon = 'water') {
    list.push({
      group: 'Delta and barrier coast',
      name: f.tags.name,
      description,
      z,
      icon,
      p: f.focus || f.p[0],
      feature: f
    });
  }
  addPlace(s.apex, s.arms.length + ' distributaries from one river', 12.6);
  addPlace(
    { ...s.main, focus: s.main.p[s.main.p.length >> 1] },
    'Main outlet · ' + (length(s.main.p) / 1000).toFixed(1) + ' km to the lagoon',
    13.3
  );
  const flats = s.deposits.filter(d => !d.barrier).sort((a, b) => b.rows.length - a.rows.length)[0];
  addPlace(flats.land, 'Sediment island · salt marsh and levee', 14.2, 'tree');
  addPlace(s.lagoon, 'Tidal lagoon · sheltered by sand islands', 12.9);
  const beach = s.deposits.filter(d => d.barrier).sort((a, b) => b.rows.length - a.rows.length)[0];
  addPlace(beach.land, 'Barrier island · beach and dune ridge', 14.5);
  return list;
}
