// A diked extension of the coastal shelf. Siting reads the unmodified
// continent and the first delta survey only. It cannot move when a road,
// canal, drainage sample or neighbouring sea sheet is requested first.
import {
  add,
  normal,
  dot,
  unit,
  dist,
  mix,
  clamp,
  hash,
  random,
  bounds,
  pad,
  inside,
  area,
  point,
  line,
  polygon,
  rectangle,
  length
} from './math.js';
import { basinField } from './geography.js';
import { sedimentCoast } from './sediment.js';
import { floorFinish } from './grade.js';
import { buildCanalTown } from './canals.js';

const dykeRadius = 76,
  shoreApron = 58;
const lowlandEase = t => clamp(t) ** 2 * (3 - 2 * clamp(t));
function lowlandPoint(s, x, y) {
  return [s.c[0] + s.u[0] * x + s.v[0] * y, s.c[1] + s.u[1] * x + s.v[1] * y];
}
function lowlandLocal(s, x, y) {
  const a = x - s.c[0],
    b = y - s.c[1];
  return [a * s.u[0] + b * s.u[1], a * s.v[0] + b * s.v[1]];
}
// Positive inside. The same rounded corners are used by the ring road,
// engineered grade, analytical shoreline and the coast's tiled contours.
function inward(x, y, left, right, depth, r = dykeRadius) {
  const a = Math.max(left - x, x - right) + r,
    b = Math.abs(y) - depth + r;
  return r - Math.hypot(Math.max(0, a), Math.max(0, b)) - Math.min(0, Math.max(a, b));
}
function locateLowland(w, fan) {
  const seed = hash(fan.id + '/reclamation', w.s),
    r = random(seed);
  const L = r.int(131, 165) * 10,
    D = r.int(44, 53) * 10,
    W = r.int(63, 73) * 10;
  const field = -r.int(25, 43) / 10,
    crest = r.int(38, 47) / 10,
    sump = field - 1.74;
  const dimensions = { L, D, W, field, crest, sump, seed, quay: 2.36 };
  const axis = (x, y) => add(add(fan.p, fan.u, x), fan.v, y);
  const occupied = fan.features.flatMap(f => f.p);
  const first = r() < 0.5 ? 1 : -1;
  // Trace the old shore to either side of the estuary. Try the sheltered
  // sites close to land first, then step into open water if necessary.
  for (const offset of [1.41, 1.94, 2.52, 3.4, 0.79, 4.8, 0.11]) {
    for (const sign of [first, -first]) {
      const span = fan.span * offset * sign;
      const wet = x => basinField(w, ...axis(x, span)) < -0.0007;
      let shore;
      for (let d = -4500; d <= 9600; d += 300)
        if (wet(d) && wet(d + 680) && wet(d + 1390)) {
          shore = d;
          break;
        }
      if (shore === undefined) continue;
      const p = axis(shore, span),
        step = 180;
      const gradient = [
        basinField(w, p[0] - step, p[1]) - basinField(w, p[0] + step, p[1]),
        basinField(w, p[0], p[1] - step) - basinField(w, p[0], p[1] + step)
      ];
      const a = unit(gradient),
        v = dot(a, fan.u) > 0.63 ? a : fan.u,
        u = [v[1], -v[0]];
      for (const d of [D + 280, D + 580, D + 1040, D + 1690, D + 2460, D + 3640, D + 5100, D + 7550, D + 9920]) {
        const c = add(add(p, v, d), u, (L - W) * 0.5);
        const site = { c, u, v, ...dimensions };
        const corners = rectangle(add(c, u, (W - L) * 0.5), u, L + W + shoreApron * 2, D * 2 + shoreApron * 2);
        const box = pad(bounds(corners), 125);
        if (occupied.some(p => inside(p, box))) continue;
        // Probe well outside the new coast. A gap of open water must
        // remain between the sheet edge and the old mainland or tidal bars.
        let free = true;
        for (let i = 0; free && i <= 14; i++)
          for (let j = 0; j <= 9; j++) {
            const xy = lowlandPoint(site, mix(-L - 236, W + 236, i / 14), mix(-D - 236, D + 236, j / 9));
            if (basinField(w, ...xy) > -0.0012) {
              free = false;
              break;
            }
          }
        if (!free) continue;
        return { ...site, id: fan.id.replace('delta/', 'polder/'), delta: fan.id, name: fan.name, box };
      }
    }
  }
  return null;
}
export function lowlandFrame(w) {
  if (w._reclaimed !== undefined) return w._reclaimed;
  const fan = sedimentCoast(w);
  return (w._reclaimed = fan ? locateLowland(w, fan) : null);
}
function localLowland(w, x, y) {
  if (!w.drainage || x * x + y * y > 1200000 ** 2) return;
  const s = lowlandFrame(w);
  if (!s || x < s.box[0] || y < s.box[1] || x > s.box[2] || y > s.box[3]) return;
  return s;
}
export function reclaimedAt(w, x, y) {
  const s = localLowland(w, x, y);
  if (!s) return false;
  const [a, b] = lowlandLocal(s, x, y);
  return inward(a, b, -s.L, s.W, s.D) + shoreApron >= 0;
}
export function reclaimedMargin(w, x, y, value, height = false) {
  if (value >= 0) return value;
  const s = localLowland(w, x, y);
  if (!s) return value;
  const [a, b] = lowlandLocal(s, x, y);
  const d = inward(a, b, -s.L, s.W, s.D) + shoreApron;
  if (d <= -115) return value;
  if (height && d > 0) return Math.min(s.crest, d * 0.146);
  return mix(value, Math.max(value, Math.min(0.008, d / 21800)), clamp((d + 115) / 46));
}

