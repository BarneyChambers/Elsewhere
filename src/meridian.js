import { isleEase, isleOval, isleRect } from './isle-survey.js';
import { isleRail } from './isle-rail.js';

export function surveyMeridian(s) {
  s.relief = (x, z) => ({ h: 12 + 58 * isleEase((-z - 104) / 181) * isleEase((-x - 258) / 80) });
  s.visit(42, 'skybeam', 'Above the beam', [-31, 5], [0, 0],
    'The gold M2 rides on top of a concrete beam. A flight of steps at each station links the platform to the street.',
    'Climb to the yellow boarding sign and select Ride M2 in Exploration.', 16.5);
  const stops = [[-355, 'Hill Gate'], [0, 'Central'], [281, 'Arena'], [455, 'East End']];
  isleRail(s, 'M2', 'Golden Line', 'Monorail', stops.map(([x, name]) => [[x, 0], 20, name, 12]));
  s.visit(48, 'streetcar', 'The green tram', [17, 26], [-25, 14],
    'A green tram shares the central boulevard. Raised platforms separate waiting passengers from the traffic lanes.',
    'Find the T3 sign on the south side of the tracks and ride west.', 16.5);
  s.street('boulevard', 'Meridian Boulevard', [[-488, 14], [-355, 14], [0, 14], [281, 14], [455, 14]], 12, 19);
  isleRail(s, 'T3', 'Market Tram', 'Tram', stops.map(([x, name]) => [[x, 14], 12.31, name + ' Street', 12]));
  s.visit(43, 'gondola', 'The long cable', [-351, 79], [-355, -98],
    'A suspended cabin crosses the city and climbs to the hill. Each span sags between its own pair of supports.',
    'Board C4 at the south station. Watch the city recede below you.', 15.6);
  isleRail(s, 'C4', 'Beacon Cable', 'Cable car', [[[-355, 52], 26, 'Exchange', 12],
    [[-355, -100], 32, 'West Market', 12], [[-355, -328], 80, 'Beacon Hill', 70]]);
  s.visit(49, 'airlink', 'From gate to gate', [-268, 367], [-214, 360],
    'The automatic shuttle connects three airport halls. Both end stations serve the central concourse.',
    'Ride A5 to the last terminal, then return to the intermediate stop.', 15.8);
  const terminals = [[-237, 'Arrivals'], [0, 'Concourse'], [237, 'Departures']];
  isleRail(s, 'A5', 'Airlink', 'People mover', terminals.map(([x, name]) => [[x, 360], 19, name, 12]));
  for (const [x, name] of terminals) {
    s.hall('terminal/' + x, name, x, 408, 103, 43, 12, 12,
      { building: 'transportation', style: 'glass', doors: [0, 2], mezzanine: 7, tags: { aeroway: 'terminal' } });
    s.route('terminal/' + x + '/link', 'Concourse link', [[x, 364.7], [x, 386.5]], 19, 4, { layer: 1, rail: true });
    s.route('terminal/' + x + '/loft', 'Upper lobby', [[x, 386.5], [x, 395], [x - 18, 395]], 19, 5, { layer: 1, rail: true });
    s.stair('terminal/' + x + '/stair', 'Concourse stair', [[x - 18, 395], [x - 18, 397.5], [x - 18, 416]], [19, 19, 12], 4, { layer: 1 });
    s.route('terminal/' + x + '/lobby', 'Terminal hall', [[x - 18, 416], [x, 416], [x, 386.5]], 12, 4);
    s.route('terminal/' + x + '/path', 'Arrivals walk', [[x - 28.15, 364.7], [x - 28.15, 379], [x, 379], [x, 386.5]], 12);
  }
  s.parking('air', -231, 339, 12, [-1, 0]);
  s.parking('airport', -362, 89, 12, [0, 1]);
  s.parking('boulevard', -39, 31, 12, [1, 0]);
  s.street('airport-road', 'Airport Road', [[-355, 52], [-355, 332], [0, 332], [281, 332]], 12);
  s.area('apron', 'apron', isleRect(0, 464, 551, 66), { surface: 'concrete', name: 'Airport apron' }, { y: 12 });
  for (const x of [-237, 0, 237]) s.prop('airbridge/' + x, 'airbridge', [x, 446], 12);
  s.visit(50, 'transfer', 'Three levels at Central', [-31, 25], [2, 9],
    'A single walk links the underground market to the T3 street stop and the M2 platform eight metres above it.',
    'Walk south to the market steps or climb west of Central for the monorail.', 17.4);
  s.route('transfer', 'Central transfer', [[-30.6, 4.7], [-30.6, 18.7], [-17, 18.7], [-17, 28], [9, 28], [9, 38]], 12, 3);
  s.stair('market/stairs', 'Market steps', [[9, 38], [9, 54], [9, 61]], [12, 5, 5], 4, { cut: 2.5, layer: -1 });
  s.visit(70, 'vaults', 'The underground market', [9, 35], [9, 58],
    'Stairs descend to a barrel-lit arcade below the square. Eight shops have individual entrances off the lower passage.',
    'Walk downstairs and step through a shop door beneath the street.', 17.3);
  s.pad(61, 68, 109, 42, 5, 3.5, 'paving');
  s.deck('market/lower', 'Lower market', 61, 68, 108, 42, 5, { layer: -1 });
  s.deck('market/square', 'Market Square', 66, 68, 107, 50, 12, { lid: true });
  s.route('market/passage', 'Market Arcade', [[9, 61], [9, 68], [26, 68], [50, 68], [74, 68], [98, 68]], 5, 5, { layer: -1 });
  for (const side of [-1, 1]) for (const [i, x] of [26, 50, 74, 98].entries()) {
    const id = 'shop/' + x + '/' + side;
    const shop = ['books', 'bakery', 'clothes', 'florist', 'coffee', 'optician', 'shoes', 'gift'][i + (side > 0 ? 4 : 0)];
    s.hall(id, shop[0].toUpperCase() + shop.slice(1), x, 68 + side * 12, 21, 14, 5, 5,
      { building: 'retail', style: 'market', tags: { location: 'underground', layer: '-1', shop }, doors: [side > 0 ? 0 : 2] });
    s.route(id + '/entry', 'Shop entrance', [[x, 68], [x, 68 + side * 5]], 5, 2.8, { layer: -1 });
  }
  s.visit(47, 'underway', 'The buried crossroads', [-462, 189], [-378, 189],
    'Two roads meet below the park. Approach ramps descend seven metres and the upper streets cross without a junction.',
    'Take the S1 over the sea and back through the tunnel. At the underground junction, turn south for the airport.', 15.3);
  const trunk = [];
  for (const [i, ps] of [
    [[-459, 189], [-386, 189], [-355, 189], [0, 189], [386, 189], [459, 189]],
    [[0, 102], [0, 169], [0, 189], [0, 219], [0, 299]]
  ].entries()) {
    const last = ps.length - 1;
    const mouths = [0, last - 1].map(j => s.street('ramp/' + i + '/' + j, 'Tunnel ramp', ps.slice(j, j + 2),
      j ? [5, 12] : [12, 5], 9, { cut: 3, layer: -1, role: 'ramp' }));
    const bore = s.street('bore/' + i, 'Underpark ' + (i ? 'South' : 'East'), ps.slice(1, -1), 5, 9,
      { cut: 3, layer: -1, role: 'bore' });
    if (!i) trunk.push(bore, mouths[1], mouths[0]);
  }
  s.deck('lid/ns', 'Park crossing', 0, 194, 17, 50, 12, { lid: true });
  s.deck('lid/ew', 'Linear park', 0, 189, 772, 17, 12, { lid: true });
  southCoast(s, trunk);
  s.parking('gate', -259, 47, 12, [0, 1]);
  s.street('park', 'Upper Avenue', [[-284, 189], [-183, 189], [0, 189], [274, 189]], 12, 6);
  s.visit(53, 'gatehouse', 'Through the gatehouse', [-251, 56], [-251, 101],
    'Two wings carry a shared upper floor across the road. An open portal separates the traffic lane from both entrances.',
    'Walk through the arch and return through the side door.', 17.2);
  s.street('gate', 'Gate Street', [[-251, 14], [-251, 62], [-251, 110], [-251, 189]], 12, 9);
  for (const x of [-270, -232]) s.hall('gate/' + x, 'Gate Lodge', x, 98, 24, 27, 12, 7.5,
    { doors: [0, 2], style: 'brick' });
  s.hall('gate/span', 'Customs House', -251, 98, 62, 27, 19.5, 6.3, { doors: [], style: 'brick', tags: { layer: '1' } });

  s.visit(37, 'jetty', 'The projecting storey', [-193, 123], [-192, 96],
    'The upper workshop projects four metres past the recessed shopfront. A footpath follows the sheltered strip.',
    'Stand beneath the overhang and look along the exposed joists.', 17.5);
  for (const x of [-188, -116]) {
    s.hall('base/' + x, 'Workshop', x, 87, 32, 27, 12, 5, { style: 'brick', doors: [2] });
    s.hall('upper/' + x, 'Weaving room', x, 89, 32, 31, 17, 5.5, { style: 'vine', doors: [x === -188 ? 1 : 3] });
  }
  s.route('under', 'Weavers Walk', [[-210, 102], [-152, 102], [-88, 102]], 12, 2.7);
  s.visit(57, 'skybridge', 'Weavers crossing', [-152, 117], [-152, 89],
    'A glazed footbridge links the upper workshop doors. Below, a second path passes under the span.',
    'Climb the stair in the gap and enter either workshop.', 17.2);
  s.route('cross', 'Weavers Bridge', [[-172, 89], [-152, 89], [-132, 89]], 17, 4, { layer: 1, rail: true, glass: true });
  s.stair('cross/stair', 'Weavers stair', [[-152, 72], [-152, 86.5], [-152, 89]], [12, 17, 17], 3.2, { layer: 1 });
  s.route('cross/under', 'Yarn Alley', [[-152, 82], [-152, 102], [-152, 126]], 12, 3.5);
  s.visit(56, 'pillars', 'The covered walk', [-201, -32], [-105, -32],
    'Paired columns carry the market roof. Open bays leave space to cross between the arcade and the square.',
    'Walk through a gap between the columns and head towards the south gate.', 17.2);
  s.route('arcade', 'Cloth Hall Walk', [[-224, -32], [-157, -32], [-90, -32]], 12, 8, { role: 'arcade' });
  s.visit(99, 'citadel', 'Four city gates', [-157, -47], [-157, -82],
    'Four gate openings interrupt a continuous stone circuit. Two streets cross inside the old quarter.',
    'Pass through the south gate, turn at the square and leave by another gate.', 15.9);
  for (const sign of [-1, 1]) {
    const x = -157 + sign * 98, z = -151 + sign * 94;
    s.wall('rampart/' + sign + '/a', [[x, -158], [x, -245], [-157 + sign * 7, -245]], 12, 9, { barrier: 'city_wall' });
    s.wall('rampart/' + sign + '/b', [[x, -144], [x, -57], [-157 + sign * 7, -57]], 12, 9, { barrier: 'city_wall' });
    for (const side of [-1, 1]) {
      s.prop('turret/' + sign + '/' + side, 'turret', [x, -151 + side * 94], 12, { height: 14, radius: 5 });
      s.prop('gate-ns/' + sign + '/' + side, 'turret', [-157 + side * 9, z], 12, { height: 12, radius: 2.6 });
      s.prop('gate-ew/' + sign + '/' + side, 'turret', [x, -151 + side * 9], 12, { height: 12, radius: 2.6 });
    }
    s.point('gate-ns/' + sign, 'gate', [-157, z], { barrier: 'entrance', historic: 'city_gate' }, { y: 12 });
    s.point('gate-ew/' + sign, 'gate', [x, -151], { barrier: 'entrance', historic: 'city_gate' }, { y: 12 });
  }
  s.street('old-ns', 'King Street', [[-157, -274], [-157, -245], [-157, -151], [-157, -57], [-157, -32], [-157, 14]], 12);
  s.street('old-ew', 'Guild Street', [[-291, -151], [-255, -151], [-157, -151], [-59, -151], [0, -151]], 12, 7, { cut: 7 });
  for (const x of [-230, -203, -177, -136, -110, -83]) for (const [i, z] of [-211, -176, -126, -91].entries())
    s.hall('guild/' + x + '/' + z, 'Guild House', x, z, 20, 24, 12, s.r(6, 13),
      { gable: true, style: 'vine', doors: [i % 2 ? 2 : 0] });

  s.visit(39, 'portico', 'Courts above courts', [143, 130], [143, 87],
    'Three open courts share a pair of stair flights. Each landing has a separate numbered workshop door.',
    'Take the stair to number three and look down into the first court.', 17.1);
  for (let i = 0; i < 3; i++) {
    const y = 12 + 5 * i;
    s.deck('court/' + i, 'Lantern Court ' + (i + 1), 174, 76, 48, 37, y, { layer: i, posts: i > 0 });
    s.hall('lantern/' + i, 'Lantern House ' + (i + 1), 210, 76, 24, 37, y, 5,
      { doors: [3], style: 'market', tags: { 'addr:housenumber': String(i + 1), 'addr:street': 'Lantern Court', layer: String(i) } });
    s.route('door/' + i, 'Lantern Court', [[143, 76], [174, 76], [198, 76]], y, 3, { layer: i });
  }
  s.route('court/approach', 'Lantern approach', [[143, 130], [143, 94], [149, 94], [149, 76]], 12, 3.5);
  s.stair('court/stair/1', 'Lantern stair', [[143, 94], [143, 92], [143, 78], [143, 76]], [12, 12, 17, 17], 3.5, { layer: 1 });
  s.route('court/link/1', 'First landing', [[136, 76], [143, 76]], 17, 3.6, { layer: 1 });
  s.stair('court/stair/2', 'Lantern stair', [[136, 76], [136, 78], [136, 92], [136, 94]], [17, 17, 22, 22], 3.5, { layer: 2 });
  s.route('court/link/2', 'Second landing', [[136, 94], [143, 94], [143, 76]], 22, 3.6, { layer: 2 });
  s.visit(46, 'highwalk', 'The two walks', [242, 124], [244, 76],
    'Two elevated walks cross a street at five and ten metres. The upper path continues to a planted roof.',
    'Climb the court stairs and follow the higher walkway east.', 16.6);
  s.street('lower', 'Market Street', [[245, 14], [245, 76], [245, 189]], 12, 8);
  for (const [i, z] of [[1, 98], [2, 54]]) {
    const y = 12 + 5 * i;
    s.route('high/' + i, 'Sky Walk ' + i, [[174, 76], [174, z], [245, z], [296, z]], y, 4,
      { layer: i, rail: true, posts: 24 });
    if (i === 1) s.stair('high/stair', 'East steps', [[296, 98], [296, 113]], [17, 12], 4, { layer: 1 });
  }
  s.visit(40, 'orchard', 'An orchard on the roof', [329, 122], [333, 86],
    'A broad stair rises to a rooftop garden. A parapet surrounds the fruit trees, benches and inhabited roof pavilion.',
    'Climb the southern flight to the garden gate.', 16.9);
  s.hall('garden/base', 'Orchard Hall', 330, 69, 68, 54, 12, 9.92, { style: 'brick', doors: [1, 3] });
  s.deck('garden/roof', 'Roof garden', 330, 69, 68, 54, 22, { garden: true, layer: 2 });
  s.wall('garden/wall', [[296, 57], [296, 96], [327, 96]], 22, 1.3);
  s.wall('garden/wall2', [[333, 96], [364, 96], [364, 42], [296, 42], [296, 51]], 22, 1.3);
  s.stair('garden/stair', 'Orchard stair', [[330, 123], [330, 97.25], [330, 96]], [12, 22, 22], 4, { layer: 2 });
  s.route('garden/path', 'Pear Walk', [[296, 54], [330, 54], [330, 76], [330, 96]], 22, 3, { layer: 2 });
  s.hall('garden/home', 'Garden flat', 351, 56, 16, 18, 22, 4, { style: 'vine', gable: true });
  s.route('garden/door', 'Garden door', [[330, 69], [351, 69], [351, 65]], 22, 2, { layer: 2 });
  for (const x of [306, 318, 343, 355]) for (const z of [73, 86])
    s.prop('pear/' + x + '/' + z, 'orchard', [x, z], 22, { height: s.r(3, 5) }, { natural: 'tree' });
  meridianPrecincts(s);
  meridianStreets(s);
}

