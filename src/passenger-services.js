// Complete passenger services for a bounded region. Build street graphs
// only for proposed connections, leaving the open sea between ports out.
import { bounds, centerBox, dist, inside, length, pad } from './math.js';
import { coastBelt, coastalPlaces, passengerFerries } from './coast.js';
import { findSites, transport } from './network.js';
import { metroLayout } from './metro.js';
import { railwayServices, servicePlatform } from './rail-platforms.js';
import { journeyLimits, planServices } from './journey.js';
import { route } from './path.js';
import { parkingSurvey } from './cycle-parking.js';

// Intervals estimate daytime headways in seconds. The underground diagram
// describes abandoned trains, so only surface lines offer tickets.
function trainServices(model, interval) {
  const lines = [];
  for (const line of railwayServices(model)) {
    if (line.mode !== 'rail') continue;
    const f = model.network.find(f => f.id === line.id);
    lines.push({ ...line, p: f.p, tags: f.tags, interval });
  }
  return lines;
}

function ferryService(f) {
  const names = [f.tags.from, f.tags.to], metres = length(f.p);
  const stops = f.id.slice(6).split('~').map((id, i) => ({
    id: id + '/waterfront/ferry', name: names[i], at: i ? metres : 0,
    p: i ? f.p.at(-1) : f.p[0], reach: 0
  }));
  return { id: f.id, name: names.join(' – '), mode: 'ferry', tags: f.tags, p: f.p, stops, interval: 1800 };
}

export function passengerServices(world, box) {
  if (!Array.isArray(box) || box.length !== 4 || !box.every(n => Number.isFinite(n) && Math.abs(n) <= 2 ** 40) ||
      box[2] < box[0] || box[3] < box[1] || Math.max(box[2] - box[0], box[3] - box[1]) > 180000)
    throw new RangeError('Expected a finite regional window');
  // Match the horizon used by a detail query at either ferry terminal.
  const horizon = pad(box, 55300), towns = findSites(world, horizon, 0), coast = coastalPlaces(world);
  const ports = coast.filter(t => t.t > 0 && t.port && inside(t.p, horizon));
  const services = passengerFerries(world, towns.concat(ports), box).map(ferryService);
  const reach = pad(box, 44000);
  for (const t of towns) if (t.metro && inside(t.p, reach))
    services.push(...trainServices(metroLayout(world, t), 720));
  if (coast.some(t => t.head && inside(t.p, horizon)))
    services.push(...trainServices({ network: coastBelt(world) }, 1800));
  services.push(...trainServices({ network: transport(world, box, 0) }, 3600));
  return services;
}

function platformResolver(world) {
  const stations = new Map();
  return function ({ stop, line, sign, boarding }, access) {
    if (line.mode === 'ferry') return { p: stop.p, fixture: stop.id };
    if (!stations.has(stop.id)) {
      const fs = world.query(centerBox(stop.p, 194), 17);
      const record = fs.find(f => f.id === stop.id)?.railStop;
      const pads = record && !record.blocked ? record.platforms : [];
      const paths = new Set(fs.filter(f => f.tags.highway).map(f => f.id));
      stations.set(stop.id, { pads, paths });
    }
    const { pads, paths } = stations.get(stop.id);
    const face = servicePlatform(pads, line.id, sign, !boarding);
    if (!face || !paths.has(face.access) || (access === 'wheelchair' && face.wheelchair !== 'yes')) return null;
    return { p: face.p, platform: face.number, fixture: face.id, access: face.access };
  };
}

export function planJourney(world, start, end, options = {}) {
  const limits = journeyLimits(start, end, options), { maxSnap } = limits;
  const { buffer = 300 } = options;
  if (dist(start, end) > 64000) throw new RangeError('Passenger journeys cover up to 64 km');
  if (Math.max(limits.maxAccess, limits.maxTransfer, limits.maxCycle, maxSnap) > 6000)
    throw new RangeError('Passenger connections cover up to 6 km');
  if (!Number.isFinite(buffer) || buffer <= 0) throw new RangeError('Expected a positive search buffer');
  const park = limits.parkBike && parkingSurvey(world, start, {
    maxSnap, buffer, maxWalk: options.maxWalk, maxCycle: limits.maxCycle, walkMode: limits.access
  });
  const services = passengerServices(world, pad(bounds([start, end]), 6000));
  return planServices(services, start, end, {
    ...limits,
    entrance: platformResolver(world),
    connect: (a, b, mode, role) => park && role === 'access' ? park(b, true) :
      route(world, a, b, { mode, buffer, maxSnap: role === 'transfer' ? 0.02 : maxSnap })
  });
}
