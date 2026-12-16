import { clamp, TAU } from './math.js';
import { isleRect } from './isle-survey.js';
import { isleRail } from './isle-rail.js';

export function surveyVine(s) {
  const height = z => clamp(77 - z * .25, 10, 156);
  s.relief = (x, z) => ({ h: height(z) + clamp((Math.abs(x) - 250) / 170) * 8 * Math.sin(x / 57 + s.phase) });
  s.visit(28, 'rice', 'Steps of green', [147, 121], [205, 49],
    'Seven cultivation strips run east to west. Stone risers hold the soil while a stair connects the narrow ends.',
    'Climb beside the walls to see each strip meet the stair.', 15.9);
  for (let i = 0; i < 7; i++) {
    const z = 96 - 28 * i, y = height(z), w = s.r.int(126, 179);
    s.pad(150 + w / 2, z, w, 25, y, 2);
    s.zone('terrace/' + i, 'crop', isleRect(150 + w / 2, z, w - 3, 21),
      { landuse: 'farmland', crop: 'rice', terraced: 'yes' }, { cover: 'field', fertile: 1 }, { y, row: i % 3 });
    s.wall('riser/' + i, [[150, z + 13], [150 + w, z + 13]], y - 7, 7.2);
    s.route('field-path/' + i, 'Terrace path', [[141, z], [156, z]], y, 2.4, { cut: 2 });
    if (i) s.stair('rice-stair/' + i, 'Terrace stair', [[141, z + 28], [141, z + 24], [141, z + 4], [141, z]],
      [y - 7, y - 7, y, y], 3.5, { cut: 2 });
  }
  s.visit(55, 'thousand', 'The long stair', [0, 183], [0, 112],
    'A stair street climbs 80 metres through the village. Broad landings line up with the front paths of houses on either side.',
    'Climb past the first three addresses and look back down the steps.', 16.4);
  const landings = [];
  for (let i = 0; i <= 10; i++) {
    const z = 160 - i * 32, y = height(z);
    landings.push([z, y]);
    s.pad(0, z, 133, 26, y, 3.2);
    s.street('street/' + i, 'Vine Row ' + (i + 1), [[-64, z], [0, z], [64, z]], y, 5);
    if (i) s.stair('flight/' + i, 'Hundred Step Street', [[0, z + 32], [0, z + 25], [0, z + 7], [0, z]],
      [y - 8, y - 8, y, y], 5, { cut: 2 });
  }
  s.stair('entry', 'South stair', [[0, 192], [0, 160]], [29, 37], 5, { cut: 3 });
  s.visit(33, 'stonecut', 'The cut plots', [-6, 64], [-41, 55],
    'Stone walls back the uphill plots. A clear passage runs between each wall and the rear elevation.',
    'Follow the side lane behind a house and return to the front stair.', 17.5);
  for (const [i, [z, y]] of landings.entries()) {
    for (const x of [-48, -22, 22, 48]) {
      const id = 'plot/' + i + '/' + x;
      const no = i * 4 + [-48, -22, 22, 48].indexOf(x) + 1;
      s.hall(id, no + ' Vine Row', x, z - 8.5, 17, 10, y, 5.2,
        { gable: true, style: 'vine', tags: { 'addr:housenumber': String(no), 'addr:street': 'Vine Row' } });
      s.route(id + '/doorstep', 'Front path', [[x, z], [x, z - 3.5]], y, 2.4);
      s.wall(id + '/retaining', [[x - 11, z - 17], [x + 11, z - 17]], y - .2, 6.35);
      s.route(id + '/lane', 'Wall passage', [[x - 10, z], [x - 10, z - 15], [x + 10, z - 15], [x + 10, z]],
        y, 2, { cut: 1 });
    }
  }
  s.visit(95, 'hightown', 'Houses in the sky', [0, -64], [-25, -96],
    'A shared stair links downhill streets to the upper homes. Each landing has its own numbered front paths.',
    'Start on the eighth landing and follow the stairs to the summit station.', 16.5);
  s.route('top-path', 'Station Walk', [[-64, -160], [-98, -160], [-98, -224], [-145.3, -224]],
    [117, 117, 133, 133], 3, { cut: 3 });
  s.visit(36, 'burrow', 'A room under the hill', [212, -169], [212, -197],
    'The turf roof follows the uphill bench. A sunken court leaves the doorway open to the south.',
    'Step through the stone portal, then circle round to walk on the planted roof.', 17.3);
  s.pad(212, -199, 41, 32, 123, 6);
  s.pad(212, -180, 14, 24, 123, 4);
  s.hall('burrow', 'The Earth House', 212, -199, 34, 25, 123, 5.5,
    { style: 'earth', tags: { location: 'underground', layer: '-1' } });
  s.route('burrow/access', 'Sunken path', [[212, -155], [212, -168], [212, -186.5]], [115.75, 123, 123], 4, { cut: 3 });
  s.deck('turf', 'Living roof', 212, -199, 43, 29, 128.6, { garden: true, layer: 1 });
  s.pad(212, -220, 52, 12, 128.6, 4);
  s.route('turf/access', 'Roof walk', [[212, -220], [212, -202]], 128.6, 3, { layer: 1 });

  s.visit(44, 'counterweight', 'Up the incline', [-142, 234], [-150, 132],
    'A counterbalanced railway climbs the hillside. Stepped running gear keeps the cabin floor level along the gradient.',
    'Use the station sign and choose Ride F1 in Exploration.', 16);
  isleRail(s, 'F1', 'Vine Incline', 'Funicular', [[[ -150, 240], 18, 'Lower Vine', 17],
    [[-150, 0], 78, 'The Press', 77], [[-150, -224], 134, 'High Vine', 133]]);
  s.street('valley', 'Lower Road', [[-264, 240], [-150, 240], [-35, 240], [0, 192]], [17, 17, 17, 29], 6, { cut: 3 });

  s.visit(54, 'helix', 'One full turn', [-285, 188], [-331, 130],
    'A spiral climbs above the first approach. At the overlap there are two distinct road decks twelve metres apart.',
    'Take one complete turn and watch the lower road pass beneath you.', 15.8);
  const cx = -352, cz = 120, radius = 67;
  s.pad(cx, cz, 205, 179, 29, 30);
  // Separate quarter turns. At a self crossing, the nearest point on one
  // continuous polyline would be ambiguous even with a vertical profile.
  s.parking('spiral', -292, 201, 24.4, [0, -1]);
  s.parking('return', -395, -86, 32, [0, 1]);
  s.street('spiral/approach', 'Lower Road', [[-264, 240], [-285, 208], [-285, 120]], [17, 24, 29], 8, { cut: true });
  for (let i = 0; i < 5; i++) {
    const ps = [], heights = [];
    for (let j = 0; j <= 14; j++) {
      const t = (i + j / 14) / 4, a = -TAU * t;
      ps.push([cx + radius * Math.cos(a), cz + radius * Math.sin(a)]);
      heights.push(29 + 12 * t);
    }
    s.street('spiral/' + i, 'Corkscrew Road', ps, heights, 8, { layer: i === 4 ? 2 : 1, posts: 16, rail: true });
  }
  s.visit(60, 'switchback', 'The high return', [-270, -31], [-369, -8],
    'A tight return bridge carries the climb over the through road. The lower route stays open beneath both ramps.',
    'Follow the curve between the outer rails, then try the road underneath.', 15.7);
  s.pad(-334, -42, 242, 149, 32, 31);
  s.pad(-270, -31, 9, 9, 32, 5);
  const turn = Array.from({ length: 21 }, (_, i) => {
    const a = Math.PI * i / 20;
    return [-422 - 32 * Math.sin(a), 21 + 32 * Math.cos(a)];
  });
  s.street('hairpin/in', 'High Return', [[cx, 53], [-422, 53]], [44, 48], 8, { layer: 2, posts: 20, rail: true });
  s.street('hairpin/end', 'High Return', turn, turn.map((_, i) => 48 + .25 * i), 8, { layer: 2, posts: 18, rail: true });
  s.street('hairpin/out', 'High Return', [[-422, -11], [-316, -11], [-254, -11]], [53, 59, 62], 8,
    { layer: 2, posts: 22, rail: true });
  s.street('underpass', 'Lower cut', [[-388, -106], [-388, 0], [-388, 79]], [32, 32, 29], 8, { cut: true });
  s.street('hairpin/down', 'Hill link', [[-254, -11], [-232, -48], [-239, -149], [-311, -175], [-371, -170],
    [-389, -116], [-388, -106]], [62, 59, 50, 44, 38, 33, 32], 8, { cut: 9, rail: true });
}
