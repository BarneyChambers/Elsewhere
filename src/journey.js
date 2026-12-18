// Every access, transfer and egress must resolve to a real street path.
// A ride uses the complete alignment and stop order even in a cropped map.
import { along, dist, dist2, length } from './math.js';
import { Heap } from './path.js';

const legJoinTolerance = 0.05;
const journeyPoint = p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite);

// The game advances by whole minutes, including intermediate calls.
export function serviceTime(mode, metres, stops = 1) {
  const speed = { ferry: 29, subway: 56, monorail: 48, rail: 84 }[mode];
  if (!Number.isFinite(speed)) throw new RangeError('Unknown passenger service');
  if (!Number.isFinite(metres) || metres < 0) throw new RangeError('Expected a non-negative ride distance');
  if (!Number.isSafeInteger(stops) || stops < 1) throw new RangeError('Expected a positive stop count');
  return 60 * Math.ceil((metres * 60) / (speed * 1000) + (mode === 'ferry' ? 5 : 1) + stops * 0.67);
}

function passengerLine(service, access) {
  const { mode, tags = {}, interval, p } = service;
  if (!['rail', 'monorail', 'ferry'].includes(mode) ||
      ['private', 'no', 'customers', 'permit'].includes(tags.access) ||
      ['freight', 'industrial', 'military'].includes(tags.usage) ||
      ['yard', 'spur', 'siding', 'crossover', 'freight'].includes(tags.service) ||
      tags.passenger === 'no' || tags.freight === 'only') return;
  if (access === 'cycle' ? !['yes', 'designated'].includes(tags.bicycle) : tags.foot === 'no') return;
  if (access === 'wheelchair' && ['no', 'limited'].includes(tags.wheelchair)) return;
  const stops = service.stops.filter(s => !s.closed);
  if (stops.length < 2) return;
  if (!Number.isFinite(interval) || interval < 0)
    throw new RangeError('Expected a non-negative service interval in seconds');
  if (!stops.every((s, i) => Number.isFinite(s.at) && s.at >= 0 && (!i || s.at > stops[i - 1].at)))
    throw new RangeError('Expected stops in increasing distance order');
  if (!p || p.length < 2 || !p.every(journeyPoint) || stops.at(-1).at > length(p) + legJoinTolerance ||
      !stops.every(s => journeyPoint(s.p) && dist(s.p, along(p, s.at)) <= legJoinTolerance))
    throw new RangeError('Expected each stop on the service alignment');
  return { ...service, stops };
}

function addPoints(points, extra) {
  for (const p of extra) if (!points.length || dist2(p, points.at(-1)) > 1e-10) points.push(p);
}

function rideLeg({ from, to, metres, wait, seconds }) {
  const { line, sign } = from, { name, ref, id, mode, interval, stops } = line;
  const calls = [];
  for (let i = from.i; ; i += sign) {
    const s = stops[i];
    calls.push({ id: s.id, name: s.name, p: s.p });
    if (i === to.i) break;
  }
  // Retain every bend between the stops. Their along-line distances also
  // work when a platform lies part way along a long straight section.
  const a = Math.min(from.stop.at, to.stop.at), b = Math.max(from.stop.at, to.stop.at);
  const bends = [];
  let at = 0;
  for (let i = 1; i < line.p.length; i++) {
    at += dist(line.p[i - 1], line.p[i]);
    if (at >= b) break;
    if (at > a) bends.push(line.p[i]);
  }
  const p = [from.pad.p];
  addPoints(p, [from.stop.p]);
  addPoints(p, sign < 0 ? bends.reverse() : bends);
  addPoints(p, [to.stop.p, to.pad.p]);
  return {
    role: 'ride', mode, line: id, name, ref, sign, direction: stops.at(sign < 0 ? 0 : -1).name,
    stops: calls, interval, wait, metres, seconds, ways: [id], p,
    from: { ...calls[0], ...from.pad }, to: { ...calls.at(-1), ...to.pad }
  };
}

