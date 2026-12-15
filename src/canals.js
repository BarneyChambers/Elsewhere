import { add, mix, random, length } from './math.js';

// The shipping cut receives the lifted water at its landward end.
// The other canals open into it, so they all share the tidal datum.
export function buildCanalTown(s, build) {
  const { W, name, seed } = s;
  const { channel } = build;
  const r = random(seed + 78);
  const X = [175 + r.int(-7, 7), Math.round(W * 0.518) + r.int(-13, 13), W - 82];
  const Y = r.int(170, 198);
  const sea = channel('cut', 'canal', 69, 0, W + 92, 0, 42, name + ' Ship Canal', 0, 11);
  const canals = [sea];
  const titles = ['Lock Canal', 'Market Canal', 'Basin Canal'];
  for (const [i, x] of X.entries()) canals.push(channel('canal/' + i, 'canal', x, -Y, x, Y, 28, titles[i], 0, 12));
  for (const d of [-1, 1])
    canals.push(
      channel(
        'canal/' + (d < 0 ? 'north' : 'south'),
        'canal',
        X[0],
        Y * d,
        X[2],
        Y * d,
        26,
        d < 0 ? 'North Canal' : 'South Canal',
        0,
        12
      )
    );
  Object.assign(s, { X, Y, sea, canals });
  canalStreets(s, build, r);
}