// Build the whole ring and all of its connections before any cropping.
// Clipping a channel must not also move its pump or change a bridge grade.
function polderRing(s, left, right, depth, r = dykeRadius) {
  const out = [];
  for (const [x, y, k] of [
    [right - r, -depth + r, -1],
    [right - r, depth - r, 0],
    [left + r, depth - r, 1],
    [left + r, -depth + r, 2]
  ]) {
    for (let i = 0; i <= 10; i++) {
      const a = (k + i / 10) * Math.PI * 0.5;
      out.push(lowlandPoint(s, x + r * Math.cos(a), y + r * Math.sin(a)));
    }
  }
  return out;
}
function reclaimPlan(site) {
  const { id, name, u, v, crest, field, sump, D, L, W, quay, seed } = site;
  const at = (x, y) => lowlandPoint(site, x, y);
  const parts = [],
    drains = [],
    buildings = [],
    plots = [],
    links = [],
    channels = [],
    r = random(seed + 42);
  const common = { id, name, field, sump, crest, quay, delta: site.delta };
  const spec = (kind, h, detail, attrs = {}) => ({
    detail,
    polder: { ...common, kind, ...attrs },
    ...(Number.isFinite(h) ? { structure: { start: h } } : {})
  });
  const emit = f => {
    parts.push(f);
    return f;
  };
  function path(key, kind, points, tags, h, z = 14, extra = {}) {
    const f = emit(line(id + '/' + key, points, tags, spec(kind, typeof h === 'number' ? h : h?.[0], z, extra)));
    if (Array.isArray(h)) f.structure = { path: f.p, heights: h };
    if (tags.highway) links.push(f);
    return f;
  }
  function plot(key, kind, ps, tags, h, z = 13, extra = {}) {
    return emit(polygon(id + '/' + key, ps, tags, spec(kind, h, z, extra)));
  }
  function pin(key, kind, p, tags, h, z = 15, extra = {}) {
    return emit(point(id + '/' + key, p, tags, spec(kind, h, z, extra)));
  }
  function block(x, y, w, h) {
    return rectangle(at(x, y), u, w, h);
  }
  function channel(key, kind, x, y, x2, y2, width, title, level, z, attrs = {}) {
    const canal = kind === 'canal';
    const f = path(
      key,
      kind,
      [at(x, y), at(x2, y2)],
      {
        waterway: canal ? 'canal' : kind === 'ditch' ? 'ditch' : 'drain',
        name: title,
        width: String(width),
        ...(canal ? { tidal: 'yes', boat: 'yes' } : { usage: 'drainage' })
      },
      level,
      z,
      attrs
    );
    f.width = width;
    f.widths = [width, width];
    channels.push({
      f,
      r: width / 2,
      level,
      west: Math.min(x, x2),
      east: Math.max(x, x2),
      north: Math.min(y, y2),
      south: Math.max(y, y2),
      canal
    });
    if (!canal) drains.push(f);
    return f;
  }
  // The unit axis of the building points along its front. Doors and
  // path endpoints share one point even on the mirrored streets.
  function building(key, kind, x, y, axis, w, d, h, tags, extra = {}) {
    const centre = at(x, y),
      door = add(centre, normal(axis), d / 2);
    const f = plot(key, kind, rectangle(centre, axis, w, d), tags, h + floorFinish, 14, {
      centre,
      door,
      u: axis,
      w,
      d,
      ...extra
    });
    const entry = pin(key + '/door', 'door', door, { entrance: 'main' }, h + floorFinish, 16, { parent: f.id });
    entry.entranceFor = f.id;
    buildings.push(f);
    return f;
  }
  const claim = polygon(id + '/boundary', polderRing(site, -L - 68, W + 68, D + 68, dykeRadius + 68), {});
  const outline = polderRing(site, -L, 0, D);
  const region = plot(
    'fields',
    'polder',
    outline,
    { landuse: 'meadow', polder: 'yes', name: name + ' Polder' },
    null,
    10
  );
  const dyke = path(
    'dyke',
    'dyke',
    [...outline, outline[0]],
    {
      man_made: 'dyke',
      highway: 'unclassified',
      surface: 'asphalt',
      name: name + ' Ring Dyke',
      width: '7.4',
      lanes: '2',
      maxspeed: '40'
    },
    crest,
    11,
    { metres: length(outline) + dist(outline[0], outline.at(-1)) }
  );
  const turn = -180,
    margin = D - 116,
    west = -L + 116,
    east = -116;
  // The two road cuts top out at surveyed crest level. Each ends in
  // a four-way junction on the lower apron, well above the ditch water.
  const rampLevels = [0, 7, 30, 55, 80, 103, 116];
  const lowerRoad = (key, ps, title) =>
    path(
      key,
      'lane',
      ps,
      { highway: 'unclassified', surface: 'asphalt', width: '6.6', name: title, lanes: '2', maxspeed: '35' },
      field,
      12
    );
  const lane = lowerRoad(
    'lower',
    [
      at(east, -margin),
      at(east, turn),
      at(east, 26),
      at(east, margin),
      at(west, margin),
      at(west, 0),
      at(west, -margin),
      at(east, -margin)
    ],
    name + ' Drain Road'
  );
  const ramps = [];
  for (const side of [0, 1]) {
    const ps = rampLevels.map(d => at(side ? d - L : -d, side ? 0 : turn));
    const f = path(
      'ramp' + side,
      'ramp',
      ps,
      { highway: 'unclassified', width: '6.4', name: side ? 'Mill Bank' : 'Pump Bank', surface: 'asphalt' },
      rampLevels.map(d => mix(crest, field, clamp((d - 7) / 96))),
      12
    );
    ramps.push(f);
  }
  const pump = building('pump', 'pump', -151, 0, u, 30, 24, field, {
    building: 'industrial',
    'building:material': 'brick',
    'building:levels': '2',
    height: '8.4',
    man_made: 'pumping_station',
    substance: 'water',
    pump: 'electric',
    name: name + ' Pump House'
  });
  path(
    'pump/walk',
    'walk',
    [pump.polder.door, at(-151, 26), at(east, 26)],
    { highway: 'footway', surface: 'paving_stones', width: '2.5' },
    field
  );
  const reach = channel('drain', 'drain', west + 21, 0, -174, 0, 14, name + ' Main Drain', sump, 11);
  const pumpPipe = path(
    'discharge',
    'pipe',
    [at(-174, 0), at(-151, 0), at(-135, 0), at(51, 0), at(69, 0)],
    {
      man_made: 'pipeline',
      substance: 'water',
      location: 'underground',
      name: name + ' Discharge',
      tunnel: 'yes',
      layer: '-1'
    },
    [sump, sump, field - 1.38, field - 1.38, 0.37],
    14
  );
  const outlet = pin('outfall', 'outfall', at(69, 0), { man_made: 'outfall', name: name + ' Outfall' }, 0.37, 13, {
    u,
    v
  });
  const crops = ['wheat', 'barley', 'rapeseed', 'potato', 'flax', 'sugar_beet'];
  const n = r.int(12, 16);
  const cuts = Array.from({ length: n + 1 }, (_, i) =>
    mix(west + 59, -246, (i + (i && i < n ? r(-0.28, 0.28) : 0)) / n)
  );
  for (const side of [-1, 1]) {
    const end = (margin - 17) * side;
    for (let i = 0; i <= n; i++) {
      const x = cuts[i];
      const title = (side < 0 ? 'North ' : 'South ') + (i + 1);
      const key = (side < 0 ? 'north/' : 'south/') + i;
      channel(key + '/lateral', 'ditch', x, end, x, 0, 4.2, title + ' Ditch', sump, 13, { drainsTo: reach.id });
      if (i === n) continue;
      const lo = x + 6,
        hi = cuts[i + 1] - 6;
      const a = side * 14,
        b = end + side * 2;
      const crop = r.pick(crops);
      const ps = block((lo + hi) / 2, (a + b) / 2, hi - lo, Math.abs(a - b));
      const f = plot(key + '/plot', 'crop', ps, { landuse: 'farmland', crop, ref: title }, field, 12, {
        crop,
        hectares: Math.abs(area(ps)) / 10000,
        drain: id + '/' + key + '/lateral'
      });
      plots.push(f);
      if ((i + side) % 3 === 0)
        path(
          key + '/track',
          'track',
          [at(hi - 2, side * margin), at(hi - 2, side * 29)],
          { highway: 'track', tracktype: 'grade2', surface: 'compacted', width: '3.2', access: 'agricultural' },
          field,
          14
        );
    }
    // A raised farm courtyard has direct access from the headland road.
    const x = -187,
      y = side * (margin - 48),
      key = side > 0 ? 'south/farm' : 'north/farm';
    plot(
      key,
      'farm',
      block(x, y, 95, 71),
      { landuse: 'farmyard', name: side > 0 ? 'South Fen Farm' : 'North Fen Farm' },
      field,
      13
    );
    const barn = building(
      key + '/shed',
      'barn',
      x - 21,
      y + side * 7,
      u.map(a => -a * side),
      34,
      23,
      field,
      {
        building: 'barn',
        'building:levels': '1',
        height: '6.8',
        name: side > 0 ? 'South Granary' : 'North Granary',
        'building:material': 'wood'
      }
    );
    const home = building(
      key + '/house',
      'house',
      x + 18,
      y - side * 5,
      u.map(a => -a * side),
      16,
      14,
      field,
      {
        building: 'farm',
        'building:levels': '2',
        height: '7.1',
        'addr:housenumber': side > 0 ? '2' : '1',
        'addr:street': lane.tags.name
      }
    );
    path(
      key + '/drive',
      'lane',
      [at(x + 2, side * margin), at(x + 2, y - side * 24), at(x + 2, y - side * 5)],
      { highway: 'service', service: 'driveway', width: '4', surface: 'gravel' },
      field
    );
    for (const [i, g] of [barn, home].entries()) {
      const x2 = i ? x + 18 : x - 21;
      path(
        key + '/walk' + i,
        'walk',
        [at(x + 2, y - side * 24), at(x2, y - side * 24), g.polder.door],
        { highway: 'footway', surface: 'paved', width: '1.8' },
        field,
        15
      );
    }
  }
  const mill = pin(
    'mill',
    'mill',
    at(-L + 22, -112),
    { man_made: 'windmill', 'generator:source': 'wind', name: name + ' Drainage Mill', height: '24.8' },
    crest,
    12,
    { u, v }
  );
  path(
    'mill/walk',
    'walk',
    [at(-L, -112), at(-L + 15, -112)],
    { highway: 'footway', width: '2.4', surface: 'gravel' },
    crest
  );
  reach.drainsTo = pump.id;
  pump.drainsTo = pumpPipe.id;
  pumpPipe.drainsTo = id + '/cut';
  for (const f of drains) if (f !== reach) f.drainsTo = reach.id;
  const plan = {
    ...site,
    region,
    claim,
    dyke,
    ramps,
    lane,
    pump,
    pumpPipe,
    outlet,
    reach,
    mill,
    plots,
    buildings,
    links,
    channels,
    drains,
    parts
  };
  buildCanalTown(plan, { at, plot, path, pin, block, channel, building });
  return plan;
}
export function reclaimedCoast(w) {
  if (w._lowlands === undefined) {
    const f = lowlandFrame(w);
    w._lowlands = f ? reclaimPlan(f) : null;
  }
  return w._lowlands;
}

