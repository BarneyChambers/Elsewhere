// Vector contours in the atlas and exports are cut from the analytical
// terrain, in the site frame, before any screen or sector clipping.
import { TAU, line, point, polygon, dist } from './math.js';
import { vaultRoute, vaultDeposits } from './rock-volume.js';
import { structuralTraces, structuralBeds } from './structures.js';
import { formPoint } from './landform-math.js';
import { massRoute, runoutClasts } from './mass-movement.js';
import { formationModels, formationSample } from './landforms.js';

const formCharts = new WeakMap();

export function formationMarker(s) {
  const model = formationModels[s.model];
  const centre = formationSample(s, ...s.p, s.level);
  const name = model.name[0].toUpperCase() + model.name.slice(1);
  return point(
    s.id,
    s.p,
    {
      name,
      natural: 'landform',
      landform: s.model,
      'formation:id': s.id,
      geological: s.rock,
      material: centre.material,
      ele: String(Math.round(centre.waterLevel ?? centre.top)),
      'formation:family': s.family,
      'formation:bearing': String(Math.round(((Math.atan2(s.axis[0], -s.axis[1]) * 180) / Math.PI + 360) % 360))
    },
    { detail: 12, formation: { part: 'site', id: s.id, model: s.model, centre: s.p } }
  );
}

// Use canonical edge IDs, not rounded coordinates, to join segments. The
// sign of the cell centre disambiguates saddles in the four-edge case.
function formContours(s, grid, stride, height) {
  const vertices = new Map(),
    adjacency = new Map();
  function cut(i, j) {
    if (grid[i] < height === grid[j] < height) return;
    if (j < i) [i, j] = [j, i];
    const id = i * 2 + Number(j - i > 1);
    if (!vertices.has(id)) {
      const t = (height - grid[i]) / (grid[j] - grid[i]);
      const a = ((i % stride) + (i + 1 === j ? t : 0)) / (stride - 1);
      const b = (Math.floor(i / stride) + (i + 1 === j ? 0 : t)) / (stride - 1);
      vertices.set(id, formPoint(s, (a - 0.5) * 1.4 * s.a, (b - 0.5) * 1.4 * s.b));
      adjacency.set(id, []);
    }
    return id;
  }
  function connect(a, b) {
    adjacency.get(a).push(b);
    adjacency.get(b).push(a);
  }
  for (let j = 0; j < stride - 1; j++)
    for (let i = 0; i < stride - 1; i++) {
      const l = j * stride + i,
        t = l + 1,
        r = t + stride,
        b = l + stride;
      if (!Number.isFinite(grid[l] + grid[t] + grid[r] + grid[b])) continue;
      const n =
        Number(grid[l] < height) + Number(grid[t] < height) + Number(grid[r] < height) + Number(grid[b] < height);
      if (!n || n === 4) continue;
      const edges = [cut(l, t), cut(t, r), cut(b, r), cut(l, b)].filter(id => id !== undefined);
      if (edges.length === 4) {
        if (grid[l] < height !== (grid[l] + grid[t] + grid[r] + grid[b]) * 0.25 < height)
          edges.push(edges.shift());
        connect(edges[2], edges[3]);
      }
      connect(edges[0], edges[1]);
    }
  const paths = [],
    used = new Set();
  for (const degree of [1, 2])
    for (const [start, neighbours] of adjacency) {
      if (neighbours.length !== degree || used.has(start)) continue;
      const ps = [];
      let id = start,
        prev;
      while (id !== undefined && !used.has(id)) {
        ps.push(vertices.get(id));
        used.add(id);
        const next = adjacency.get(id).find(k => k !== prev);
        prev = id;
        id = next;
      }
      if (id === start) ps.push(ps[0]);
      if (ps.length > 2) paths.push(ps);
    }
  return paths;
}