function canalStreets(s, build, r) {
  const { X, Y, name, u, v, W, quay, crest } = s;
  const { at, plot, path, pin, block } = build;
  const bridges = [],
    banks = [],
    houseboats = [],
    islands = [],
    frontages = [];
  const town = plot(
    'quarter',
    'quarter',
    block((W + 41) * 0.5, 0, W - 41, 2 * (Y + 141)),
    { landuse: 'residential', name: name + ' Canal Quarter' },
    quay,
    11
  );
  const route = pin(
    'centre',
    'town',
    at((X[0] + X[1]) / 2, Y / 2 + 4),
    { place: 'neighbourhood', name: town.tags.name },
    quay,
    11
  );
  const walk = (key, ps, title) =>
    path(
      key,
      'towpath',
      ps,
      { highway: 'footway', width: '3', surface: 'paving_stones', ...(title && { name: title }) },
      quay,
      14
    );
  const street = (key, ps, title, car) =>
    path(
      key,
      'street',
      ps,
      {
        highway: car ? 'residential' : 'footway',
        width: car ? '7' : '4',
        surface: car ? 'asphalt' : 'paving_stones',
        name: title,
        ...(car && { lanes: '2', maxspeed: '25' })
      },
      quay,
      12
    );
  // A bridge clears the towpath on either bank as well as the channel.
  // The first and last survey stations are exactly at pavement height.
  function bridge(key, x, y, axis, half, car, title) {
    const h = car ? 5.83 : 5.54;
    const span = half + 12,
      run = span + (car ? 39 : 23);
    const p = at(x, y);
    const ps = [-run, -span, span, run].map(d => add(p, axis, d));
    const f = path(
      key,
      'bridge',
      ps,
      {
        highway: car ? 'residential' : 'footway',
        bridge: 'yes',
        layer: '1',
        name: title,
        width: car ? '9.2' : '4.2',
        foot: 'yes',
        surface: car ? 'asphalt' : 'wood',
        ...(car && { lanes: '2', maxspeed: '25' })
      },
      [quay, h, h, quay],
      12,
      { u: axis, centre: p, run, span, clearance: h - 0.63 }
    );
    bridges.push(f);
    return f;
  }
  const outer = Y + 86,
    west = 89,
    east = W - 29;
  for (const side of [-1, 1]) {
    const y = side * outer;
    const title = side < 0 ? 'North Parade' : 'South Parade';
    path(
      'parade/ramp' + side,
      'street',
      [at(0, y), at(7, y), at(46, y)],
      { highway: 'residential', width: '7', name: title, surface: 'asphalt' },
      [crest, crest, quay],
      12
    );
    street('parade/' + side, [at(46, y), at(west, y), at(east, y)], title, true);
    street('lock/' + side, [at(west, y), at(west, side * 37)], 'Lockside', true);
  }
  path(
    'approach',
    'street',
    [at(0, -180), at(7, -180), at(46, -180), at(west, -180)],
    { highway: 'residential', surface: 'asphalt', width: '7', name: 'Pump Bank' },
    [crest, crest, quay, quay],
    12
  );
  const breakwater = bridge('port-bridge', east, 0, v, 21, true, 'Harbour Bridge');
  for (const side of [-1, 1]) {
    street('port/' + side, [at(east, outer * side), breakwater.p[side > 0 ? 3 : 0]], 'Harbour Road', true);
  }
  const m = Y * 0.5 + 4,
    mids = [(X[0] + X[1]) * 0.5, (X[1] + X[2]) * 0.5];
  for (const [i, x] of mids.entries()) {
    const title = i ? 'Weavers Walk' : 'Market Street';
    const bridgesHere = [-Y, 0, Y].map((y, k) =>
      bridge(
        'cross/' + i + '/' + k,
        x,
        y,
        v,
        k === 1 ? 21 : 13,
        !i,
        (k === 1 ? '' : k === 0 ? 'North ' : 'South ') + (i ? 'Weavers Bridge' : 'Market Bridge')
      )
    );
    for (let j = 0; j < 4; j++) {
      const a = bridgesHere[j - 1]?.p.at(-1) || at(x, -outer),
        b = bridgesHere[j]?.p[0] || at(x, outer);
      street('across/' + i + '/' + j, [a, b], title, !i);
    }
  }
  for (const d of [-1, 1]) {
    const direction = d < 0 ? 'North' : 'South',
      z = d * m;
    const crossing = X.map((x, j) =>
      bridge(
        'walk/' + d + '/' + j,
        x,
        z,
        u,
        14,
        false,
        direction + ' ' + ['Lock', 'Market', 'Basin'][j] + ' Footbridge'
      )
    );
    for (let i = 0; i < 4; i++) {
      const a = crossing[i - 1]?.p.at(-1) || at(west, z),
        b = crossing[i]?.p[0] || at(east, z);
      street('walk/' + d + '/street' + i, [a, b], direction + ' Steps', false);
    }
    for (let i = 0; i < 2; i++) {
      const blockId = 'isle/' + d + '/' + i;
      const x0 = X[i] + 21,
        x1 = X[i + 1] - 21,
        mid = mids[i];
      const lo = 28.5,
        hi = Y - 21;
      const place = direction + (i ? ' Weavers Quay' : ' Market Quay');
      const corners = [at(x0, d * lo), at(x1, d * lo), at(x1, d * hi), at(x0, d * hi)];
      const bank = walk(blockId + '/quay', [...corners, corners[0]], place);
      banks.push(bank);
      for (const side of [-1, 1])
        walk(blockId + '/alley/' + side, [
          at(mid + side * 12, d * lo),
          at(mid + side * 12, z),
          at(mid + side * 12, d * hi)
        ]);
      const isle = plot(blockId, 'isle', corners, { place: 'island', name: place }, quay, 13, {
        centre: at(mid, z),
        code: (d < 0 ? 'N' : 'S') + (i + 1)
      });
      islands.push(isle);
      const streets = [];
      // Walk around each reclaimed block in frontage order. Leave the
      // transverse alleys clear all the way from one quay to the next.
      for (const side of [-1, 1]) {
        const start = side < 0 ? x0 + 4 : mid + 19,
          end = side < 0 ? mid - 19 : x1 - 4;
        for (const row of [lo, hi]) {
          const sign = row === lo ? d : -d;
          streets.push({ a: start, b: end, y: d * row, sign, axis: u.map(k => -sign * k) });
        }
      }
      let number = 1;
      for (const { a, b, y, sign, axis } of streets) {
        const n = Math.max(1, Math.floor((b - a) / r(11.1, 16.5)));
        for (let k = 0; k < n; k++) {
          const w = (b - a) / n - 1.65,
            x = mix(a, b, (k + 0.5) / n);
          const d = r(12, 17.3);
          const key = blockId + '/house' + number;
          const type = number === 1 ? (i ? 'cafe' : 'bakery') : number === 3 && i ? 'workshop' : 'home';
          const building = waterfrontHouse(
            build,
            r,
            key,
            x,
            y + sign * (d / 2 + 6.7),
            axis,
            w,
            d,
            quay,
            place,
            number++,
            type
          );
          frontages.push(building);
          walk(key + '/path', [at(x, y), building.polder.door]);
        }
      }
      islandCourts(s, build, { blockId, frontages, walk, x0, x1, mid, lo, hi, m, d, i, place, number });
    }
    // Public waterfront on the outer bank, linked to the parade by two
    // clear walks per block. A landing occupies the intervening frontage.
    const zBank = d * (Y + 20.5);
    walk('outer/quay' + d, [at(X[0] - 31, zBank), at(X[2] + 26, zBank)], direction + ' Towpath');
    for (const [j, x] of [X[0] - 31, X[1] - 30, X[1] + 30, X[2] + 26].entries()) {
      walk('outer/alley' + d + '/' + j, [at(x, zBank), at(x, d * outer)]);
    }
  }
  Object.assign(s, {
    town,
    route,
    islands,
    banks,
    frontages,
    bridges,
    breakwater,
    west,
    east,
    outer,
    m,
    houseboats
  });
  canalLandings(s, build, r);
  canalFrontages(s, build, r);
  canalWalls(s, build);
}