function simplifyTrip(edges, access) {
  const legs = [], p = [], ways = [];
  let seconds = 0, metres = 0, wait = 0, changes = 0;
  for (const edge of edges) {
    if (edge.ride) legs.push(rideLeg(edge));
    else if (edge.park) {
      const [bike, walk] = edge.path.legs;
      legs.push({ ...bike, snap: [edge.path.snap[0], 0] }, { ...walk, role: 'access' });
    } else legs.push({ ...edge.path, role: edge.role, mode: access });
  }
  for (const leg of legs) {
    if (leg.role === 'transfer') changes++;
    wait += leg.wait || 0;
    seconds += leg.seconds;
    metres += leg.metres;
    ways.push(...leg.ways);
    addPoints(p, leg.p);
  }
  return {
    mode: 'transit', access, p, ways, legs, metres, seconds, wait, changes,
    snap: [legs[0].snap[0], legs.at(-1).snap[1]]
  };
}

// Boarding and arrival are distinct states. A ride follows one signed
// service through its intermediate stations. Changing vehicles requires
// a connecting path between the two specific platform faces.
function journeyNetwork(lines, start, end, { access, maxAccess, maxTransfer, maxSnap, parkBike, maxCycle }) {
  const source = { p: start, n: 0, next: [] }, target = { p: end, n: 1, next: [] };
  const boards = [], arrivals = [];
  const speed = { walk: 4.8, cycle: 18, wheelchair: 3.6 }[access];
  let size = 2;
  function call(line, i, sign, boarding) {
    const stop = line.stops[i];
    const node = { line, i, sign, boarding, stop, p: stop.p, n: size++, next: [] };
    (boarding ? boards : arrivals).push(node);
    return node;
  }
  for (const service of lines) {
    const line = passengerLine(service, access);
    if (!line) continue;
    const { stops } = line;
    for (const sign of [-1, 1]) {
      if (line.oneway && Number(line.oneway) !== sign) continue;
      const departures = [];
      for (let x = 0; x < stops.length; x++) {
        const i = sign > 0 ? x : stops.length - 1 - x;
        if (x > 0) {
          const to = call(line, i, sign, false);
          for (const from of departures) {
            const metres = Math.abs(from.stop.at - to.stop.at), wait = line.interval / 2;
            const seconds = serviceTime(line.mode, metres, Math.abs(from.i - i)) + wait;
            from.next.push({ from, to, ride: true, metres, wait, seconds });
          }
        }
        if (x < stops.length - 1) departures.push(call(line, i, sign, true));
      }
    }
  }
  function approach(from, to, role, limit) {
    // Before surveying either platform we know its maximum offset from
    // the line. The straight distance less both offsets is a lower bound.
    const radius = node => node.stop ? node.stop.reach ?? 161 : maxSnap;
    const least = Math.max(0, dist(from.p, to.p) - radius(from) - radius(to));
    // A parked bicycle is only available before the first platform.
    // All subsequent connections use the chosen pedestrian profile.
    const park = parkBike && role === 'access';
    if (least <= limit) from.next.push({ from, to, role, limit, park, seconds: (least * 3.6) / (park ? 18 : speed) });
  }
  for (const to of boards) approach(source, to, 'access', parkBike ? maxCycle : maxAccess);
  for (const from of arrivals) {
    approach(from, target, 'egress', maxAccess);
    for (const to of boards) if (to.line.id !== from.line.id) approach(from, to, 'transfer', maxTransfer);
  }
  return { source, target, size };
}

function firstArrival({ source, target, size }) {
  const heap = new Heap(), best = new Float64Array(size).fill(Infinity);
  const prior = [], seen = new Uint8Array(size);
  heap.put(source, 0);
  best[source.n] = 0;
  while (heap.items.length) {
    const at = heap.pop();
    if (seen[at.n]) continue;
    seen[at.n] = 1;
    if (at === target) {
      const edges = [];
      for (let n = target; n !== source; n = prior[n.n].from) edges.push(prior[n.n]);
      return edges.reverse();
    }
    for (const edge of at.next) {
      const n = edge.to.n, cost = best[at.n] + edge.seconds;
      if (seen[n] || cost >= best[n]) continue;
      best[n] = cost;
      prior[n] = edge;
      heap.put(edge.to, cost);
    }
  }
}

