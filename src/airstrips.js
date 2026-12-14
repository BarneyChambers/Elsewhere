// Fields without a large terminal have their own land budget. Runway,
// apron, frontage and entrance still share one reservation and one network.
import {
  add,
  area,
  bounds,
  centerBox,
  contains,
  dir,
  dist,
  hits,
  inside,
  intersection,
  lerp,
  line,
  normal,
  overlaps,
  pad,
  point,
  polygon,
  rectangle,
  roll,
  sub,
  unit
} from './math.js';
import { booleanRings, ringExterior } from './geometry.js';
import { airfieldContext, aviationSite, completeAviation } from './aviation.js';
import { coastalPlaces, passengerFerries, waterfront } from './coast.js';
import { land, sheets } from './terrain.js';
import { findSites } from './network.js';
import { pathfind, roadGraph } from './path.js';

export function airfieldEnvelopes(t, kind, market) {
  // Test successively smaller parcels. Hilly or crowded ground can support
  // a compact flying field on sites that cannot accept a broad apron.
  if (kind === 'heliport')
    return market.catchment >= 200000
      ? [
          [230, 155],
          [173, 131],
          [128, 109]
        ]
      : [
          [167, 125],
          [126, 107]
        ];
  if (kind === 'cargo')
    return market.port || t.metro
      ? [
          [2680, 788],
          [2190, 640],
          [1610, 470]
        ]
      : [
          [1930, 589],
          [1470, 457]
        ];
  if (kind === 'disused')
    return [
      [1400, 384],
      [930, 247],
      [620, 193]
    ];
  const wide = roll(t.s, 795) < (market.railway || market.settlements >= 18 ? 0.57 : 0.22);
  return wide
    ? [
        [1370, 504],
        [1130, 396],
        [824, 238],
        [640, 190]
      ]
    : [
        [962, 258],
        [765, 216],
        [532, 185]
      ];
}

function airfieldProgramme(plan) {
  const { kind, context: c, s, length, width } = plan;
  const heli = kind === 'heliport';
  const cargo = kind === 'cargo';
  const closed = kind === 'disused';
  const upland = c.elevation >= 730 || ['valley', 'plateau', 'ridge'].includes(c.landform);
  const remote =
    plan.outlying ||
    (!c.railNearby &&
      c.population < 150000 &&
      (upland || c.arterialLinks < 4 || c.settlements < 20 || c.catchment < 110000));
  const farm = !remote && c.crops > 0.55 && !c.coastal && roll(s, 791) < 0.49;
  const club = !farm && !remote && roll(s, 792) < 0.56;
  const business = !club && !farm && !remote && c.catchment >= 240000 && length >= 910;
  const cold = c.temperature < 0.235;
  const dry = c.moisture < 0.246;
  let surface;
  if (heli) surface = c.moisture > 0.47 ? 'concrete' : 'asphalt';
  else if (cargo || business || closed) surface = c.temperature > 0.62 || c.port ? 'concrete' : 'asphalt';
  else if (c.temperature < 0.16 && ['ice', 'alpine', 'tundra'].includes(c.biome)) surface = 'snow';
  else if (cold || upland || c.moisture > 0.79) surface = 'gravel';
  else if (dry) surface = c.biome === 'dunes' ? 'sand' : 'compacted';
  else if (farm || (club && c.moisture > 0.32)) surface = 'grass';
  else surface = roll(s, 793) < 0.56 ? 'compacted' : 'gravel';
  const roles = closed
    ? ['former_airfield']
    : cargo
      ? ['cargo', 'logistics']
      : heli
        ? ['emergency', upland || c.coastal || c.port ? 'rescue' : 'medical']
        : remote
          ? ['general_aviation', 'remote', 'community']
          : farm
            ? ['general_aviation', 'agricultural']
            : business
              ? ['general_aviation', 'business']
              : club
                ? [
                    'general_aviation',
                    'flying_club',
                    length >= 950 && c.catchment >= 150000 ? 'training' : 'recreation'
                  ]
                : ['general_aviation', 'private'];
  const seasonal = surface === 'snow' || (!cargo && !heli && (cold || (club && c.coastal)));
  const activeField = !cargo && !heli && !closed;
  const multi = activeField && width >= 390 && !remote && !farm;
  const openClub = club && roll(s, 794) < 0.73;
  return {
    type: heli ? 'heliport' : cargo ? 'cargo' : 'airstrip',
    roles,
    size: heli ? 'tiny' : cargo ? 'medium' : length >= 990 ? 'small' : 'very_small',
    ownership: heli ? 'government' : cargo ? 'commercial' : remote ? 'public' : 'private',
    access: closed
      ? 'closed'
      : heli
        ? 'emergency'
        : cargo
          ? 'restricted'
          : remote || openClub
            ? 'public'
            : 'private',
    status: closed ? 'disused' : seasonal ? 'seasonal' : 'active',
    surface,
    configuration: closed
      ? 'remnant'
      : heli
        ? 'pads'
        : multi
          ? roll(s, 796) < 0.5
            ? 'intersecting'
            : 'open_v'
          : 'single',
    terminal: 'none'
  };
}

