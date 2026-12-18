// Fine mountain catchments. The coarse river graph supplies actual outlet
// vertices. A shared, perturbed triangular mesh supplies upslope area. A
// least-cost flood grows from the outlets, then runoff accumulates in reverse.
import { dist, dist2, gridHash, roll, mix, clamp, centerBox, bounds, Grid, line, lerp, point, intersection } from './math.js';
import { Heap } from './path.js';
import { climatePoint, passHeight, cascadeName } from './relief.js';
import { parentMaterial, permeability } from './material.js';
import { languageAt, languages } from './languages.js';
import { continentalField } from './geography.js';
import { bedrockFall, fallExtent } from './falls.js';

export const tributaryRadius = 15500;
const pitch = 310,
  rowStep = pitch * Math.sqrt(0.75);
const areaKm = pitch * rowStep * 1e-6;
const offsets = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [1, -1],
  [0, 1],
  [1, 1]
];
// A long edge of the perturbed mesh can straddle a river with one
// endpoint just beyond the ordinary mouth search. If its route would
// cross the trunk to join a mouth on the far bank, drain to the nearest
// surveyed vertex at the crossing before accumulating any runoff.
function oppositeBank(from, next) {
  const root = next.to;
  if (!root.id) return null;
  const path = root.channel;
  for (const step of [-1, 1]) {
    for (let i = root.k, j = i + step; j >= 0 && j <= root.last; i = j, j += step) {
      const a = path[i].p, b = path[j].p;
      if (dist2(next.p, a) > (pitch * 1.6) ** 2) break;
      const hit = intersection(from.p, next.p, a, b);
      if (!hit) continue;
      const k = clamp(hit.u < 0.5 ? i : j, 1, root.last - 1);
      const q = path[k];
      if (from.h < q.elevation + 1) return null;
      return { ...root, k, p: q.p, z: q.elevation, width: q.width };
    }
  }
  return null;
}