// Channels are straight in the local survey, with square joins at their
// junctions. Use their true widths for both the wet mask and the bank grade.
function nearestDitch(s, x, y, margin) {
  let best = margin,
    channel;
  for (const f of s.channels) {
    if (x < f.west - f.r - best || x > f.east + f.r + best || y < f.north - f.r - best || y > f.south + f.r + best)
      continue;
    const d = Math.hypot(Math.max(f.west - x, 0, x - f.east), Math.max(f.north - y, 0, y - f.south)) - f.r;
    if (d <= best) {
      channel = f;
      best = d;
    }
  }
  return channel ? { channel, bankDistance: best } : null;
}
function lowlandSample(w, x, y) {
  const f = localLowland(w, x, y);
  if (!f) return;
  const [a, b] = lowlandLocal(f, x, y);
  const coast = inward(a, b, -f.L, f.W, f.D) + shoreApron;
  if (coast < 0) return;
  const s = reclaimedCoast(w);
  const wet = nearestDitch(s, a, b, 9);
  let h;
  // The land is below datum. Never infer open sea from a negative height.
  const d = inward(a, b, -s.L, 0, s.D);
  if (d >= 0) h = d >= 103 ? s.field : mix(s.crest, s.field, clamp((d - 7) / 96));
  else if (a >= 0) {
    h = mix(s.crest, s.quay, clamp((a - 7) / 39));
  } else h = s.crest;
  if (a < -s.L + 62 && Math.abs(b + 112) < 42) {
    const berm = Math.hypot(Math.max(0, a + s.L - 22), b + 112);
    h = mix(s.crest, h, lowlandEase((berm - 12) / 23));
  }
  h *= clamp(coast / 44);
  if (wet) {
    const { channel, bankDistance: d } = wet;
    const weight = channel.canal ? lowlandEase((d - 1.25) / 2.75) : lowlandEase((d - 0.26) / 4.35);
    h = mix(channel.level, h, weight);
    const off = Math.abs(b) - s.Y;
    if (off > 12 && off < 20.5 && channel.canal) {
      const dx = Math.min(Math.abs(a - s.X[0] - 40), Math.abs(a - s.X[2] + 41));
      // Cut a recess for the gangway. Its surveyed deck reaches the
      // unmodified towpath at 20.5 m from the channel axis.
      const deck = mix(1.17, s.quay, clamp((off - 12.56) / 7.94));
      const cut = Math.min(h, deck - 0.19 * clamp((19.3 - off) / 1.4));
      h = mix(cut, h, lowlandEase((dx - 2.5) / 1.6));
    }
  }
  return { s, a, b, h, wet };
}
export function polderGround(w, x, y, h) {
  return lowlandSample(w, x, y)?.h ?? h;
}
export function polderWater(w, x, y, margin = 180) {
  const f = localLowland(w, x, y);
  if (!f) return;
  const [a, b] = lowlandLocal(f, x, y);
  if (inward(a, b, -f.L, f.W, f.D) < -shoreApron) return;
  const s = reclaimedCoast(w),
    flow = nearestDitch(s, a, b, margin);
  if (!flow) return;
  const { channel, bankDistance } = flow;
  return {
    id: channel.f.id,
    name: channel.f.tags.name,
    water: channel.f.tags.waterway,
    width: channel.r * 2,
    bankDistance,
    elevation: channel.level,
    polder: s.id,
    tidal: channel.canal,
    intermittent: false
  };
}
export function polderTerrain(w, x, y, base) {
  const q = lowlandSample(w, x, y);
  if (!q) return;
  const { s, h, wet, a } = q;
  const f = wet?.bankDistance <= 1e-6 ? wet.channel.f : null;
  return {
    ...base,
    biome: 'grass',
    name: f?.tags.name || s.name + (a > 0 ? ' Canal Quarter' : ' Polder'),
    color: '#cce9c7',
    elevation: h,
    ocean: false,
    landform: a > 0 ? 'reclaimed harbour' : 'polder',
    polder: s.id,
    water: f?.tags.waterway || null
  };
}

