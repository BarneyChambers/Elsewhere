// A roof is a closed, locally lofted band of rock. The heightfield below
// can rise into it. This gives two traversable surfaces and a true void
// without a sparse global voxel grid. Coordinates here stay in metres.
import { clamp, mix, noise, roll } from './math.js';
import { formPoint, formLocal, formMaterial, ramp01, mound, windowed } from './landform-math.js';

const vaultCache = new WeakMap();

function vaultSection(s, u) {
  const { volume: g, model: id, phase, seed } = s;
  const t = clamp(u / g.half, -1, 1);
  const turn = (id === 'vadose-passage' ? 1.47 : id === 'adit' ? 0 : id === 'rock-arch' ? 0.11 : 0.67) * g.radius;
  const wander = turn * (0.57 * Math.sin(t * 3.48) + 0.27 * (Math.sin(7.8 * t + phase) - Math.sin(phase)));
  const channel = g.blind ? 0 : turn * 0.136 * noise(seed + 92, u / 22, 0);
  const middle = wander + channel;
  const pocket =
    id === 'cave-chamber'
      ? 1.67 * mound(t / 0.53) + 0.35 * mound((t + 0.63) / 0.16)
      : id === 'collapse-chamber'
        ? 1.04 * mound((t + 0.06) / 0.72)
        : id === 'vertical-shaft'
          ? 0.25 * mound(t / 0.33)
          : id === 'solution-cave'
            ? 0.44 * mound(t / 0.88)
            : 0;
  const width =
    g.radius *
    (1 + pocket + (g.blind ? 0 : 0.102 * noise(seed + 93, u / 23, 0) + 0.031 * Math.sin(u * 0.67 + phase)));
  const crown = g.crown * (g.blind ? 1 : 1 + 0.19 * pocket + 0.08 * noise(seed + 94, u / 24, 0));
  return { u, middle, width, crown };
}

// A regular table of stations in u with non-uniform widths in v. Floor
// and roof queries share the interpolated boundaries between stations.
function vaultTable(s) {
  let table = vaultCache.get(s);
  if (!table) {
    const g = s.volume;
    const rows = Array.from({ length: g.rows + 1 }, (_, i) => vaultSection(s, g.half * ((2 * i) / g.rows - 1)));
    table = { rows };
    vaultCache.set(s, table);
  }
  return table;
}
function vaultFrame(s, u) {
  const { half, rows } = s.volume;
  if (Math.abs(u) > half) return vaultSection(s, u);
  const k = (u / half + 1) * rows * 0.5,
    i = clamp(Math.floor(k), 0, rows - 1),
    t = k - i;
  const stations = vaultTable(s).rows;
  const a = stations[i],
    b = stations[i + 1];
  return {
    u,
    i,
    t,
    a,
    b,
    middle: mix(a.middle, b.middle, t),
    width: mix(a.width, b.width, t),
    crown: mix(a.crown, b.crown, t)
  };
}

function channelGrade(s, u) {
  const g = s.volume;
  return s.level - 0.15 * g.height - u * g.gradient;
}

function crownLevel(s, u, v, d, frame) {
  const { model: id, seed, volume: g } = s;
  if (g.blind) return channelGrade(s, u) + 4 + 0.88 * Math.sqrt(clamp(1 - d * d));
  const circle = Math.sqrt(clamp(1 - (d * 1.18) ** 2));
  const vault =
    id === 'vadose-passage'
      ? 1 - 0.055 * Math.abs(d)
      : id === 'keyhole-passage'
        ? 0.72 + 0.28 * circle
        : id === 'lava-tube'
          ? 0.58 + 0.42 * circle
          : id === 'rock-arch'
            ? 0.19 + 0.81 * circle
            : id === 'natural-bridge'
              ? 0.42 + 0.58 * circle
              : 0.41 + 0.59 * circle;
  const undulation =
    (id === 'vadose-passage' ? 0.17 : 0.56) * noise(seed + 95, u / 6.1, v / 5.7) +
    0.16 * noise(seed + 96, u / 1.92, v / 1.71);
  return channelGrade(s, u) + frame.crown * vault + undulation;
}

