// Closed company settlements. Start with a viable exposed seam and an
// existing rural road. A town must choose the same road and footprint in
// a small street crop, a wide survey or a distant panorama.
import {
  add,
  sub,
  dot,
  unit,
  normal,
  dist,
  segDist2,
  nearest,
  gridHash,
  roll,
  random,
  clamp,
  centerBox,
  inside,
  hits,
  eachCell,
  polygon,
  bounds,
  pad,
  contains,
  mix
} from './math.js';
import { transport, findSites } from './network.js';
import { contextAt } from './landscape.js';
import { climatePoint } from './relief.js';
import { regionAt } from './habitat.js';
import { placeName } from './names.js';
import { rivers } from './drainage.js';
import { karstIn } from './karst.js';
import { damsIn } from './hydropower.js';
import { facilitiesIn } from './facilities.js';
import { heritagePlan } from './heritage.js';

const ghostCellSize = 32000;
function prospectCell(w, i, j) {
  let cell = w._ghostCell;
  if (cell?.i === i && cell.j === j) return cell;
  cell = w.ghosts.get(i + '/' + j, () => {
    const seed = gridHash(w.s + 836283, i, j);
    if (roll(seed) > 0.41) return { i, j };
    const p = [i, j].map((v, k) => Math.round((v + 0.19 + roll(seed, 653 + k) * 0.62) * ghostCellSize));
    return { i, j, seed, p, box: centerBox(p, 2460) };
  });
  return (w._ghostCell = cell);
}

function settleProspect(w, cell) {
  if (cell.site !== undefined) return cell.site;
  const { p, seed, i, j } = cell;
  if (!p || climatePoint(w, ...p, {}).height < 80) return (cell.site = null);
  const ways = transport(w, centerBox(p, 2550)),
    choices = [];
  for (const road of ways) {
    if (!['secondary', 'primary', 'tertiary', 'unclassified'].includes(road.tags.highway)) continue;
    if (road.tags.bridge || road.tags.tunnel || road.works) continue;
    for (let k = 1; k < road.p.length; k++) {
      const a = road.p[k - 1],
        b = road.p[k],
        len = dist(a, b);
      if (len < 35) continue;
      const u = unit(sub(b, a));
      const junction = add(a, u, clamp(dist(a, nearest(p, a, b)), 12, len - 12));
      const d = dist(p, junction);
      if (d < 1930) choices.push({ junction, u, d, road });
    }
  }
  if (!choices.length) return (cell.site = null);
  const towns = [...findSites(w, centerBox(p, 8100)), ...findSites(w, centerBox(p, 48000), 0)];
  choices.sort((a, b) => a.d - b.d);
  for (const option of choices.slice(0, 20))
    for (const side of [1, -1]) {
      const { junction, road } = option,
        u = option.u.map(a => a * side),
        v = normal(u);
      const c = add(junction, v, -284),
        at = (x, y) => add(add(c, u, x), v, y);
      if (towns.some(t => dist(c, t.p) < (t.extent ?? t.r) + 1000)) continue;
      if (ways.some(f => f.p.some((p, k) => k && segDist2(c, p, f.p[k - 1]) < 232 ** 2))) continue;
      // No second road, rail crossing or river can cut the approach.
      if (ways.some(f => f !== road && f.p.some((p, k) => k && segDist2(junction, p, f.p[k - 1]) < 100 ** 2)))
        continue;
      const point = contextAt(w, ...c);
      const { rock, resources, elevation } = point,
        clay = rock === 'shale';
      if (point.water || elevation < 80 || point.karst || point.floodRisk > 0.18 || point.slope > 0.11) continue;
      if (clay ? resources.clay < 0.35 : resources.stone < 0.235) continue;
      const near = w.terrainAt(...junction);
      if (near.water || Math.abs(elevation - near.elevation) > 10) continue;
      const box = centerBox(c, 325);
      if (karstIn(w, box).length || damsIn(w, box).length ||
          facilitiesIn(w, box).length || w.formationsIn?.(box).length) continue;
      if (
        rivers(w, box, 16).some(
          f =>
            (f.kind === 'area' && contains(c, f.p)) ||
            f.p.some((p, k) => k && segDist2(c, p, f.p[k - 1]) < (310 + (f.width || 12) / 2) ** 2)
        )
      )
        continue;
      const dry = q => {
        const t = w.terrainAt(...q);
        return (
          !t.ocean &&
          !t.water &&
          !t.delta &&
          !t.tidal &&
          t.biome !== 'pond' &&
          Math.abs(elevation - t.elevation) < 18
        );
      };
      let ok = true;
      for (let z = -165; z <= 140 && ok; z += 38) for (let x = -140; x <= 140 && ok; x += 35) ok = dry(at(x, z));
      if (!ok || ![158, 196, 235, 270].every(z => dry(at(0, z)))) continue;
      const floor = w.grade.sitingHeight(...c),
        lane = w.grade.sitingHeight(...junction);
      if (Math.abs(floor - lane) > 10) continue;
      const name = placeName(regionAt(w, c).k, seed);
      const info = {
        id: 'ghost/' + i + '/' + j,
        name,
        c,
        u,
        v,
        seed,
        junction,
        floor,
        lane,
        rock,
        clay,
        road: road.id,
        roadName: road.tags.name || road.tags.ref || 'County road'
      };
      return (cell.site = surveyGhostTown(info));
    }
  return (cell.site = null);
}