function meridianPrecincts(s) {
  s.visit(67, 'care', 'The hospital courts', [256, -273], [256, -328],
    'The public forecourt faces a glazed entrance. A separate lane serves the wards and a rear court gives staff a private approach.',
    'Follow the covered walk between the reception hall and the clinical wings.', 16.2);
  s.area('hospital', 'hospital', isleRect(253, -348, 291, 157), { amenity: 'hospital', name: 'Meridian General' }, {}, 12);
  for (const [i, name] of ['Day surgery', 'Reception', 'Diagnostics'].entries()) {
    const x = 166 + 90 * i;
    s.hall('ward/' + i, name, x, -352, 55, 47, 12, 11, { doors: [0, 2], style: 'care', building: 'hospital' });
    s.route('ward/' + i + '/front', 'Patient walk', [[x, -312], [x, -328.5]], 12, 4);
    s.route('ward/' + i + '/back', 'Staff walk', [[x, -375.5], [x, -391]], 12, 3, { tags: { access: 'private' } });
  }
  s.route('wards', 'Patient gallery', [[166, -312], [256, -312], [346, -312]], 12, 5, { role: 'arcade' });
  s.street('reception', 'Public drop-off', [[86, -259], [256, -259], [256, -283]], 12);
  s.route('reception/way', 'Reception walk', [[256, -283], [256, -312]], 12);
  s.street('ambulance', 'Service Lane', [[389, -254], [389, -407], [121, -407]], 12, 7,
    { highway: 'service', tags: { access: 'delivery' } });
  s.route('staff', 'Staff court', [[121, -407], [121, -391], [166, -391], [256, -391], [346, -391]], 12, 3,
    { tags: { access: 'private' } });
  s.route('service/door', 'Equipment link', [[346, -407], [346, -391]], 12, 3);

  s.visit(68, 'terraces', 'The home end', [281, -29], [281, -137],
    'Four radial aisles climb the stands from the perimeter gates. The southern approach leads directly back to the tram.',
    'Enter through the south gate and climb to the upper seating ring.', 15.8);
  s.area('stadium', 'stadium', isleOval(281, -135, 119, 89, 88), { leisure: 'stadium', name: 'Meridian Bowl' },
    { y: 12, centre: s.at([281, -135]) }, 12);
  s.zone('pitch', 'pitch', isleRect(281, -135, 105, 68), { leisure: 'pitch', sport: 'soccer' },
    { cover: 'pitch' }, { y: 12 });
  s.route('stadium/approach', 'Matchday Way', [[281, 18.7], [281, 16.1], [281, 4.7], [281, -46]], [12.31, 12, 12, 12], 7);
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2;
    const p = d => [281 + (119 - d) * Math.cos(a), -135 + (89 - d) * Math.sin(a)];
    s.point('stadium/gate/' + i, 'gate', p(0), { barrier: 'entrance', name: 'Gate ' + (i + 1) }, { y: 12 });
    s.stair('stadium/aisle/' + i, 'Stand ' + (i + 1), [p(0), p(12), p(20), p(36)], [12, 12, 21, 12], 4, { layer: 1 });
  }
  const ring = Array.from({ length: 65 }, (_, i) => [281 + 99 * Math.cos(i * Math.PI / 32), -135 + 69 * Math.sin(i * Math.PI / 32)]);
  s.route('stadium/ring', 'Upper concourse', ring, 21, 4.2, { layer: 1 });
  s.route('stadium/tram-link', 'Arena crossing', [[264, 18.7], [270, 18.7], [281, 18.7]], [12, 12.31, 12.31], 3);
  s.route('stadium/pitch', 'Players’ tunnel', [[281, -82], [281, -101]], 12, 4);
  s.route('stadium/link', 'Stadium crossing', [[264, 18.7], [264, 25], [281, 25], [281, 18.7]], 12, 3);
  s.visit(69, 'sanctuary', 'The twin cloisters', [0, -250], [0, -357],
    'A procession road links two planted courts, a vaulted hall and a pair of towers. Open arcades surround both gardens.',
    'Walk the outer cloister to the tower door and cross to the second court.', 16);
  s.area('minster', 'minster', isleRect(0, -350, 205, 183), { amenity: 'place_of_worship', name: 'Meridian Minster' });
  s.hall('nave', 'Lantern Hall', 0, -365, 43, 108, 12, 17, { style: 'minster', gable: true,
    building: 'cathedral', doors: [0, 1, 2, 3] });
  s.route('procession', 'Procession Way', [[0, -151], [0, -276], [0, -311]], 12, 6);
  for (const sign of [-1, 1]) {
    const x = sign * 60;
    s.hall('belfry/' + sign, 'Belfry', x, -411, 24, 24, 12, 29, { style: 'minster', building: 'tower' });
    s.route('cloister/' + sign, 'Cloister', [[x, -298], [sign * 88, -298], [sign * 88, -386], [x, -386],
      [sign * 32, -386], [sign * 32, -365], [sign * 32, -298], [x, -298]], 12, 5, { role: 'arcade' });
    s.route('cloister/' + sign + '/entry', 'Court entry', [[0, -276], [x, -276], [x, -298]], 12, 4);
    s.route('cloister/' + sign + '/tower', 'Tower entry', [[x, -386], [x, -399]], 12, 4);
    s.route('cloister/' + sign + '/nave', 'Hall entry', [[sign * 32, -365], [sign * 21.5, -365]], 12, 4);
    s.deck('garden/' + sign, 'Cloister garden', x, -342, 41, 71, 12, { garden: true });
    for (const z of [-367, -350, -333, -316]) s.prop('cypress/' + sign + '/' + z, 'cypress', [x, z], 12, { height: 8 });
  }
}

