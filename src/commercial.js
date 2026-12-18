// Shared planning units for a flank terminal, a pair of independently
// accessible passenger halls and the largest three-strip sites. Coordinates
// are local to the road frontage. The opposite side can carry the workshops
// or a second hall without reversing entry or exit restrictions.
import { add, bounds, hash, line, point, polygon, roll, sub } from './math.js';
import { streetName } from './names.js';
import { aviationSite, completeAviation, passengerFacade } from './aviation.js';
import { airfieldCover } from './airstrips.js';
import { terminalRoundabout } from './terminal-roundabout.js';

function commercialStrips(yard, turf) {
  const { site, spec, plan, at, local, taxi, links, w, flip } = yard;
  const { configuration: form } = spec;
  const { s } = plan;
  const single = form === 'single',
    triple = form === 'triple_parallel';
  const angled = form === 'intersecting' || form === 'open_v';
  const y = single ? -0.23 - roll(s, 904) * 0.158 : -0.125 - roll(s, 904) * 0.035;
  const lane = single ? 0.053 : 0.092;
  const sorted = xs => [...new Set(xs)].sort((a, b) => a - b);
  const across = (xs, level) => sorted(xs).map(x => [x, level]);
  const runway = (idx, ps, side = '', opposite = '') => {
    const route = local(ps),
      direction = sub(route.at(-1), route[0]);
    const heading = Math.round((Math.atan2(direction[0], -direction[1]) * 18) / Math.PI);
    if (flip < 0) [side, opposite] = [opposite, side];
    const number = n => String((n + 36) % 36 || 36).padStart(2, '0');
    const ref = number(heading) + side + '/' + number(heading + 18) + opposite;
    const width = single ? (spec.size === 'small' ? 32 : 39) : triple ? 60 : 51;
    site.features.push(
      line(
        site.id + '/runway/' + idx,
        route,
        {
          aeroway: 'runway',
          ref,
          width: String(width),
          surface: spec.surface
        },
        { detail: 9 }
      )
    );
  };

  // Each pair is an exit on the main strip and its matching node on the
  // common spine. Short regional taxiways need only join the active apron
  // frontage. They frequently fall well short of either runway end.
  const short = single && spec.stands <= 5;
  const exits = short
    ? [
        [-0.48, -0.386],
        [0.32, 0.282]
      ]
    : single
      ? [
          [-0.681, -0.563],
          [-0.178, -0.178],
          [0.61, 0.53]
        ]
      : [
          [-0.816, -0.738],
          [-0.376, -0.376],
          [0.405, 0.405],
          [0.818, 0.737]
        ];
  const main = exits.map(([x]) => x);
  const spine = exits.map(([, x]) => x);
  for (const [i, [x, target]] of exits.entries())
    taxi(
      'A' + i,
      [
        [x, y],
        [target, lane]
      ],
      'A' + (i + 1)
    );
  if (angled) {
    const crossing = form === 'intersecting';
    const start = -0.816 + roll(s, 906) * 0.085;
    // Even on the narrowest parcel, the diverging arm spans more than
    // one rounded heading interval and both strip references stay unique.
    const end = crossing ? 0.215 + roll(s, 907) * 0.076 : 0.14 + roll(s, 907) * 0.138;
    const bottom = crossing ? 0.01 : -0.304;
    const top = (crossing ? -0.844 : -0.881) + roll(s, 908) * 0.036;
    const slope = (bottom - top) / (end - start);
    const atArm = x => top + slope * (x - start);
    const turns = crossing ? [-0.615, -0.29] : [-0.615, -0.193, end - 0.095];
    const arm = [start, ...turns, end];
    if (crossing) {
      // Both raw polylines include their actual common vertex.
      const vertex = start + (y - top) / slope;
      main.push(vertex);
      arm.push(vertex);
    }
    runway(
      1,
      sorted(arm).map(x => [x, atArm(x)])
    );
    const middle = crossing ? -0.326 : -0.253;
    taxi('B', across(turns, middle), 'B');
    for (const [i, x] of turns.entries()) {
      main.push(x);
      taxi(
        'B' + i,
        [
          [x, atArm(x)],
          [x, middle],
          [x, y]
        ],
        'B' + (i + 1)
      );
    }
  } else if (!single) {
    // A staggered strip and the shorter third strip have separate turnoffs.
    // Intermediate links always terminate on existing centre-line nodes.
    const rows = triple ? [-0.486, -0.813] : [-0.69 - 0.076 * roll(s, 914)];
    const cross = [
      [-0.56, 0.044, triple ? 0.562 : 0.326],
      [-0.39, 0.226]
    ];
    main.push(...cross[0]);
    for (const [j, level] of rows.entries()) {
      const previous = j ? rows[j - 1] : y;
      const middle = (previous + level) / 2;
      const x0 = (triple && !j ? -0.735 : -0.923) + roll(s, 915 + j) * 0.06;
      const x1 = !triple ? 0.562 + 0.12 * roll(s, 917) : (j ? 0.775 : 0.921) - roll(s, 917 + j) * 0.08;
      const joins = cross[j];
      const along = j ? [-0.731, -0.39, 0.226, 0.537] : [x0 + 0.073, -0.233, triple ? 0.286 : 0.196, x1 - 0.085];
      const next = rows[j + 1] ? cross[j + 1] : [];
      const letter = j ? 'C' : 'B';
      const centre = triple && !j;
      runway(j + 1, across([x0, ...along, ...next, x1], level), centre ? 'C' : 'L', centre ? 'C' : 'R');
      taxi(letter, across([...along, ...joins], middle), letter);
      for (const [i, x] of along.entries())
        taxi(
          letter + i,
          [
            [x, level],
            [x, middle]
          ],
          letter + (i + 1)
        );
      for (const [i, x] of joins.entries()) {
        taxi(
          'cross' + j + '-' + i,
          [
            [x, middle],
            [x, previous]
          ],
          letter + (i + 5)
        );
      }
    }
  }
  const left = short ? -0.82 : -0.91,
    right = short ? 0.682 : 0.903;
  const end1 = left - 0.024 * roll(s, 919),
    end2 = right + 0.03 * roll(s, 920);
  const plain = angled || single;
  runway(0, across([end1, ...main, end2], y), plain ? '' : 'R', plain ? '' : 'L');
  // A nearly coincident exit shares one junction. This avoids collapsed
  // edges in the seven-decimal geographic export.
  for (const { x, target, ref, terminalId } of links) {
    const stem = spine.find(q => Math.abs(x - q) * w < 22) ?? x;
    if (stem === x) spine.push(stem);
    taxi(
      'link/' + ref,
      [
        [stem, lane],
        [x, target]
      ],
      ref,
      false,
      terminalId
    );
  }
  taxi('A', across(spine, lane), 'A');
  airfieldCover(site, plan, at, local(turf), 0.1);
}