function tributaryMesh(w, n, peers, sources, lakes) {
  const mouthRadius = pitch * 1.12;
  const outlets = new Grid(650);
  const flood = new Heap();
  const radius = tributaryRadius;
  const x0 = Math.floor((n.p[0] - radius) / pitch) - 1,
    x1 = Math.ceil((n.p[0] + radius) / pitch) + 1;
  const y0 = Math.floor((n.p[1] - radius) / rowStep) - 1,
    y1 = Math.ceil((n.p[1] + radius) / rowStep) + 1;
  const stride = x1 - x0 + 1,
    cells = new Array((y1 - y0 + 1) * stride);
  // Only sample material and sub-grid relief for points the flood reaches.
  // The search starts at every mouth, in the same order as the full mesh.
  function sample(k) {
    if (cells[k] !== undefined) return cells[k];
    cells[k] = null;
    const i = x0 + (k % stride),
      j = y0 + Math.floor(k / stride);
    if (i <= x0 || j <= y0 || i >= x1 || j >= y1) return null;
    const s = gridHash(w.s + 35072, i, j);
    const p = [pitch * (i + (j & 1) * 0.5 + (roll(s, 1) - 0.5) * 0.38), rowStep * (j + (roll(s, 2) - 0.5) * 0.38)];
    const d2 = dist2(p, n.p);
    if (d2 > radius ** 2 || peers.some(t => dist2(p, t.p) < d2)) return null;
    if (lakes.some(t => dist2(p, t.centre) < (t.radius + pitch) ** 2)) return null;
    const a = climatePoint(w, ...p, {});
    if (a.height < 160 || a.wet < 0.3 || continentalField(w, ...p) < 0.023) return null;
    const h = passHeight(w, p, true, true, a.height);
    if (h < 150) return null;
    const rock = parentMaterial(w, ...p, h);
    const coefficient = clamp(1.26 - permeability(rock), 0.42, 0.93);
    const local = areaKm * coefficient * clamp((a.wet - 0.19) * 1.54) * clamp((a.heat + 0.09) * 6);
    return (cells[k] = { p, s, k, odd: j & 1, h, runoff: local, cost: Infinity, done: false });
  }
  const roots = new Set();
  for (const r of sources) {
    for (let i = 0; i < r.points.length; i++) {
      const a = r.points[i];
      if (dist2(a.p, n.p) >= (radius + mouthRadius) ** 2) continue;
      const o = { p: a.p, z: a.elevation, id: r.id, k: i, last: r.points.length - 1, width: a.width, channel: r.points };
      outlets.add(centerBox(a.p, mouthRadius), o);
      const j0 = Math.max(y0 + 1, Math.ceil((o.p[1] - mouthRadius) / rowStep - 0.19));
      const j1 = Math.min(y1 - 1, Math.floor((o.p[1] + mouthRadius) / rowStep + 0.19));
      for (let j = j0; j <= j1; j++) {
        const mid = o.p[0] / pitch - (j & 1) * 0.5;
        const i0 = Math.max(x0 + 1, Math.ceil(mid - mouthRadius / pitch - 0.19));
        const i1 = Math.min(x1 - 1, Math.floor(mid + mouthRadius / pitch + 0.19));
        for (let i = i0; i <= i1; i++) roots.add((j - y0) * stride + i - x0);
      }
    }
  }
  for (const k of [...roots].sort((a, b) => a - b)) {
    const v = sample(k);
    if (!v) continue;
    const { p, h } = v;
    let root,
      mind2 = mouthRadius ** 2;
    outlets.each([p[0], p[1], p[0], p[1]], list => {
      for (const o of list) {
        const q = dist2(p, o.p);
        if (q < mind2) {
          root = o;
          mind2 = q;
        }
      }
    });
    if (root) {
      const gap = Math.sqrt(mind2);
      if (root.k === 0 || root.k === root.last || gap < root.width * 0.65 + 58 || h < root.z + 1) {
        cells[k] = null;
        continue;
      }
      v.to = root;
      v.z = Math.min(root.z + gap * 0.34, Math.max(root.z + gap * 0.001, h - 13));
      v.cost = gap;
      flood.put(v, v.cost);
    }
  }
  const ordered = [];
  while (flood.items.length) {
    const q = flood.pop();
    if (q.done) continue;
    q.done = true;
    ordered.push(q);
    for (const [dx, dy] of offsets) {
      const v = sample(q.k + dx + dy * stride - (dy && !q.odd ? 1 : 0));
      if (!v || v.done || v.to?.id) continue;
      const length = dist(v.p, q.p);
      const rise = v.h - q.h;
      const reverse = Math.max(0, -rise);
      // Prefer the hollows. Crossing a local divide is expensive. Never
      // send discharge uphill or raise a channel far above its own terrain.
      if (v.h < q.z + 1) continue;
      const price = length * (1 + 0.38 * roll(v.s, 5)) + reverse * (8 + reverse * 0.38);
      const cost = q.cost + price;
      if (cost >= v.cost) continue;
      const direct = oppositeBank(v, q);
      const target = direct || q;
      const run = direct ? dist(v.p, target.p) : length;
      v.to = target;
      v.z = Math.max(target.z + run * 0.001, Math.min(v.h - 17, target.z + run * 0.34));
      v.cost = direct ? run : cost;
      flood.put(v, v.cost);
    }
  }
  return ordered;
}