export function ghostTownsIn(w, b) {
  if (!w.ghosts) return [];
  const out = [];
  eachCell(b, ghostCellSize, (i, j) => {
    const cell = prospectCell(w, i, j);
    if (!cell.box || !hits(cell.box, b)) return;
    const site = settleProspect(w, cell);
    if (site && hits(b, site.box)) out.push(site);
  });
  return out;
}
export function ghostAt(w, x, y) {
  if (!w.ghosts) return null;
  const cell = prospectCell(w, Math.floor(x / ghostCellSize), Math.floor(y / ghostCellSize));
  if (!cell.box || x < cell.box[0] || y < cell.box[1] || x > cell.box[2] || y > cell.box[3]) return null;
  const s = settleProspect(w, cell);
  return s && inside([x, y], s.box) ? s : null;
}
export function primaryGhostTown(w) {
  for (let n = 1; n <= 24; n++)
    for (let i = -n; i < n; i++)
      for (let j = -n; j < n; j++) {
        if (i !== -n && i !== n - 1 && j !== -n && j !== n - 1) continue;
        const s = settleProspect(w, prospectCell(w, i, j));
        if (s) return s;
      }
  return null;
}

function surveyGhostTown(s) {
  const { id, name, seed, u, v, junction, clay, rock, floor, lane } = s,
    r = random(seed + 419);
  const opened = r.int(1837, 1901),
    closed = r.int(Math.max(1928, opened + 47), 1987);
  const empty = closed + r.int(2, 8),
    depth = r.int(29, 51) * 0.3;
  const product = clay ? 'brick' : rock,
    works = clay ? 'Brickworks' : 'Stone Works';
  const reason = r.pick(
    clay
      ? ['Clay seam exhausted', 'Kilns closed', 'Clay seam exhausted']
      : ['Upper seam exhausted', 'Haulage ended', 'Cutting plant closed']
  );
  const info = { id, name, opened, closed, empty, product, rock, reason, floor, depth };
  const plan = heritagePlan(s, 'ghost', info),
    { at, shape, pin, path, plot, building } = plan;
  const rev = u.map(x => -x);
  const index = String(closed),
    shut = { abandoned: 'yes', end_date: index };
  const dated = { start_date: String(opened), end_date: String(empty) };
  const street = (key, title, ps, width = 5.4) =>
    path(
      key,
      'lane',
      ps,
      {
        highway: 'track',
        'abandoned:highway': 'residential',
        name: title,
        tracktype: 'grade4',
        motor_vehicle: 'no',
        surface: 'ground',
        width: String(width)
      },
      floor,
      13
    );
  const walk = (key, ps) =>
    path(key, 'walk', ps, { highway: 'footway', surface: 'ground', width: '1.9' }, floor, 15);
  const landmark = (key, kind, x, y, title, props, detail = 14, extra = {}) =>
    pin(key, kind, at(x, y), { name: title, ...props }, floor, detail, { u, v, ...extra });

  const site = plot(
    'boundary',
    'town',
    shape(0, -15, 276, 298),
    { name, historic: 'abandoned_settlement', 'abandoned:place': 'village', population: '0', ...dated },
    floor,
    11,
    { centre: at(0, 32), u, v }
  );
  const green = plot(
    'green',
    'green',
    shape(0, 32, 57, 52),
    { name: 'Company Green', 'abandoned:leisure': 'park', natural: 'grassland' },
    floor,
    13,
    { centre: at(0, 32) }
  );
  const marker = landmark(
    'register',
    'register',
    7,
    36,
    name + ' Township Register',
    { historic: 'memorial', memorial: 'plaque' },
    14
  );
  const entry = landmark(
    'entrance',
    'entry',
    0,
    122,
    name + ' Old Road',
    { tourism: 'information', information: 'board' },
    13
  );
  const approach = path(
    'approach',
    'approach',
    [junction, at(0, 134), at(0, 122)],
    { highway: 'service', name: name + ' Old Road', surface: 'gravel', maxspeed: '20', width: '5.2' },
    [lane, floor, floor],
    12
  );
  const crossing = street(
    'spine',
    'Company Street',
    [122, 88, 32, -17, -58, -84, -123].map(y => at(0, y)),
    6.3
  );
  const yardRoad = street('millway', 'Works Road', [at(-114, -17), at(0, -17), at(114, -17)]);
  for (const side of [-1, 1]) {
    const x = 114 * side;
    street('loop/' + side, side > 0 ? 'East Row' : 'West Row', [at(x, -17), at(x, 32), at(x, 88)], 4.1);
  }
  street(
    'front',
    clay ? 'Kiln Row' : 'Masons’ Row',
    [-114, 0, 114].map(x => at(x, 88))
  );
  street(
    'back',
    'School Row',
    [-114, 0, 114].map(x => at(x, 32))
  );
  const ruins = [],
    cottages = [],
    survivors = [];
  const lot = (key, kind, role, x, z, axis, w, d, title, condition, year, tags = {}, extra = {}) => {
    const roofed = condition === 'roofed',
      height = roofed ? 4.36 : condition === 'foundation' ? 0.7 : kind === 'works' ? 9.4 : 4.21;
    // A standing former shop or school must never register as an open
    // business. Ruined footprints keep a threshold and walkable approach.
    const f = building(
      key,
      kind,
      x,
      z,
      axis,
      w,
      d,
      floor,
      {
        building: roofed ? (kind === 'house' ? 'house' : 'yes') : 'ruins',
        'abandoned:building': role,
        abandoned: 'yes',
        name: title,
        'building:levels': '1',
        'building:material': clay ? 'brick' : 'stone',
        height: height.toFixed(2),
        ...(roofed ? { 'roof:shape': 'gabled' } : { ruins: 'yes' }),
        start_date: String(year),
        end_date: kind === 'works' ? index : String(empty),
        ...tags
      },
      { condition, role, year, hash: gridHash(seed, Math.round(x), Math.round(z)), ...extra }
    );
    (roofed ? survivors : ruins).push(f);
    return f;
  };
  // Late extensions of the rows weather differently from the original
  // company houses. The central lots were kept open around the green.
  const extraRow = r() > 0.23,
    weather = clamp((2020 - empty) / 108);
  for (const road of [88, 32])
    for (const side of [1, -1])
      for (const x of [-92, -68, -44, -20, 20, 44, 68, 92]) {
        if ((road === 32 && Math.abs(x) === 20) || (!extraRow && Math.abs(x) === 92 && side === 1)) continue;
        const year = Math.min(closed - 9, opened + r.int(0, 11) + (Math.abs(x) > 50 ? r.int(11, 37) : 0));
        const num = cottages.length + 1,
          z = road + side * 15;
        const decay = roll(gridHash(seed, x, z), 55) * 0.79 + weather * 0.21 - (year - opened) * 0.002;
        const condition =
          x === 20 && z === 103
            ? 'roofed'
            : x === -20 && z === 103
              ? 'shell'
              : x === 44 && z === 73
                ? 'foundation'
                : decay < 0.165
                  ? 'roofed'
                  : decay > 0.693
                    ? 'foundation'
                    : 'shell';
        const streetName = road === 32 ? 'School Row' : clay ? 'Kiln Row' : 'Masons’ Row';
        const w = r.int(104, 147) / 10,
          d = r.int(83, 111) / 10;
        const f = lot(
          'row/' + num,
          'house',
          'house',
          x,
          z,
          side === 1 ? rev : u,
          w,
          d,
          num + ' ' + streetName,
          condition,
          year,
          { 'addr:street': streetName, 'addr:housenumber': String(num) },
          { num }
        );
        cottages.push(f);
        walk('path/' + num, [at(x, road), f.ghost.door]);
      }
  const school = lot('school', 'school', 'school', -48, -37, u, 28, 15, 'Old School', 'roofed', opened + 6, {
    'abandoned:amenity': 'school'
  });
  const store = lot('store', 'store', 'retail', 38, -37, u, 19, 13, 'Company Store', 'roofed', opened + 2, {
    'abandoned:shop': 'general'
  });
  const hall = lot('hall', 'hall', 'community_centre', -92, -37, u, 23, 15, 'Reading Room', 'shell', opened + 11);
  for (const [x, f] of [
    [-48, school],
    [38, store],
    [-92, hall]
  ])
    walk(f.ghost.kind + '/path', [at(x, -17), f.ghost.door]);
  const towerHeight = r.int(120, 176) / 10;
  const tank = landmark(
    'tank',
    'tank',
    92,
    -37,
    'Old Water Tower',
    { man_made: 'water_tower', height: String(towerHeight), ...shut },
    13
  );
  walk('tank/path', [at(92, -17), at(92, -31)]);
  const worksSite = plot(
    'yard',
    'yard',
    shape(0, -106, 272, 116),
    { name: name + ' ' + works, landuse: 'brownfield', 'abandoned:landuse': 'industrial', ...shut },
    floor,
    12,
    { centre: at(0, -58) }
  );
  const mill = lot('works', 'works', 'industrial', 39, -100, u, 43, 27, name + ' ' + works, 'shell', opened, {
    'abandoned:industrial': clay ? 'brickworks' : 'stone_processing'
  });
  const millRoad = street('yard/road', 'Loading Lane', [at(-116, -58), at(0, -58), at(39, -58), at(99, -58)], 4.3);
  walk('yard/door', [at(39, -58), mill.ghost.door]);
  const stack = landmark(
    'stack',
    'chimney',
    79,
    -105,
    clay ? 'Kiln Chimney' : 'Boiler Chimney',
    { man_made: 'chimney', height: String(r.int(225, 354) / 10), ...shut },
    13
  );
  const loading = landmark(
    'loading',
    'gantry',
    -24,
    -67,
    clay ? 'Clay Hopper' : 'Stone Loader',
    { man_made: 'gantry', ...shut },
    14
  );
  const tramway = path(
    'tramway',
    'tram',
    [-105, -24, 102].map(x => at(x, -67)),
    {
      railway: 'abandoned',
      'abandoned:railway': 'narrow_gauge',
      name: 'Quarry Tramway',
      gauge: '610',
      ...shut
    },
    floor,
    13
  );
  walk('loading/path', [at(-24, -58), at(-24, -64)]);
  walk('stack/path', [at(99, -58), at(99, -93), at(79, -93), at(79, -100)]);

  // Switchbacks follow the three worked benches. The terrain and the
  // surveyed line use the very same 68 m runs and common endpoint levels.
  const pit = plot(
    'pit',
    'pit',
    shape(-80, -113, 98, 78),
    {
      name: clay ? 'Old Clay Pit' : name + ' ' + rock[0].toUpperCase() + rock.slice(1) + ' Quarry',
      'abandoned:landuse': 'quarry',
      resource: clay ? 'clay' : rock,
      historic: 'quarry',
      depth: depth.toFixed(1),
      ...shut
    },
    floor - depth,
    12,
    { centre: at(-80, -136), u, v }
  );
  const way = [
    [0, -84, 0],
    [-46, -84, 0],
    [-114, -84, 1],
    [-114, -99, 1],
    [-46, -99, 2],
    [-46, -114, 2],
    [-114, -114, 3],
    [-114, -136, 3],
    [-80, -136, 3]
  ];
  const descent = path(
    'haul',
    'haul',
    way.map(([x, z]) => at(x, z)),
    {
      name: 'Old Haul Road',
      highway: 'track',
      surface: 'gravel',
      motor_vehicle: 'no',
      tracktype: 'grade5',
      width: '4.4'
    },
    way.map(([, , n]) => floor - (depth * n) / 3),
    13
  );
  const workFace = pin(
    'face',
    'face',
    descent.p.at(-1),
    { natural: 'bare_rock', name: 'Lower Bench' },
    floor - depth,
    15,
    { u, v }
  );

  const claim = polygon(
    id + '/claim',
    [at(-145, -173), at(145, -173), at(145, 140), at(9, 140), at(9, 283), at(-9, 283), at(-9, 140), at(-145, 140)],
    {}
  );
  const box = pad(bounds([at(-191, -203), at(191, -203), at(191, 290), at(-191, 290)]), 6);
  Object.assign(s, info, {
    site,
    green,
    marker,
    entry,
    approach,
    crossing,
    yardRoad,
    worksSite,
    school,
    store,
    hall,
    tank,
    loading,
    tramway,
    millRoad,
    mill,
    stack,
    pit,
    descent,
    workFace,
    cottages,
    ruins,
    survivors,
    claim,
    box
  });
  return s;
}