// Service courts have their own apron and parallel rear access. Freight can
// occupy part of the row or a whole apron, independent of passenger access.
function serviceCourt(yard, side, count, first, paired) {
  const { spec, plan, street, mark, area, links, taxi } = yard;
  const { s } = plan;
  const freight = spec.roles.includes('cargo') && side === -1;
  const centre = paired ? 0.69 + 0.014 * roll(s, 940 + side) : 0.348 + roll(s, 941) * 0.071;
  const span = paired
    ? (freight ? 0.16 : 0.14) + 0.014 * roll(s, 944 + side)
    : count < 4
      ? 0.133
      : count < 6
        ? 0.215
        : 0.273;
  const label = side < 0 ? 'M' : 'N',
    key = paired && side > 0 ? '2' : '';
  const x0 = side * (centre - span),
    x1 = side * (centre + span);
  const axis = freight ? 0.335 : 0.288;
  const front = freight ? 0.465 : 0.429;
  const join = 0.665;
  const row = [];
  const step = (2 * span) / count;
  area(
    'work-apron' + key,
    [
      [x0, 0.204],
      [x1, 0.204],
      [x1, front],
      [x0, front]
    ],
    { aeroway: 'apron', surface: 'concrete', access: 'private', ref: label },
    11
  );
  for (let j = 0; j < count; j++) {
    const i = first + j;
    const cargo = freight && j < (paired ? count - 1 : spec.type === 'international' ? 2 : 1);
    const token = (cargo ? 'warehouse' : 'hangar') + i;
    const x = x0 + side * (j + 0.5) * step;
    const rear = front + (cargo ? 0.138 : 0.095) + 0.039 * roll(s, 948 + i);
    const radius = step * (0.317 + 0.093 * roll(s, 960 + i));
    const threshold = [x, front],
      door = [x, rear];
    row.push(x);
    area(
      token,
      [[x - radius, front], threshold, [x + radius, front], [x + radius, rear], door, [x - radius, rear]],
      {
        ...(cargo ? { building: 'warehouse' } : { building: 'hangar', aeroway: 'hangar' }),
        'roof:shape': cargo || i % 2 ? 'gabled' : 'round',
        'building:material': 'metal'
      },
      13
    );
    taxi(token, [[x, axis], threshold], (cargo ? 'F' : 'H') + (i + 1), true);
    mark(
      token + '/airside',
      threshold,
      {
        entrance: 'yes',
        door: 'sliding',
        access: 'private',
        foot: 'no'
      },
      13,
      { entranceFor: yard.site.id + '/' + token }
    );
    mark(token + '/door', door, { entrance: 'service', access: 'private' }, 16);
    street(token + '/drive', [[x, join], door], { service: 'driveway', access: 'private' }, 13);
  }
  taxi(
    'work' + key,
    row.map(x => [x, axis]),
    label,
    true
  );
  for (const [i, x] of (count >= 4 ? [row[0], row.at(-1)] : [row[1]]).entries())
    links.push({ x, target: axis, ref: label + (i + 1) });
  const entry = paired
    ? [
        [side * 0.446, 0.737],
        [side * 0.469, 0.715],
        [side * 0.5, 0.675]
      ]
    : [
        [0, 0.898],
        [side * 0.04, 0.848],
        [side * 0.056, 0.724],
        [side * 0.076, 0.682]
      ];
  street('work-lane' + key, [...entry, ...row.map(x => [x, join])], { access: 'private' }, 13);
}