// A level stone apron sits over each sloping bank. Survey the ends rather
// than drawing long unbroken walls through tributaries and ferry ramps.
function canalWalls(s, { at, plot }) {
  const { X, Y, u, v, quay, W } = s;
  const quays = (s.quays = []);
  function wall(x, y, end, axis, side) {
    const horizontal = axis === u;
    const inland = (horizontal ? v : u).map(k => k * side);
    const start = horizontal ? x : y;
    const edge = metre => (horizontal ? at(metre, y) : at(x, metre));
    // Leave a slip down to the original bank on long sections.
    const cut = start + (end - start) * 0.32;
    const spans =
      end - start > 104
        ? [
            [start, cut - 2.4],
            [cut + 2.4, end]
          ]
        : [[start, end]];
    for (const [a, b] of spans) {
      const p = add(edge(a), inland, 0.04);
      const q = add(edge(b), inland, 0.04);
      const ring = [p, q, add(q, inland, 4.86), add(p, inland, 4.86)];
      if (side !== (horizontal ? 1 : -1)) ring.reverse();
      quays.push(
        plot(
          'quay/' + quays.length,
          'quay',
          ring,
          { man_made: 'quay', surface: 'paving_stones', material: 'stone' },
          quay,
          15,
          { edge: [p, q], u: axis, inland }
        )
      );
    }
  }
  for (const d of [-1, 1]) {
    let start = 69;
    for (let i = 0; i < X.length; i++) {
      const x = X[i];
      wall(start, d * 21, x - 14, u, d);
      start = x + 14;
      if (i) wall(X[i - 1] + 14, d * (Y - 13), x - 14, u, -d);
      for (const side of [-1, 1]) {
        const outer = (i === 0 && side < 0) || (i === 2 && side > 0);
        const end = outer ? Y : Y - 17.9;
        wall(x + side * 14, d < 0 ? -end : 25.9, d < 0 ? -25.9 : end, v, side);
      }
    }
    wall(start, d * 21, W - 6, u, d);
    const north = d * (Y + 13);
    for (const [a, b] of [
      [X[0] + 5.25, X[0] + 37.6],
      [X[0] + 42.4, X[2] - 43.4],
      [X[2] - 38.6, X[2] - 5.25]
    ])
      wall(a, north, b, u, d);
  }
}

