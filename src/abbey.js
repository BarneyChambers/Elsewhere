// The spring belongs to the valley floor. Establish a monastery only on
// one of the satellite stacks, with a dry approach away from the river.
import {
  add,
  polygon,
  dir,
  dot,
  dist,
  sub,
  TAU,
  bounds,
  pad,
  mix,
  clamp,
  segDist2,
  length,
  noise,
  roll
} from './math.js';
import { heritagePlan } from './heritage.js';

function abbeyRock(site, sample) {
  let best;
  const [central, ...others] = site.shapes;
  for (const f of others) {
    const r = f.radius * Math.min(1, f.ratio);
    if (f.rise < 86 || r < 89 || dist(f.p, site.p) > 806) continue;
    for (let j = 0; j < 28; j++) {
      const v = dir((TAU * (j + roll(site.seed, 43))) / 28),
        u = [v[1], -v[0]];
      const at = (x, y) => add(add(f.p, u, x), v, y);
      const width = f.radius / Math.hypot(v[0], v[1] / f.ratio);
      const end = Math.max(101, Math.round(0.95 * width));
      const head = at(0, end + 22);
      if (dist(head, site.p) > 891 || dist(at(68, 0), site.p) > 869) continue;
      const probes = [at(0, 40), at(0, end * 0.7), head, at(64, 1), at(-27, -22), at(-30, end)];
      if (probes.some(p => site.shapes.some(b => b !== f && dist(p, b.p) < b.radius * 1.09 + 36))) continue;
      if (
        probes.some(p => site.channels.some(r => r.p.some((q, i) => i && segDist2(p, q, r.p[i - 1]) < 128 ** 2)))
      )
        continue;
      const summit = sample(f.p),
        foot = sample(head),
        rise = summit - foot;
      if (rise < 80 || rise > 194) continue;
      // Prefer a projecting shoulder over a sunken valley. A long view
      // of the principal pinnacle is useful but never consumes its cave.
      const view = dot(v, sub(central.p, f.p)) / dist(f.p, central.p);
      const shelf = sample(at(58, 0));
      const score = rise * 0.53 + r * 0.6 + view * 15 + Math.min(0, shelf - summit + 48) * 0.21;
      if (!best || score > best.score)
        best = { score, c: f.p, u, v, foot, summit, rise, end, rock: site.shapes.indexOf(f) };
    }
  }
  return best;
}