function ghostEase(t) {
  const v = clamp(t);
  return v * v * (3 - 2 * v);
}
// Only modify built ground. The natural terrain retains the pre-quarry
// height for comparisons in an elevation profile.
export function ghostGround(w, x, y, base) {
  const s = ghostAt(w, x, y);
  if (!s) return base;
  const { c, u, v, floor, lane, depth } = s;
  const a = (x - c[0]) * u[0] + (y - c[1]) * u[1],
    b = (x - c[0]) * v[0] + (y - c[1]) * v[1];
  const side = Math.abs(a);
  const apron = ghostEase(Math.max(side - 143, -b - 164, b - 134) / 35);
  let h = mix(floor, base, apron);
  if (b > 134 && side < 21) {
    const centre = mix(floor, lane, clamp((b - 134) / 150));
    h = mix(h, centre, (1 - ghostEase((side - 4) / 17)) * (1 - ghostEase((b - 271) / 13)));
  }
  if (a < -31 && a > -132 && b < -75 && b > -156) {
    const t = clamp((-46 - a) / 68);
    const first = t * ghostEase((-b - 75) / 5);
    const second = mix(first, 2 - t, ghostEase((-b - 89) / 5));
    const third = mix(second, 2 + t, ghostEase((-b - 104) / 5));
    const bed = mix(third, 3, ghostEase((-b - 119) / 5));
    const walls = ghostEase(Math.min((a + 132) / 10, (-31 - a) / 10, (b + 156) / 12));
    h -= ((bed * depth) / 3) * walls;
  }
  return h;
}