function capLevel(s, u, v, d, frame) {
  const { model: id, volume: g, seed } = s;
  const knoll =
    id === 'rock-arch'
      ? 0.72 + 0.32 * Math.sqrt(clamp(1 - 0.93 * d * d))
      : id === 'lava-tube'
        ? 0.66 + 0.15 * mound(d)
        : id === 'vertical-shaft'
          ? 0.85 + 0.16 * mound(d)
          : 0.88 + 0.1 * mound(d);
  const retreat = g.blind
    ? 0
    : ramp01((Math.abs(u) / g.half - 0.72) / 0.28) * (0.17 + 0.08 * noise(seed + 221, v / 8, 0));
  const tilt = 0.021 * v + 0.012 * u - retreat * (g.height - frame.crown);
  const ribs = 1.27 * noise(seed + 97, u / 18, v / 25) + 0.38 * noise(seed + 98, u / 4.7, v / 6.5);
  const thick = id === 'natural-bridge' ? 2.75 : id === 'lava-tube' ? 2.25 : 4;
  return Math.max(channelGrade(s, u) + g.height * knoll + tilt + ribs, crownLevel(s, u, v, d, frame) + thick);
}

function aperture(s, i, j) {
  const { windows, rows, steps, half } = s.volume;
  if (!windows.length) return false;
  const axial = (2 * (i + 0.5)) / rows - 1,
    side = (2 * (j + 0.5)) / steps - 1;
  for (const [a, b, span, width] of windows) {
    const d = (((axial - a) * half) / span) ** 2 + ((side - b) / width) ** 2;
    const split = s.model === 'collapse-chamber' ? 0.31 * noise(s.seed + 131, i / 2.45, j / 2.95) : 0;
    if (d < 1 + split) return true;
  }
  return false;
}

// At the daylight line, variable weathering cuts back the lip of the
// roof. Treat the two ends separately and keep them connected on either
// side of a window. Excavated headings have a straight cut instead.
function endCut(s, i, j) {
  const { blind, rows, steps } = s.volume;
  if (blind || Math.min(i, rows - i - 1) > rows * 0.11) return false;
  const f = (2 * (j + 0.5)) / steps - 1;
  const w = roll(s.seed, i < rows / 2 ? 541 : 542);
  const retreat = 0.042 * (1 - f * f) + 0.044 * noise(s.seed + (i < rows / 2 ? 117 : 118), f * 3, 0) + 0.021 * w;
  return Math.min(i + 0.5, rows - i - 0.5) < retreat * rows;
}

function vaultNode(s, i, j) {
  const row = vaultTable(s).rows[i];
  const list = (row.nodes ??= []);
  if (list[j]) return list[j];
  const d = (j * 2) / s.volume.steps - 1,
    u = row.u,
    v = row.middle + d * row.width;
  const p = formPoint(s, u, v);
  const top = capLevel(s, u, v, d, row),
    ceiling = crownLevel(s, u, v, d, row);
  return (list[j] = { p, u, v, top, ceiling });
}

// The line connecting equal cross-fractions is straight in each trapezoid.
// Interpolation uses the lengths of the two parallel sides separately.
// Bilinear interpolation would put footsteps between the rendered triangles.
function vaultHit(s, frame, v) {
  if (frame.i == null) return null;
  const { steps } = s.volume;
  const { a, b, i, t } = frame;
  const k = (1 + (v - frame.middle) / frame.width) * steps * 0.5;
  if (k < 0 || k > steps) return null;
  const j = Math.min(Math.floor(k), steps - 1);
  if (aperture(s, i, j) || endCut(s, i, j)) return null;
  const A = vaultNode(s, i, j),
    B = vaultNode(s, i + 1, j),
    C = vaultNode(s, i, j + 1);
  const distance = ((k - j) * 2 * frame.width) / steps;
  const m = (distance * steps) / (2 * a.width);
  if (m + t <= 1) {
    const rest = 1 - m - t;
    return {
      roof: A.top * rest + B.top * t + C.top * m,
      ceiling: A.ceiling * rest + B.ceiling * t + C.ceiling * m
    };
  }
  const D = vaultNode(s, i + 1, j + 1),
    r = (((2 * frame.width) / steps - distance) * steps) / (2 * b.width);
  return {
    roof: D.top * (t - r) + B.top * r + C.top * (1 - t),
    ceiling: D.ceiling * (t - r) + B.ceiling * r + C.ceiling * (1 - t)
  };
}