function waterfrontHouse(build, r, key, x, y, axis, w, d, h, street, number, type) {
  const levels = r.int(2, 5);
  const tags = {
    building: type === 'workshop' ? 'commercial' : type === 'home' ? 'apartments' : 'retail',
    'building:levels': String(levels),
    height: (levels * 3.25 + 0.27).toFixed(2),
    'building:material': r() > 0.33 ? 'brick' : 'plaster',
    'addr:housenumber': String(number),
    'addr:street': street,
    'roof:shape': r() < 0.65 ? 'gabled' : 'flat'
  };
  if (type === 'bakery') {
    tags.shop = 'bakery';
    tags.name = street + ' Bakery';
  }
  if (type === 'cafe') {
    tags.amenity = 'cafe';
    tags.name = street + ' Café';
  }
  if (type === 'workshop') {
    tags.craft = 'tailor';
    tags.name = street + ' Tailors';
  }
  return build.building(key, 'canalhouse', x, y, axis, w, d, h, tags, { use: type, number });
}

// W1 goes around the two outer bends. The centreline pulls alongside
// each landing and moves back to the middle of the channel before a bridge.
function canalLandings(s, build, r) {
  const { at, plot, path, pin, block, building } = build;
  const { X, Y, name, u, v, quay, W } = s;
  const p = [],
    stops = [],
    docks = [];
  const [left, , right] = X;
  const labels = ['West Gate', 'Fish Market', 'South Basin', 'Weavers Steps'];
  const radius = 11;
  function corner(x, y, a) {
    for (let i = 0; i <= 7; i++) {
      const angle = ((a + i / 7) * Math.PI) / 2;
      p.push(at(x + radius * Math.cos(angle), y + radius * Math.sin(angle)));
    }
  }
  for (const d of [-1, 1]) {
    const xs = d < 0 ? [left + 40, right - 41] : [right - 41, left + 40];
    for (const x of xs) {
      const i = stops.length,
        key = 'landing/' + i;
      const title = labels[i],
        y = d * Y;
      const q = at(x, y + d * 6.4);
      const stop = pin(
        key,
        'stop',
        at(x, y + d * 10.16),
        { amenity: 'ferry_terminal', public_transport: 'platform', ref: 'W1', ferry: 'yes', name: title },
        1.17,
        13,
        { u, v, side: d, index: i, berth: q }
      );
      const pier = plot(
        key + '/pier',
        'landing',
        block(x, y + d * 10.44, 18, 4.24),
        { man_made: 'pier', material: 'wood', floating: 'yes', name: title + ' Landing' },
        1.17,
        14,
        { u, v, side: d, centre: stop.p[0] }
      );
      const access = path(
        key + '/ramp',
        'gangway',
        [at(x, y + d * 20.5), at(x, y + d * 12.56), stop.p[0]],
        {
          highway: 'footway',
          surface: 'wood',
          bridge: 'yes',
          layer: '1',
          width: '2.7'
        },
        [quay, 1.17, 1.17],
        14
      );
      p.push(
        at(x + 24 * d, y),
        at(x + 12 * d, y + 4.35 * d),
        at(x + 6 * d, y + 6.4 * d),
        q,
        at(x - 6 * d, y + 6.4 * d),
        at(x - 12 * d, y + 4.35 * d),
        at(x - 24 * d, y)
      );
      docks.push(pier);
      stops.push({ index: i, stop, pier, access, berth: q, metres: length(p.slice(0, -3)) });
      const shop = building(
        key + '/hall',
        i === 1 ? 'market' : 'wharf',
        x,
        y + d * 45,
        u.map(k => -d * k),
        31,
        17,
        quay,
        {
          building: i === 1 ? 'retail' : 'warehouse',
          'building:levels': i === 1 ? '2' : '3',
          'building:material': 'brick',
          height: i === 1 ? '7.0' : '10.7',
          name: i === 1 ? name + ' Fish Market' : title + ' Warehouse',
          ...(i === 1 ? { amenity: 'marketplace' } : {})
        }
      );
      path(
        key + '/walk',
        'towpath',
        [at(x, y + d * 20.5), shop.polder.door],
        { highway: 'footway', width: '3.5', surface: 'paved' },
        quay,
        14
      );
      s.frontages.push(shop);
    }
    if (d < 0) {
      corner(right - radius, -Y + radius, -1);
      corner(right - radius, Y - radius, 0);
    } else {
      corner(left + radius, Y - radius, 1);
      corner(left + radius, -Y + radius, 2);
    }
  }
  p.push(p[0]);
  const waterbus = path(
    'waterbus',
    'waterbus',
    p,
    { route: 'ferry', ferry: 'passenger', name: name + ' Waterbus', ref: 'W1' },
    0,
    13,
    { metres: length(p), stops: stops.length }
  );
  const market = s.frontages.find(f => f.polder.kind === 'market');
  const beacon = pin(
    'beacon',
    'beacon',
    at(W - 9, 41),
    { man_made: 'lighthouse', height: '19', name: name + ' Harbour Light' },
    quay,
    13,
    { u, v }
  );
  path(
    'beacon/path',
    'towpath',
    [at(W - 29, 86), at(W - 9, 86), at(W - 9, 48)],
    { highway: 'footway', width: '2.4' },
    quay,
    15
  );
  for (let i = 0; i < 2; i++)
    for (const d of [-1, 1]) {
      const a = X[i],
        b = X[i + 1],
        mid = (a + b) / 2;
      for (const side of [-1, 1]) {
        const x = mid + (b - a) * 0.268 * side,
          y = 16.8 * d;
        const size = r(12.5, 17.4);
        const vessel = plot(
          'boat/' + s.houseboats.length,
          'boat',
          block(x, y, size, 4.42),
          {
            man_made: 'ship',
            ship: 'boat',
            mooring: 'yes',
            name: ['Lark', 'Kestrel', 'Heron', 'Swift', 'Finch', 'Petrel', 'Dipper', 'Curlew'][s.houseboats.length]
          },
          0.83,
          15,
          { u, v, side: d, centre: at(x, y), size, paint: r.int(0, 4) }
        );
        s.houseboats.push(vessel);
      }
    }
  Object.assign(s, { stops, docks, waterbus, market, beacon });
}