// The stations belong to street blocks. Leave an unbroken footway in
// front of each address and a gap behind the platforms for transfers.
function meridianStreets(s) {
  s.number = 50;
  for (const [name,x,z,w,d] of [
    ['Central', 14, 7, 242, 63], ['West Market', -355, 6, 145, 54],
    ['Matchday Square', 285, -5, 123, 68], ['Gate Parade', -157, -29, 161, 50],
    ['Promenade', -157, -151, 44, 58], ['Cloister Steps', 0, -299, 93, 21],
    ['Hospital Court', 256, -304, 222, 46], ['Lantern Square', 178, 74, 108, 82],
    ['Weavers Yard', -172, 100, 202, 67], ['Airport Plaza', 0, 365, 589, 50]
  ]) s.zone('plaza/' + x + '/' + z, 'plaza', isleRect(x,z,w,d),
    { place: 'square', name, surface: 'paving_stones' }, { cover: 'paving' }, { y: 12 }, 15);
  s.street('cross-city', 'Founders Road', [[95,14],[95,-21],[95,-81],[95,-151],[95,-259]], 12, 8);
  s.street('warren', 'The Warren', [[0,-151],[95,-151],[135,-151]], 12, 7);
  s.street('tower-row', 'Station Street', [[-44,-21],[95,-21],[165,-21]], 12, 7);
  s.street('tower-row/end', 'Tower Lane', [[-44,-21],[-44,14]], 12, 7);
  s.street('market-row', 'Elder Street', [[-44,-81],[95,-81],[146,-81]], 12);
  s.street('exchange-link', 'Exchange Road', [[-355,52],[-321,52],[-321,14],[-321,-54]], 12, 7);
  s.street('west-row', 'Royal Parade', [[-448,-54],[-321,-54],[-275,-54]], 12, 7);
  s.route('stadium/west', 'Spectators Walk', [[135,-151],[135,-135],[162,-135]], 12, 5);
  s.route('exchange/walk', 'Exchange Walk', [[-342,52],[-342,14]], 12, 3);
  s.route('north-foyer', 'Station Walk', [[0,4.7],[0,-21]], 12, 4);
  s.route('cathedral-walk', 'Cathedral Walk', [[0,-81],[0,-151]], 12, 4);
  s.number = 48;
  const rows = [
    [-21, -1, [-25,8,42,73,117,150]],
    [-81, -1, [-24,22,55,119]],
    [-54, 1, [-435,-402,-286]],
    [14, 1, [-207,-172,-135,-95,-65,383,415,454]],
    [14, -1, [191,359,395,432,470]]
  ];
  const names = ['Atlas', 'Cadence', 'Crown', 'North Light', 'Paper', 'Arc', 'Regent', 'Heron'];
  let serial = 0;
  for (const [street, side, xs] of rows) for (const x of xs) {
    const id = 'civic/' + serial, depth = s.r.int(16, 21), width = s.r.int(20, 25);
    const high = (street < 0 && x > -50) || x > 350;
    const floors = high ? s.r.int(4, 11) : s.r.int(2, 5);
    const face = street + side * (street === 14 ? side < 0 ? 27 : 24 : 11);
    const title = names[(serial * 5 + 3) % names.length] + (high ? ' Tower' : ' House');
    const use = high ? 'office' : serial % 2 ? 'hotel' : 'apartments';
    s.hall(id, title, x, face + side * depth / 2, width, depth, 12, floors * 3.8,
      { style: high ? 'glass' : serial % 2 ? 'brick' : 'vine', building: use, doors: [side < 0 ? 2 : 0],
        gable: !high, tags: { 'building:levels': String(floors), 'addr:housenumber': String(10 + serial) } });
    // Join the frontage to the clear pedestrian strip, away from the tracks.
    const verge = street + side * (street === 14 ? side < 0 ? 23 : 14 : 6);
    s.route(id + '/walk', title, [[x,verge],[x,face]], 12, 3.2);
    serial++;
  }
}