export function abbeyOnRock(valley, sample) {
  // Keep entire limestone provinces unbuilt as well.
  if (roll(valley.seed, 912) > 0.57) return null;
  const choice = abbeyRock(valley, sample);
  if (!choice) return null;
  const { c, u, v, summit, foot, rise, end, rock } = choice;
  const id = valley.id.replace('karst/', 'abbey/') + '/' + rock;
  const name = valley.name + ' Abbey';
  const count = Math.ceil(rise / 13.17),
    pitch = (end - 34) / (count - 1);
  const half = 15.3;
  const ledge = summit - 10.8;
  const site = {
    id,
    name,
    province: valley.id,
    c,
    u,
    v,
    summit,
    foot,
    ledge,
    rise,
    end,
    count,
    pitch,
    half,
    rock
  };
  const meta = { id, name, province: valley.id, summit, foot, ledge, rise };
  const build = heritagePlan(site, 'abbey', meta);
  const { at, shape, path, pin, plot, building } = build;
  const reverse = p => p.map(k => -k);
  const walk = (key, ps, h = summit, title) =>
    path(
      key,
      'walk',
      ps,
      { highway: 'footway', width: '2.6', surface: 'paving_stones', ...(title && { name: title }) },
      h,
      15
    );
  const terrace = (key, kind, x, y, w, d, h, title) => {
    return plot(
      key,
      kind,
      shape(x, y, w, d),
      { place: 'square', 'area:highway': 'pedestrian', surface: 'paving_stones', name: title },
      h,
      13,
      { u, v, w, d, centre: at(x, y) }
    );
  };
  const stone = { 'building:material': 'stone', 'roof:shape': 'gabled', 'roof:material': 'roof_tiles' };
  const house = (key, x, y, axis, w, d, level, h, tags) =>
    building(key, key, x, y, axis, w, d, level, {
      building: 'monastery',
      'building:levels': '2',
      height: String(h),
      ...stone,
      ...tags
    });
  const close = plot(
    'close',
    'close',
    shape(0, 0, 57, 45),
    { amenity: 'monastery', name, historic: 'monastery', access: 'permissive' },
    summit,
    11,
    { centre: c, u, v }
  );
  const court = terrace('court', 'court', 0, 0, 56, 44, summit, 'Upper Cloister');
  const church = house('church', 0, -12.7, u, 27, 11, summit, 11.25, {
    building: 'church',
    amenity: 'place_of_worship',
    religion: 'christian',
    name: valley.name + ' Abbey Church',
    'building:levels': '1',
    'roof:material': 'slate'
  });
  const refectory = house('refectory', 20.9, 2, v, 19.8, 10.2, summit, 7.48, { name: 'Refectory' });
  const dormitory = house('dormitory', -20.9, 2, reverse(v), 19.8, 10.2, summit, 10.19, {
    name: 'Dormitory',
    'building:levels': '3',
    building: 'dormitory'
  });
  const library = house('library', 20.8, -14.4, u, 10.4, 8.3, summit, 7.45, {
    name: 'Abbey Library',
    amenity: 'library'
  });
  const bell = pin(
    'bell',
    'belfry',
    at(-20.73, -14.8),
    {
      man_made: 'tower',
      'tower:type': 'bell_tower',
      name: 'West Bell Tower',
      height: '19.1'
    },
    summit,
    13,
    { u, v }
  );
  const gate = pin(
    'gate',
    'gate',
    at(0, 19.3),
    { barrier: 'entrance', entrance: 'yes', name: 'Pilgrims’ Gate' },
    summit,
    13,
    { u, v }
  );
  const plots = [];
  for (const side of [-1, 1]) {
    const x = side * 5.96;
    plots.push(
      plot(
        'herbs/' + side,
        'herbs',
        shape(x, 4.27, 6.32, 12.48),
        { leisure: 'garden', garden_type: 'herbs', name: side < 0 ? 'Medicinal Garden' : 'Kitchen Garden' },
        summit,
        15,
        { u, v, centre: at(x, 4.27), w: 6.32, d: 12.48 }
      )
    );
    const ps = [at(side * 12, -4.63), at(side * 12, 13)];
    path(
      'gallery/' + side,
      'gallery',
      ps,
      { highway: 'footway', covered: 'arcade', width: '3.4', surface: 'paving_stones' },
      summit,
      14,
      { u: v }
    );
    walk('wing/' + side, [at(side * 12, 2), side < 0 ? dormitory.abbey.door : refectory.abbey.door]);
  }
  walk('nave', [at(0, 22), at(0, 13), at(0, -4.63), church.abbey.door], summit, 'Processional Walk');
  walk('north', [
    at(-12, -4.63),
    at(0, -4.63),
    at(12, -4.63),
    at(14.6, -4.63),
    at(14.6, -9.11),
    at(20.8, -9.11),
    library.abbey.door
  ]);
  walk('south', [at(-12, 13), at(0, 13), at(12, 13), at(12, 15.7), at(28, 15.7)]);
  walk('bells', [at(-12, -4.63), at(-14.58, -4.63), at(-14.58, -10.18), at(-20.73, -10.18)]);
  walk('balcony', [at(0, 16.1), at(-17, 16.1), at(-25, 16.1)], summit, 'Valley Lookout');
  const lookout = pin(
    'lookout',
    'lookout',
    at(-25, 16.1),
    { tourism: 'viewpoint', name: 'Valley Lookout' },
    summit,
    14,
    { u, v }
  );

  // A separate shelf carries a small cell. The footbridge spans a cleft
  // in the limestone. Its deck and the rock underneath stay independent.
  const cellCourt = terrace('shelf', 'shelf', 66, 3.95, 15, 30.7, ledge, 'Hermitage Terrace');
  const cell = house('cell', 66, -2.55, u, 10.5, 9.4, ledge, 4.46, {
    name: valley.name + ' Hermitage',
    'building:levels': '1',
    building: 'chapel',
    amenity: 'place_of_worship',
    religion: 'christian'
  });
  const flights = [];
  function stair(key, a, b, h, y, title, side = false) {
    const steps = Math.ceil(Math.abs(h - y) / 0.176);
    const f = path(
      key,
      side ? 'shelf-steps' : 'flight',
      [a, b],
      {
        highway: 'steps',
        width: '3.2',
        incline: 'down',
        handrail: 'yes',
        surface: 'stone',
        step_count: String(steps),
        name: title
      },
      [h, y],
      13,
      { steps }
    );
    flights.push(f);
    return f;
  }
  const link = (key, a, b, h, title) =>
    path(
      key,
      'bridge',
      [a, b],
      {
        highway: 'footway',
        bridge: 'yes',
        layer: '1',
        width: '3.2',
        surface: 'wood',
        name: title
      },
      h,
      13
    );
  const toShelf = stair('cell/descent', at(28, 15.7), at(50, 15.7), summit, ledge, 'Hermitage Steps', true);
  const crossing = link('cell/bridge', at(50, 15.7), at(66, 15.7), ledge, 'Hermitage Bridge');
  walk('cell/walk', [at(66, 15.7), cell.abbey.door], ledge);
  const turn = link('gate/bridge', at(0, 22), at(0, 28), summit, 'Gate Bridge');
  const flightsDown = [],
    landings = [];
  let previous = turn.p[1],
    level = summit;
  for (let i = 0; i < count; i++) {
    const side = i % 2 ? -1 : 1;
    const y = 34 + i * pitch;
    // Reserve a flat half-width at each corner. Otherwise a descending
    // tread intersects the level turn at two different heights.
    const a = at(-side * (half - 1.7), y),
      b = at(side * (half - 1.7), y);
    const h = mix(summit, foot, (i + 1) / count);
    const landing = path(
      'turn/' + i,
      'turn',
      [previous, at(-side * half, i ? y - pitch : 28), at(-side * half, y), a],
      {
        highway: 'footway',
        width: '3.2',
        surface: 'stone',
        name: 'Rest ' + (count - i)
      },
      level,
      13,
      { index: i }
    );
    landings.push(landing);
    const f = stair('steps/' + i, a, b, level, h, 'Pilgrim Steps');
    f.abbey.index = i;
    flightsDown.push(f);
    previous = b;
    level = h;
  }
  const courtBelow = terrace('foot', 'forecourt', 0, end + 13, 43, 30, foot, 'Pilgrims’ Court');
  const gatehouse = house('guest', -12, end + 17, reverse(u), 13, 9.6, foot, 7.15, {
    tourism: 'guest_house',
    name: 'Pilgrims’ Lodge'
  });
  const well = pin('well', 'well', at(12, end + 18), { man_made: 'water_well', name: 'Wayside Well' }, foot, 14, {
    u,
    v
  });
  const footpath = walk(
    'path',
    [
      previous,
      at((count % 2 ? 1 : -1) * half, end),
      at((count % 2 ? 1 : -1) * half, end + 5),
      at(0, end + 5),
      at(0, end + 9),
      at(0, end + 26)
    ],
    foot,
    'Pilgrim Way'
  );
  walk('lodge', [at(0, end + 9), at(-12, end + 9), gatehouse.abbey.door], foot);
  walk('well/walk', [at(0, end + 9), at(12, end + 9), at(12, end + 15.8)], foot);
  const entry = pin(
    'trailhead',
    'trailhead',
    at(0, end + 26),
    {
      tourism: 'information',
      information: 'guidepost',
      name: 'Pilgrim Way'
    },
    foot,
    12,
    { u, v }
  );
  const steps = flightsDown.reduce((n, f) => n + f.abbey.steps, 0);
  const distance = [turn, ...flightsDown, ...landings, footpath].reduce((n, f) => {
    const h = f.structure.heights;
    return n + Math.hypot(length(f.p), h ? h[0] - h.at(-1) : 0);
  }, 0);
  const box = pad(bounds(shape(16, end / 2, 123, end + 88)), 34);
  const claim = polygon(id + '/claim', shape(16, end / 2, 123, end + 88), {});
  Object.assign(site, {
    close,
    court,
    church,
    refectory,
    dormitory,
    library,
    bell,
    gate,
    plots,
    lookout,
    cellCourt,
    cell,
    toShelf,
    crossing,
    turn,
    flights,
    flightsDown,
    landings,
    courtBelow,
    gatehouse,
    well,
    footpath,
    entry,
    steps,
    distance,
    box,
    claim
  });
  return site;
}

