// The four utility plots face the same street. A process connection
// ends on a real asset, even where the line continues on the next lot.
export function planWaterYard({ code, asset, link, road, finish }) {
  const hall = (key, x, y, w, d, height, name, tags = {}) =>
    asset(key, 'hall', x, y, w, d, { man_made: 'works', name, height: String(height), ...tags }, { height });
  const tank = (key, type, x, y, radius, height, name, content) =>
    asset(
      key,
      type,
      x,
      y,
      2 * radius,
      2 * radius,
      { man_made: 'storage_tank', name, height: String(height), content },
      { height, radius }
    );
  function pipe(key, path, substance, name, elevated = false) {
    link(
      key,
      'main',
      path,
      {
        man_made: 'pipeline',
        substance,
        name,
        location: elevated ? 'overground' : 'underground',
        ...(elevated ? { height: '5.6' } : { layer: '-1' })
      },
      { elevated }
    );
  }
  function hatch(key, x, y, name) {
    asset(key, 'vault', x, y, 3.8, 2.6, { man_made: 'manhole', manhole: 'heating', name });
  }
  function lanes(front, back) {
    road(
      'drive',
      [
        [0, 90],
        [0, front],
        [0, back],
        [0, -63]
      ],
      { width: '7', access: 'permissive' }
    );
    for (const y of [front, back])
      road(
        y === front ? 'forecourt' : 'rear',
        [
          [-59, y],
          [0, y],
          [59, y]
        ],
        { width: '5' }
      );
  }
  function stop(name, tags, description, facts, start, look, pitch) {
    asset('sign', 'board', -16, 70, 15, 0.65, { tourism: 'information', information: 'board', name });
    finish({ name, tags, description, facts, start, look, pitch });
  }

  if (code === 'water' || code === 'sewage') {
    const fresh = code === 'water';
    lanes(20, -26);
    hall('pump', 34, 45, 36, 24, 8, fresh ? 'Raw water pump house' : 'Sewage lift station', {
      man_made: 'pumping_station',
      pumping_station: fresh ? 'water' : 'sewage'
    });
    hall('works', -34, 45, 46, 28, 11, fresh ? 'Rapid sand filtration hall' : 'Inlet screens and grit removal', {
      industrial: fresh ? 'water_filter' : 'wastewater'
    });
    for (const side of [-1, 1]) {
      const x = 34 * side,
        n = side === -1 ? 1 : 2;
      if (fresh) {
        tank('settler' + n, 'settler', x, -2, 15, 3.3, 'Settling tank ' + n, 'water');
        tank('reservoir' + n, 'reservoir', x, -50, 16, 9, 'Covered service reservoir ' + n, 'water');
        pipe(
          'raw' + n,
          [
            [34, 45],
            [x + 4, 26],
            [x + 4, -2]
          ],
          'water',
          'Raw water feed ' + n
        );
        pipe(
          'filter' + n,
          [
            [x - 4, -2],
            [x - 4, 27],
            [-34, 45]
          ],
          'water',
          'Filter inlet ' + n
        );
        pipe(
          'clean' + n,
          [
            [-34, 45],
            [x + 23, 26],
            [x + 23, -50],
            [x, -50]
          ],
          'water',
          'Filtered water main ' + n
        );
      } else {
        asset(
          'air' + n,
          'aeration',
          x,
          -2,
          43,
          29,
          { man_made: 'basin', basin: 'aeration', name: 'Aeration lanes ' + n, height: '1.6' },
          { height: 1.6 }
        );
        tank('clarifier' + n, 'clarifier', x, -50, 16.5, 2.8, 'Final clarifier ' + n, 'wastewater');
        pipe(
          'inlet' + n,
          [
            [-34, 45],
            [x, 27],
            [x, -2]
          ],
          'sewage',
          'Screened inlet ' + n
        );
        pipe(
          'transfer' + n,
          [
            [x, -2],
            [x, -50]
          ],
          'wastewater',
          'Clarifier feed ' + n
        );
      }
    }
    if (fresh) {
      pipe(
        'delivery',
        [
          [-34, -50],
          [-34, -71],
          [0, -71],
          [34, -71],
          [34, -50]
        ],
        'water',
        'Reservoir distribution header'
      );
      pipe(
        'distribution',
        [
          [0, -71],
          [0, 78]
        ],
        'water',
        'Drinking water distribution main'
      );
      stop(
        'Northbank Waterworks',
        { man_made: 'water_works', landuse: 'industrial' },
        'Twin settling tanks and two covered drinking water reservoirs.',
        [
          ['Treatment', 'Settling and sand filtration'],
          ['Storage', '2 covered reservoirs'],
          ['Tank diameter', '32 m']
        ],
        [-7, 24],
        [-34, -6],
        0.065
      );
    } else {
      pipe(
        'lift',
        [
          [34, 78],
          [34, 45],
          [-34, 45]
        ],
        'sewage',
        'Pumped inlet'
      );
      pipe(
        'outfall',
        [
          [-34, -50],
          [-34, -71],
          [34, -71],
          [34, -50],
          [65, -50]
        ],
        'water',
        'Treated outfall'
      );
      asset('outlet', 'outlet', 65, -50, 6, 8, { man_made: 'outfall', name: 'Treated effluent sampling chamber' });
      stop(
        'Reedbed Reclamation Plant',
        { man_made: 'wastewater_plant', landuse: 'industrial' },
        'Six aeration lanes feed a pair of 33 m clarifiers.',
        [
          ['Inlet', 'Lift station and screens'],
          ['Aeration', '6 lanes'],
          ['Outlet', 'Monitored effluent main']
        ],
        [8, -24],
        [34, -50],
        0.055
      );
    }
    return;
  }

  if (code === 'heat') {
    lanes(26, -30.5);
    hall('plant', -35, -3, 48, 46, 17, 'District boiler hall', {
      power: 'plant',
      'plant:output:hot_water': 'yes',
      'plant:source': 'gas'
    });
    hall('dispatch', -34, 48, 40, 23, 8, 'Heat dispatch and controls');
    hall('exchange', 34, 48, 40, 23, 10, 'Plate heat exchangers');
    for (const [i, x] of [-47, -23].entries()) {
      asset(
        'stack' + i,
        'stack',
        x,
        -53,
        8,
        8,
        { man_made: 'chimney', name: 'Boiler stack ' + (i + 1), height: '46' },
        { radius: 4, height: 46 }
      );
      link(
        'flue' + i,
        'flue',
        [
          [x, -24],
          [x, -53]
        ],
        { man_made: 'duct', name: 'Flue duct ' + (i + 1) }
      );
    }
    tank('store', 'store', 34, -53, 18, 24, 'Thermal accumulator', 'hot_water');
    pipe(
      'header',
      [
        [-14, -7],
        [34, -7],
        [34, -53]
      ],
      'hot_water',
      'Twin elevated heat mains',
      true
    );
    pipe(
      'feed',
      [
        [34, -7],
        [34, 3],
        [34, 48]
      ],
      'hot_water',
      'Accumulator circuit'
    );
    pipe(
      'supply',
      [
        [34, 3],
        [64, 3],
        [75, 3]
      ],
      'hot_water',
      'Sunfold supply and return'
    );
    link(
      'tunnel',
      'tunnel',
      [
        [34, 48],
        [64, 48],
        [64, 3],
        [64, -55]
      ],
      { man_made: 'tunnel', tunnel: 'yes', layer: '-1', utility: 'heating', name: 'District utility tunnel' }
    );
    for (const y of [48, 3, -55]) hatch('access' + y, 64, y, 'Utility tunnel access');
    hatch('manifold', 34, 3, 'Distribution valve chamber');
    stop(
      'Copperline Heat Station',
      { power: 'plant', landuse: 'industrial', 'plant:output:hot_water': 'yes' },
      'Twin stacks, a 24 m heat store and a buried supply to the glasshouses.',
      [
        ['Stacks', '2 at 46 m'],
        ['Storage', 'Hot water'],
        ['Distribution', 'Twin mains to Sunfold']
      ],
      [18, 22],
      [-26, -26],
      0.235
    );
    return;
  }

  if (code === 'glass') {
    lanes(26, -35);
    hall('pack', 34, 50, 47, 23, 7, 'Produce grading and packing hall');
    hall('plant', -34, 50, 43, 23, 6.5, 'Irrigation and heating plant');
    for (const side of [-1, 1]) {
      const x = 34 * side,
        crop = side < 0 ? 'tomatoes' : 'peppers';
      asset(
        crop,
        'glasshouse',
        x,
        -5,
        46,
        50,
        {
          man_made: 'greenhouse',
          material: 'glass',
          crop,
          name: side < 0 ? 'Tomato house' : 'Pepper house',
          height: '7'
        },
        { height: 7, crop }
      );
      for (let i = 0; i < 5; i++) {
        const n = i + (side < 0 ? 1 : 6);
        asset(
          'tunnel' + n,
          'polytunnel',
          side * (13 + i * 11),
          -55,
          8,
          29,
          { man_made: 'greenhouse', material: 'plastic', crop: 'lettuce', name: 'Salad tunnel ' + n, height: '4' },
          { height: 4, crop: 'lettuce' }
        );
      }
      const path =
        side < 0
          ? [
              [-34, 50],
              [-34, 32],
              [-34, 20]
            ]
          : [
              [-34, 32],
              [x, 32],
              [x, 20]
            ];
      pipe('bed' + side, path, 'hot_water', 'Glasshouse heating loop');
    }
    pipe(
      'supply',
      [
        [-75, 3],
        [-66, 3],
        [-66, 50],
        [-34, 50]
      ],
      'hot_water',
      'Copperline supply and return'
    );
    hatch('valves', -66, 3, 'Glasshouse service valves');
    stop(
      'Sunfold Glasshouses',
      { landuse: 'greenhouse_horticulture', crop: 'vegetables' },
      'Two heated glasshouses and ten salad tunnels beside the packing hall.',
      [
        ['Glass area', '4,600 m²'],
        ['Crops', 'Tomatoes, peppers and lettuce'],
        ['Heating', 'Copperline district heat']
      ],
      [5, 35],
      [34, 8],
      0.08
    );
  }
}
