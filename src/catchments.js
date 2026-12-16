import { clamp, mix, TAU, noise } from './math.js';
import { isleEase, isleOval, isleRect, isleRibbon } from './isle-survey.js';

export function surveyOchre(s) {
  const phase = s.phase;
  const wave = s.r(36, 51);
  const ridge = (x, z) => (x + 22 * Math.sin(z / 72 + phase) + 3 * Math.sin(z / 17)) / wave;
  s.relief = (x, z) => {
    const d = ridge(x, z), u = d - Math.floor(d);
    const dry = isleEase((x - 33) / 167), north = isleEase((-z - 10) / 243);
    const dune = 11 * (u < .74 ? isleEase(u / .74) : isleEase((1 - u) / .26));
    const relief = north * (127 + 46 * Math.abs(Math.sin((x + .27 * z + 13 * Math.sin(z / 60)) / 22))
      + 7 * noise(941, x / 21, z / 40));
    return { h: 19 + (1 - dry) * relief + dry * (dune + 1.4 * Math.sin(z / 34)),
      cover: dry > .25 || north < .1 ? 'sand' : 'scree', biome: dry > .25 ? 'dunes' : 'desert',
      temperature: .91, moisture: .06, bedrock: 'sandstone' };
  };
  s.visit(24, 'flutes', 'Seven fluted spurs', [-79, -84], [-139, -221],
    'Seven branching gullies feed a single wash between steep sandstone ribs. The ridgelines survive between the channels.',
    'Follow any side gully to the fan below the valley.', 14.7);
  const main = [[-111, -325], [-93, -258], [-115, -190], [-85, -125], [-90, -61], [-100, -20]];
  const levels = [136, 117, 94, 67, 40, 27];
  for (let i = 0; i < 7; i++) {
    const sign = i % 2 ? -1 : 1, j = 1 + Math.floor(i / 2);
    const [x, z] = main[j];
    const gully = [[x + sign * s.r(122, 153), z - 86], [x + sign * 82, z - 46],
      [x + sign * 48, z - 36], [x + sign * 24, z - 9], [x, z]];
    const heights = [levels[j] + 41, levels[j] + 25, levels[j] + 17, levels[j] + 7, levels[j]];
    s.cut(gully, heights, 1.4, 16, { cover: 'gravel' });
    s.line('gully/' + i, 'gully', gully, { waterway: 'stream', intermittent: 'yes' },
      { y: heights, joins: s.id + '/wash' }, 12);
  }
  s.cut(main, levels, 4, 22, { cover: 'gravel' });
  s.line('wash', 'gully', main, { waterway: 'river', name: 'Red Wash', intermittent: 'yes' },
    { y: levels, width: 7 }, 12);
  s.visit(26, 'outwash', 'The gravel apron', [-160, 65], [-96, 4],
    'The wash spreads out as the slope slackens. Five shallow feeder channels diverge across the cone of gravel.',
    'Look for the sharp change in grade at the northern apex.', 15.4);
  const fan = [[-100, -20]];
  for (let i = -16; i <= 16; i++) {
    const a = i * .066;
    fan.push([-100 + 148 * Math.sin(a), -20 + 148 * Math.cos(a)]);
  }
  s.zone('fan', 'fan', fan, { natural: 'scree', geological: 'alluvial_fan', name: 'Red Fan' },
    { cover: 'gravel', landform: 'alluvial fan' });
  s.modify([-233, -20, 33, 129], (x, z, t) => {
    if (t.landform === 'alluvial fan') t.h = 27 - Math.hypot(x + 100, z + 20) * .054;
  });
  for (let i = -2; i <= 2; i++) {
    const a = i * .43;
    const ps = [0, 41, 88, 142].map(d => [-100 + d * Math.sin(a) + Math.sin(d / 15) * 4, -20 + d * Math.cos(a)]);
    s.channel('fan/' + i, 'Fan channel', ps, [27, 24.7, 22, 19.2], 2.6, { source: s.id + '/wash', depth: .24 });
  }
  s.visit(30, 'slipface', 'Across the slip faces', [288, 21], [407, 60],
    'Wind has piled the sand into long parallel ridges. The short lee face drops into a sheltered trough.',
    'Walk east across three crests, then follow a trough north.', 15);
  for (let i = 4; i <= 9; i++) {
    const ps = Array.from({ length: 55 }, (_, j) => {
      const z = j * 10 - 270;
      return [(i + .74 - ridge(0, z)) * wave, z];
    });
    s.line('dune/' + i, 'dune', ps, { natural: 'ridge', dune: 'longitudinal' }, { wavelength: wave }, 13);
  }
  s.visit(90, 'datewell', 'The date well', [7, 265], [-28, 237],
    'A spring supplies orchard channels and a small ring of adobe houses. A fixed water budget limits the number of households.',
    'Trace the green band from the well to the last irrigated trees.', 16);
  const supply = s.r.int(22, 30), gardens = 6, demand = 3, homes = Math.floor((supply - gardens) / demand);
  s.pad(-19, 255, 181, 162, 19, 34);
  s.zone('palm-belt', 'grove', isleOval(-18, 252, 83, 61, 36, .035),
    { landuse: 'orchard', trees: 'date_palms' }, { cover: 'grassland', moisture: .71, fertile: 1, canopy: 0 });
  s.zone('spring', 'well', isleOval(-29, 237, 24, 16, 36, .08, phase),
    { natural: 'water', water: 'pond', name: 'Date Well' }, { water: 'pond', h: 18.8, depth: 3.8 },
    { y: 18.8, supply, demand, homes, gardens, unit: 'm³/day' });
  for (const [i, z] of [227, 247].entries()) {
    s.channel('rill/' + i, 'Orchard rill', [[-20, z], [9, z], [47, z]], [18.8, 18.7, 18.58], 1.6,
      { source: s.id + '/spring' });
    for (let j = 0; j < 7; j++) {
      const x = 1 + j * 7, p = [x, z - 4 - s.r(0, 3)];
      s.prop('date/' + i + '/' + j, 'palm', p, 19, { height: s.r(6, 10) }, { natural: 'tree', genus: 'Phoenix' });
    }
  }
  for (let i = 0; i < homes; i++) {
    const x = -78 + i * 21;
    s.hall('adobe/' + i, 'Well House ' + (i + 1), x, 294, 15, s.r(12, 19), 19, s.r(4, 7),
      { style: 'adobe', doors: [0], source: s.id + '/spring' });
  }
  s.street('well-road', 'Palm Way', [[-103, 273], [58, 273]], 19, 6);
  s.visit(64, 'benches', 'The ochre pit', [-312, 87], [-331, 217],
    'Four working benches descend into the quarry. A continuous haul road winds to the loading floor.',
    'Follow the marked outer edge downhill. Each bench is eight metres below the last.', 15.5);
  const x0 = -335, z0 = 215;
  s.pad(x0, z0, 296, 296, 43, 35);
  s.parking('haul', -347, 78, 43, [1, 0], true);
  const benches = [128, 104, 80, 56];
  for (const [i, r] of benches.entries()) {
    const y = 35 - i * 8;
    s.zone('bench/' + i, 'quarry', isleOval(x0, z0, r, r, 76),
      { landuse: 'quarry', name: 'Bench ' + (i + 1), resource: 'sandstone' },
      { h: y, cover: 'bare_rock' }, { y, depth: 43 - y });
    const ps = [], heights = [];
    for (let j = 0; j <= 24; j++) {
      const a = (i + j / 24) * Math.PI / 2 - Math.PI / 2, d = r + 9 - j;
      ps.push([x0 + d * Math.cos(a), z0 + d * Math.sin(a)]);
      heights.push(y + 8 * (1 - j / 24));
    }
    s.street('ramp/' + i, 'Haul Road', ps, heights, 7, { cut: 4, highway: 'service', tags: { surface: 'gravel' } });
  }
  s.street('pit-floor', 'Loading floor', [[x0, z0 - 41], [x0, z0]], 11, 8, { cut: true });
  for (let i = 0; i < 8; i++) s.prop('block/' + i, 'stone', [x0 + 17, z0 - 22 + i * 6], 11, { height: s.r(1, 3) });
}