function caveFloor(s, frame, u, v, d) {
  const { model: id, volume: g, seed } = s;
  const m = Math.abs(d),
    a = Math.abs(u),
    l = u / g.half;
  const base = channelGrade(s, u);
  let rough = 0.092 * noise(seed + 122, u / 4, v / 4) + 0.04 * noise(seed + 123, u / 1.74, v / 1.83);
  const ledge = windowed(m, 1.52, 0.61) * windowed(a, g.half + 26, 26);
  let wall = ramp01((m - 0.59) / 0.39);
  let lift = 0,
    unit = 'passage-floor',
    cover = 'bare_rock';
  if (g.blind) {
    rough *= 0.16;
    wall = Math.max(ramp01((m - 0.52) / 0.43), ramp01((u - g.half + 4) / 4));
    const spoil = mound((u + g.half + 19) / 16) * mound((Math.abs(v) - 14) / 10);
    lift += spoil * 6;
    unit = spoil > 0.05 ? 'spoil-apron' : u > g.half - 3 ? 'working-face' : 'adit-floor';
    if (spoil > 0.05) cover = 'scree';
  } else if (id === 'vadose-passage') {
    wall = ramp01((m - 0.57) / 0.29);
    lift += 0.21 * m * m * ledge;
    unit = 'vadose-trench';
  } else if (id === 'keyhole-passage') {
    lift = frame.crown * (0.465 * ramp01((m - 0.19) / 0.18) + 0.18 * m * m) * ledge;
    unit = m < 0.27 ? 'vadose-trench' : 'relict-tube-shelf';
  } else if (id === 'phreatic-passage') {
    lift = frame.crown * 0.74 * (1 - Math.sqrt(clamp(1 - m * m))) * ledge;
    unit = 'solution-tube';
  } else if (id === 'solution-cave') {
    // Two residual pillars divide an otherwise common passage. Keep the
    // middle way open and wide enough for a pedestrian with a companion.
    const rib = (l0, d0) => ramp01((1 - ((l - l0) / 0.29) ** 2 - ((d - d0) / 0.145) ** 2) * 3.9);
    wall = Math.max(wall, rib(-0.26, 0.327), rib(0.25, -0.34));
    unit = m > 0.33 ? 'side-gallery' : 'main-gallery';
  } else if (id === 'collapse-chamber') {
    const talus = mound((u + 7) / 27) * mound((d - 0.405) / 0.365);
    lift += talus * (6.2 + 1.86 * noise(seed + 129, u / 2, v / 2));
    if (talus > 0.03) {
      unit = 'breakdown-pile';
      cover = 'scree';
    }
  } else if (id === 'vertical-shaft') {
    const pit = mound(u / 19) * mound(d / 0.57);
    lift -= pit * 1.41;
    if (pit > 0.25) unit = 'shaft-base';
  } else if (id === 'cave-chamber') {
    unit = Math.abs(l) < 0.48 ? 'chamber-floor' : 'throat';
    lift += 0.33 * m * ledge + 0.27 * mound((l + 0.18) / 0.39) * mound((d + 0.39) / 0.51);
  } else if (id === 'lava-tube') {
    lift = (0.81 * ramp01((m - 0.34) / 0.105) + 0.54 * ramp01((m - 0.51) / 0.085)) * ledge;
    rough *= 1.63;
    unit = m > 0.41 ? 'lava-bench' : 'flow-channel';
  } else if (id === 'natural-bridge') {
    const scour = 0.75 * mound(d / 0.59) * windowed(u, s.a * 0.67, s.a * 0.36);
    lift -= scour;
    unit = m < 0.5 ? 'dry-channel' : 'bedrock-bench';
    if (m < 0.5) cover = 'gravel';
  } else if (id === 'rock-arch') {
    wall = ramp01((m - 0.53) / 0.41);
    unit = 'arch-floor';
    cover = 'sand';
  }
  // Buttresses overlap the slab ends laterally and taper out into the
  // regional bed longitudinally. Approaches stay open at the portals.
  const thin = id === 'rock-arch' || id === 'natural-bridge';
  const rim = thin ? g.half * 0.47 + 7 : s.a * 0.151;
  const outside = g.blind && u > 0 ? g.half + 42 : g.half;
  const lobe =
    ramp01(m - 1) * (0.36 * noise(seed + 221, u / 46, v / 45) + 0.12 * noise(seed + 222, u / 16, v / 12));
  const reach = rim * (1 + lobe + (thin ? 0.21 * lobe : 0));
  const run = windowed(a, outside + reach, reach);
  const width = s.b * (1 + 0.36 * lobe);
  const shelf = windowed(v, width * (thin ? 0.86 : 0.84), width * (thin ? 0.44 : 0.49));
  const outsideGrade = g.blind && u > g.half ? 1 : wall;
  const contact = outsideGrade * run * shelf;
  const upper =
    contact > 0
      ? capLevel(s, u, v, d, frame) + 1.35 + 0.46 * noise(seed + 116, u / 12, v / 9) + lobe * g.height * 0.25
      : 0;
  const shoulder = m > 1 ? smoothBank(s, u, v, m, run) : 0;
  const z = mix(base + lift + rough + shoulder, upper, contact);
  if (contact > 0.08) {
    unit = contact > 0.94 ? 'abutment' : 'wall';
    cover = 'bare_rock';
  }
  if (run < 0.12 && m > 1) {
    unit = 'approach';
    cover = thin ? 'scree' : 'gravel';
  }
  return formMaterial(z, s.rock, unit, cover);
}

