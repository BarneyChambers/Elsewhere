// Airline catchments and flying fields use complete hosts and their actual
// transport. An unloaded neighbouring chunk must never change this decision.
import { centerBox, dist, dist2, hash, hits, inside, polygon, roll, segDist2 } from './math.js';
import { labelled, languages, placePhrase } from './languages.js';

function airLinkNear(f, p, radius) {
  if (!hits(centerBox(p, radius), f.box)) return false;
  return f.p.some((b, i) => i && segDist2(p, f.p[i - 1], b) <= radius * radius);
}

// Count residents and independent inter-town corridors, not road vertices.
// These are indicators of demand and access, never passenger statistics.
export function airportMarket(t, towns, roads) {
  const residents = towns.filter(v => dist2(t.p, v.p) < 24000 ** 2);
  const links = new Set();
  let railway = false;
  for (const f of roads) {
    if (f.tags.railway === 'rail' && airLinkNear(f, t.p, 16000)) railway = true;
    if (!f.from || !f.to || f.tier > 1 || !f.tags.highway || !airLinkNear(f, t.p, 17000)) continue;
    links.add([f.from, f.to].sort().join(':'));
  }
  return {
    city: t.name,
    population: t.population,
    catchment: residents.reduce((n, v) => n + v.population, 0),
    settlements: residents.length,
    arterialLinks: links.size,
    railway,
    port: !!t.port
  };
}

export function airfieldContext(w, t, plan, market, roads, rise) {
  const g = w.contextAt(...plan.p);
  return {
    ...market,
    distance: Math.round(dist(t.p, plan.p)),
    roadClass: plan.roadClass,
    railNearby: roads.some(f => f.tags.railway === 'rail' && airLinkNear(f, plan.p, 6200)),
    elevation: g.elevation,
    elevationRange: Math.round(rise),
    landform: g.landform,
    biome: w.terrainAt(...plan.p).biome,
    moisture: g.moisture,
    temperature: g.temperature,
    floodRisk: g.floodRisk,
    crops: g.resources.crops,
    coastal: !!g.coast
  };
}

// A second need can arise in the same catchment. A small connected town
// might support freight, while a sparsely served valley favours a short field.
export function localAviation(t, market, slot = 0) {
  const connected = market.arterialLinks >= 3;
  const isolated = !t.metro && !market.railway && (!connected || market.settlements < 18);
  const freight = market.railway && connected && (market.catchment >= 120000 || market.port);
  const weights = [
    ['cargo', freight ? (market.port ? 8 : 5) : 0],
    ['heliport', market.port || isolated ? 4 : 2],
    ['airstrip', isolated ? 8 : 5],
    ['disused', isolated ? 0.5 : 2]
  ].filter(([kind]) => kind !== slot);
  let value = roll(t.s, slot ? 781 : 780) * weights.reduce((n, [, v]) => n + v, 0);
  for (const [kind, weight] of weights) {
    value -= weight;
    if (value < 0) return kind;
  }
}

// A large coastal catchment and a freight district can share a passenger
// airport. Only a warehouse on the apron confers the cargo role.
export function passengerProgramme(t, plan) {
  const { context: c, length, width, s } = plan;
  const dual = length > 3520 && width >= 1400;
  const freight = dual && (c.port || (c.catchment > 13000000 && c.railNearby));
  const busy = c.catchment >= 12200000 || (dual && c.port);
  const largeRegional = length > 2380 && (c.catchment > 185000 || (c.port && c.catchment >= 72000));
  const stands = dual
    ? busy
      ? c.catchment > 13700000
        ? 16
        : 12
      : 9
    : largeRegional
      ? 9
      : length > 2130
        ? 7
        : length > 1770
          ? 5
          : 4;
  const forms =
    stands >= 12
      ? ['finger', 'radial', 'pier']
      : stands >= 7
        ? ['linear', 'pier', 'finger', 'radial']
        : ['compact', 'linear', 'remote_stand'];
  const concourse = forms[Math.floor(roll(s, 728) * forms.length)];
  // A very busy field can use the land between its runway strips. Both
  // the feeder road and airside cross-link must fit past the building row.
  const midfield = dual && busy && (c.railNearby || c.arterialLinks >= 6) && roll(s, 770) < 0.68;
  const seasonal = !t.metro && c.port && (c.temperature < 0.24 || c.catchment < 64000);
  return {
    type: t.metro ? 'international' : 'regional',
    roles: ['passenger', ...(dual ? ['hub'] : []), ...(freight ? ['cargo'] : []), ...(c.port ? ['tourism'] : [])],
    size: dual ? (busy ? 'very_large' : 'large') : stands > 5 ? 'medium' : 'small',
    ownership: freight ? 'joint' : c.port || roll(s, 701) < 0.68 ? 'public' : 'commercial',
    access: 'public',
    status: seasonal ? 'seasonal' : 'active',
    surface: c.temperature > 0.68 || (dual && roll(s, 702) < 0.35) ? 'concrete' : 'asphalt',
    configuration: dual ? (roll(s, 703) < 0.5 ? 'staggered_parallel' : 'parallel') : 'single',
    terminal: midfield ? 'midfield' : concourse,
    concourse,
    bays: stands >= 12 ? 8 : stands >= 7 ? 6 : stands >= 5 ? 4 : 2,
    stands
  };
}