export function airfieldCover(site, plan, at, panel, extension = 0.38) {
  // Difference in local millimetres cuts around the angled runway as well as
  // the parallel one. Extend each buffer through the end of the turf panel.
  const { biome } = plan.context;
  const turf = panel || [at(-0.93, -0.68), at(0.93, -0.68), at(0.93, 0.096), at(-0.93, 0.096)];
  const voids = [];
  for (const f of site.features) {
    if (!['runway', 'taxiway'].includes(f.tags.aeroway) && !f.tags['disused:aeroway']) continue;
    if (f.kind !== 'line') continue;
    const a = f.p[0],
      b = f.p.at(-1);
    const runway = f.tags.aeroway === 'runway';
    const reach = (runway ? extension * plan.length : 0) + dist(a, b) + 12;
    voids.push([rectangle(lerp(a, b, 0.5), unit(sub(b, a)), reach, Number(f.tags.width) + 10)]);
  }
  const fill = ['desert', 'dunes'].includes(biome)
    ? { natural: 'sand' }
    : ['tundra', 'alpine', 'ice'].includes(biome)
      ? { natural: 'bare_rock' }
      : { landuse: 'grass' };
  const rings = booleanRings([turf], voids, 'subtract');
  // A shallow cut through a corner can leave two vertices a millimetre
  // apart. Merge before the map and the rounded geographic export diverge.
  const tidy = ps => ps.filter((p, i) => dist(p, ps.at(i - 1)) > 0.04);
  for (const [i, [shell, ...cuts]] of rings.entries()) {
    const ring = tidy(shell);
    if (ring.length < 3 || Math.abs(area(ring)) < 110) continue;
    const holes = cuts.map(tidy).filter(h => h.length >= 3);
    site.features.push(
      polygon(
        site.id + '/infield/' + i,
        ring,
        { ...fill },
        {
          surface: 'infield',
          detail: 12,
          ...(holes.length ? { holes } : {})
        }
      )
    );
  }
}

function heliportPads(site, plan, at) {
  const { length, s, u } = plan;
  const n = length > 200 ? 3 : length > 150 ? 2 : 1;
  const radius = length > 200 ? 16 : 13;
  const round = roll(s, 811) < 0.54;
  const apron = rectangle(at(0, -0.23), u, n * 51 + 15, 48);
  site.features.push(
    polygon(site.id + '/apron', apron, { aeroway: 'apron', surface: 'concrete' }, { detail: 12 })
  );
  for (let i = 0; i < n; i++) {
    const p = add(at(0, -0.23), u, (i - (n - 1) / 2) * 51);
    const ring = round
      ? Array.from({ length: 20 }, (_, j) =>
          add(p, [Math.cos((j * Math.PI) / 10), Math.sin((j * Math.PI) / 10)], radius)
        )
      : rectangle(p, u, 2 * radius, 2 * radius);
    site.features.push(
      polygon(
        site.id + '/pad/' + i,
        ring,
        {
          aeroway: 'helipad',
          ref: 'H' + (i + 1),
          access: 'private',
          emergency: 'yes',
          surface: site.zone.tags.surface
        },
        { detail: 12 }
      )
    );
  }
}