// One complete public loop per building. A walk along the kerb runs to
// the stop and the crossing into a car park. A second continuous walk on
// the hall side of the road can serve as a terminal-to-terminal transfer.
function passengerForecourt(yard, hall) {
  const { site, w, h, mark, area, street, through } = yard;
  const { id, x, stands, index, side, round, centre } = hall;
  const key = index ? '2' : '';
  const tags = { terminalId: id };
  const walk = { highway: 'footway', surface: 'paving_stones' };
  const sign = ps => ps.map(([x, y]) => [side * x, y]);
  const curb = 0.737 - 4.6 / h;
  const arc = (step, inset = 0) => {
    const radius = h * (0.737 - centre) - inset;
    return [x + (side * Math.sin(step * 0.09) * radius) / w, centre + (Math.cos(step * 0.09) * radius) / h];
  };
  const kerb = [x, curb],
    bus = round ? arc(-1, 4.6 / Math.cos(0.045)) : [x - side * Math.min(0.026, 27 / w), curb];
  const outer = yard.spec.terminal === 'multi_terminal' ? 0.446 : stands < 6 ? 0.344 : stands < 9 ? 0.394 : 0.446;
  const access = outer + 0.05;
  const link = [side * 0.091, round ? 0.713 : 0.737];
  const drive = [x, 0.737];
  const stops = round ? Array.from({ length: 13 }, (_, i) => (i === 6 ? drive : arc(i - 6))) : [drive];
  const door = [x, 0.656];
  const transfer = [x, 0.685];
  const approach = through
    ? [[0, 0.737]]
    : [
        [0, 0.898],
        ...sign([
          [0.038, 0.848],
          [0.042, 0.791],
          [0.064, 0.757]
        ])
      ];
  const loop = [
    ...approach,
    link,
    ...stops,
    ...sign([
      [outer, 0.737],
      [outer + 0.032, 0.761],
      [access, 0.805],
      [access, 0.843],
      [outer + 0.032, 0.892],
      [outer, 0.925],
      [0.132, 0.934],
      [0.062, 0.926],
      [0, 0.898]
    ])
  ];
  street('forecourt' + key, through && index ? loop.reverse() : loop, { oneway: 'yes' }, 12, tags);
  const suffix = index ? 'terminal2/' : '';
  street(suffix + 'walk', [door, transfer, kerb, drive], walk, 13, tags);
  street(suffix + 'platform-walk', [kerb, bus], { ...walk, footway: 'sidewalk' }, 13, tags);
  mark((index ? 'terminal2' : 'terminal') + '/door', door, { entrance: 'main' }, 16, tags);
  mark(
    suffix + 'bus',
    bus,
    {
      highway: 'bus_stop',
      public_transport: 'platform',
      bus: 'yes',
      name: site.name,
      local_ref: String(index + 1)
    },
    15,
    tags
  );

  const start = 0.115,
    end = outer - 0.025 - (stands < 9 ? 0.042 : 0.012) * roll(yard.plan.s, 981 + index);
  const lot = 'parking' + index;
  const rows = Math.ceil(((end - start) * w) / (stands < 6 ? 50 : 43));
  const dx = 7 / w,
    dy = 7 / h;
  area(
    lot,
    sign([
      [start + dx, 0.779],
      [end - dx, 0.779],
      [end, 0.779 + dy],
      [end, 0.899 - dy],
      [end - dx, 0.899],
      [start + dx, 0.899],
      [start, 0.899 - dy],
      [start, 0.779 + dy]
    ]),
    { amenity: 'parking', parking: 'surface', access: 'customers' },
    13,
    tags
  );
  const aisle = { service: 'parking_aisle' };
  const around = round ? Array.from({ length: 5 }, (_, i) => arc(-i - 2, 4.6)) : [];
  const road = [],
    path = [bus, ...around, [side * 0.091, link[1] - 4.6 / h], link, [side * 0.091, 0.806]];
  for (let j = 0; j < rows; j++) {
    const q = side * (start + ((j + 0.5) * (end - start)) / rows);
    const main = [q, 0.843],
      cross = [q, 0.806];
    road.push(main);
    path.push(cross);
    street(lot + '/row' + j, [[q, 0.779 + 5 / h], cross, main, [q, 0.899 - 5 / h]], aisle, 13, tags);
  }
  street(lot + '/aisle', [...road, [side * access, 0.843]], aisle, 13, tags);
  street(lot + '/walk', path, walk, 13, tags);
  return { door, drive, transfer };
}