function chartFormation(s) {
  const n = s.model === 'terracettes' ? 141 : 65,
    field = new Float64Array(n * n);
  const change = s.slide ? new Float64Array(n * n) : null;
  let low = Infinity,
    high = -Infinity;
  // The peripheral blend is in the hillshade. Contours stop before that
  // transition so their elevations are independent of LOD or crop.
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const x = (i / (n - 1) - 0.5) * 1.4,
        y = (j / (n - 1) - 0.5) * 1.4;
      const k = i + j * n;
      if (x * x + y * y > 0.49) {
        field[k] = NaN;
        continue;
      }
      const p = formPoint(s, s.a * x, s.b * y);
      const measured = formationSample(s, ...p, s.level);
      const h = measured.top;
      if (change) change[k] = measured.change;
      field[k] = h;
      low = Math.min(low, h);
      high = Math.max(high, h);
    }
  const interval = [0.25, 0.5, 1, 2, 5, 10, 20, 40, 80, 160].find(v => v * 6 >= high - low) || 320;
  const extra = part => ({ detail: 13, formation: { part, id: s.id, model: s.model, centre: s.p } });
  const ring = Array.from({ length: 80 }, (_, k) =>
    formPoint(s, s.a * Math.cos((TAU * k) / 80), s.b * Math.sin((TAU * k) / 80))
  );
  const fs = [
    formationMarker(s),
    polygon(
      s.id + '/footprint',
      ring,
      {
        'formation:id': s.id,
        'formation:extent': 'survey',
        landform: s.model,
        'formation:axis': s.axis.map(v => v.toFixed(6)).join(','),
        'formation:radius': s.a.toFixed(1) + ',' + s.b.toFixed(1)
      },
      extra('extent')
    )
  ];
  for (let h = (Math.floor(low / interval) + 1) * interval; h < high; h += interval) {
    if (Math.abs(s.level - h) < 0.08) continue;
    const paths = formContours(s, field, n, h);
    paths.forEach((ps, i) =>
      fs.push(
        line(
          s.id + '/contour/' + h + '/' + i,
          ps,
          { 'formation:id': s.id, contour: 'elevation', ele: String(h) },
          extra('contour')
        )
      )
    );
  }
  if (s.basin) {
    const {level, stages, stage, bottom, spill, loss, high:mark, shore} = s.basin;
    const facts = {
      'formation:id': s.id, landform: s.model, 'water:stage':stage,
      'water:low':String(stages.low), 'water:high':String(stages.high),
      'basin:loss':loss, 'basin:spill':String(spill.elevation), 'basin:outlet':'none'
    };
    const label = part => ({...extra(part),detail:12});
    if (shore) fs.push(polygon(s.id+'/water', shore.p, {
      ...facts, natural:'water', water:'lake', ele:String(level),
      depth:String(level-bottom), ...(s.model === 'playa' && {intermittent:'yes'})
    }, {...label('shore'), level, holes:shore.holes}));
    if (stage !== 'high') for (const [i,ring] of [mark.p,...mark.holes].entries()) {
      fs.push(line(s.id+'/high/'+i, [...ring,ring[0]], {
        ...facts, geological:'high_water_mark', ele:String(stages.high)
      },label('high-water')));
    }
    fs.push(point(s.id+'/sill', spill.p, {
      ...facts, geological:'saddle', ele:String(spill.elevation)
    },extra('spill')));
  }
  if (s.structure) {
    for (const [i, { p, kind }] of structuralTraces(s).entries()) {
      fs.push(
        line(
          s.id + '/deformation/' + i,
          p,
          { 'formation:id': s.id, geological: kind, landform: s.model, 'tectonics:plate': s.climate.plate },
          extra(kind)
        )
      );
    }
    const p = Array.from({ length: 101 }, (_, i) => formPoint(s, 0, s.b * 0.68 * (i / 50 - 1)));
    const section = p.map(pt => formationSample(s, ...pt, s.level));
    const beds = structuralBeds(s, section[50]);
    fs.push(
      line(
        s.id + '/section',
        p,
        {
          'formation:id': s.id,
          geological: 'cross-section',
          'structure:spacing': s.structure.spacing.toFixed(3),
          'structure:marker': section.map(q => q.marker.toFixed(2)).join(','),
          'structure:sequence': beds
            .slice(9, 13)
            .map(b => b.rock)
            .join(','),
          'surface:profile': section.map(q => q.top.toFixed(2)).join(','),
          'sediment:thickness': section.map(q => q.fill.toFixed(2)).join(',')
        },
        extra('section')
      )
    );
  }
  if (s.slide) {
    for (const b of runoutClasts(s)) {
      fs.push(
        point(
          b.id,
          b.p,
          {
            'formation:id': s.id,
            natural: 'stone',
            material: b.rock,
            height: b.height.toFixed(3),
            diameter: (2 * b.radius).toFixed(3),
            ele: b.floor.toFixed(2)
          },
          { ...extra('clast'), detail: 18 }
        )
      );
    }
    const p = massRoute(s);
    const rows = p.map(pt => formationSample(s, ...pt, s.level));
    fs.push(
      line(
        s.id + '/runout',
        p,
        {
          'formation:id': s.id,
          geological: 'mass-movement',
          landform: s.model,
          'material:volume': s.slide.volume.toFixed(1),
          'material:bulking': s.slide.bulk.toFixed(3),
          'transport:drop': s.slide.descent.toFixed(3),
          'transport:distance': s.slide.runout.toFixed(2),
          'change:profile': rows.map(t => t.change.toFixed(3)).join(','),
          'surface:profile': rows.map(t => t.top.toFixed(2)).join(',')
        },
        extra('runout')
      )
    );
    for (const sign of [-1, 1]) {
      const part = sign < 0 ? 'depletion' : 'accumulation';
      const depth = sign * s.slide.depth * 0.17 * Math.min(1, sign > 0 ? s.slide.ratio : 1);
      for (const [i, ps] of formContours(s, change, n, depth).entries()) {
        fs.push(
          line(
            s.id + '/' + part + '/' + i,
            ps,
            { 'formation:id': s.id, geological: part, 'transport:change': depth.toFixed(3) },
            extra(part)
          )
        );
      }
    }
  }
  if (s.volume) fs.push(...surveyPassage(s, extra));
  return fs;
}