export function ghostDestinations(s) {
  if (!s) return [];
  const stops = [];
  function row(feature, description, p, z = 17.7, icon = 'building') {
    const { door, u } = feature.ghost;
    stops.push({
      feature,
      group: 'Ghost town',
      name: feature.tags.name,
      description,
      p: p || (door && add(door, normal(u), 1.88)) || feature.ghost.centre || feature.p[0],
      z,
      icon
    });
  }
  row(s.site, s.opened + '–' + s.empty + ' · ' + s.ruins.length + ' ruined buildings', undefined, 15.8);
  row(s.entry, 'Turn off ' + s.roadName, undefined, 17.8, 'terrain');
  row(
    s.cottages.find(f => f.ghost.condition === 'shell'),
    'Roofless company housing'
  );
  row(s.school, 'Last occupied in ' + s.empty);
  row(s.store, 'Old counter and storeroom');
  row(s.tank, 'Rusted tank · ' + s.tank.tags.height + ' m', add(s.tank.p[0], s.v, 6));
  row(s.mill, s.product + ' · closed ' + s.closed, undefined, 17.4);
  row(s.loading, 'Disused 610 mm gauge tramway', add(s.loading.p[0], s.v, 3));
  row(s.pit, s.depth.toFixed(1) + ' m below the yard · three benches', undefined, 17.2, 'terrain');
  return stops;
}