// A curved hall has a real circular footprint in ground metres. Stand
// approaches fan out normal to its wall. The road follows the other arc.
function roundHall(yard, x, count) {
  const { w, h } = yard;
  const radius = h * (0.123 + 0.019 * roll(yard.plan.s, 976));
  const centre = 0.656 - radius / h;
  const edge = (a, r = radius) => [x + (r * Math.sin(a)) / w, centre - (r * Math.cos(a)) / h];
  const axis = 0.224;
  const n = count * 4;
  const arc = Array.from({ length: n + 1 }, (_, i) => Math.PI * (i / n - 0.5));
  const shell = Array.from({ length: 2 * n }, (_, i) =>
    i === n * 1.5 ? [x, 0.656] : edge(Math.PI * (i / n - 0.5))
  );
  const reach = (radius + 110) / w;
  const apron = [
    [x - reach, 0.174],
    [x + reach, 0.174],
    [x + reach, centre],
    ...arc.map(a => edge(a, radius + 9)).reverse(),
    [x - reach, centre]
  ];
  const gates = Array.from({ length: count }, (_, i) => {
    const a = arc[4 * i + 2];
    const bend = edge(a, radius + 74);
    return { gate: edge(a), stand: [[edge(a, radius + 93)[0], axis], bend, edge(a, radius + 48)] };
  });
  return { centre, axis, shell, apron, gates };
}