function surveyPassage(s, extra) {
  const rows = vaultRoute(s),
    first = rows.findIndex(r => r.inside);
  const last = rows.findLastIndex(r => r.inside);
  const gallery = rows.slice(first, last + 1);
  const id = s.id;
  const length = gallery.reduce((d, q, i) => d + (i ? dist(q.p, gallery[i - 1].p) : 0), 0);
  const clearance = Math.min(...gallery.filter(q => q.inside).map(q => q.ceiling - q.floor));
  const outline = { 'formation:id': id, passage: s.model, geological: s.rock };
  const fs = [
    line(
      id + '/passage',
      gallery.map(r => r.p),
      {
        ...outline,
        location: 'underground',
        layer: '-1',
        length: length.toFixed(2),
        min_clearance: clearance.toFixed(2),
        'floor:profile': gallery.map(r => r.floor.toFixed(2)).join(','),
        'ceiling:profile': gallery.map(r => (r.inside ? r.ceiling.toFixed(2) : '')).join(',')
      },
      extra('passage')
    )
  ];
  for (const [i, r] of (s.volume.blind ? [gallery[0]] : [gallery[0], gallery.at(-1)]).entries()) {
    fs.push(
      point(
        id + '/portal/' + i,
        r.p,
        {
          ...outline,
          ...(s.volume.blind ? { man_made: 'adit' } : { natural: 'cave_entrance' }),
          ele: r.floor.toFixed(2),
          height: (r.ceiling - r.floor).toFixed(2)
        },
        extra('portal')
      )
    );
  }
  for (const [i, [t]] of s.volume.windows.entries()) {
    const u = t * s.volume.half;
    const r = gallery.filter(q => !q.inside).sort((a, b) => Math.abs(a.u - u) - Math.abs(b.u - u))[0];
    if (r)
      fs.push(
        point(
          id + '/window/' + i,
          r.p,
          { ...outline, opening: s.model === 'lava-tube' ? 'skylight' : 'shaft', 'floor:ele': r.floor.toFixed(2) },
          extra('shaft')
        )
      );
  }
  for (const d of vaultDeposits(s)) {
    fs.push(
      point(
        d.id,
        d.p,
        {
          ...outline,
          location: 'underground',
          layer: '-1',
          speleothem: d.kind,
          material: 'calcite',
          min_ele: d.y0.toFixed(2),
          max_ele: d.y1.toFixed(2)
        },
        { ...extra('deposit'), detail: 18 }
      )
    );
  }
  return fs;
}

export function formationFeatures(s) {
  let features = formCharts.get(s);
  if (!features) formCharts.set(s, (features = chartFormation(s)));
  return features;
}