// Water enters at the north weir, leaves the fields on the opposite
// side of the track, and has only one outlet. Culverts are buried reaches.
export function surveyReed(s) {
  const level = z => 10 - .013 * z;
  s.relief = (x, z) => ({ h: Math.max(2, level(z)) });
  s.visit(81, 'weir', 'From the head gate', [1, -208], [-62, -170],
    'A spring pond feeds raised channels on both sides of the road. Small turnouts serve all six fields by gravity.',
    'Follow the water downhill from the head gate to a field.', 15.7);
  s.zone('pond', 'source', isleOval(0, -265, 72, 38, 56, .07, s.phase),
    { natural: 'water', water: 'reservoir', name: 'Spring Pond' }, { h: 12.95, water: 'pond', depth: 6 }, { y: 12.95 });
  s.channel('head', 'Head gate', [[0, -241], [0, -221]], [12.95, 12.65], 6, { source: s.id + '/pond', waterway: 'canal' });
  s.visit(82, 'tailditch', 'Down the collector', [6, 170], [-15, 195],
    'Plot drains feed a collector on each side. The last reach passes beneath the lane in a stone culvert.',
    'Compare the open ditch with the dry road directly above the crossing.', 16.1);
  s.street('lane', 'Reed Lane', [[0, -209], [0, -147], [0, -23], [0, 101], [0, 195], [0, 234]],
    [-209, -147, -23, 101, 195, 234].map(level), 7);
  for (const sign of [-1, 1]) {
    const id = 'field/' + sign;
    const xs = sign * 31, out = sign * 209;
    s.channel(id + '/feed', 'Supply leat', [[0, -221], [xs, -221], [xs, -181], [xs, -57], [xs, 67], [xs, 142]],
      [12.65, 12.6, level(-181) - .1, level(-57) - .1, level(67) - .1, 8.1], 3.2, { source: s.id + '/head', waterway: 'canal' });
    s.channel(id + '/collect', 'Collector', [[out, -103], [out, 21], [out, 145], [out, 195], [sign * 7, 195]],
      [level(-103) - .45, level(21) - .45, level(145) - .45, 7.1, sign < 0 ? 6.92 : 6.86], 4, { joins: s.id + (sign < 0 ? '/culvert' : '/tail'), waterway: 'drain' });
    for (const [i, z] of [-147, -23, 101].entries()) {
      const key = id + '/' + i;
      s.number = 81;
      s.zone(key, 'crop', isleRect(sign * 122, z, 148, 68),
        { landuse: 'farmland', crop: ['barley', 'wheat', 'flax'][i] }, { cover: 'field', fertile: 1 },
        { source: s.id + '/' + key + '/lateral', drain: s.id + '/' + key + '/drain', row: i });
      s.channel(key + '/lateral', 'Turnout ' + (i + 1), [[xs, z - 34], [sign * 194, z - 34]],
        [level(z - 34) - .1, level(z - 34) - .28], 2, { source: s.id + '/' + id + '/feed' });
      s.number = 82;
      s.channel(key + '/drain', 'Field ditch', [[sign * 55, z + 34], [sign * 196, z + 34], [out, z + 44]],
        [level(z + 34) - .28, level(z + 34) - .36, level(z + 44) - .45], 2, { joins: s.id + '/' + id + '/collect', waterway: 'ditch' });
      s.number = 83;
      s.street(key + '/gate', 'Gate Track', [[0, z], [sign * 25, z], [sign * 37, z], [sign * 56, z]],
        [level(z), level(z) + .45, level(z) + .45, level(z)], 5, { layer: 1, highway: 'service', timber: true });
      s.wall(key + '/hedge', [[sign * 42, z + 4], [sign * 42, z + 47], [sign * 201, z + 47],
        [sign * 201, z - 41], [sign * 42, z - 41], [sign * 42, z - 4]],
      [4, 47, 47, -41, -41, -4].map(d => level(z + d)), 1.85, { barrier: 'hedge' });
      s.point(key + '/entry', 'gate', [sign * 42, z], { barrier: 'gate', access: 'yes' }, { y: level(z) }, 16);
    }
  }
  s.number = 82;
  s.channel('culvert', 'Lane culvert', [[-7, 195], [0, 195], [7, 195]], [6.92, 6.89, 6.86], 3,
    { covered: true, joins: s.id + '/tail' });
  s.channel('tail', 'Outlet drain', [[7, 195], [28, 207], [53, 303], [62, 410], [64, 544]], [6.86, 6.8, 5.44, 3.4, 0], 5,
    { waterway: 'drain' });
  s.visit(83, 'hawthorn', 'The hawthorn gate', [17, -23], [63, -23],
    'Hedges enclose each plot except for a single gate. The shared track crosses a supply ditch at the entrance.',
    'Walk through a gate to see where the hedge stops and the rows begin.');
  s.visit(85, 'granges', 'Two farmyards', [-310, 84], [-335, 49],
    'A long dairy barn faces a paddock. North of it a grain farm groups its silos and open loading apron around a different yard.',
    'Take the farm road north to compare the two working layouts.', 16);
  s.parking('farm', -321, 81, level(74), [1, 0], true);
  s.street('farm-road', 'Grange Road', [[0, 234], [-277, 234], [-277, 74], [-277, -139]],
    [234, 234, 74, -139].map(level), 6, { cut: true });
  for (const [z, type] of [[74, 'dairy'], [-139, 'grain']]) {
    const h = level(z);
    s.pad(-340, z, 115, 105, h, 3, 'gravel');
    s.area(type, 'farmyard', isleRect(-340, z, 116, 104), { landuse: 'farmyard', produce: type, name: type === 'grain' ? 'High Grange' : 'Low Grange' });
    s.street(type + '/drive', 'Farm drive', [[-277, z], [-336, z]], h, 5, { highway: 'service' });
    s.hall(type + '/home', 'Farmhouse', -306, z + 25, 22, 19, h, 5, { style: 'farm', gable: true, doors: [0] });
    s.hall(type + '/barn', 'Barn', -353, z - 27, type === 'grain' ? 34 : 69, 25, h, 7.5,
      { building: 'barn', gable: true, style: 'farm' });
    if (type === 'grain') for (const x of [-383, -363, -343])
      s.prop('silo/' + x, 'silo', [x, z + 28], h, { radius: 7, height: 16 }, { man_made: 'silo' });
  }
  s.visit(86, 'byre', 'Inside the paddock', [-348, 98], [-366, 128],
    'The gate opens onto a fenced paddock with a long feed rack, drinking trough and open-sided shelter.',
    'Walk past the trough to the byre, then follow the animals back to the yard.', 16.8);
  const h = level(74);
  s.pad(-362, 128, 82, 69, h, 6, 'grassland');
  s.area('paddock', 'paddock', isleRect(-362, 128, 79, 64), { landuse: 'meadow', livestock: 'cattle', fenced: 'yes' });
  s.wall('fence', [[-358, 96], [-401, 96], [-401, 160], [-323, 160], [-323, 96], [-348, 96]], h, 1.45,
    { barrier: 'fence' });
  s.point('paddock/gate', 'gate', [-353, 96], { barrier: 'gate' }, { y: h });
  s.hall('byre', 'Shade barn', -384, 144, 25, 19, h, 4.6,
    { building: 'cowshed', style: 'farm', doors: [0, 1], open: true, gable: true });
  for (const [role, x, z] of [['trough', -332, 123], ['rack', -384, 110]]) {
    s.prop(role, role, [x, z], h, {}, { amenity: role === 'trough' ? 'watering_place' : 'feeding_place' });
    s.route(role + '/access', 'Stock path', [[-353, 96], [-353, 115], [x, z - 3]], h, 2, { tags: { surface: 'dirt' } });
  }
  s.route('byre/path', 'Byre path', [[-353, 115], [-353, 144], [-371.5, 144]], h, 2);
  s.visit(88, 'millrace', 'The two mills', [328, 82], [307, 27],
    'Wind turns the sails on the bank. Beside it a headrace takes water from the river and a tailrace returns it below the wheel.',
    'Walk upstream beside the wheel to see the split in the river.', 16);
  const water = [[312, -503], [275, -193], [274, -68], [252, 29], [271, 121], [233, 275], [176, 539]];
  s.channel('river', 'Mill River', water, [16, 12.2, 10.7, 9.2, 7.7, 6, 0], 12, { waterway: 'river' });
  s.channel('headrace', 'Upper race', [[274, -68], [304, -45], [304, 14]], [10.7, 10.65, 10.32], 4, { source: s.id + '/river' });
  s.channel('tailrace', 'Lower race', [[304, 14], [304, 83], [271, 121]], [8.1, 7.92, 7.7], 4, { joins: s.id + '/river' });
  s.pad(319, 14, 20, 29, 10, 2);
  s.hall('mill', 'Mill House', 319, 14, 20, 27, 10, 7, { building: 'mill', style: 'farm', gable: true });
  s.prop('wheel', 'wheel', [304, 14], 8.05, { height: 6.4 }, { man_made: 'watermill' });
  s.pad(359, 51, 20, 20, 9.4, 4);
  s.prop('wind', 'windmill', [359, 51], 9.4, { height: 17 }, { man_made: 'windmill' });
}