function frontageHall(yard, x, index, stands, concourse) {
  const { s } = yard.plan;
  const { face, positions, span } = passengerFacade(
    { stands, concourse, terminal: concourse },
    index ? hash('terminal2', s) : s
  );
  const wide = Math.min(0.198, 0.079 + stands * 0.009 + 0.019 * roll(s, 926 + index));
  const front = (q, r) => [x + (q * wide) / span, 0.426 + 0.8 * (r - 0.45)];
  const wall = face.map(([q, r]) => front(q, r));
  const shoulder = 0.598 + roll(s, 928 + index) * 0.027;
  const wing = wide * 0.371;
  const shell = [
    ...wall,
    [x + wide, shoulder],
    [x + wing, shoulder],
    [x + wing * 0.85, 0.656],
    [x, 0.656],
    [x - wing, 0.656],
    [x - wing, shoulder],
    [x - wide, shoulder]
  ];
  const apron = [
    [x - wide - 0.021, 0.181],
    [x + wide + 0.021, 0.181],
    [x + wide + 0.021, wall.at(-1)[1] - 0.024],
    ...wall.map(([u, v]) => [u, v - 0.013]).reverse(),
    [x - wide - 0.021, wall[0][1] - 0.024]
  ];
  const axis = 0.249 + 0.026 * roll(s, 934 + index);
  const gates = positions.map(position => {
    const gate = front(position.x, position.gate);
    const lead = front(position.lead, 0)[0];
    return {
      gate,
      stand: [
        [lead, axis],
        [gate[0], axis + 0.042],
        [gate[0], 0.333 + 0.8 * (position.y - 0.39)]
      ]
    };
  });
  return { centre: 0.576, axis, shell, apron, gates };
}

function passengerHall(yard, index, stands, first, concourse) {
  const { site, spec, plan, at, links, mark, area, taxi } = yard;
  const { s } = plan;
  const side = index ? -1 : 1;
  const suffix = index ? '2' : '';
  const token = 'terminal' + suffix,
    id = site.id + '/' + token;
  const tags = { terminalId: id };
  const letter = index ? 'Q' : 'P';
  const x = side * ((stands < 6 ? 0.179 : 0.227) + roll(s, 924 + index) * 0.06);
  const round = concourse === 'circular';
  const { centre, axis, shell, apron, gates } = round
    ? roundHall(yard, x, stands)
    : frontageHall(yard, x, index, stands, concourse);
  area(
    token,
    shell,
    {
      aeroway: 'terminal',
      building: 'transportation',
      ref: String(index + 1),
      'building:levels': String(stands >= 12 ? 4 : stands >= 9 ? 3 : stands >= 6 ? 2 : 1),
      'roof:shape': plan.context.temperature < 0.25 ? 'gabled' : 'flat'
    },
    12,
    tags
  );
  area('apron' + suffix, apron, { aeroway: 'apron', surface: 'concrete', ref: letter }, 11, tags);
  const row = [];
  for (const [j, { gate, stand }] of gates.entries()) {
    const number = String(first + j + 1);
    const ref = spec.terminal === 'multi_terminal' ? (index ? 'B' : 'A') + (j + 1) : number;
    const standId = site.id + '/stand/' + number;
    row.push(stand[0][0]);
    site.features.push(
      line(standId, yard.local(stand), { aeroway: 'parking_position', ref }, { detail: 15, ...tags })
    );
    mark('gate' + number, gate, { aeroway: 'gate', ref }, 16, { ...tags, standId });
  }
  taxi(
    'apron' + suffix,
    row.map(q => [q, axis]),
    letter,
    false,
    id
  );
  const connections = stands < 6 ? [row[1]] : [row[0], row.at(-1)];
  for (const [i, q] of connections.entries())
    links.push({ x: q, target: axis, ref: letter + (i + 1), terminalId: id });
  const { drive, door, transfer } = passengerForecourt(yard, { id, x, stands, index, side, round, centre });
  return { id, p: at(x, centre), concourse, drive: at(...drive), walk: at(...door), transfer };
}

