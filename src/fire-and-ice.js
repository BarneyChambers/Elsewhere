import { add, clamp, intersection, mix, noise, segDist2, sub, TAU, unit } from './math.js';
import { isleEase, isleOval, isleRect, isleRibbon } from './isle-survey.js';

export function surveyCinder(s) {
  const rim = s.r(76, 101), lake = 143, phase = s.phase;
  const radius = a => 148 + 7 * Math.sin(3 * a + phase) + 4 * Math.cos(7 * a);
  const ring = (dr, n) => Array.from({ length: n }, (_, i) => {
    const a = i / n * TAU, d = radius(a) + dr;
    return [d * Math.cos(a), d * Math.sin(a)];
  });
  s.relief = (x, z) => {
    const a = Math.atan2(z, x), d = Math.hypot(x, z) - radius(a);
    const rimRise = rim + 15 * Math.sin(5 * a) + 10 * Math.sin(13 * a + phase);
    const notch = x > 0 ? isleEase(Math.abs(z) / 33) : 1;
    const rough = 4 * noise(914, x / 18, z / 18) + 2 * Math.sin(d / 6 + a * 5);
    const outer = Math.max(6, lake - Math.max(0, d - 20) * .31);
    const lip = rimRise * isleEase(d / 64) * (1 - isleEase((d - 65) / 181));
    return { h: Math.max(2, outer + notch * (lip + rough * isleEase(d / 15))),
      bedrock: 'andesite', landform: 'caldera' };
  };
  s.visit(7, 'ember', 'The notched rim', [-65, 204], [8, 0],
    'A ring of volcanic rock encloses a lake at 143 metres. The eastern notch feeds a single outlet to the sea.',
    'Trace the blue spillway through the lowest break in the rim.', 14.3);
  const caldera = s.zone('lake', 'crater', ring(0, 112), { natural: 'water', water: 'lake', name: 'Ember Lake' },
    { h: lake, water: 'lake', depth: 46, biome: 'lake' }, { y: lake, rim, spill: s.at(ring(0, 1)[0]) }, 10);
  const lip = ring(65, 132);
  s.line('rim', 'rim', lip.slice(2, -1), { natural: 'cliff', name: 'Ash Crown' }, { lake: caldera.id }, 11);
  const start = radius(0);
  let last = 380;
  while (s.coast(last, 0) > 0) last += 2;
  const river = [[start, 0], [start + 24, 0], [247, 0], [316, 0], [378, -9], [last, 0]];
  s.channel('outlet', 'Ember spillway', river, [143, 141.8, 115, 91, 77, 0], 9, { bank: 8, source: caldera.id, waterway: 'river' });
  s.pad(-301, 124, 7, 7, s.sample(-301, 124).h, 5);
  s.visit(8, 'aa', 'Black glass', [-301, 124], [-326, 54],
    'Parallel wrinkles in the old lava stream end in a broken toe. Only pioneer vegetation takes root on the basalt.',
    'Follow the flow downhill to the first plants beyond its edge.', 15.5);
  const axis = [[-196, 22], [-238, 39], [-276, 23], [-318, 64], [-361, 76], [-408, 52], [-457, 71], [-485, 59]];
  const flow = isleRibbon(axis, [17, 47, 58, 94, 82, 68, 70, 26]);
  s.zone('lava', 'lava', flow, { natural: 'bare_rock', geological: 'lava_field', name: 'Obsidian Flow' },
    { cover: 'basalt', bedrock: 'basalt', landform: 'lava field', canopy: 0 }, { axis: axis.map(p => s.at(p)) });
  // Compression folds cross the advancing flow. A clinker bank at
  // each margin rises above the middle and feathers into the old slope.
  s.modify([-500, -17, -177, 137], (x, z, t) => {
    if (t.cover !== 'basalt' || t.water) return;
    const p = [x, z];
    let distance = Infinity;
    for (let i = 0; i < flow.length; i++)
      distance = Math.min(distance, segDist2(p, flow[i], flow[(i + 1) % flow.length]));
    const setback = Math.sqrt(distance);
    const fold = Math.sin(.64 * x + 2.4 * Math.sin(z * .093 + phase) + noise(291, x / 13, z / 8));
    const levee = isleEase((16 - setback) / 11);
    const crust = isleEase(setback / 6) * isleEase(t.margin / 18);
    t.flowThickness = crust * (2.68 + levee * 1.9 + .72 * fold + noise(926, x * .27, z * .38));
    t.h += t.flowThickness;
  });
  s.pad(-117, -310, 7, 6, s.sample(-117, -310).h, 5);
  s.visit(9, 'fumarole', 'The turquoise fault', [-117, -310], [-90, -342],
    'Hot springs follow a single fracture below the rim. Each steam plume rises inside its own mineral rim.',
    'Look across the white sinter terraces to see the vents line up.', 16.9);
  s.line('fault', 'fault', [[-175, -319], [24, -369]], { geological: 'fault', name: 'Sulphur fault' },
    { permeable: true });
  for (let i = 0; i < 6; i++) {
    const x = -155 + i * 31, z = -324 - i * 7.75, r = s.r(6, 12);
    const y = Math.floor(s.sample(x, z).h);
    s.pad(x, z, r * 2 + 5, r * 1.5 + 5, y, 8, 'sinter');
    const rim = isleOval(x, z, r, r * .76, 36, .085, i);
    s.zone('spring/' + i, 'spring', rim, { natural: 'water', water: 'hot_spring', name: 'Vent ' + (i + 1) },
      { h: y, water: 'spring', depth: 2, temperature: 1 }, { y, centre: s.at([x, z]), fault: s.id + '/fault', radius: r });
  }
  s.visit(100, 'haven', 'The blue escape route', [37, 354], [126, 312],
    'The village bends around a debris fan below the crater. A blue-marked evacuation stair leads to a high assembly terrace.',
    'Stay outside the red stones and follow the blue arrows uphill.', 16);
  const edge = [[-49, 268], [-27, 322], [-10, 372], [15, 459], [-76, 474], [-107, 379], [-76, 317]];
  s.zone('hazard', 'hazard', edge, { natural: 'scree', hazard: 'lahar', name: 'Debris runout' },
    { hazard: 'lahar', cover: 'scree' });
  s.pad(87, 354, 146, 74, 80, 24, 'grassland');
  s.parking('haven', 26, 347, 80, [1, 0], true);
  s.street('crescent', 'Shelter Road', [[21, 354], [124, 354], [151, 354]], 80);
  for (let i = 0; i < 5; i++) for (const side of [-1, 1]) {
    const x = 33 + 21 * i, z = 354 + side * 19;
    if (s.sample(x, z).hazard) continue;
    s.hall('house/' + i + '/' + side, 'Cinder House ' + (2 * i + (side > 0 ? 1 : 2)), x, z, 14, 14, 80, 4,
      { gable: true, style: 'alpine', doors: [side < 0 ? 2 : 0] });
  }
  s.pad(139, 238, 40, 30, 124, 19, 'grassland');
  const escape = [[139, 354], [139, 322], [139, 294], [139, 288], [139, 261], [139, 238]];
  s.stair('exit', 'High Ground', escape, [80, 83, 98, 98, 113, 124], 4, { cut: 9, escape: true });
  s.deck('refuge', 'Assembly point', 139, 238, 30, 24, 124);
  for (const [i, p] of escape.entries()) {
    const q = [p[0] + 4.5, p[1] - (i ? 0 : 6)];
    s.prop('marker/' + i, 'sign', q, s.sample(...q).h, { text: i === 5 ? 'ASSEMBLY' : '↑  HIGH GROUND' });
  }
}