// The gates are interpolated on the built facade. Every pier also displaces
// a piece of the apron, so neither a stand nor a gate needs a separate plan.
export function passengerFacade(spec, s) {
  const span = (spec.terminal === 'compact' ? 0.185 : 0.253) + roll(s, 704) * 0.032;
  const face = [];
  const front = 0.552 + roll(s, 705) * 0.033;
  switch (spec.concourse) {
    case 'radial':
      for (let i = -9; i <= 9; i++) {
        const a = (i * Math.PI) / 18;
        face.push([span * Math.sin(a), 0.602 - 0.123 * Math.cos(a)]);
      }
      break;
    case 'pier':
    case 'finger': {
      const n = spec.concourse === 'pier' ? 1 : spec.stands >= 12 ? 3 : 2;
      face.push([-span, front]);
      for (let i = 0; i < n; i++) {
        const x = span * ((2 * i + 1) / n - 1);
        const d = (n === 1 ? 0.052 : 0.023) + roll(s, 710 + i) * 0.012;
        const tip = 0.46 + roll(s, 716 + i) * 0.025;
        face.push(
          [x - d, front],
          [x - d, tip],
          [x - d * 0.75, tip - 0.009],
          [x + d * 0.75, tip - 0.009],
          [x + d, tip],
          [x + d, front]
        );
      }
      face.push([span, front]);
      break;
    }
    case 'compact':
      face.push([-span, 0.605], [-span * 0.8, front], [span * 0.8, front], [span, 0.605]);
      break;
    default:
      face.push([-span, front], [span, front]);
  }
  const wall = x => {
    for (let i = 1; i < face.length; i++) {
      const [u, v] = face[i - 1],
        [a, b] = face[i];
      if (a > u && x <= a) return v + ((b - v) * (x - u)) / (a - u);
    }
    return front;
  };
  const positions = Array.from({ length: spec.stands }, (_, i) => {
    const x = span * 0.87 * ((2 * i) / (spec.stands - 1) - 1);
    // Leave the same clear strip beside a pier as in front of it.
    const inset = Math.min(wall(x), wall(x - 0.016), wall(x + 0.016));
    const y = spec.terminal === 'remote_stand' ? 0.422 : Math.min(inset - 0.049, 0.486);
    return { x, y, gate: wall(x), lead: x - 0.009 };
  });
  return { face, positions, span };
}

const aviationNames = [
  'Aérodrome de @|Héliport de @|Hydrobase de @',
  'Flugplatz @|Hubschrauberlandeplatz @|Wasserflugplatz @',
  '@ Airfield|@ Heliport|@ Seaplane Base',
  'Aeródromo de @|Helipuerto de @|Hidroaeródromo de @',
  '@ flygfält|@ helikopterflygplats|@ sjöflygplats',
  '@ Airfield|@ Heliport|@ Seaplane Base',
  '@飛行場|@ヘリポート|@水上飛行場',
  '@飞行场|@直升机场|@水上机场',
  '@ हवाई पट्टी|@ हेलीपोर्ट|@ जल विमान अड्डा',
  'مهبط @|مهبط مروحيات @|مطار @ المائي',
  '@ বিমানক্ষেত্র|@ হেলিপোর্ট|@ জলবিমান ঘাঁটি',
  'Aeródromo de @|Heliporto de @|Hidroaeródromo de @',
  'Lapangan Terbang @|Heliport @|Bandar Udara Air @',
  '@ ہوائی پٹی|@ ہیلی پورٹ|@ آبی ہوائی اڈہ',
  'Аэродром @|Вертодром @|Гидроаэродром @',
  '@ Havaalanı|@ Heliportu|@ Su Havaalanı',
  'Aviosuperficie di @|Eliporto di @|Idroscalo di @'
].map(row => row.split('|'));