export function compactAirfield(t, plan) {
  const { p, gate, s, u, v, length, width, kind } = plan;
  const spec = airfieldProgramme(plan);
  const cargo = kind === 'cargo',
    heli = kind === 'heliport',
    former = kind === 'disused';
  const open = spec.access === 'public',
    w = length / 2,
    h = width / 2;
  const at = (x, y) => add(add(p, u, x * w), v, y * h);
  const local = ps => ps.map(([x, y]) => at(x, y));
  const cross = spec.configuration === 'intersecting';
  const vee = spec.configuration === 'open_v';
  const n = heli
    ? length >= 165
      ? 2
      : 1
    : cargo
      ? Math.round(length / 490)
      : former
        ? 1
        : spec.roles.includes('training')
          ? 5
          : length >= 900
            ? 3
            : 2;
  const pivot = open ? Math.floor(roll(s, 816) * n) : Math.floor(n / 2);
  const spacing = Math.min(
    (heli ? 40 : cargo ? 114 : 43) / w,
    (heli ? 0.77 : 0.42) / Math.max(pivot + 0.64, n - pivot - 0.36)
  );
  const centres = Array.from({ length: n }, (_, i) => (i - pivot) * spacing);
  const left = centres[0] - spacing * 0.55,
    right = centres.at(-1) + spacing * 0.55;
  const skirt = cargo ? 0.15 : 0.081;
  const boundary = heli
    ? local([
        [-0.98, -0.66],
        [-0.73, -0.96],
        [0.86, -0.94],
        [0.99, -0.65],
        [0.9, 0.72],
        [0.63, 0.97],
        [-0.69, 0.97],
        [-0.95, 0.76]
      ])
    : local([
        [-0.997, -0.58],
        [-0.92, -0.82],
        [-0.69, vee || cross ? -0.99 : -0.75 - roll(s, 823) * 0.18],
        [0.12, -0.77 - roll(s, 824) * 0.21],
        [0.928, -0.84],
        [0.99, -0.56],
        [0.97, 0.18],
        [0.61, 0.23 + roll(s, 825) * 0.12],
        [right + skirt, 0.37],
        [right + skirt * 0.9, 0.84],
        [0.07, 0.98],
        [-0.079, 0.964],
        [left - skirt, 0.86],
        [left - skirt, 0.26],
        [-0.96, 0.162]
      ]);
  const site = aviationSite(t, plan, boundary, spec, heli ? 12 : 10);
  const { id, features, roads } = site;
  site.box = bounds([...boundary, gate]);
  if (heli) site.zone.tags.surface = spec.surface;
  const apronSurface =
    heli || cargo ? 'concrete' : ['snow', 'grass', 'sand'].includes(spec.surface) ? 'gravel' : spec.surface;
  const taxi = (key, ps, ref) =>
    features.push(
      line(
        id + '/taxi/' + key,
        ps,
        { aeroway: 'taxiway', width: cargo ? '19' : '8', surface: apronSurface, access: 'private', ref },
        { detail: 12 }
      )
    );
  const runway = (i, ps, breadth) => {
    const vector = sub(ps.at(-1), ps[0]);
    const angle = Math.round((Math.atan2(vector[0], -vector[1]) * 18) / Math.PI);
    const ref = n => String((n + 36) % 36 || 36).padStart(2, '0');
    let number = ref(angle) + '/' + ref(angle + 18);
    // A shallow V may round to the same map bearing on both arms.
    // The second arm is on the left when viewed along increasing x.
    if (vee && i === 1) {
      const first = features.find(f => f.tags.aeroway === 'runway');
      if (first.tags.ref === number) {
        first.tags.ref = ref(angle) + 'R/' + ref(angle + 18) + 'L';
        number = ref(angle) + 'L/' + ref(angle + 18) + 'R';
      }
    }
    features.push(
      line(
        id + '/runway/' + i,
        ps,
        {
          aeroway: 'runway',
          width: String(breadth),
          surface: spec.surface,
          ref: number
        },
        { detail: 10 }
      )
    );
  };
  const y = cargo ? -0.375 : -0.251 + roll(s, 826) * 0.088;
  const incline = cargo ? 0 : (roll(s, 827) - 0.5) * 0.17;
  const strip = x => at(x, y + incline * x);
  const front = heli ? 0.3 : 0.48;
  const threshold = x => at(x, front);
  const apronY = 0.31;
  const row = x => at(x, apronY);
  if (heli) heliportPads(site, plan, at);
  else if (former) {
    // Broken pavement has no live taxi links, gate or control service.
    for (const [i, [a, b]] of [
      [-0.87, -0.41],
      [-0.27, 0.13],
      [0.19, 0.83]
    ].entries()) {
      features.push(
        line(
          id + '/remnant/' + i,
          [strip(a), strip(b)],
          {
            'disused:aeroway': 'runway',
            width: '21',
            surface: spec.surface,
            access: 'private'
          },
          { detail: 10 }
        )
      );
    }
  } else {
    const start = -0.9 + 0.072 * roll(s, 817),
      end = 0.857 + 0.061 * roll(s, 818);
    const xs = cargo
      ? [start, -0.666, 0, 0.666, end]
      : vee
        ? [start, -0.25, 0, end]
        : cross
          ? [start, 0, 0.22, end]
          : [start, 0, end];
    runway(0, xs.map(strip), cargo ? 42 : length >= 1000 ? 27 : 20);
    if (cross) {
      const second = x => at(x, y + incline * 0.22 + (x - 0.22) * 0.61);
      runway(1, [second(-0.68), strip(0.22), second(0.69)], 20);
    }
    if (vee) {
      const second = x => at(x, y + incline * x - 0.406 + x * 0.232);
      runway(1, [second(-0.608), second(-0.25), second(0.723)], 20);
      taxi('link', [second(-0.25), strip(-0.25)], 'B');
    }
    if (cargo) {
      const lateral = x => at(x, 0.021);
      taxi('through', [-0.666, 0, 0.666].map(lateral), 'A');
      for (const [i, x] of [-0.666, 0, 0.666].entries()) taxi('link' + i, [strip(x), lateral(x)], 'A' + (i + 1));
      taxi('apron', [lateral(0), row(0)], 'P1');
    } else taxi('apron', [strip(0), row(0)], 'A');
    const apron = local([
      [left, 0.195],
      [right, 0.195],
      [right, front],
      [left, front]
    ]);
    features.push(polygon(id + '/apron', apron, { aeroway: 'apron', surface: apronSurface }, { detail: 12 }));
    taxi('row', [left, ...centres, right].map(row), 'P');
  }
  if (!heli) airfieldCover(site, plan, at);

  // A visitor arriving at a club or community office uses the centre door.
  // Private service drives terminate on the back wall of each airside shed.
  const driveSurface = heli || cargo ? 'asphalt' : former ? 'ground' : 'gravel';
  const staff = { highway: 'service', access: 'private', surface: driveSurface, maxspeed: '20' };
  const back = x => at(x, 0.81);
  const drop = back(0);
  roads.push(
    line(
      id + '/entrance',
      [gate, drop],
      {
        ...staff,
        ...(open ? { access: 'yes' } : {}),
        ...(heli ? { emergency: 'yes' } : {})
      },
      { detail: heli ? 12 : 11 }
    )
  );
  for (const [i, x] of centres.entries()) {
    const office = open && x === 0;
    const shed = !office && !cargo;
    const token = office ? 'office' : cargo ? 'warehouse' + i : 'hangar' + i;
    const wide = spacing * w * (0.62 + roll(s, 834 + i) * 0.18);
    const deep = h * (heli ? 0.29 : 0.145 + roll(s, 842 + i) * 0.066);
    const ring = rectangle(at(x, front + deep / (2 * h)), u, wide, deep);
    const door = lerp(ring[2], ring[3], 0.5),
      wall = threshold(x);
    ring.splice(3, 0, door);
    ring.splice(1, 0, wall);
    const tags = {
      building: office ? 'office' : cargo ? 'warehouse' : 'hangar',
      'building:levels': '1',
      'roof:shape': shed ? 'round' : 'gabled',
      ...(shed && !former ? { aeroway: 'hangar' } : {}),
      ...(former ? { disused: 'yes' } : {})
    };
    features.push(polygon(id + '/' + token, ring, tags, { detail: 13 }));
    features.push(
      point(
        id + '/' + token + '/door',
        door,
        office ? { entrance: 'main' } : { entrance: 'service', access: 'private' },
        { detail: 16 }
      )
    );
    if (!former && !heli) {
      if (office || cargo) {
        features.push(
          line(
            id + '/stand/' + (i + 1),
            [row(x), at(x, 0.404)],
            { aeroway: 'parking_position', ref: String(i + 1) },
            { detail: 15 }
          )
        );
      } else {
        taxi('hangar' + i, [row(x), wall], 'H' + (i + 1));
        features.push(
          point(
            id + '/' + token + '/airside',
            wall,
            { entrance: 'yes', access: 'private', foot: 'no', door: 'sliding' },
            { detail: 13, entranceFor: id + '/' + token }
          )
        );
      }
    }
    if (office) {
      roads.push(line(id + '/walk', [drop, door], { highway: 'footway', surface: driveSurface }, { detail: 13 }));
    } else
      roads.push(
        line(id + '/' + token + '/drive', [back(x), door], { ...staff, service: 'driveway' }, { detail: 13 })
      );
  }
  if (centres.length > 1) roads.push(line(id + '/lane', centres.map(back), { ...staff }, { detail: 13 }));
  const walk = open ? features.find(f => f.tags.entrance === 'main').p[0] : null;
  return completeAviation(site, plan, spec, open ? drop : null, walk);
}