// Retain the surveyed rock around the terraces. Recess the approach under
// its masonry gallery. The lower shelf stays separated by a narrow cleft.
function abbeyEase(t) {
  t = clamp(t);
  return t * t * (3 - 2 * t);
}
export function cutAbbeyLedges(site, x, y, h) {
  const { box, c, u, v, summit, foot, ledge, end, count, pitch } = site;
  if (x < box[0] || x > box[2] || y < box[1] || y > box[3]) return h;
  const dx = x - c[0],
    dy = y - c[1];
  const a = dx * u[0] + dy * u[1],
    b = dx * v[0] + dy * v[1];
  const platform = (x, y, w, d, fall) => 1 - abbeyEase(Math.max(Math.abs(a - x) - w, Math.abs(b - y) - d) / fall);
  h = mix(h, summit, platform(0, 0, 29.6, 23.4, 8));
  if (a > 26 && b < 58 && a < 107 && b > -50) {
    // The side chapel occupies a narrow second spur. Flute the outer
    // rock along weathered joints and round its shoulders. Only the
    // bearing surface directly beneath the paved terrace is rectangular.
    const da = Math.max(0, Math.abs(a - 66) - 8.83);
    const db = Math.max(0, Math.abs(b - 3.95) - 16.74);
    const r = Math.hypot(da, db);
    const seam = Math.abs(noise(site.rock + 17, x / 7, y / 14));
    const ribs = noise(site.rock + 128, x / 17, y / 22);
    const shoulder = mix(7, 23 + 6 * ribs - 6 * seam, abbeyEase((a - 57) / 9));
    const fall = abbeyEase(r / shoulder);
    const ribsHeight = (8 * ribs - 12 * seam + Math.sin(r * 2)) * (1 - fall) * abbeyEase(r / 4);
    h = mix(ledge, h, fall) + ribsHeight;
    if (a > 50 && a < 58.5 && b > 4) {
      const cleft = abbeyEase((b - 4) / 6) * (1 - abbeyEase((b - 20) / 18)) * Math.sin((Math.PI * (a - 50)) / 8.5);
      h = mix(h, Math.min(h, ledge - 19), cleft);
    }
    if (a >= 28 && a <= 56) {
      const cap = mix(summit, ledge, clamp((a - 28) / 22)) - 0.91 * abbeyEase((a - 28) / 2);
      const high = mix(cap, Math.min(h, cap), 0.19);
      h = mix(h, high, platform(39, 15.7, 11, 3, 5));
    }
  }
  if (Math.abs(a) < 36 && b > 22) {
    const bay = clamp(((b - 34) / pitch + 2.08) / count);
    const line = mix(summit, foot, bay);
    const cover =
      abbeyEase((b - 22) / 4.9) * (1 - abbeyEase((Math.abs(a) - 20) / 13)) * abbeyEase((end + 6 - b) / 6);
    h = mix(h, mix(line, Math.min(line, h), 0.36), cover);
    h = mix(h, foot, platform(0, end + 13, 23, 16.5, 9));
  }
  return h;
}