// The short reference belongs to this fictional world. The stable site ID
// remains the key, including in a save. No real code registry is implied.
export function aviationSite(t, plan, ring, spec, detail = 9) {
  const { p, gate, road, kind, locality = t } = plan;
  const id = t.id + '/' + kind;
  const code = 'E-' + hash(id, t.s).toString(36).toUpperCase().padStart(7, '0');
  const heli = kind === 'heliport',
    water = kind === 'seaplane',
    closed = spec.status === 'disused';
  const name =
    kind === 'aerodrome' || kind === 'cargo'
      ? labelled(locality.l, 'airport', locality.name)
      : placePhrase(locality.l, aviationNames[locality.l][heli ? 1 : water ? 2 : 0], locality.name);
  const tags = {
    [closed ? 'disused:aeroway' : 'aeroway']: heli ? 'heliport' : 'aerodrome',
    name,
    ['name:' + languages[locality.l].code]: name,
    ref: code,
    access: spec.access === 'public' ? 'yes' : 'private',
    ele: String(plan.context.elevation)
  };
  if (!closed && !heli) tags['aerodrome:type'] = spec.type;
  if (spec.status === 'seasonal') tags.seasonal = 'yes';
  const zone = polygon(id, ring, tags, { surface: 'campus', detail });
  return {
    id,
    kind: closed ? 'disused_aerodrome' : 'aerodrome',
    name,
    p,
    gate,
    road,
    zone,
    features: [zone],
    roads: [],
    host: t.id,
    box: zone.box
  };
}

// Report realised counts and public endpoints from actual geometry. Private
// roads remain physical connections for authorized game actors only.
export function completeAviation(site, plan, spec, drive = null, walk = null) {
  const count = (key, value) => site.features.filter(f => f.tags[key] === value).length;
  const { type, roles, size, ownership, access, status, surface, configuration, terminal } = spec;
  const gates = count('aeroway', 'gate');
  const controlled = type === 'international' || type === 'cargo' || gates >= 7;
  const control = status === 'disused' ? 'none' : controlled ? 'towered' : 'non_towered';
  const hours =
    status === 'disused'
      ? 'closed'
      : status === 'seasonal'
        ? 'seasonal'
        : roles.includes('emergency')
          ? 'on_call'
          : type === 'international' || type === 'cargo'
            ? '24_hours'
            : gates
              ? 'scheduled'
              : 'daylight';
  // Only publish literal hours the local-time parser can verify. A seasonal
  // operation or a daylight field has no fixed weekly opening interval.
  const opening =
    hours === '24_hours'
      ? '24/7'
      : hours === 'scheduled'
        ? gates >= 7
          ? 'Mo-Su 05:00-23:00'
          : 'Mo-Su 07:00-19:00'
        : null;
  if (opening) {
    site.zone.tags.opening_hours = opening;
    const hall = site.features.find(f => f.tags.aeroway === 'terminal');
    if (hall) hall.tags.opening_hours = opening;
  }
  const aviation = {
    code: site.zone.tags.ref,
    type,
    roles,
    size,
    ownership,
    access,
    status,
    surface,
    configuration,
    terminal,
    concourse: spec.concourse || terminal,
    control,
    hours,
    runways: count('aeroway', 'runway'),
    stands: count('aeroway', 'parking_position'),
    gates,
    hangars: count('building', 'hangar'),
    pads: count('aeroway', 'helipad'),
    warehouses: count('building', 'warehouse'),
    context: plan.context,
    arrival: {
      gate: site.gate,
      drive,
      walk,
      road: site.road,
      platforms: site.features.filter(f => f.tags.bus === 'yes').map(f => ({ id: f.id, p: f.p[0] }))
    }
  };
  site.aviation = site.zone.aviation = aviation;
  for (const f of [...site.features, ...site.roads]) f.airportId = site.id;
  return site;
}

export function airportsIn(world, b, { type, role, access, status } = {}) {
  if (
    !Array.isArray(b) ||
    b.length !== 4 ||
    !b.every(Number.isFinite) ||
    b[0] > b[2] ||
    b[1] > b[3] ||
    b.some(x => Math.abs(x) > 2 ** 40) ||
    Math.max(b[2] - b[0], b[3] - b[1]) > 550000
  )
    throw new RangeError('Invalid airport window');
  return world.facilitiesIn(b).filter(site => {
    const a = site.aviation;
    if (!a || !inside(site.p, b)) return false;
    if (status === undefined ? a.status === 'disused' : status !== 'all' && a.status !== status) return false;
    return (!type || type === a.type) && (!access || access === a.access) && (!role || a.roles.includes(role));
  });
}