export function journeyLimits(start, end, {
  access = 'walk', maxAccess = 1500, maxTransfer = 1900, maxSnap = 80, parkBike = false, maxCycle = 3000
} = {}) {
  if (!['walk', 'wheelchair', 'cycle'].includes(access)) throw new RangeError('Unknown access mode');
  if (typeof parkBike !== 'boolean' || (parkBike && access === 'cycle'))
    throw new RangeError('Bicycle parking requires a pedestrian connection');
  if (![start, end].every(journeyPoint)) throw new TypeError('Two finite points are required');
  if (![maxAccess, maxTransfer, maxSnap, maxCycle].every(n => Number.isFinite(n) && n >= 0))
    throw new RangeError('Expected non-negative journey distances');
  return { access, maxAccess, maxTransfer, maxSnap, parkBike, maxCycle };
}

// A generic connector must account for both the ride and the walk.
// Reject a missing entrance, a gap at the stand or a discounted total.
function parkingConnection(path, access) {
  if (path.legs?.length !== 2 || !path.parking?.id || !journeyPoint(path.parking.p)) return false;
  const [bike, walk] = path.legs;
  if (!path.legs.every(l => l?.p?.length && l.p.every(journeyPoint) && Array.isArray(l.ways) &&
      Number.isFinite(l.seconds) && l.seconds >= 0 && Number.isFinite(l.metres) && l.metres >= 0)) return false;
  if (bike.mode !== 'cycle' || bike.role !== 'park' || bike.parking?.id !== path.parking.id ||
      !journeyPoint(bike.parking.p) || walk.mode !== access) return false;
  const near = (a, b) => dist(a, b) <= legJoinTolerance;
  return near(bike.p[0], path.p[0]) && near(walk.p.at(-1), path.p.at(-1)) &&
    [bike.parking.p, bike.p.at(-1), walk.p[0]].every(p => near(p, path.parking.p)) &&
    Math.abs(bike.seconds + walk.seconds - path.seconds) < 0.001 &&
    Math.abs(bike.metres + walk.metres - path.metres) < 0.001;
}

// Refine only the currently best itinerary. A newly measured walk either
// confirms its cost or makes a different ride competitive. Unreachable
// links are removed permanently. This avoids generating every distant
// station block for an enquiry about the nearest train.
export function planServices(lines, start, end, options = {}) {
  const limits = journeyLimits(start, end, options), { access, maxSnap } = limits;
  const { entrance = ({ stop }) => ({ p: stop.p }), connect } = options;
  if (typeof connect !== 'function') throw new TypeError('A street connection is required');
  const network = journeyNetwork(lines, start, end, limits);
  const measured = new Map();
  function location(node) {
    if (!node.stop) return node.p;
    if (node.pad === undefined) node.pad = entrance(node, access) || null;
    return node.pad?.p;
  }
  function survey(edge) {
    const a = location(edge.from), b = location(edge.to);
    if (!journeyPoint(a) || !journeyPoint(b)) return;
    // Several services at an interchange can use one physical entrance.
    // Reuse a measured walk, including a failed enquiry for this direction.
    const id = [edge.role, ...a, ...b].join('/');
    if (!measured.has(id)) measured.set(id, connect(a, b, access, edge.role));
    const path = measured.get(id);
    if (!path?.p?.length || !path.p.every(journeyPoint) ||
        !Number.isFinite(path.metres) || path.metres < 0 || path.metres > edge.limit ||
        !Number.isFinite(path.seconds) || path.seconds < 0) return;
    if (edge.park && !parkingConnection(path, access)) return;
    const snap = [dist(path.p[0], a), dist(path.p.at(-1), b)];
    if (snap[0] > (edge.from.stop ? legJoinTolerance : maxSnap) ||
        snap[1] > (edge.to.stop ? legJoinTolerance : maxSnap)) return;
    return { ...path, ways: path.ways || [], snap };
  }
  for (;;) {
    const candidate = firstArrival(network);
    if (!candidate) return null;
    let refined = false;
    for (const edge of candidate) {
      if (edge.ride || edge.path) continue;
      edge.path = survey(edge);
      edge.seconds = edge.path?.seconds ?? Infinity;
      refined = true;
      if (!edge.path) break;
    }
    if (!refined) return simplifyTrip(candidate, access);
  }
}

