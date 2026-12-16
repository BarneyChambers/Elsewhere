// Edges, junction reservations and occupancy are cyclic runtime objects.
// Save identities and positions only. The pinned world recreates the graph.
function snapshotAgent(c) {
  const a = {
    id: c.id,
    edge: c.edge.id,
    at: c.at,
    speed: c.speed,
    trips: c.trips,
    metres: c.metres,
    stopped: c.stopped,
    p: c.p,
    u: c.u,
    shift: c.shift,
    walk: c.walk,
    indicator: c.indicator || 0,
    braking: !!c.braking,
    prev: c.prev.slice(0, 3).map(e => e.id),
    next: c.next.slice(0, 6).map(e => e.id)
  };
  if (c.grant) {
    const { id, p, release, straight, from, to } = c.grant;
    a.grant = { id, p, release, straight, from: from.id, to: to.id };
  }
  if (c.stop)
    a.stop = { bay: c.stop.bay.id, remaining: c.stop.remaining, leaving: !!c.stop.leaving, parked: !!c.parked };
  if (c.incident) a.incident = c.incident;
  else if (c.fault) a.fault = c.fault;
  if (c.waiting) a.waiting = c.waiting;
  if (c.reversed > 0) a.reversed = c.reversed;
  if (c.back > 0) a.back = c.back;
  if (c.rest > 0) a.rest = c.rest;
  return a;
}
export function streetSnapshot(sim) {
  return {
    serial: sim.serial,
    attempt: sim.attempt,
    agents: sim.travellers.map(snapshotAgent).concat(sim.pending)
  };
}
export function validStreetSnapshot(s) {
  const count = n => Number.isSafeInteger(n) && n >= 0 && n < 1e10;
  const station = n => Number.isFinite(n) && n >= 0 && n < 1e10;
  const id = s => typeof s === 'string' && s.length > 0 && s.length <= 640;
  const route = r => Array.isArray(r) && r.length <= 6 && r.every(id);
  const point = p =>
    Array.isArray(p) && p.length === 2 && p.every(n => Number.isFinite(n) && Math.abs(n) < 2 ** 40);
  if (!s || !count(s.serial) || !count(s.attempt) || !Array.isArray(s.agents) || s.agents.length > 100)
    return false;
  const ids = new Set();
  for (const a of s.agents) {
    if (
      !a ||
      !id(a.id) ||
      ids.has(a.id) ||
      !id(a.edge) ||
      !station(a.at) ||
      !station(a.speed) ||
      a.speed > 42 ||
      !count(a.trips) ||
      !station(a.metres) ||
      (a.reversed !== undefined && (a.walk || !station(a.reversed) || a.reversed > a.metres)) ||
      !station(a.stopped) ||
      !point(a.p) ||
      !point(a.u) ||
      !Number.isFinite(a.shift) ||
      Math.abs(a.shift) > 12 ||
      typeof a.walk !== 'boolean' ||
      ![-1, 0, 1, 2].includes(a.indicator) ||
      typeof a.braking !== 'boolean' ||
      !route(a.prev) ||
      !route(a.next)
    )
      return false;
    for (const kind of [a.incident, a.fault])
      if (kind !== undefined && (a.walk || !['breakdown', 'abandoned'].includes(kind))) return false;
    if (a.grant) {
      const { id: control, p, release, straight, from, to } = a.grant;
      if (
        a.walk ||
        !id(control) ||
        !point(p) ||
        !station(release) ||
        release > a.metres + 100 ||
        typeof straight !== 'boolean' ||
        !id(from) ||
        !id(to)
      )
        return false;
    }
    if (a.waiting !== undefined && (!id(a.waiting) || a.waiting.length > 24)) return false;
    if (
      a.stop &&
      (a.walk ||
        !id(a.stop.bay) ||
        !Number.isFinite(a.stop.remaining) ||
        typeof a.stop.leaving !== 'boolean' ||
        typeof a.stop.parked !== 'boolean')
    )
      return false;
    if (Math.abs(Math.hypot(...a.u) - 1) > 0.005) return false;
    if (a.id.startsWith('street/') && (!/^street\/[1-9]\d*$/.test(a.id) || Number(a.id.slice(7)) > s.serial))
      return false;
    for (const n of [a.back, a.rest]) if (n !== undefined && (a.walk || !station(n) || n > 11)) return false;
    ids.add(a.id);
  }
  return true;
}
export function restoreStreets(sim) {
  const edges = sim.net.edges;
  sim.pending = sim.pending.filter(a => {
    const edge = edges.get(a.edge);
    if (!edge) return true;
    if (a.walk !== edge.walk || a.at > edge.len + 0.02) return false;
    const c = sim.enter(edge, a.at, a);
    c.trips = a.trips;
    c.metres = a.metres;
    c.reversed = a.reversed || 0;
    c.stopped = a.stopped;
    c.shift = a.shift;
    c.indicator = a.indicator;
    c.waiting = a.waiting;
    c.back = a.back;
    c.rest = a.rest;
    c.braking = a.braking;
    if (a.grant) {
      const { id, p, release, straight, from, to } = a.grant;
      const node = id => sim.net.nodes.get(id) || { id };
      c.grant = { id, p, release, straight, c, from: node(from), to: node(to) };
    }
    c.p = a.p;
    c.u = a.u;
    c.next.length = 0;
    for (const id of a.next) {
      const e = edges.get(id);
      const prev = c.next.at(-1) || edge;
      if (!e || !sim.net.turns(prev).includes(e)) break;
      c.next.push(e);
    }
    for (const id of a.prev) {
      const e = edges.get(id);
      if (!e || e.to !== (c.prev.at(-1) || edge).from) break;
      c.prev.push(e);
    }
    if (a.stop) {
      const bay = edge.bays.find(b => b.id === a.stop.bay);
      if (bay && !sim.bays.has(bay.id)) {
        c.stop = { bay, remaining: a.stop.remaining, leaving: a.stop.leaving };
        c.parked = a.stop.parked;
        sim.bays.set(bay.id, c.id);
      }
    }
    if (a.incident) sim.strand(c, a.incident);
    else if (a.fault) c.fault = a.fault;
    return false;
  });
}