export function commercialCampus(t, plan, spec, fullPlot = false) {
  const { p, gate, u, v, length, width, s } = plan;
  const paired = spec.terminal === 'multi_terminal';
  const angled = spec.configuration === 'open_v' || spec.configuration === 'intersecting';
  const single = spec.configuration === 'single';
  const staggered = spec.configuration === 'staggered_parallel';
  // The road and water checks reserve the largest feasible plot. The
  // actual works use less of it on steep ground or with fewer passengers.
  const headroom =
    spec.size === 'mega'
      ? 0.004 * (30 - spec.stands)
      : single
        ? 0.014 * (9 - spec.stands)
        : paired
          ? 0.005 * (20 - spec.stands)
          : 0.024;
  const w = 0.5 * length * (fullPlot ? 1 : 1 - headroom - roll(s, 977) * (single ? 0.065 : 0.032));
  const h =
    0.5 *
    width *
    (fullPlot ? 1 : 1 - (plan.context.elevationRange > 45 ? 0.028 : 0) - roll(s, 978) * (single ? 0.095 : 0.025));
  const flip = plan.longSide ?? (roll(s, 921) < 0.5 ? -1 : 1);
  const at = (x, y) => add(add(p, u, flip * x * w), v, y * h);
  const local = ps => ps.map(([x, y]) => at(x, y));
  // The outline follows the wing, leaving unused corners of the original
  // rectangular trial parcel outside the developed field.
  const north = angled
    ? [
        [-0.985, -0.376],
        [-0.928, -0.938],
        [-0.747, -0.981],
        [-0.218, -0.867],
        [0.37, -0.621],
        [0.757, -0.395],
        [0.955, -0.332]
      ]
    : single
      ? [
          [-0.983, -0.44],
          [-0.925, -0.738],
          [-0.6, -0.855],
          [0.271, -0.764],
          [0.951, -0.593]
        ]
      : staggered
        ? [
            [-0.993, -0.686],
            [-0.949, -0.922],
            [-0.34, -0.974],
            [0.57, -0.925],
            [0.747, -0.846],
            [0.778, -0.505],
            [0.947, -0.4]
          ]
        : [
            [-0.986, -0.798],
            [-0.919, -0.954],
            [-0.421, -0.984],
            [0.719, -0.948],
            [0.961, -0.827]
          ];
  const right = paired ? 0.891 : spec.stands < 6 ? 0.459 : spec.stands < 9 ? 0.515 : 0.583;
  const left = paired ? -0.89 : spec.bays <= 3 ? -0.605 : spec.bays <= 5 ? -0.692 : -0.76;
  const corner = paired || spec.stands >= 9 ? 0.547 : spec.stands < 6 ? 0.44 : 0.505;
  const boundary = local([
    ...north,
    [0.987, -0.175],
    [0.976, 0.11],
    [right, 0.174],
    [right, 0.684],
    [corner, 0.755],
    [corner - 0.014, 0.935],
    [corner - 0.141, 0.976],
    [0.057, 0.981],
    [-0.062, 0.987],
    [paired ? -0.479 : -0.144, 0.95],
    [paired ? -0.546 : -0.183, 0.758],
    [left, 0.721],
    [left - 0.014, 0.174],
    [-0.99, 0.126]
  ]);
  const turf = [
    [-0.921, 0.113],
    [-0.924, -0.312],
    ...(angled
      ? [
          [-0.867, -0.877],
          [-0.74, -0.911],
          [-0.22, -0.796],
          [0.366, -0.565],
          [0.785, -0.318]
        ]
      : single
        ? [
            [-0.88, -0.689],
            [-0.568, -0.771],
            [0.327, -0.697],
            [0.867, -0.533]
          ]
        : staggered
          ? [
              [-0.92, -0.859],
              [-0.34, -0.906],
              [0.567, -0.865],
              [0.7, -0.802],
              [0.738, -0.39],
              [0.858, -0.312]
            ]
          : [
              [-0.882, -0.896],
              [-0.418, -0.923],
              [0.713, -0.89],
              [0.912, -0.752]
            ]),
    [0.925, -0.273],
    [0.918, 0.109],
    [0.534, 0.147],
    [-0.693, 0.159]
  ];
  const site = aviationSite(t, plan, boundary, spec);
  const { id, features, roads } = site;
  const street = (suffix, ps, attrs, detail, props) =>
    roads.push(
      line(
        id + '/' + suffix,
        local(ps),
        attrs.highway === 'footway'
          ? { ...attrs }
          : { highway: 'service', surface: 'asphalt', maxspeed: '30', ...attrs },
        { detail, ...props }
      )
    );
  const taxi = (suffix, ps, ref, restricted = false, terminalId) =>
    features.push(
      line(
        id + '/taxi/' + suffix,
        local(ps),
        {
          aeroway: 'taxiway',
          ref,
          surface: restricted ? 'concrete' : 'asphalt',
          width: single ? '17' : '23',
          ...(restricted ? { access: 'private' } : {})
        },
        { detail: 12, ...(terminalId ? { terminalId } : {}) }
      )
    );
  const area = (suffix, ps, tags, detail, props) =>
    features.push(polygon(id + '/' + suffix, local(ps), tags, { detail, ...props }));
  const mark = (suffix, q, tags, detail, props) =>
    features.push(point(id + '/' + suffix, at(...q), tags, { detail, ...props }));
  // A major feeder can support a through road between the two halls.
  // Minor approaches divide immediately into separate turning loops.
  const through = paired && ['primary', 'secondary'].includes(plan.roadClass);
  const yard = { site, spec, plan, at, local, w, h, flip, through, street, taxi, area, mark, links: [] };
  roads.push(
    line(id + '/entrance', [gate, at(0, 0.898)], {
      highway: 'tertiary',
      name: streetName(t.l, hash(id), true, site.name),
      lanes: '2',
      surface: 'asphalt',
      maxspeed: '50'
    })
  );
  if (through)
    street(
      'terminal-link',
      [
        [0, 0.898],
        [0, 0.737]
      ],
      { lanes: '2' },
      12
    );
  const first = paired ? Math.ceil(spec.stands * (0.51 + 0.076 * roll(s, 935))) : spec.stands;
  const halls = [passengerHall(yard, 0, first, 0, spec.concourse)];
  if (paired) {
    const choices = ['linear', 'pier', 'radial', 'finger', 'circular'].filter(type => type !== spec.concourse);
    const second = choices[Math.floor(roll(s, 936) * choices.length)];
    halls.push(passengerHall(yard, 1, spec.stands - first, first, second));
    street(
      'transfer',
      halls.map(d => d.transfer),
      { highway: 'footway', surface: 'paving_stones' },
      13
    );
  }
  const bays = paired ? spec.bays / 2 + (spec.roles.includes('cargo') ? 1 : 0) : spec.bays;
  serviceCourt(yard, -1, bays, 0, paired);
  if (paired) serviceCourt(yard, 1, spec.bays - bays, bays, true);
  commercialStrips(yard, turf);
  if (through) terminalRoundabout(site);
  site.terminal = halls[0].p;
  site.box = bounds([...boundary, gate]);
  return completeAviation(site, plan, spec, halls[0].drive, halls[0].walk, halls);
}