function smoothBank(s, u, v, m, run) {
  const eroded = 2.8 * noise(s.seed + 118, u / 18, v / 22) + 0.66 * noise(s.seed + 119, u / 6, v / 6);
  return ramp01(m - 1) * (eroded + run * 1.6);
}

export function vaultRelief(s, u, v) {
  const frame = vaultFrame(s, u);
  const d = (v - frame.middle) / frame.width;
  const field = caveFloor(s, frame, u, v, d);
  const solid = vaultHit(s, frame, v);
  if (solid && solid.roof > field.level) {
    field.roof = solid.roof;
    field.ceiling = solid.ceiling;
    field.unit = solid.ceiling <= field.level ? 'abutment' : field.unit;
    field.cover = 'bare_rock';
  } else if (
    frame.i != null &&
    Math.abs(d) < 0.7 &&
    s.volume.windows.length &&
    field.unit !== 'breakdown-pile' &&
    Math.abs(u) < 0.8 * s.volume.half
  ) {
    field.unit = s.model === 'lava-tube' ? 'lava-skylight' : 'shaft-base';
  }
  return field;
}

// A route is a sequence of metre-scale floor samples. Its lengths and
// clearances do not depend on the clipping window or a loaded sector.
export function vaultRoute(s) {
  if (!s?.volume) return [];
  const { half, blind } = s.volume;
  const a = -half - 13,
    b = blind ? half - 5 : half + 13,
    n = Math.ceil((b - a) / 1.45);
  const rows = [];
  for (let k = 0; k <= n; k++) {
    const u = mix(a, b, k / n),
      v = vaultFrame(s, u).middle;
    const p = formPoint(s, u, v);
    const local = formLocal(s, ...p),
      q = vaultRelief(s, ...local);
    rows.push({
      p,
      u,
      v,
      floor: q.level,
      top: q.roof ?? q.level,
      unit: q.unit,
      material: q.material,
      ceiling: q.ceiling ?? null,
      inside: q.ceiling != null && q.ceiling > q.level
    });
  }
  return rows;
}

// Geometry consumers get actual triangles, including exposed front,
// rear, skylight and outside walls. Nesting after a crop never changes
// their winding, IDs or shared edge locations. Vertices are [east,up,south].
export function vaultFaces(s, box = s.box) {
  if (!s?.volume) return [];
  const { rows, steps } = s.volume;
  const out = [];
  const occupied = (i, j) => i >= 0 && j >= 0 && i < rows && j < steps && !aperture(s, i, j) && !endCut(s, i, j);
  const vertex = (node, key) => [node.p[0], node[key], node.p[1]];
  function emit(a, b, c, part, i, j, slot) {
    if (
      Math.min(a[0], b[0], c[0]) > box[2] ||
      Math.max(a[0], b[0], c[0]) < box[0] ||
      Math.min(a[2], b[2], c[2]) > box[3] ||
      Math.max(a[2], b[2], c[2]) < box[1]
    )
      return;
    out.push({ a, b, c, part, id: (i * steps + j) * 12 + slot });
  }
  for (let i = 0; i < rows; i++) {
    const row = vaultTable(s).rows[i];
    const p = formPoint(s, row.u, row.middle),
      r = row.width + 12;
    if (p[0] + r < box[0] || p[0] - r > box[2] || p[1] + r < box[1] || p[1] - r > box[3]) continue;
    for (let j = 0; j < steps; j++) {
      if (!occupied(i, j)) continue;
      const nodes = [
        vaultNode(s, i, j),
        vaultNode(s, i + 1, j),
        vaultNode(s, i + 1, j + 1),
        vaultNode(s, i, j + 1)
      ];
      const hi = nodes.map(n => vertex(n, 'top')),
        lo = nodes.map(n => vertex(n, 'ceiling'));
      emit(hi[0], hi[3], hi[1], 'roof', i, j, 0);
      emit(hi[2], hi[1], hi[3], 'roof', i, j, 1);
      emit(lo[0], lo[1], lo[3], 'soffit', i, j, 2);
      emit(lo[2], lo[3], lo[1], 'soffit', i, j, 3);
      for (let k = 0; k < 4; k++) {
        const x = i + [0, 1, 0, -1][k],
          y = j + [-1, 0, 1, 0][k];
        if (occupied(x, y)) continue;
        const t = (k + 1) % 4,
          part = y < 0 || y >= steps ? 'contact' : x < 0 || x >= rows || endCut(s, x, y) ? 'portal' : 'shaft';
        emit(hi[k], hi[t], lo[k], part, i, j, 4 + 2 * k);
        emit(lo[t], lo[k], hi[t], part, i, j, 5 + 2 * k);
      }
    }
  }
  return out;
}