// Landward blocks face the parade. The working wharves and market
// loading doors face the boats, away from the through road.
function canalFrontages(s, build, r) {
  const { at, pin, path, plot, block, building } = build;
  const { X, Y, W, D, u, v, west, east, outer, quay, name } = s;
  const avenue = (key, ps, title) =>
    path(
      'coast/' + key,
      'towpath',
      ps,
      { highway: 'footway', surface: 'paving_stones', width: '3', ...(title && { name: title }) },
      quay,
      14
    );
  const tree = (x, y, key) =>
    pin(
      'tree/' + key,
      'tree',
      at(x, y),
      { natural: 'tree', height: r(5.3, 11.4).toFixed(1), leaf_type: 'broadleaved' },
      quay,
      16
    );
  const ports = [];
  for (const d of [-1, 1]) {
    const label = d < 0 ? 'North Parade' : 'South Parade';
    const key = 'parade/' + d + '/';
    const axis = u.map(k => -d * k);
    const harbour = d < 0 ? 'Customs' : 'Chandlers';
    const bands = [95, X[0] + 91, X[1] + 47, W - 67];
    for (let j = 0; j < 3; j++) {
      const a = bands[j] + 10,
        b = bands[j + 1] - 10,
        ref = key + j + '/';
      if (j === 1) {
        const x = (a + b) / 2;
        plot(
          ref + 'plaza',
          'square',
          block(x, d * (outer + 36), b - a, 59),
          { place: 'square', name: harbour + ' Square', surface: 'paving_stones', 'area:highway': 'pedestrian' },
          quay,
          13,
          { u, v, centre: at(x, d * (outer + 36)) }
        );
        const civic = building(
          ref + 'hall',
          d < 0 ? 'customs' : 'stepshall',
          x,
          d * (outer + 46),
          axis,
          49,
          27,
          quay,
          {
            name: d < 0 ? name + ' Customs House' : 'Chandlers Hall',
            building: 'civic',
            amenity: d < 0 ? 'townhall' : 'community_centre',
            'building:material': 'stone',
            'building:levels': d < 0 ? '4' : '3',
            height: d < 0 ? '15.2' : '11.6',
            'addr:street': label
          }
        );
        avenue(ref + 'front', [at(x, d * outer), civic.polder.door]);
        s.frontages.push(civic);
        for (const side of [-1, 1])
          for (let i = 0; i < 4; i++)
            tree(x + side * (b - a) * 0.38, d * (outer + 14 + 14 * i), ref + side + '-' + i);
      } else {
        const n = Math.max(2, Math.floor((b - a) / r(16.6, 20.6)));
        for (let i = 0; i < n; i++) {
          const x = mix(a, b, (i + 0.5) / n),
            depth = r(18.4, 23.4);
          const f = waterfrontHouse(
            build,
            r,
            ref + i,
            x,
            d * (outer + 9 + depth * 0.5),
            axis,
            (b - a) / n - 2.4,
            depth,
            quay,
            label,
            j * 40 + i + 1,
            i === 0 ? 'workshop' : i === n - 1 ? 'cafe' : 'home'
          );
          s.frontages.push(f);
          avenue(ref + i + '/path', [at(x, d * outer), f.polder.door]);
          if (i > 0) tree(mix(a, b, i / n), d * (outer + 6.5), ref + i);
        }
        plot(
          ref + 'park',
          'garden',
          block((a + b) / 2, d * (outer + 49), b - a, 28),
          { leisure: 'park', name: harbour + (j ? ' Gardens' : ' Green') },
          quay,
          13
        );
      }
      avenue(ref + 'lane', [at(a - 10, d * outer), at(a - 10, d * (outer + 73))]);
    }
    const promenade = d * (outer + 73);
    avenue(key + 'park', [at(75, promenade), at(W - 48, promenade)], harbour + ' Promenade');
    const dunes = D - outer - 84;
    if (dunes > 45)
      plot(
        key + 'sands',
        'dunes',
        block(W * 0.5, d * (D - dunes / 2), W - 85, dunes - 8),
        { natural: 'sand', name: harbour + ' Sands' },
        null,
        12
      );
    for (const [i, amount] of [52, 129, 217].entries()) {
      const y = d * amount,
        x = 64;
      const home = building(
        key + 'lock' + i,
        'wharf',
        x,
        y,
        v.map(x => -x),
        i === 1 ? 32 : 24,
        18,
        quay,
        {
          building: 'warehouse',
          'building:material': 'brick',
          'building:levels': '2',
          height: '8.0',
          'addr:street': 'Lockside',
          'addr:housenumber': String(i * 2 + (d < 0 ? 1 : 2))
        }
      );
      avenue(key + 'link' + i, [at(west, y), home.polder.door]);
      s.frontages.push(home);
    }
    // Store rows split at the approach to each ferry and every bridge.
    const blank = [
      0,
      X[0] - 31,
      X[0] + 40,
      (X[0] + X[1]) * 0.5,
      X[1] - 30,
      X[1] + 30,
      (X[1] + X[2]) * 0.5,
      X[2] - 41,
      X[2] + 26,
      W
    ];
    for (let i = 1; i < blank.length - 2; i++) {
      const start = blank[i] + (i === 2 || i === 7 ? 21 : 8),
        end = blank[i + 1] - (i === 1 || i === 6 ? 21 : 8);
      if (end - start < 19) continue;
      const n = Math.floor((end - start) / 24) || 1;
      for (let k = 0; k < n; k++) {
        const x = mix(start, end, (k + 0.5) / n),
          ref = key + 'store/' + i + '/' + k;
        const f = building(ref, 'wharf', x, d * (Y + 49), axis, (end - start) / n - 2.8, 24, quay, {
          building: 'warehouse',
          height: '8.7',
          'building:levels': '2',
          'building:material': 'brick',
          'addr:housenumber': String(1 + ports.length),
          'addr:street': (d < 0 ? 'North' : 'South') + ' Towpath'
        });
        ports.push(f);
        s.frontages.push(f);
        avenue(ref + '/lane', [at(x, d * (Y + 20.5)), f.polder.door]);
      }
    }
    const a = X[2] + 21;
    avenue(key + 'basin', [at(a, d * (Y + 20.5)), at(a, d * 28), at(W - 10, d * 28)], 'Harbour Quay');
    avenue(key + 'basin/entry', [at(east, d * 145), at(a, d * 145)]);
    avenue(key + 'inlet', [
      at(west, d * 37),
      at(west, d * 28),
      at(X[0] - 21, d * 28),
      at(X[0] - 21, d * (Y + 20.5))
    ]);
  }
}

