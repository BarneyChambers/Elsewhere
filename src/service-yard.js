// The sorting floor and radio station use the same lorry loop. Its two
// through lanes meet at surveyed vertices, leaving all four pads accessible.
export function planServiceYard(yard) {
  const { code, asset, road, finish } = yard;
  if (code !== 'radio' && code !== 'waste') return;
  const waste = code === 'waste';
  const name = waste ? 'Materials Recovery Park' : 'Relay Ridge';
  const lane = { width: '7', surface: 'asphalt', name: name + ' Drive' };
  road(
    'drive',
    [
      [0, 90],
      [0, 59],
      [0, 0],
      [0, -59]
    ],
    lane
  );
  for (const sign of [-1, 1]) {
    const x = 60 * sign;
    road(
      sign < 0 ? 'west' : 'east',
      [
        [0, 59],
        [x, 59],
        [x, 0],
        [x, -59],
        [0, -59]
      ],
      lane
    );
  }
  road(
    'cross',
    [
      [-60, 0],
      [0, 0],
      [60, 0]
    ],
    lane
  );
  asset('directory', 'directory', 12, 71, 7, 1.4, { name, information: 'board', height: '4.6' });
  if (waste) {
    asset('transfer', 'transfer', -32, 27, 38, 38, {
      amenity: 'waste_transfer_station',
      name: 'Transfer hall',
      waste: 'municipal',
      height: '12',
      material: 'steel'
    });
    asset('scale', 'scale', 35, 44, 23, 11, {
      man_made: 'works',
      name: 'Scale house',
      industrial: 'waste_management',
      height: '5'
    });
    asset('bridge', 'weighbridge', 14, 42, 6, 16, {
      amenity: 'weighbridge',
      name: 'Lorry scale',
      maxweight: '60',
      surface: 'metal'
    });
    const streams = [
      ['glass', 'Glass', 0x1b8171],
      ['paper', 'Paper', 0x387199],
      ['metal', 'Metal', 0xae512f],
      ['plastic', 'Plastic', 0xe49d28]
    ];
    for (const [i, [material, title, colour]] of streams.entries()) {
      asset(
        'skip-' + material,
        'skip',
        14 + i * 11,
        22,
        8,
        12,
        {
          amenity: 'recycling',
          recycling_type: 'container',
          ['recycling:' + material]: 'yes',
          name: title + ' recycling bay',
          height: '2.8'
        },
        { material, colour, number: i + 1 }
      );
    }
    // The sealed cell is grassed over. The adjacent active face shows
    // the daily cover and the new lift, each with its own vent wells.
    for (const [x, number, capped] of [
      [-31, 1, true],
      [31, 2, false]
    ]) {
      asset(
        'cell-' + number,
        'cell',
        x,
        -31,
        42,
        38,
        {
          landuse: 'landfill',
          name: capped ? 'Capped cell' : 'Active cell',
          waste: 'residual',
          surface: capped ? 'grass' : 'earth',
          height: capped ? '9' : '6',
          ref: String(number)
        },
        { capped, number }
      );
    }
    finish({
      name,
      tags: {
        landuse: 'industrial',
        industrial: 'waste_management',
        amenity: 'recycling',
        recycling_type: 'centre'
      },
      description: 'Four recycling bays, an open transfer hall and two landfill cells',
      facts: [
        ['Recycling', '4 bays'],
        ['Scale', '60 t'],
        ['Landfill', '2 cells']
      ],
      start: [-8, 71],
      look: [0, 14],
      pitch: 0.04
    });
  } else {
    asset('radio', 'lattice', -31, -31, 16, 16, {
      man_made: 'tower',
      'tower:type': 'communication',
      'tower:construction': 'lattice',
      'communication:radio': 'yes',
      name: 'Broadcast tower',
      height: '96'
    });
    asset('cellular', 'cellular', 47, 44, 7, 7, {
      man_made: 'mast',
      'tower:type': 'communication',
      'tower:construction': 'monopole',
      'communication:mobile_phone': 'yes',
      name: 'Cellular mast',
      height: '36'
    });
    // Bearings here are relative to the surveyed frontage. Tilt gives
    // the elevation of the reflector axis above the local horizon.
    const antennas = [
      [25, 26, 24, -28, 40],
      [20, -32, 18, 18, 57],
      [45, -20, 14, -8, 32]
    ];
    for (const [i, [x, y, diameter, bearing, tilt]] of antennas.entries()) {
      asset(
        'dish-' + (i + 1),
        'dish',
        x,
        y,
        diameter,
        diameter,
        {
          man_made: 'satellite_dish',
          'communication:satellite': 'yes',
          name: 'Earth station ' + (i + 1),
          diameter: String(diameter),
          height: String(diameter + 2),
          ref: 'D' + (i + 1)
        },
        { radius: diameter / 2, bearing, tilt }
      );
    }
    asset('operations', 'operations', -32, 29, 33, 24, {
      man_made: 'works',
      industrial: 'telecommunication',
      'communication:radio': 'yes',
      name: 'Network operations',
      height: '8'
    });
    for (const x of [-45, -32, -19]) {
      asset('plant' + x, 'cooler', x, 10, 9, 6, {
        man_made: 'works',
        name: 'Equipment cooling',
        height: '3.4',
        industrial: 'telecommunication'
      });
    }
    finish({
      name,
      tags: { landuse: 'industrial', industrial: 'telecommunication', man_made: 'communications_tower' },
      description: 'A 96 m broadcast tower, cellular mast and three satellite dishes',
      facts: [
        ['Radio', '96 m'],
        ['Cellular', '36 m'],
        ['Dishes', '14–24 m']
      ],
      start: [-5, 71],
      look: [-9, -12],
      pitch: 0.32
    });
  }
}