// A drip line is admitted only where both its source and receiving floor
// survive. Rejected samples never change another drip's random numbers.
// y0/y1 extend into rock so that the contact is sealed after tessellation.
function growCalcite(s) {
  const forms = [],
    route = vaultRoute(s);
  const { half } = s.volume;
  for (let i = 0; i < 160; i++) {
    const dice = n => roll(s.seed, 2200 + 11 * i + n);
    const u = half * 1.68 * (dice(0) - 0.5),
      frame = vaultFrame(s, u);
    const v = frame.middle + (dice(1) > 0.5 ? 1 : -1) * frame.width * (0.27 + 0.29 * dice(2));
    const p = formPoint(s, u, v),
      q = vaultRelief(s, u, v);
    if (!(q.ceiling > q.level + 5) || q.unit === 'breakdown-pile') continue;
    const tall = q.ceiling - q.level;
    const column = !forms.length || dice(3) < 0.1;
    const size = column ? 0.61 + 0.68 * dice(4) : 0.21 + 0.68 * dice(4);
    if (route.some(r => Math.hypot(r.u - u, r.v - v) < size + 2.4)) continue;
    if (forms.some(f => Math.hypot(f.p[0] - p[0], f.p[1] - p[1]) < size + Math.max(f.r0, f.r1) + 0.33)) continue;
    if (
      [0, 1, 2, 3].some(k => {
        const a = vaultRelief(s, u + size * Math.cos((k * Math.PI) / 2), v + size * Math.sin((k * Math.PI) / 2));
        return !a.ceiling || Math.abs(a.ceiling - q.ceiling) > 1.35 || Math.abs(a.level - q.level) > 1;
      })
    )
      continue;
    const addForm = (kind, y0, y1, r0, r1) => {
      const id = s.id + '/' + kind + '/' + i;
      forms.push(
        Object.freeze({
          id,
          kind,
          p: Object.freeze(p),
          y0,
          y1,
          r0,
          r1,
          phase: 6.283 * dice(6),
          ribs: 5 + Math.floor(5 * dice(7))
        })
      );
    };
    if (column) addForm('cave-column', q.level - 1.3, q.ceiling + 1.55, size, size * 0.84);
    else {
      const length = Math.min(11, tall * (0.09 + 0.49 * dice(8)));
      addForm('stalactite', q.ceiling - length, q.ceiling + 1.55, 0.04, size * 0.81);
      if (dice(9) > 0.28 || forms.length === 2)
        addForm(
          'stalagmite',
          q.level - 1.3,
          q.level + Math.min(tall * (0.07 + 0.31 * dice(10)), 7),
          size,
          size * 0.14
        );
    }
  }
  return Object.freeze(forms);
}

export function vaultDeposits(s, box) {
  if (!s?.volume?.drip) return [];
  const cache = vaultTable(s);
  const forms = (cache.calcite ??= growCalcite(s));
  if (!box) return forms;
  return forms.filter(f => {
    const r = Math.max(f.r0, f.r1);
    return f.p[0] + r >= box[0] && f.p[0] - r <= box[2] && f.p[1] + r >= box[1] && f.p[1] - r <= box[3];
  });
}

// The rasterised walking floor can lie below the analytical abutment.
// A mesher or collision query must still retain buried parts of the band.
export function vaultInterval(s, x, y) {
  if (!s?.volume) return null;
  const [u, v] = formLocal(s, x, y);
  if (Math.abs(u) > s.volume.half) return null;
  return vaultHit(s, vaultFrame(s, u), v);
}

// Interpolate only between actual contact heights. The solid of a
// column narrows where upper and lower deposits have grown together.
export function depositRadius(d, y) {
  const t = clamp((y - d.y0) / (d.y1 - d.y0));
  return d.kind === 'cave-column'
    ? mix(d.r0, d.r1, t) * (1 - 0.43 * Math.sin(Math.PI * t))
    : d.kind === 'stalactite'
      ? mix(d.r0, d.r1, t ** 1.62)
      : mix(d.r1, d.r0, (1 - t) ** 1.34);
}