// Both clients use the same stop names, boarding directions and distinction
// between time on board and the estimated wait. Each view supplies its own
// distance format and builds accessible controls from the plain text.
function indoorInstructions(legs, measure) {
  const levelName = n => n === 0 ? 'G' : (n > 0 ? '+' : '−') + Math.abs(n);
  const floor = stop => [levelName(stop.level),stop.label].filter(Boolean).join(' · ');
  const title = leg => [{ lift:'Lift',stairs:'Stairs',escalator:'Escalator' }[leg.role],leg.code]
    .filter(Boolean).join(' ');
  const duration = seconds => seconds >= 90 ? Math.round(seconds/60)+' min' : Math.ceil(seconds)+' s';
  const steps = legs.map((leg,i)=>{
    if (leg.fixture) {
      const heading = title(leg)+(leg.to.level > leg.from.level ? ' ↑ ' : ' ↓ ')+floor(leg.to);
      const distance = leg.steps ? leg.steps+' steps' : measure(Math.abs(leg.from.y-leg.to.y))+(leg.to.y>leg.from.y?' up':' down');
      return { title:heading, detail:[leg.name,'From '+floor(leg.from),distance,duration(leg.seconds)]
        .filter(Boolean).join(' · '), p:leg.from.p, mode:leg.role };
    }
    const destination = legs[i+1] ? title(legs[i+1]) : 'destination';
    const verb = leg.mode === 'wheelchair' ? 'Step-free' : 'Walk';
    const action = leg.metres >= 0.5 ? verb+' '+measure(leg.metres)+' to ' : 'At ';
    return { title:levelName(leg.level)+' · '+action+destination,
      detail:leg.metres >= 0.5 ? duration(leg.seconds) : '', p:leg.p.at(-1), mode:leg.mode };
  });
  const transfers = legs.filter(l=>l.fixture);
  return {
    lines:legs.filter(l=>Number.isFinite(l.level)).map(l=>levelName(l.level)).join(' → '),
    changes:transfers.length ? transfers.map(title).join(' → ') : 'Stay on this floor',
    wait:'',steps
  };
}

export function journeyInstructions({ mode, legs, changes, wait }, measure) {
  if (mode === 'indoor') return indoorInstructions(legs,measure);
  const rides = legs.filter(l => l.role === 'ride');
  const parking = legs.find(l => l.role === 'park')?.parking;
  const label = l => l.ref || (l.mode === 'ferry' ? 'Ferry' : l.name || 'Train');
  const station = s => s.name + (s.platform ? ' · platform ' + s.platform : '');
  const minutes = t => Math.max(1, Math.round(t / 60)) + ' min';
  const steps = legs.map((leg, i) => {
    if (leg.role === 'park') {
      const place = leg.parking.name || 'the bicycle stands';
      const title = 'Cycle ' + measure(leg.metres) + ' and park at ' + place;
      return { title, detail: minutes(leg.seconds), p: leg.parking.p, mode: leg.mode };
    }
    if (leg.role === 'ride') {
      const count = leg.stops.length - 1;
      const calls = count + ' stop' + (count === 1 ? '' : 's');
      const frequency = leg.interval ? ' · every ' + minutes(leg.interval) : '';
      const detail = station(leg.from) + ' → ' + station(leg.to) + ' · ' + calls +
        ' · ' + minutes(leg.seconds - leg.wait) + frequency;
      return { title: label(leg) + ' towards ' + leg.direction, detail, p: leg.from.p, mode: leg.mode };
    }
    const verb = { wheelchair: 'Step-free', cycle: 'Cycle', walk: 'Walk' }[leg.mode];
    const action = leg.role === 'transfer' ? 'Change · ' + verb : verb;
    const target = legs[i + 1]?.from?.name || 'destination';
    const title = leg.metres >= 0.5 ? action + ' ' + measure(leg.metres) + ' to ' + target :
      leg.role === 'transfer' ? 'Change here for ' + target : 'At ' + target;
    return { title, detail: leg.seconds ? minutes(leg.seconds) : '', p: leg.p.at(-1), mode: leg.mode };
  });
  return {
    lines: rides.length ? rides.map(label).join(' → ') : parking ? parking.name || 'Bicycle stands' : '',
    changes: parking && !rides.length ? measure(legs.at(-1).metres) + ' walk' :
      changes ? changes + ' change' + (changes === 1 ? '' : 's') : 'Direct',
    wait: [wait && minutes(wait) + ' estimated wait', parking && parking.seconds + ' s to park']
      .filter(Boolean).join(' and ') + (wait || parking ? ' included' : ''),
    steps
  };
}