// The through alleys connect the two ferry banks. Side houses address
// the smaller canals and turn their backs on shared planted courtyards.
function islandCourts(s, build, row) {
  const { blockId, frontages, walk, x0, x1, mid, lo, hi, m, d, i, place } = row;
  const { at, plot, block, pin } = build;
  const { v, u, quay } = s;
  const r = random(s.seed + 1103 + i * 11 + d);
  let number = row.number;
  const plant = (x, y, id) =>
    pin(
      blockId + '/plane/' + id,
      'tree',
      at(x, d * y),
      {
        natural: 'tree',
        leaf_type: 'broadleaved',
        height: r(5.1, 9.1).toFixed(1)
      },
      quay,
      16
    );
  for (const side of [-1, 1]) {
    const street = side < 0 ? x0 : x1;
    const inside = mid + 12 * side;
    const room = Math.abs(inside - street);
    const x = offset => street - side * offset;
    for (const bank of [-1, 1]) {
      const key = blockId + '/yard/' + side + '/' + bank;
      const a = bank < 0 ? lo + 26.6 : m + 7;
      const b = bank < 0 ? m - 7 : hi - 26.6;
      const n = Math.max(1, Math.floor((b - a) / 11.9));
      const centre = (a + b) * 0.5;
      const y = bank < 0 ? lo : hi;
      for (let j = 0; j < n; j++) {
        const z = mix(a, b, (j + 0.5) / n);
        const ref = key + '/side/' + j;
        const depth = r(11.9, 15.4);
        const f = waterfrontHouse(
          build,
          r,
          ref,
          x(5.1 + depth * 0.5),
          d * z,
          v.map(k => -side * k),
          (b - a) / n - 1.86,
          depth,
          quay,
          place,
          number++,
          j === 0 && bank === side ? 'workshop' : 'home'
        );
        frontages.push(f);
        walk(ref + '/walk', [at(street, d * z), f.polder.door]);
      }
      // Each larger block also has a row facing the pedestrian alley.
      const deep = room > 63;
      if (deep) {
        const count = Math.max(2, Math.floor((b - a) / 13));
        for (let j = 0; j < count; j++) {
          const depth = r(11.7, 14.2);
          const z = mix(a, b, (j + 0.5) / count);
          const ref = key + '/alley/' + j;
          const f = waterfrontHouse(
            build,
            r,
            ref,
            inside + side * (4.85 + depth * 0.5),
            d * z,
            v.map(k => side * k),
            (b - a) / count - 1.9,
            depth,
            quay,
            place + ' Mews',
            number++,
            'home'
          );
          frontages.push(f);
          walk(ref + '/walk', [at(inside, d * z), f.polder.door]);
        }
      }
      const end = room - (deep ? 21.4 : 4.75),
        start = 22.4;
      const span = end - start;
      if (span > 8) {
        const cx = x((start + end) * 0.5);
        const depth = b - a - 1.1;
        plot(
          key + '/garden',
          'garden',
          block(cx, d * centre, span, depth),
          { leisure: 'garden', garden_type: 'residential' },
          quay,
          14,
          { u, v, centre: at(cx, d * centre), w: span, d: depth }
        );
        walk(key + '/path', [at(cx, d * m), at(cx, d * centre)]);
        for (const j of [-1, 1])
          for (const k of [-1, 1]) plant(cx + j * span * 0.29, centre + k * depth * 0.3, key + '/' + j + '-' + k);
      }
      // Leave the middle of the waterfront clear of trunks and crowns.
      plant(x(3.06), y - bank * 4.31, key + '/corner');
    }
  }
}