// A fall spends part of an existing drop at a local bedrock step.
// Keep both the lip and the foot as surveyed vertices in the watercourse.
function rockStep(w, node, path, z, names, width) {
  if (node.runoff < 1.28) return null;
  let best;
  for (let i = 1; i < path.length; i++) {
    const p = path[i - 1],
      q = path[i],
      l = dist(p, q),
      drop = z[i - 1] - z[i];
    if (l < 100 || drop < 23 || drop < l * 0.11) continue;
    // Compare both sides of a narrow ledge in the unmodified relief.
    for (let k = 0; k < 3; k++) {
      const t = 0.32 + 0.18 * k;
      const above = passHeight(w, lerp(p, q, t - 18 / l), true, true);
      const below = passHeight(w, lerp(p, q, t + 18 / l), true, true);
      const fall = Math.floor(Math.min(drop * 0.52, above - below));
      if (fall < 12 || (best && fall <= best.fall)) continue;
      const level = z[i - 1] - (drop - fall) * t;
      if (above < level - 2 || below < level - fall - 2 || above > level + 95) continue;
      const rock = parentMaterial(w, ...lerp(p, q, t), level);
      if (!['granite', 'basalt', 'sandstone'].includes(rock)) continue;
      best = { fall, i, t, p, q, rock, drop };
    }
  }
  if (!best) return null;
  const { fall, i, t, p, q, rock, drop } = best;
  const lip = lerp(p, q, t),
    level = z[i - 1] - (drop - fall) * t;
  const profile = bedrockFall(w, lip, q, level, fall, rock, width);
  const { foot, steps, pool, tail } = profile;
  const benches = steps.slice(1, -1).map(s => lerp(lip, foot, s[0] / steps.at(-1)[0]));
  // The pool's outflow is four millimetres below its inlet. This preserves
  // the strictly downhill invariant even on the quiet surface of the pool.
  path.splice(i, 0, lip, ...benches, foot, lerp(foot, pool, 2));
  z.splice(i, 0, ...steps.map(s => s[1]), tail - 0.004);
  const k = languageAt(w, lip),
    lang = languages[k].code;
  let name = cascadeName(lang, node.s);
  for (let j = 1; names.has(name) && j <= 24; j++) name = cascadeName(lang, gridHash(node.s, j, 36));
  names.add(name);
  return point(
    node.key + '/fall',
    lip,
    {
      waterway: 'waterfall',
      height: String(fall),
      name,
      ['name:' + lang]: name,
      'waterfall:type': profile.type,
      width: profile.width.toFixed(1)
    },
    { detail: fall >= 17 ? 11 : 12, channel: node.key, fall: profile, box: fallExtent(profile) }
  );
}

// On longer slopes compare the two sides of the raw drainage path.
// Carry the lower side into the mapped channel while keeping the mouth,
// junctions and short ledges exact. Use the same ridge field as passHeight.
function followHollow(w, path, heights, joinsRiver) {
  const p = [path[0]],
    elevations = [heights[0]];
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1],
      b = path[i],
      l = dist(a, b),
      h = (heights[i - 1] + heights[i]) * 0.5;
    if (l > 126 && h > 745 && (!joinsRiver || i < path.length - 1)) {
      const mid = lerp(a, b, 0.5);
      const spread = Math.min(24, l * 0.078),
        x = ((a[1] - b[1]) * spread) / l,
        y = ((b[0] - a[0]) * spread) / l;
      const left = passHeight(w, [mid[0] + x, mid[1] + y], true, false, h);
      const right = passHeight(w, [mid[0] - x, mid[1] - y], true, false, h);
      const shift = (right - left) / (7 + Math.abs(right - left));
      if (Math.abs(shift) * spread > 1.25) {
        for (const t of [0.26, 0.5, 0.74]) {
          const q = lerp(a, b, t),
            offset = shift * (t === 0.5 ? 1 : 0.56);
          p.push([q[0] + x * offset, q[1] + y * offset]);
          elevations.push(mix(heights[i - 1], heights[i], t));
        }
      }
    }
    p.push(b);
    elevations.push(heights[i]);
  }
  return { p, elevations };
}