export function abbeyDestinations(s) {
  if (!s) return [];
  // These are also landing points in 3D. Stand just outside closed
  // doors and on a real tread when framing the full hillside.
  const middle = s.flightsDown[Math.floor(s.count / 2)];
  const group = 'Cliff monastery',
    stops = [];
  const row = (f, description, p, z = 18.3, icon = 'building') =>
    stops.push({
      feature: f,
      group,
      name: f.tags.name,
      description,
      p: p || (f.abbey.door && add(f.abbey.door, s.v, 1.65)) || f.abbey.centre || f.p[0],
      z,
      icon
    });
  row(
    s.close,
    s.steps + ' steps · ' + s.rise.toFixed(1) + ' m of ascent',
    middle.p[0].map((x, i) => mix(x, middle.p[1][i], 0.5)),
    16.7,
    'terrain'
  );
  row(s.entry, 'Start below the lodge · ' + Math.round(s.distance) + ' m to the gate bridge', null, 18, 'terrain');
  row(middle, s.count + ' flights · stone steps and landings', middle.p[0], 17.5, 'terrain');
  row(s.gate, 'Upper cloister · ' + s.summit.toFixed(1) + ' m', null, 18.8);
  row(s.church, 'Through the cloister and the herb gardens', null, 19);
  row(s.bell, 'West tower · 19.1 m', add(s.bell.p[0], s.v, 4.62), 19);
  row(s.cell, 'Private chapel · ' + (s.summit - s.ledge).toFixed(1) + ' m below the court', null, 18.8);
  row(s.lookout, 'Valley balcony on the west wall', null, 18.8, 'terrain');
  return stops;
}