// Continue the two tunnel ramps over the coast. The vertical curves
// meet each ramp at its existing grade, then flatten before the wheel
// turns. Each bend eases from zero curvature into a 205 m radius arc
// and back out to a straight. The same chainage drives the 3D signs.
function southCoast(s, [bore, out, back]) {
  const crest = 64, radius = 205, transition = .12, count = 96;
  const run = Math.PI * radius / (1 - transition), step = run / count;
  const approach = [], heights = [], gradient = 7 / 73;
  for (let i = 0; i <= 16; i++) {
    const d = crest * i / 16;
    approach.push([459 + d, 189]);
    heights.push(12 + gradient * d * (1 - .5 * d / crest));
  }
  const lane = [approach.at(-1)];
  function angle(t) {
    const q = Math.min(t, 1 - t);
    const turn = (q < transition ? q * q / (2 * transition) : q - .5 * transition) * Math.PI / (1 - transition);
    return t < .5 ? turn : Math.PI - turn;
  }
  for (let i = 0; i < count; i++) {
    const [x, z] = lane[i], a = angle((i + .5) / count);
    lane.push([x + Math.cos(a) * step, z + Math.sin(a) * step]);
  }
  const foot = lane.at(-1)[1], span = 459 + crest, y = heights.at(-1);
  lane.at(-1)[0] = span;
  const options = { layer: 1, highway: 'primary', rail: true, posts: 26, role: 'seaway',
    tags: { ref: 'S1', lanes: '2', surface: 'asphalt' } };
  const east = [], west = [];
  for (const sign of [1, -1]) {
    const arc = sign === 1 ? 'east' : 'west';
    const reflect = ([x, z]) => [x * sign, z];
    const branch = sign === 1 ? east : west;
    branch.push(s.street('coast/' + arc + '/rise', 'Underpark Rise', approach.map(reflect), heights, 9, { ...options, crest }));
    branch.push(s.street('coast/' + arc, sign === 1 ? 'East Sound' : 'West Sound', lane.map(reflect), y, 11,
      { ...options, bend: sign, radius }));
  }
  const straight = s.street('coast/south', 'South Coast Viaduct', [[span, foot], [0, foot], [-span, foot]], y, 11, options);
  // Measure one continuous survey from the west portal. The west side
  // is drawn outwards, so the return trip traverses its vertices in reverse.
  const roads = [bore, out, ...east, straight, west[1], west[0], back];
  let metres = 0;
  for (const f of roads) {
    const marks = [metres];
    for (let i = 1; i < f.p.length; i++) {
      const [x, z] = f.p[i - 1], [a, b] = f.p[i];
      metres += Math.hypot(a - x, b - z);
      marks.push(metres);
    }
    f.isle.loop = { marks: west.includes(f) ? marks.reverse() : marks };
    f.tags.ref = 'S1';
  }
  for (const f of roads) f.isle.loop.metres = metres;
  // Join the airport at street level. A driver reaching the north
  // mouth can rejoin Gate Street without crossing the cut at grade.
  s.street('airport-link', 'Terminal Approach', [[0,299], [0,332]], 12, 9);
  s.parking('bore', -8, 314, 12, [0, -1]);
  s.street('market-link', 'South Market Road', [[0,102], [0,93], [-12,93], [-28,109], [-42,125], [-251,125]], 12, 8);
}
