import { roll } from './math.js';

// The four connected plots share an east-west service road in district
// coordinates. Each overhead span belongs to the plot at its first tower.
export function planPowerYard(yard) {
  const { code, seed, asset, link, road, finish, v } = yard;
  const tower = (key, x, y, turn = false, junction = false) =>
    asset(
      key,
      'tower',
      x,
      y,
      6.8,
      6.8,
      { name: 'Transmission tower ' + key, power: 'tower', structure: 'lattice', height: '35', voltage: '132000' },
      { turn, junction }
    );
  const line = (key, a, b) =>
    link(key, 'line', [a, b], {
      name: 'Ridge transmission line',
      power: 'line',
      voltage: '132000',
      circuits: '2',
      cables: '6'
    });
  const cable = (key, path, voltage = '11000') =>
    link(key, 'cable', path, { name: 'Buried collector cable', power: 'cable', location: 'underground', voltage });
  const drive = (key, path) =>
    road(key, path, {
      highway: 'service',
      access: 'permissive',
      surface: code === 'grid' ? 'concrete' : 'gravel',
      width: '4'
    });
  const rear = {
    wind: [-48, 48, 132],
    pylons: [-18, 55, 150],
    grid: [0, 104],
    solar: [-46, 46]
  }[code];
  for (let i = 0; i < rear.length && rear[i] < 72; i++) {
    const x = rear[i];
    tower('T' + (i + 1), x, -65, false, code === 'pylons' && i === 0);
    if (i + 1 < rear.length) line('span' + i, [x, -65], [rear[i + 1], -65]);
  }

  if (code === 'wind') {
    // Stagger the rows across the prevailing wind, leaving the rear
    // corridor and the road clear of the full rotor sweep.
    const yaw = (roll(seed, 11) - 0.5) * 0.76;
    const shift = 6 + Math.round(roll(seed, 12) * 6);
    drive('access', [
      [0, 90],
      [0, 36],
      [0, -29],
      [0, -53]
    ]);
    let i = 0;
    for (const [y, dx] of [
      [-29, shift],
      [36, -shift]
    ]) {
      const end = [];
      for (const side of [-1, 1]) {
        const x = dx + 41 * side;
        const key = 'W' + ++i;
        asset(
          key,
          'turbine',
          x,
          y,
          6,
          6,
          {
            name: 'Ridge turbine ' + key,
            power: 'generator',
            'generator:source': 'wind',
            'generator:method': 'wind_turbine',
            'generator:output:electricity': '250 kW',
            height: '51',
            'rotor:diameter': '29'
          },
          { radius: 3, hub: 36.5, blade: 14.5, yaw, phase: roll(seed, i + 30) * 2 * Math.PI }
        );
        cable('collector' + i, [
          [x, y],
          [0, y],
          [0, -49],
          [19, -49]
        ]);
        end.push([x - 5 * side, y]);
      }
      drive('spur' + i, [end[0], [0, y], end[1]]);
    }
    asset('relay', 'inverter', 19, -49, 8, 4, {
      name: 'Wind farm collector',
      power: 'transformer',
      'voltage:primary': '11000',
      'voltage:secondary': '132000'
    });
    cable(
      'feed',
      [
        [19, -49],
        [48, -49],
        [48, -65]
      ],
      '132000'
    );
    return finish({
      name: 'Ridge Wind Farm',
      tags: { power: 'plant', 'plant:source': 'wind', 'plant:output:electricity': '1 MW' },
      description: 'Four turbines on two staggered service lanes',
      facts: [
        ['Turbines', '4 × 250 kW'],
        ['Rotor diameter', '29 m'],
        ['Blade tip height', '51 m']
      ],
      start: [4, 66],
      look: [-25, 15],
      pitch: 0.46
    });
  }
  if (code === 'pylons') {
    drive('access', [
      [0, 90],
      [0, 24],
      [0, -47],
      [42, -47]
    ]);
    drive('service', [
      [0, 24],
      [-44, 24],
      [-44, -44]
    ]);
    tower('T3', -18, 3, true);
    tower('T4', -18, 66, true);
    line('turn', [-18, -65], [-18, 3]);
    line('spur', [-18, 3], [-18, 66]);
    const poles = [-64, -36, -7, 24, 55, 99];
    for (let i = 0; i + 1 < poles.length; i++) {
      const x = poles[i];
      asset('pole' + i, 'pole', x, 51, 0, 0, {
        name: 'Distribution pole ' + (i + 1),
        power: 'pole',
        height: '10',
        voltage: '11000'
      });
      link(
        'branch' + i,
        'distribution',
        [
          [x, 51],
          [poles[i + 1], 51]
        ],
        { name: 'Switchyard feeder', power: 'minor_line', cables: '3', voltage: '11000' }
      );
    }
    return finish({
      name: 'Overhead Transmission Corridor',
      tags: { landuse: 'industrial', utility: 'power', voltage: '132000' },
      description: 'A double circuit turns above a local distribution line',
      facts: [
        ['Steel towers', '4'],
        ['Transmission', '132 kV · two circuits'],
        ['Local line', '11 kV']
      ],
      start: [18, 41],
      look: [-18, -6],
      pitch: 0.31
    });
  }
  if (code === 'grid') {
    drive('access', [
      [0, 90],
      [0, 32],
      [0, -3],
      [0, -51]
    ]);
    drive('court', [
      [-61, 32],
      [0, 32],
      [61, 32]
    ]);
    drive('cross', [
      [-61, -3],
      [0, -3],
      [61, -3]
    ]);
    for (const side of [-1, 1]) {
      const row = side < 0 ? 'A' : 'B';
      const centre = side * 32;
      asset('bus' + row, 'gantry', centre, -38, 39, 3, {
        name: 'Incoming gantry ' + row,
        power: 'portal',
        height: '15',
        voltage: '132000'
      });
      link(
        'drop' + row,
        'drop',
        [
          [0, -65],
          [centre, -38]
        ],
        { name: 'Incoming circuit ' + row, power: 'line', voltage: '132000', cables: '3' },
        { side }
      );
      for (const j of [-1, 1]) {
        const x = centre + 12 * j,
          id = row + (j < 0 ? '1' : '2');
        asset('switch' + id, 'switch', x, -19, 12, 6, {
          name: 'Circuit breaker ' + id,
          power: 'switch',
          switch: 'circuit_breaker',
          voltage: '132000'
        });
        asset('unit' + id, 'transformer', x, 13, 13, 9, {
          name: 'Power transformer ' + id,
          power: 'transformer',
          transformer: 'power',
          'voltage:primary': '132000',
          'voltage:secondary': '11000'
        });
        link(
          'bus' + id,
          'busbar',
          [
            [x, -38],
            [x, -19],
            [x, 13]
          ],
          { name: 'Busbar ' + id, power: 'line', line: 'busbar', cables: '3', voltage: '132000' }
        );
        cable('output' + id, [
          [x, 13],
          [x, 27],
          [-51, 27],
          [-51, 51]
        ]);
      }
    }
    asset(
      'output',
      'pole',
      -51,
      51,
      0,
      0,
      { name: 'Outgoing feeder', power: 'pole', voltage: '11000', height: '10' },
      { outlet: true }
    );
    asset('control', 'control', 36, 52, 27, 13, {
      name: 'Relay and control room',
      man_made: 'works',
      height: '6'
    });
    return finish({
      name: 'East Switchyard',
      tags: { power: 'substation', substation: 'distribution', voltage: '132000;11000' },
      description: 'Four transformer bays connect the overhead grid to local feeders',
      facts: [
        ['Incoming', '132 kV'],
        ['Outgoing', '11 kV'],
        ['Transformer bays', '4']
      ],
      start: [-6, 37],
      look: [-24, -18],
      pitch: 0.1
    });
  }
  const facing = v[1] >= 0 ? 1 : -1;
  drive('spine', [
    [0, 90],
    [0, 55],
    [0, -50]
  ]);
  for (const side of [-1, 1]) {
    const x = 33 * side,
      bank = side < 0 ? 'A' : 'B';
    drive('loop' + bank, [
      [0, 55],
      [63 * side, 55],
      [63 * side, -50],
      [0, -50]
    ]);
    for (let j = 0; j < 8; j++) {
      const y = -40 + 12 * j;
      const key = bank + (j + 1);
      asset(
        key,
        'panels',
        x,
        y,
        48,
        4.4,
        {
          name: 'Photovoltaic row ' + key,
          power: 'generator',
          'generator:source': 'solar',
          'generator:method': 'photovoltaic',
          'generator:output:electricity': '32 kW'
        },
        { facing, columns: 40, rows: 2, tilt: 24 }
      );
      cable(
        'dc' + key,
        [
          [x, y],
          [59 * side, y],
          [59 * side, 65],
          [x, 65]
        ],
        '1000'
      );
    }
    asset('inverter' + bank, 'inverter', x, 65, 8, 4, {
      name: 'Inverter station ' + bank,
      power: 'converter',
      voltage: '11000'
    });
    asset('step' + bank, 'transformer', x, -57, 13, 9, {
      name: 'Solar step-up transformer ' + bank,
      power: 'transformer',
      'voltage:primary': '11000',
      'voltage:secondary': '132000'
    });
    cable('feed' + bank, [
      [x, 65],
      [67 * side, 65],
      [67 * side, -57],
      [x, -57]
    ]);
    cable(
      'export' + bank,
      [
        [x, -57],
        [x, -65],
        [46 * side, -65]
      ],
      '132000'
    );
  }
  finish({
    name: 'South Solar Farm',
    tags: { power: 'plant', 'plant:source': 'solar', 'plant:output:electricity': '512 kW' },
    description: '1,280 photovoltaic modules in two banks with separate inverters',
    facts: [
      ['Modules', '1,280 × 400 W'],
      ['Output', '512 kW'],
      ['Fixed tilt', '24°']
    ],
    start: [5, 54],
    look: [29, 21],
    pitch: 0.035
  });
}