// Reuse a public town pier. The deck, its dry landing and its approach
// already belong to the waterfront and must never be copied into the map.
// A water field has a berth and floating approach, no asphalt shore parcel.
export function waterAirfield(w, t, towns, roads, market, min, limit, owns) {
  const choices = towns.filter(q => {
    if (!q.coast || q.port || q.metro || q.t !== 1) return false;
    const d = dist(t.p, q.coast.shore);
    return d > min + 930 && d < limit - 930;
  });
  choices.sort((a, b) => roll(a.s, 857) - roll(b.s, 857));
  for (const town of choices.slice(0, 5)) {
    const shore = waterfront(w, town);
    const pier = shore.find(f => f.kind === 'line' && f.tags.man_made === 'pier' && f.tags.highway === 'footway');
    const landing = pier && shore.find(f => f.id === pier.id.replace('/pier', '/landing'));
    if (!landing) continue;
    const gate = pier.p.at(-1);
    const graph = roadGraph(shore, { mode: 'walk' });
    const trip = pathfind(graph, landing.p[0], gate, { maxSnap: 0.025 });
    if (!trip?.ways.includes(pier.id) || !trip.ways.includes(landing.id)) continue;
    const scope = centerBox(gate, 940);
    const chart = sheets(w, scope, 14, 'sea').filter(f => f.surface === 'sea' || f.coastalLake);
    const wet = p =>
      land(w, ...p) < 0 &&
      chart.some(f => inside(p, f.box) && contains(p, f.p) && !f.holes?.some(h => contains(p, h)));
    if (!wet(gate)) continue;
    const reach = pad(scope, 55300);
    const ports = findSites(w, reach, 0).concat(coastalPlaces(w).filter(a => a.head && inside(a.p, reach)));
    const obstacles = passengerFerries(w, ports, scope);
    for (const q of towns) {
      if (!q.coast || dist(q.coast.shore, gate) > 3400) continue;
      for (const f of waterfront(w, q))
        if (f.id !== pier.id && (f.tags.man_made || f.tags.leisure === 'marina') && hits(scope, f.box))
          obstacles.push(f);
    }
    for (const f of roads) if (hits(scope, f.box) && !f.tags.tunnel) obstacles.push(f);
    const bearing = Math.atan2(town.coast.u[1], town.coast.u[0]);
    const wide = 36 + 8 * roll(town.s, 858);
    const span = 386 + 167 * roll(town.s, 859);
    const masks = chart.map(ringExterior);
    for (const turn of [0, 0.32, -0.32, 0.59, -0.59]) {
      const v = dir(bearing + turn),
        u = normal(v);
      const at = (x, y) => add(add(gate, u, x), v, y);
      for (const d of [123, 220, 360]) {
        const a = d - wide,
          b = d + wide;
        const ring = [
          at(-19, -7),
          at(19, -7),
          at(19, a),
          at(span + 19, a),
          at(span + 19, b),
          at(-span - 19, b),
          at(-span - 19, a),
          at(-19, a)
        ];
        if ((owns && !ring.every(owns)) || !ring.every(wet)) continue;
        const box = bounds(ring);
        const conflict = obstacles.some(f => {
          if (!hits(f.box, box)) return false;
          if (f.kind === 'area') return overlaps(f.p, ring);
          return f.p.some(
            (q, j) =>
              contains(q, ring) || (j && ring.some((r, i) => intersection(q, f.p[j - 1], r, ring.at(i - 1))))
          );
        });
        if (conflict) continue;
        // Require the entire chart mask, including across sheet edges,
        // and independently sample the analytical surface and all sides.
        const pieces = booleanRings([ring], masks, 'intersect');
        if (
          pieces.length !== 1 ||
          pieces[0].length !== 1 ||
          Math.abs(Math.abs(area(pieces[0][0])) - Math.abs(area(ring))) > 1.2
        )
          continue;
        let clear = true;
        for (let i = 0; i < ring.length && clear; i++) {
          const n = Math.ceil(dist(ring[i], ring.at(i - 1)) / 3);
          for (let j = 0; j < n; j++)
            if (!wet(lerp(ring[i], ring.at(i - 1), j / n))) {
              clear = false;
              break;
            }
        }
        for (let y = -7; y < b && clear; y += 5) {
          const edge = y < a ? 19 : span + 19;
          for (let x = -edge; x < edge; x += 7)
            if (!wet(at(x, y))) {
              clear = false;
              break;
            }
        }
        if (!clear) continue;
        const p = at(0, d);
        const plan = { kind: 'seaplane', locality: town, p, gate, road: pier.id, roadClass: 'footway' };
        const c = (plan.context = airfieldContext(w, t, plan, market, roads, 0));
        c.coastal = c.biome === 'ocean';
        c.pierTown = town.name;
        const spec = {
          type: 'seaplane',
          roles: ['seaplane', 'charter', 'tourism'],
          size: 'very_small',
          ownership: 'commercial',
          access: 'public',
          status: c.temperature < 0.31 ? 'seasonal' : 'active',
          surface: 'water',
          configuration: 'water',
          terminal: 'none'
        };
        const site = aviationSite(t, plan, ring, spec, 11);
        const berth = at(0, 26);
        const heading = Math.round((Math.atan2(u[0], -u[1]) * 18) / Math.PI);
        const ref = n => String((n + 36) % 36 || 36).padStart(2, '0');
        site.features.push(
          line(
            site.id + '/runway/0',
            [at(-span, d), p, at(span, d)],
            { aeroway: 'runway', surface: 'water', width: '48', ref: ref(heading) + '/' + ref(heading + 18) },
            { detail: 11 }
          ),
          line(
            site.id + '/taxi/berth',
            [p, berth],
            { aeroway: 'taxiway', surface: 'water', width: '11', ref: 'A' },
            { detail: 12 }
          ),
          line(
            site.id + '/stand/1',
            [berth, gate],
            { aeroway: 'parking_position', surface: 'water', ref: '1' },
            { detail: 14 }
          )
        );
        return completeAviation(site, plan, spec, null, gate);
      }
    }
  }
}