// A ditch flows into the main drain. Only the pump can lift this water
// above sea level. Report the pressure pipe separately from open channels.
export function pumpedRoute(s, id) {
  if (!s) return null;
  const start = s.plots.find(p => p.id === id)?.polder.drain || id;
  const ditch = s.drains.find(f => f.id === start);
  if (!ditch && ![s.pump.id, s.pumpPipe.id, s.outlet.id].includes(id)) return null;
  const sections = [];
  if (ditch && ditch !== s.reach) sections.push(ditch);
  const reach = ditch && ditch !== s.reach ? { ...s.reach, p: [ditch.p.at(-1), s.reach.p.at(-1)] } : s.reach;
  if (ditch) sections.push(reach);
  if (id !== s.outlet.id) sections.push(s.pumpPipe);
  sections.push(s.sea);
  return {
    id: s.id,
    pump: s.pump.id,
    sections,
    metres: sections.reduce((total, f) => total + length(f.p), 0),
    lift: -s.sump,
    receiver: 'ocean'
  };
}

export function lowlandDestinations(s) {
  if (!s) return [];
  const {
    pump,
    reach,
    dyke,
    mill,
    region,
    town,
    waterbus,
    market,
    breakwater,
    beacon,
    stops,
    plots,
    canals,
    L,
    X
  } = s;
  const at = (x, y) => lowlandPoint(s, x, y),
    rows = [];
  let group = 'Polder landscapes';
  function row(feature, description, p, z = 16, icon = 'road', title = feature.tags.name) {
    rows.push({ id: feature.id, group, name: title, description, p, feature, z, icon });
  }
  row(
    region,
    plots.length + ' crop plots · ' + (-s.field).toFixed(1) + ' m below sea level',
    at(-L * 0.53, -61),
    14.75,
    'terrain'
  );
  row(dyke, (dyke.polder.metres / 1000).toFixed(2) + ' km ring road · Two ramps', at(0, -180), 16.5);
  row(mill, 'Windmill on the western bank', mill.p[0], 18, 'building');
  row(reach, s.drains.length - 1 + ' drainage ditches · Pumped to the harbour', at(-L * 0.53, 0), 16.25, 'water');
  row(pump, (-s.sump).toFixed(2) + ' m lift to tidal water', at(-151, 23), 18, 'building');
  group = 'Canal quarter';
  row(
    town,
    canals.length + ' canals · ' + s.islands.length + ' islands · ' + s.bridges.length + ' bridges',
    at(X[1], -12),
    16.35,
    'town'
  );
  row(
    waterbus,
    'W1 · Four stops · ' + (waterbus.polder.metres / 1000).toFixed(2) + ' km circuit',
    at(X[1], 0),
    16.65,
    'route'
  );
  row(
    breakwater,
    'Road over the shipping channel · ' + breakwater.polder.clearance.toFixed(1) + ' m clear',
    breakwater.polder.centre,
    17.95
  );
  row(market, 'Front door on the north towpath', market.polder.door, 18.1, 'building');
  row(beacon, 'Harbour entrance at sea level', beacon.p[0], 17.25, 'building');
  for (const { stop, index } of stops)
    row(
      stop,
      'W1 · Stop ' + (index + 1) + ' of 4 · ' + (index < 2 ? 'North' : 'South') + ' Canal',
      stop.p[0],
      18.15,
      'water'
    );
  return rows;
}