// Cross section of an over-deepened ice valley. The two hanging tributaries
// are cut into the shoulders first, before the trunk removes their toes.
export function surveyRime(s) {
  const phase = s.phase, trough = z => -250 + 27 * Math.sin(z / 148 + phase);
  const table = (x, z) => Math.hypot((x - 285) / 180, (z + 324) / 154);
  const xRidge = z => 361 + 38 * Math.sin(z / 94 + phase);
  const scar = [[-4, 67], [42, 64], [34, 99], [-19, 141], [-86, 170], [-119, 148], [-67, 133], [-23, 93]];
  // The ledge follows a spur with a downhill (western) shoulder, not a
  // vertical trench. Model it before the road is cut so its gallery opens
  // onto the valley. The intervening spur still covers the tunnel bore.
  const shelf = [[73, 92], [27, 39], [6, -24], [-18, -68], [-11, -119], [-11, -185],
    [-11, -284], [-11, -318], [14, -339]];
  const levels = [222, 218, 215, 213, 211, 209, 206, 205, 205];
  function shoulder(x, z, h, rough) {
    if (z < -399 || z > 152 || x < -135 || x > 190) return h;
    let i = 1;
    while (i < shelf.length - 1 && z < shelf[i][1]) i++;
    const a = shelf[i - 1], b = shelf[i], t = clamp((z - a[1]) / (b[1] - a[1]));
    const dx = x - mix(a[0], b[0], t), y = mix(levels[i - 1], levels[i], t);
    const slope = y + .83 * dx + .91 * rough + 5 * Math.sin(z / 44 + phase);
    const edge = isleEase((115 - Math.abs(dx)) / 61) * isleEase((152 - z) / 60) * isleEase((z + 399) / 60);
    const spur = isleEase((-z - 176) / 36) * isleEase((z + 295) / 36);
    return mix(h, slope, edge * (1 - spur));
  }
  s.relief = (x, z) => {
    const rough = noise(302, x / 33, z / 27) * 4.5 + noise(403, x / 11, z / 9);
    const axis = trough(z), dx = x - axis, end = Math.min(0, z + 292) * .86;
    const radial = Math.hypot(dx, end);
    const ice = 102.6 - z * .13 + 157 * isleEase((radial - 35) / 198);
    let h = 255 - z * .11 + rough + 54 * Math.sin(x / 94 + phase) * Math.cos(z / 123);
    for (const side of [-1, 1]) {
      const dy = Math.abs(z + 81 - side * 155 + dx * .22);
      if (side * dx > 0) h = Math.min(h, 179 + Math.abs(dx) * .099 + 90 * isleEase(dy / 90));
    }
    h = mix(h, Math.min(h, ice + rough * .39), isleEase((63 - x) / 66));
    const r = table(x, z);
    h = mix(h, 361 + (x - 285) * .009 + .22 * rough, isleEase((1.14 - r) / .21));
    // A resistant bed dips gently westwards and breaks sharply on the east.
    const offset = x - xRidge(z);
    h += 92 * isleEase(1 - Math.abs(offset) / (offset < 0 ? 146 : 36)) * isleEase((z + 175) / 119);
    const pass = Math.hypot((x - 107) / 126, (z - 251) / 83);
    h = mix(h, 235 + (x - 107) ** 2 * .005 - (z - 251) ** 2 * .0011, isleEase(1.42 - pass));
    h = shoulder(x, z, h, rough);
    const frozen = z < -249 + rough * 4 + 9 * Math.sin(x / 18) && x < -80 && radial < 192 + 2 * rough;
    const exposure = clamp(.53 + .4 * Math.sin(x / 48) + .12 * rough);
    const temperature = clamp(.33 - h / 1200 - exposure * .08);
    const tundra = !frozen && temperature < .16 && z < -130;
    return { h, exposure, temperature, permafrost: tundra, biome: frozen ? 'ice' : tundra ? 'tundra' : 'alpine',
      cover: frozen ? 'glacier' : tundra ? 'tundra' : 'bare_rock', bedrock: 'gneiss' };
  };
  s.visit(10, 'cirque', 'The ice bowl', [trough(-134) + 17, -134], [trough(-368), -368],
    'Two hanging valleys meet a U-shaped trough. Beyond them the headwall curves around a pocket of permanent ice.',
    'Look back south to see both feeders above the broad valley floor.', 14.2);
  const melt = z => trough(z) + 6 * Math.sin(z / 24 + phase) + 2 * Math.cos(z / 7);
  const trunk = Array.from({ length: 61 }, (_, i) => [melt(i * 12 - 300), i * 12 - 300]);
  for (const z of [-236,74]) trunk.splice(trunk.findIndex(p => p[1] > z), 0, [melt(z), z]);
  s.area('cirque', 'cirque', isleOval(trough(-336), -336, 128, 121, 52, .045, phase),
    { natural: 'glacier', name: 'Blue Cirque' }, {}, 11);
  const tarn = s.zone('tarn', 'tarn', isleOval(melt(-300), -314, 22, 19, 42, .15, phase),
    { natural: 'water', water: 'lake', name: 'Moraine Tarn' },
    { h: 140, water: 'lake', depth: 8 }, { y: 140 });
  s.channel('trunk', 'Icewater', trunk, trunk.map(p => 101 - .13 * p[1]), 5, { bank: 6, source: tarn.id });
  for (const sign of [-1, 1]) {
    const z = -81 + sign * 155;
    const ps = [303, 225, 165, 109, 71, 0].map(d => [trough(z - sign * d * .22) + sign * d, z - sign * d * .22]);
    ps[ps.length - 1] = [melt(z), z];
    const base = 101 - z * .13;
    const heights = [209, 201, 195, 182, base + 13, base];
    const joins = { bank: 13, joins: s.id + '/trunk' };
    if (sign > 0) {
      // Keep the high road dry at the hanging tributary. Its two open
      // ends must reach daylight beyond the shoulders at every seed.
      ps[0][0] = Math.max(45, ps[0][0]);
      ps[1][0] = Math.min(-9, ps[1][0]);
      const dir = unit(sub(ps[1], ps[0]));
      const cross = intersection(ps[0], ps[1], shelf[1], shelf[2]).p;
      const pipe = [add(cross, dir, -13), add(cross, dir, 13)];
      const intake = s.channel('beck', 'High Beck', [ps[0], pipe[0]], [213, 208], 4,
        { bank: 8, joins: s.id + '/drain' });
      const drain = s.channel('drain', 'Shelf culvert', pipe, [208, 204], 4,
        { covered: true, source: intake.id, joins: s.id + '/feeder/1' });
      ps[0] = pipe[1];
      heights[0] = 204;
      joins.source = drain.id;
    }
    s.channel('feeder/' + sign, 'Hanging Beck', ps, heights, 4, joins);
  }
  s.visit(21, 'tabletop', 'The high table', [285, -326], [350, -366],
    'A shallow tilt runs across the high plateau. Walk to its edge to see the abrupt break in slope.',
    'Find the open west rim in the relief view.', 14.8);
  s.area('plateau', 'plateau', isleOval(285, -324, 169, 144), { natural: 'heath', name: 'Rime Table' }, {}, 12);
  s.visit(22, 'scarp', 'The two benches', [271, -145], [271, -224],
    'Two tracks follow the same escarpment at different heights. The upper track stays on the lip above the lower bench.',
    'Compare the paths on either side of the cliff symbol.', 15.5);
  for (const [z, y] of [[-209, 361], [-145, 282]])
    s.route('bench/' + z, 'Bench trail', [[214, z], [285, z], [352, z]], y, 3, { cut: 9 });
  s.line('scarp', 'scarp', [[212, -185], [285, -175], [351, -185]], { natural: 'cliff', name: 'The Break' }, {}, 12);
  s.visit(23, 'hogback', 'The tilted beds', [466, 42], [344, 14],
    'A long dip slope climbs to the crest from the west. The eastern face is four times steeper.',
    'Fly across the crest to compare the two profiles.', 14.6);
  s.line('ridge', 'ridge', Array.from({ length: 32 }, (_, i) => [xRidge(i * 16 - 77), i * 16 - 77]),
    { natural: 'ridge', name: 'Sawback' }, { dip: 'west' }, 11);
  s.pad(-126, 189, 8, 8, s.sample(-126, 189).h, 7);
  s.visit(25, 'rockfall', 'The missing slope', [-126, 189], [-30, 115],
    'A pale scar leads downhill to a tongue of fallen rock. Fresh debris has buried the older ground cover.',
    'Follow the boulder sizes from the crown to the toe.', 15.7);
  s.zone('slide', 'scar', scar, { natural: 'scree', name: 'White Slide' }, { cover: 'scree', canopy: 0 });
  s.zone('toe', 'debris', isleOval(-118, 169, 51, 34, 24, .12), { natural: 'scree', name: 'Runout' },
    { cover: 'scree', canopy: 0 });
  s.modify([-171, 64, 46, 207], (x, z, t) => {
    if (t.cover === 'scree') {
      const crown = isleEase((z - 64) / 26) * isleEase((156 - z) / 44);
      const debris = isleEase((z - 122) / 52) * isleEase((205 - z) / 36);
      t.h += -3.7 * crown + 4.6 * debris;
      t.slide = z < 142 ? 'scar' : 'runout';
    }
  });
  s.visit(27, 'saddle', 'At the saddle', [107, 251], [99, 165],
    'The pass road climbs from both sides towards the low point between two summits. Its crest is 235 metres up.',
    'Turn north and follow the road towards the ledge houses.', 15.3);
  const pass = [[98, 429], [116, 367], [107, 307], [107, 251], [107, 196], [103, 135], [73, 92]];
  s.street('pass', 'Rime Pass', pass, [219, 224, 230, 235, 231, 226, 222], 8, { cut: 16 });
  s.pad(98, -359, 10, 9, s.sample(98, -359).h, 7);
  s.visit(29, 'frostheath', 'Beyond the thaw', [98, -359], [52, -411],
    'Exposed peat hummocks and frost polygons persist through the summer thaw. Seasonal snow lies above the frozen ground.',
    'Change the snowfall in Photo mode and look for the polygon edges.', 16);
  s.area('heath', 'tundra', isleOval(75, -359, 64, 94), { natural: 'heath', name: 'Frost Heath' }, {}, 13);
  s.visit(51, 'shelfroad', 'On the shelf', [27, 39], [6, -24],
    'The west verge rests on a retaining wall while the uphill side cuts into the face. The edge follows every bend.',
    'Follow the barrier towards the covered gallery.', 16.4);
  s.parking('shelf', 66, 99, 222, [1, 0], true);
  s.parking('summit', -23, -303, 205.44, [0, 1], true);
  s.street('ledge', 'Shelf Road', shelf.slice(0, 5), levels.slice(0, 5), 8, { cut: 7, role: 'shelf' });
  s.visit(59, 'snowshed', 'Under the snow shed', [-12, -111], [-11, -171],
    'A row of piers holds up an avalanche gallery. The open side gives way to a tunnel through the next spur.',
    'Walk the covered road to the northern portal.', 16.3);
  s.street('gallery', 'Snow Shed', shelf.slice(4, 6), levels.slice(4, 6), 8, { role: 'gallery', cut: 7 });
  s.street('tunnel', 'Rime Tunnel', shelf.slice(5, 7), levels.slice(5, 7), 8, { role: 'tunnel', cut: 5, layer: -1 });
  s.street('portal', 'Summit Road', shelf.slice(6), levels.slice(6), 8, { cut: 10 });
  // Preserve both strata in the tile survey. The road has a separate
  // formation level below the spur. The top is the default ground for
  // the atlas, distant relief and a walker crossing above the tunnel.
  const crown = [[-11, -185], [-11, -195], [-11, -216], [-11, -242], [-11, -267], [-11, -284]];
  const roof = [216, 222, 244, 251, 227, 213];
  s.line('spur', 'crown', crown, { natural: 'bare_rock', name: 'Rime Spur', width: '20' },
    { y: roof, width: 20, lid: true, bore: s.id + '/tunnel' }, 14);
  s.modify([-21, -284, -1, -185], (x, z, t) => {
    if (x < -21 || x > -1 || z < -284 || z > -185) return;
    let i = 1;
    while (z < crown[i][1]) i++;
    const along = (z - crown[0][1]) / (crown.at(-1)[1] - crown[0][1]);
    t.excavation = Math.abs(x + 11) <= 4.5 ? mix(levels[5], levels[6], along) : t.h;
    t.h = mix(roof[i - 1], roof[i], (z - crown[i - 1][1]) / (crown[i][1] - crown[i - 1][1]));
  });
  s.visit(35, 'ledge', 'The ledge doors', [12, -284], [36, -319],
    'Three houses face a single narrow ledge cut into the mountainside. Short paths meet each doorway at the same altitude.',
    'Head east from the portal and follow the doors north.', 17);
  s.pad(26, -306, 53, 74, 205, 10);
  s.route('terrace', 'Ledge Walk', [[14, -339], [14, -326], [14, -306], [14, -286], [14, -276]], 205);
  for (const z of [-326, -306, -286]) {
    s.hall('ledge/' + z, 'Ledge cottage', 36, z, 22, 15, 205, 5, { doors: [3], gable: true, style: 'alpine' });
    s.route('ledge/' + z + '/step', 'Threshold', [[14, z], [25, z]], 205);
  }
  s.visit(89, 'bothy', 'Last light at the refuge', [228, -418], [228, -451],
    'A marked mountain path ends at a red-roofed refuge above the snow line. Stone steps cover the final rise.',
    'Climb the last flight and walk inside the shelter.', 16.8);
  s.pad(228, -450, 38, 31, 370, 12);
  s.route('refuge-path', 'Cairn trail', [[285, -326], [253, -351], [236, -382], [228, -418]], [361, 362, 362, 362], 2.2, { cut: 6 });
  s.stair('refuge-stair', 'Snow steps', [[228, -418], [228, -434], [228, -441]], [362, 370, 370], 3.2, { cut: 4 });
  s.hall('hut', 'Rime Bothy', 228, -450, 22, 18, 370, 4.6, { style: 'alpine', gable: true, building: 'hut', tags: { tourism: 'alpine_hut' } });
  for (const x of [217, 239]) s.prop('cairn/' + x, 'cairn', [x, -436], 370);
}
