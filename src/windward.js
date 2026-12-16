import { clamp, mix } from './math.js';
import { isleEase, isleOval, isleRect } from './isle-survey.js';

// An uplifted headland on the north shore, a fishing town in the
// lee and a reclaimed harbour to the south. The quay is x = 0.
export function surveyWindward(s) {
  const stacks = Array.from({ length: s.r.int(5, 8) }, (_, i) => ({
    x: 98 + 31 * i + s.r(-5, 5), z: -251 + Math.sin(i * 1.4) * 34,
    r: s.r(7, 13), height: s.r(18, 53)
  }));
  const shore = s.coast.bind(s);
  s.coast = (x, z) => {
    const head = Math.abs(z + 202), cove = Math.abs(z - 113);
    const beach = 1.4 - x - 60 * isleEase((cove - 186) / 75) - 14 * isleEase((cove - 220) / 80) * Math.sin(z / 19);
    let m = Math.min(shore(x, z), Math.max(beach, Math.min(6 - x, 46 - head)));
    m = Math.max(m, 18 - Math.hypot(x - 63, (z + 202) * 1.22));
    for (const q of stacks) m = Math.max(m, q.r - Math.hypot(x - q.x, (z - q.z) * 1.2));
    const lagoon = Math.hypot((x - 315) / 87, (z - 224) / 68);
    return Math.max(m, (1 - lagoon + .053 * Math.sin(x / 13)) * 70,
      Math.min(88 - Math.abs(x - 143), 44 - Math.abs(z - 224)),
      Math.min(19 - Math.abs(x - 18), 7 - Math.abs(z - 224)),
      Math.min(30 - Math.abs(x - 257), 7 - Math.abs(z - 224)));
  };
  s.beach = 1;
  s.relief = (x, z, margin) => {
    const head = isleEase((57 - Math.abs(z + 202)) / 39);
    if (z < -128 && x > 82) return { h: .38, cover: 'bare_rock' };
    if (head > 0 && x > -150) return { h: mix(3, 19, head), cover: 'bare_rock', bedrock: 'basalt' };
    if (x > 25 && x < 231 && z > 145) return { h: 3.5, cover: 'concrete', fill: true };
    return { h: x > 264 ? 3.5 + Math.min(6, Math.max(0, margin) * .14) :
      3.5 + 28 * isleEase((-x - 159) / 160), cover: x > 265 && margin < 10 ? 'sand' : 'grassland' };
  };
  s.pad(-7, -161, 6, 5, s.sample(-7, -161).h, 6);
  s.visit(5, 'needleeye', 'The eye of the cape', [-7, -161], [26, -202],
    'A basalt arch carries a footpath to the outer rock. Swimmers can pass between its two feet.',
    'Climb north to the cap, then look through the vault from the water.', 16.4);
  s.route('cap', 'Puffin Path', [[-108, -202], [-12, -202], [0, -202]], 19, 3.2);
  s.route('arch', 'Needle Bridge', [[0, -202], [53, -202]], 19, 11,
    { role: 'arch', layer: 1, tags: { natural: 'arch', material: 'basalt' }, rise: 14 });
  s.visit(6, 'sentinels', 'The sentinels', [-6, -208], [120, -240],
    'Detached pillars mark the old line of the cape. Each column has its own wave-cut foot and sloping crown.',
    'Cross the arch and look east along the line of sea stacks.', 15.3);
  for (const [i, q] of stacks.entries()) {
    s.area('stack/' + i, 'stack', isleOval(q.x, q.z, q.r, q.r / 1.2, 14, .062, i),
      { natural: 'rock', rock: 'sea_stack', height: q.height.toFixed(1), name: 'Watch ' + (i + 1) },
      { y: 0, height: q.height, radius: q.r, centre: s.at([q.x, q.z]) }, 12);
  }

  s.route('puffin-rise', 'Puffin Steps', [[-28, -112], [-28, -144], [-28, -171], [-28, -202]],
    [3.5, 3.5, 11, 19], 3, { role: 'stairs', highway: 'steps', cut: 4 });
  s.parking('landing', -35, -41, 3.5, [0, 1]);
  s.parking('tide', -35, 69, 3.5, [0, 1], true);
  s.parking('link', -35, 209, 3.5, [0, 1]);
  s.street('strand', 'Netmakers Strand', [[-28, -112], [-28, 78], [-28, 88]], 3.5);
  s.street('strand/south', 'Netmakers Strand', [[-28, 139], [-28, 142], [-28, 224]], 3.5);
  s.visit(91, 'netlane', 'Net lane', [-15, -56], [48, -56],
    'Two lanes on piles run out from the strand. They meet over a passage wide enough for a fishing boat.',
    'Follow the raised walk to the far junction and return past the boat shed.');
  for (const z of [-56, 4]) {
    s.route('landing/' + z, 'Quay steps', [[-28, z], [-12, z], [0, z]], [3.5, 3.5, 5.8], 4, { timber: true });
    s.route('pier/' + z, 'Net Lane', [[0, z], [27, z], [58, z], [90, z], [118, z]], 5.8, 4,
      { layer: 1, timber: true, posts: 9 });
  }
  s.route('cross', 'Boat Passage', [[90, -56], [90, 4]], 5.8, 4, { layer: 1, timber: true, posts: 12 });
  s.visit(34, 'pilehouse', 'Above the tide', [-7, -77], [27, -73],
    'Colour-washed homes stand on separate timber piles. The space beneath the plank floors floods with the sea.',
    'Use the short side bridges to walk through the front doors.');
  for (const z of [-56, 4]) for (const x of [27, 58]) for (const sign of [-1, 1]) {
    const id = 'pile/' + x + '/' + z + '/' + sign;
    const d = s.r.int(11, 15), front = z + sign * 9;
    s.route(id + '/link', 'Porch walk', [[x, z], [x, front]], 5.8, 2.5, { layer: 1, timber: true });
    s.hall(id, 'Net Lane ' + (s.features.length + 1), x, front + sign * d / 2, 15, d, 5.8, 4.3,
      { doors: [sign === 1 ? 0 : 2], style: 'fisher', posts: true, gable: true });
  }
  s.visit(38, 'smokehouse', 'At the smokehouse', [-11, 5], [118, 4],
    'A long shed spans the end of the pier. Its working platform rests on a second set of piles.',
    'Go east to the double doors. The far door opens on the drying deck.', 16.7);
  s.deck('work', 'Drying deck', 135, 4, 36, 34, 5.8, { posts: true, timber: true, layer: 1 });
  s.hall('shed', 'Salt fish hall', 133, 4, 25, 18, 5.8, 6.4,
    { style: 'fisher', building: 'warehouse', gable: true, doors: [1, 3] });
  s.route('shed/aisle', 'Drying deck', [[118, 4], [120.5, 4], [145.5, 4], [151, 4]], 5.8, 3,
    { layer: 1, timber: true });
  for (const z of [-9, 17]) for (const x of [122, 130, 138, 146])
    s.prop('rack/' + x + '/' + z, 'rack', [x, z], 5.8);

  s.visit(93, 'drift', 'The mooring ropes', [-8, 56], [37, 59],
    'Houseboats share a floating timber quay. Steel guide piles steady the hulls and a sloping gangway joins the strand.',
    'Descend the gangway and take the pontoon past all three cabins.');
  s.route('quay', 'Quayside', [[-28, 56], [0, 56]], 3.5, 4);
  s.route('gangway', 'Hinged gangway', [[0, 56], [21, 56]], [3.5, 1.1], 3,
    { layer: 1, rail: true, timber: true });
  s.route('pontoon', 'Float Walk', [[21, 56], [32, 56], [54, 56], [76, 56], [85, 56]], 1.1, 4,
    { layer: 1, timber: true, floating: true });
  for (const x of [32, 54, 76]) {
    s.deck('hull/' + x, 'Moored houseboat', x, 69, 11, 22, 1.1, { floating: true, timber: true, layer: 1 });
    s.hall('cabin/' + x, 'Float ' + x, x, 69, 9, 14, 1.1, 3.1, { style: 'fisher', doors: [0], building: 'houseboat' });
    s.route('boarding/' + x, 'Boardwalk', [[x, 56], [x, 62]], 1.1, 2, { layer: 1, timber: true });
  }

  s.visit(58, 'tideway', 'The low crossing', [-28, 81], [-28, 116],
    'High water cuts Netmakers Strand. A signed dry road bends inland around the flooded section.',
    'Compare low and high tide in the atlas. At high water take the west turn.', 16.8);
  const low = [[-28, 88], [-28, 104], [-28, 123], [-28, 139]];
  s.street('strand/tide', 'Low crossing', low, [3.5, .22, .22, 3.5], 7, {
    inundation: .64, tags: { tidal: 'yes', ford: 'yes' }
  });
  s.cut(low, [3.5, .22, .22, 3.5], 5.5, 8);
  s.zone('flood', 'tidal', isleRect(-19, 113.5, 38, 19), { natural: 'wetland', tidal: 'yes', name: 'King tide' },
    { h: .22, inundation: .64, cover: 'mud' }, { inundation: .64 });
  s.street('high', 'High tide diversion', [[-28, 78], [-68, 78], [-68, 142], [-28, 142]], 3.5);
  s.prop('tide-board', 'sign', [-34, 85], 3.5, { text: 'HIGH TIDE   ←' });

  s.visit(96, 'sound', 'Road across the sound', [-14, 224], [68, 224],
    'An embankment runs out into the shallows. A high central span keeps the tidal race open under the road.',
    'Follow the dashed centre line to the island and look back along the southern seawall.', 15.8);
  s.street('approach', 'Sound Road', [[-28, 224], [0, 224], [24, 224]], 3.5, 9, { role: 'causeway' });
  s.street('span', 'Tide Gate', [[24, 224], [37, 224], [54, 224], [70, 224]], [3.5, 5.3, 5.3, 3.5], 9,
    { layer: 1, rail: true });
  s.street('east', 'Sound Road', [[70, 224], [143, 224], [231, 224], [294, 224], [315, 224]], 3.5, 9,
    { role: 'causeway', cut: true });
  s.visit(97, 'reclaim', 'The straight shore', [104, 224], [178, 191],
    'A squared island of engineered fill stands between two natural shores. The original tidal channel still runs west of the revetment.',
    'Walk the straight seawall, then cross to the curving beach beyond it.', 16);
  s.zone('fill', 'fill', isleRect(143, 224, 176, 88), { landuse: 'industrial', man_made: 'reclaimed', name: 'East Wharf' },
    { cover: 'concrete', fill: true, h: 3.5 }, { y: 3.5 });
  s.parking('freight', 113, 231, 3.5, [-1, 0], true);
  for (const side of [-1, 1]) {
    const z = 224 + side * 44;
    s.wall('sea/' + side, [[55, 224 + side * 6], [55, z], [231, z], [231, 224 + side * 6]], -.5, 4);
    for (const x of [96, 142, 188]) s.hall('wharf/' + x + '/' + side, 'Bonded store', x, 224 + side * 24,
      36, 20, 3.5, 7, { building: 'warehouse', doors: [side > 0 ? 0 : 2], style: 'works', gable: true });
  }
}