function brookCourse(w, first, names) {
  const sequence = [first];
  let to = first.to;
  while (!to.id && to.feeders?.length === 1) {
    sequence.push(to);
    to = to.to;
  }
  sequence.push(to);
  const path = [],
    heights = [];
  // Smooth the turns within the incident triangle. Keep confluences and
  // outlet vertices exact in both geometry and elevation.
  function sample(a, b, t) {
    path.push(lerp(a.p, b.p, t));
    heights.push(mix(a.z, b.z, t));
  }
  path.push(first.p);
  heights.push(first.z);
  for (let i = 1; i + 1 < sequence.length; i++) {
    const a = sequence[i - 1],
      v = sequence[i],
      b = sequence[i + 1];
    sample(a, v, 0.79);
    sample(v, b, 0.21);
  }
  path.push(to.p);
  heights.push(to.z);
  const width = Math.max(1, Math.min(8, Math.sqrt(first.runoff) * 1.57));
  const waterfall = rockStep(w, first, path, heights, names, width);
  const { p, elevations } = followHollow(w, path, heights, !!to.id);
  const lip = waterfall ? p.indexOf(waterfall.p[0]) : -1;
  const widths = p.map(() => width);
  if (waterfall)
    waterfall.fall.steps.forEach((s, i) => {
      widths[lip + i] = s[2];
    });
  const tags = { waterway: 'stream', width: String(Math.round(width)) };
  const drainsTo = to.id || to.key;
  const joinIndex = to.id ? to.k : 0;
  const f = line(first.key, p, tags, {
    drainsTo,
    joinIndex,
    width,
    widths,
    ...(waterfall ? { cataract: waterfall.fall } : {}),
    runoff: first.runoff * 0.004,
    detail: first.runoff < 0.46 ? 12 : 11
  });
  return { f, elevations, feeders: [], waterfall, lip };
}
export function makeTributaries(w, n, peers, sources, lakes) {
  const ordered = tributaryMesh(w, n, peers, sources, lakes);

  for (let k = ordered.length - 1; k >= 0; k--) {
    const v = ordered[k];
    if (!v.to.id) v.to.runoff += v.runoff;
    if (v.runoff < 0.22) continue;
    if (!v.to.id) (v.to.feeders ??= []).push(v);
  }
  const courses = [];
  for (const v of ordered) {
    if (v.runoff < 0.22) continue;
    if (v.feeders?.length === 1) continue;
    v.key = 'brook/' + n.i + '/' + n.j + '/' + v.k;
  }
  const names = new Set();
  for (const v of ordered) if (v.key) courses.push(brookCourse(w, v, names));
  return courses;
}

// A plan only indexes its own catchment. Each outlet records a surveyed
// vertex of the receiving channel. Upstream records inherit its basin.
export function indexTributaries(records) {
  const byId = new Map(),
    index = new Grid(440);
  for (const record of records) {
    const { f, elevations } = record;
    byId.set(f.id, record);
    const next = byId.get(f.drainsTo);
    if (next) next.feeders.push(f.id);
    record.receiver = next?.receiver || f.drainsTo;
    for (let i = 1; i < f.p.length; i++) {
      const p = f.p[i - 1],
        q = f.p[i];
      const pool = f.cataract && i === record.lip + f.cataract.steps.length ? f.cataract : null;
      const box = pool ? centerBox(pool.pool, pool.radius) : bounds([p, q]);
      index.add(box, {
        p,
        q,
        a: elevations[i - 1],
        b: elevations[i],
        width: f.widths[i - 1],
        endWidth: f.widths[i],
        id: f.id,
        pool
      });
    }
  }
  for (const record of records)
    record.feeders.sort((a, b) => byId.get(b).f.runoff - byId.get(a).f.runoff || (a < b ? -1 : a > b ? 1 : 0));
  return { records, byId, index };
}

export function visitTributaries(plan, p, range, consider) {
  if (!plan.records.length) return;
  const radius = range + 10;
  plan.index.each(centerBox(p, radius), cell => {
    for (const s of cell) {
      if (s.pool) {
        const gap = dist(p, s.pool.pool) - s.pool.radius;
        if (gap <= range) consider(gap, gap, s.pool.tail, 'stream', s.id, null, range);
      }
      const dx = s.q[0] - s.p[0],
        dy = s.q[1] - s.p[1];
      const t = clamp(((p[0] - s.p[0]) * dx + (p[1] - s.p[1]) * dy) / (dx * dx + dy * dy || 1));
      const d2 = (s.p[0] + dx * t - p[0]) ** 2 + (s.p[1] + dy * t - p[1]) ** 2;
      if (d2 > radius ** 2) continue;
      const gap = Math.sqrt(d2),
        bankDistance = gap - mix(s.width, s.endWidth, t) * 0.5;
      if (bankDistance <= range) consider(gap, bankDistance, mix(s.a, s.b, t), 'stream', s.id, null, range);
    }
  });
}
