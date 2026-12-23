import { add, clamp, cross, dist2, dot, hash, lerp, normal, roll, sub, unit } from './math.js';
import { bayClear, tendParking, parkingPosition } from './street-parking.js';
import { refreshStreets } from './street-demand.js';
import { streetSnapshot, restoreStreets, validStreetSnapshot } from './street-archive.js';
import { avoidProps, limitSpeed, obstacleIndex, overlapCar, yieldTo } from './street-clearance.js';
import { aspect } from './traffic-rules.js';

export const streetStep = 0.05;
export const streetRadius = 280;

// The choice belongs to the traveller and the junction. Loading an unrelated
// road or processing the same batch in a different order cannot change it.
function chooseTurn(net, c, edge, delayed) {
  let choices = net.turns(edge);
  if (!c.walk && choices.length > 1) {
    const free = choices.filter(e => !delayed.has(e));
    if (free.length) choices = free;
    const through = choices.filter(e => e.len > 21 || net.turns(e).length);
    if (through.length) choices = through;
  }
  if (choices.length < 2) return choices[0];
  // Choose a destination for the entire roundabout. Weighting every
  // short arc as a straight road can keep a driver circling for laps.
  if (edge.circle && edge.exit >= 0) {
    const leave = hash(edge.way, c.seed) % edge.circle === edge.exit;
    const turn = choices.find(e => leave ? !e.circle : e.circle);
    if (turn) return turn;
  }
  let total = 0;
  const weights = choices.map(e => {
    const straight = Math.max(0, dot(e.u, edge.u));
    const weight = (1 + 4 * straight ** 3) * (e.way === edge.way ? 1.5 : 1) * (e.priority + 3);
    total += weight;
    return weight;
  });
  let r = roll(hash(edge.to.id, c.seed), c.trips) * total;
  return choices.find((e, i) => (r -= weights[i]) <= 0) || choices.at(-1);
}

function planAhead(net, c, delayed) {
  if (c.version !== net.version) {
    const gap = c.next.findIndex(e => net.edges.get(e.id) !== e);
    if (gap >= 0) c.next.length = gap;
    const lost = c.prev.findIndex(e => net.edges.get(e.id) !== e);
    if (lost >= 0) c.prev.length = lost;
    c.version = net.version;
  }
  let reach = c.edge.len - c.at,
    tail = c.edge;
  for (const e of c.next) {
    reach += e.len;
    tail = e;
  }
  const horizon = 38 + c.speed * 1.3 + (c.speed * c.speed) / 7;
  while (reach < horizon && c.next.length < 40) {
    const next = chooseTurn(net, c, tail, delayed);
    if (!next) break;
    c.next.push(next);
    reach += next.len;
    tail = next;
  }
}

// Propagate a stopped queue back along a chain of short clipped segments
// to the first real choice of direction. Never change a committed turn.
function surveyDelays(sim) {
  const delays = sim.delayed;
  delays.clear();
  for (const c of sim.travellers) {
    if (c.walk || c.parked || (!c.incident && (c.stopped < 8 || c.waiting !== 'queue'))) continue;
    let e = c.edge,
      d = c.at;
    delays.add(e);
    for (let i = 0; i < 12 && d < 92 && !e.from.junction; i++) {
      const prior = [...e.from.links].filter(a => a.to === e.from && a.from !== e.to);
      if (prior.length !== 1 || delays.has(prior[0])) break;
      e = prior[0];
      delays.add(e);
      d += e.len;
    }
  }
  if (!delays.size) return;
  for (const c of sim.travellers) {
    if (c.walk || c.grant || c.incident) continue;
    let edge = c.edge,
      reach = edge.len - c.at;
    for (let i = 0; i < c.next.length; i++) {
      const next = c.next[i];
      if (delays.has(next) && reach > 6 && edge.to.junction && sim.net.turns(edge).some(e => !delays.has(e))) {
        c.next.length = i;
        break;
      }
      reach += next.len;
      edge = next;
    }
  }
}

function sampleStreet(c, d) {
  let e = c.edge,
    offset = e.offset,
    t = c.at + d;
  if (t < 0) {
    for (const prev of c.prev) {
      offset += (prev.offset - e.offset) * (t / d);
      e = prev;
      t += e.len;
      if (t >= 0) break;
    }
  } else if (t > e.len) {
    for (const next of c.next) {
      t -= e.len;
      offset += (next.offset - e.offset) * (t / d);
      e = next;
      if (t <= e.len) break;
    }
  }
  return { p: add(e.from.p, e.u, t), offset };
}

// Sample over a wheelbase on both sides of the axle. This also rounds a
// mapped corner when a sector boundary falls centimetres before the turn.
function placeTraveller(c) {
  const r = c.walk ? 0.58 : 4.2;
  const a = sampleStreet(c, -r),
    b = sampleStreet(c, r),
    p = add(c.edge.from.p, c.edge.u, c.at);
  c.u = unit(sub(b.p, a.p));
  const middle = lerp(p, lerp(a.p, b.p, 0.5), 0.5);
  c.p = add(middle, normal(c.u), (a.offset + b.offset) * 0.5 + c.shift);
  parkingPosition(c);
  c.y = c.edge.ya === undefined ? undefined : c.edge.ya + ((c.edge.yb - c.edge.ya) * c.at) / c.edge.len;
}

// Corners are rounded across edge boundaries. Reverse the neighbouring
// footpaths too, otherwise turning around can put the walker on the
// wrong side of the obstacle that made them turn back.
function reversePath(edges) {
  const path = [];
  for (const e of edges) {
    const back = e.to.next.find(b => b.to === e.from && b.way === e.way);
    if (!back) break;
    path.push(back);
    if (path.length === 6) break;
  }
  return path;
}

function surveyRoad(c, ctx) {
  c.waiting = null;
  c.terminal = false;
  c.nearest = Infinity;
  c.steer = 0;
  c.giveWay = false;
  c.space = Infinity;
  c.target = c.walk ? c.pace : c.pace * c.edge.limit;
  c.indicator = 0;
  let edge = c.edge,
    d = edge.len - c.at;
  const horizon = 28 + c.speed * 1.2 + (c.speed * c.speed) / 7;
  for (let i = 0; d < horizon && i <= c.next.length; i++) {
    const next = c.next[i];
    if (!next) {
      const stop = c.walk ? edge.walkEnd || 0.4 : 3;
      c.terminal = d < Math.max(14, stop + 1);
      limitSpeed(c, 0, d - stop, 'end');
      break;
    }
    if (!c.walk) {
      const turn = cross(edge.u, next.u);
      if (!c.indicator && d < 22 && Math.abs(turn) > 0.45) c.indicator = Math.sign(turn);
      const angle = Math.acos(clamp(dot(edge.u, next.u), -1, 1));
      const curve = angle > 0.14 ? Math.max(3.6, Math.sqrt(38 / angle)) : Infinity;
      limitSpeed(c, Math.min(c.pace * next.limit, curve), d - 3, 'bend');
      if (edge.signal && d > 3.8 && c.grant?.id !== edge.control) {
        const colour = aspect(edge.signal, ctx.time),
          gap = d - (edge.clearance || 7.5);
        if (colour === 'red' || (colour === 'amber' && gap > (c.speed * c.speed) / 9)) {
          limitSpeed(c, 0, gap, 'red');
          break;
        }
      }
    }
    edge = next;
    d += edge.len;
  }
}

// Reserve the whole intersection. A staggered
// crossing has two vertices with one controller. Continue a committed turn
// through amber and keep a blocked exit free for crossing traffic.
function directTraffic(agents) {
  const active = [],
    requests = [];
  for (const c of agents) {
    if (c.walk || c.parked || c.incident || c.back || c.rest > 0) continue;
    // A driver who has cleared the centre and stopped on the far side
    // must release the crossing. A turn there may be the only way for
    // oncoming traffic to leave a pinch point beside a parked vehicle.
    if (c.grant && (c.metres >= c.grant.release || (c.stopped > 1.5 && c.metres > c.grant.release - 6.2)))
      c.grant = null;
    if (c.grant && c.stopped > 12 && c.space < 0.01 && dist2(c.p, c.grant.p) > 9 ** 2) c.grant = null;
    let edge = c.edge,
      d = edge.len - c.at;
    for (const next of c.next) {
      if (d > 28 + (c.speed * c.speed) / 7.4) break;
      if (edge.control || edge.to.junction) {
        const id = edge.control || edge.to.id,
          p = edge.to.p,
          clearance = Math.max(9, edge.clearance || 0);
        // Two approaches can run beside one another for several metres
        // before the merge. A reservation held by the car at the rear
        // cannot be used until the driver in front has cleared it.
        if (
          c.stopped > 1.5 &&
          d <= clearance + 0.2 &&
          agents.some(b => {
            if (b === c || b.walk || b.edge.to !== edge.to || b.stopped < 0.8 || dot(c.u, b.u) < 0.85)
              return false;
            const delta = sub(b.p, c.p);
            const front = dot(c.u, delta);
            return front > 2 && front < Math.min(8, d + 1) && Math.abs(cross(c.u, delta)) < 2.3;
          })
        ) {
          if (c.grant?.id === id) c.grant = null;
          limitSpeed(c, 0, d - clearance, 'queue');
          break;
        }
        // A neighbouring junction may be closer than the length of a
        // vehicle. Keep the original reservation until the rear is clear.
        if (c.grant && (id === c.grant.id || dist2(p, c.grant.p) < 15 ** 2)) {
          c.grant.release = Math.max(c.grant.release, c.metres + d + 9.5);
        } else if (d >= clearance - 0.1 && c.space < d + 4) {
          // Keep the full swept area free even when following another
          // driver. A sharp turn may come back across the incoming lane.
          limitSpeed(c, 0, d - clearance, c.waiting === 'red' ? 'red' : 'queue');
        } else if (c.space > d - 5) {
          const straight = dot(edge.u, next.u) > 0.96;
          const score =
            (edge.circle ? 150 : 0) +
            (d <= 6 ? 100 : 0) +
            edge.priority * 1.5 +
            (straight ? 0.4 : 0) +
            Math.min(20, c.stopped) -
            d / Math.max(3, c.speed);
          requests.push({ id, c, score, d, clearance, p, u: edge.u, straight, from: edge.from, to: next.to });
        }
        break;
      }
      d += next.len;
      edge = next;
    }
    if (c.grant) active.push(c.grant);
  }
  requests.sort((a, b) => b.score - a.score || (a.c.id < b.c.id ? -1 : 1));
  for (const r of requests) {
    const v = r.c;
    const conflict = active.some(
      a =>
        a.c !== v &&
        (a.id === r.id || dist2(a.p, r.p) < 15 ** 2) &&
        !(a.straight && r.straight && a.from === r.to && a.to === r.from)
    );
    if (conflict) {
      limitSpeed(v, 0, r.d - r.clearance, 'yield');
      continue;
    }
    active.push(r);
    if (r.d < r.clearance + 0.15) {
      const outbound = r.to.next.find(e => e.to.p === r.p);
      r.release = v.metres + r.d + Math.max(9.5, outbound?.clearance || 0);
      v.grant = r;
    }
  }
}
// An individual odometer threshold keeps failures independent of frame rate.
// Pull up on a straight with room to coast. The host may retain a disabled
// car outside this simulation (for instance as a repairable player vehicle).
function wear(sim, c, ctx) {
  if (
    c.walk ||
    c.stop ||
    c.edge.deck ||
    c.grant ||
    c.metres < c.failAt ||
    c.risk >= (ctx.mode === 'survival' ? 0.069 : 0.005)
  )
    return;
  if (!c.fault) {
    if (c.at < 9 || c.edge.len - c.at < 12 + (c.speed * c.speed) / 7 || c.speed < 3) return;
    const present =
      sim.travellers.some(v => v.fault || v.incident) ||
      ctx.obstacles?.some(o => o.incident && dist2(o.p, c.p) < 180 ** 2);
    if (present) return;
    c.fault = ctx.mode === 'survival' && roll(c.seed, 66) < 0.48 ? 'abandoned' : 'breakdown';
  }
  c.waiting = 'stopping';
  c.indicator = 2;
  c.target = 0;
  if (c.speed === 0) sim.strand(c, c.fault);
}
// Two noses can meet at a blind fork or halfway round a stranded car.
// Back up at walking speed along lanes already driven and still loaded.
// Check the rear corridor at the start and again on every reversing step.
function reverseRoom(c, agents, ctx) {
  if (c.walk || c.incident || c.parked || c.stop || c.back || c.rest > 0 || c.speed > 0.1 || c.stopped < 0.8)
    return 0;
  // Do not back into a crossing after leaving it, even when the edge
  // boundary between the bumper and the junction is a sector seam.
  let known = c.at;
  let crossing = c.edge.from.junction;
  for (const prev of c.prev) {
    if (crossing || known >= 15.5) break;
    known += prev.len;
    crossing = prev.from.junction;
  }
  let room = Math.min(10.5, known - (crossing ? 5 : 0.55));
  function check(b) {
    if (c === b || (c.y !== undefined && b.y !== undefined && Math.abs(c.y - b.y) > 2.8)) return;
    const x = c.p[0] - b.p[0],
      y = c.p[1] - b.p[1];
    const behind = x * c.u[0] + y * c.u[1];
    if (behind > 0 && behind < room + 7 && Math.abs(y * c.u[0] - x * c.u[1]) < (b.walk ? 1.55 : b.curb ? 2 : 2.35))
      room = Math.min(room, behind - (b.walk ? 3.9 : 5.04 + Math.min(3, Math.max(0, b.speed || 0))));
  }
  for (const b of agents) check(b);
  if (ctx.obstacles) for (const b of ctx.obstacles) check(b);
  return Math.max(0, room);
}
// A queue on a narrow street cannot be unblocked by the leader alone.
// Ask the next stationary driver for the space to back out, tail first.
function allowRetreat(c, agents, ctx, depth = 0) {
  if (depth > 5) return false;
  let trail;
  let gap = 10;
  for (const v of agents) {
    if (
      v === c ||
      v.walk ||
      v.incident ||
      v.parked ||
      v.stop ||
      v.speed > 0.1 ||
      v.stopped < 1.5 ||
      v.back ||
      v.rest > 0 ||
      dot(v.u, c.u) < 0.75 ||
      (c.y !== undefined && v.y !== undefined && Math.abs(c.y - v.y) > 2.8)
    )
      continue;
    const d = sub(c.p, v.p);
    const ahead = dot(c.u, d);
    if (ahead > 3.25 && ahead < gap && Math.abs(cross(c.u, d)) < 2.35) {
      trail = v;
      gap = ahead;
    }
  }
  if (!trail) return false;
  const room = reverseRoom(trail, agents, ctx);
  if (room < 3 && allowRetreat(trail, agents, ctx, depth + 1)) return true;
  if (room < 0.72) return false;
  trail.back = Math.min(6.2, room);
  trail.grant = null;
  trail.stopped = 0;
  return true;
}
function relieve(c, b, agents, ctx) {
  if (b.curb && c.stopped > 1.5 && !c.back && !(c.rest > 0)) {
    const room = reverseRoom(c, agents, ctx);
    if (room > 0.8) {
      c.back = room;
      c.grant = null;
      c.stopped = 0;
    }
    return;
  }
  if (
    !b.edge ||
    b.incident ||
    b.parked ||
    c.stopped < 1.7 ||
    b.stopped < 1 ||
    c.back ||
    b.back ||
    c.rest > 0 ||
    b.rest > 0
  )
    return;
  if (dot(c.u, b.u) > 0.61) return;
  const aRoom = reverseRoom(c, agents, ctx),
    bRoom = reverseRoom(b, agents, ctx);
  const priority = v => (v.grant ? 3 : 0) + (v.shift < -0.5 ? 5 : 0) + v.edge.priority * 0.27;
  const score = (v, room) => (room < 0.72 ? -Infinity : room - priority(v));
  const back = score(c, aRoom) > score(b, bRoom) ? c : b;
  const room = back === c ? aRoom : bRoom;
  if (room < 3.5 && (allowRetreat(back, agents, ctx) || allowRetreat(back === c ? b : c, agents, ctx))) return;
  if (room < 0.72) return;
  back.back = room;
  back.grant = null;
  back.stopped = 0;
}
function reverseStep(c, dt, agents, ctx) {
  const d = Math.min(c.back, 1.96 * dt),
    at = c.at;
  let crossed = 0;
  const p = c.p,
    u = c.u,
    y = c.y,
    shift = c.shift;
  c.at -= d;
  while (c.at < 0 && c.prev.length) {
    c.next.unshift(c.edge);
    c.edge = c.prev.shift();
    c.at += c.edge.len;
    crossed++;
  }
  // Tuck towards the edge while making room. Keep the swept body clear
  // of the kerbside car if we are the one retreating from a pass.
  const shoulder = Math.min(0.94, c.edge.width / 2 - 1.02 - c.edge.offset);
  if (c.shift >= -0.25) c.shift += clamp(shoulder - c.shift, -0.31 * d, 0.31 * d);
  placeTraveller(c);
  const hit = b => (b.walk ? dist2(b.p, c.p) < 3.25 ** 2 : overlapCar(c, b));
  if (
    !d ||
    c.at < 0 ||
    (ctx.clearLane && !ctx.clearLane(c.p, c.u, c.y)) ||
    agents.some(hit) ||
    ctx.obstacles?.some(hit)
  ) {
    while (crossed-- > 0) {
      c.prev.unshift(c.edge);
      c.edge = c.next.shift();
    }
    c.at = at;
    c.p = p;
    c.u = u;
    c.y = y;
    c.shift = shift;
    c.back = 0;
    c.waiting = 'yield';
  } else {
    c.waiting = 'reversing';
    c.reversed = (c.reversed || 0) + d;
    c.trips = Math.max(0, c.trips - crossed);
    c.back -= d;
    c.metres += d;
  }
  c.indicator = 2;
  c.speed = 0;
  c.braking = c.waiting !== 'reversing';
  if (c.back < 0.001) {
    c.back = 0;
    c.rest = 3.1;
  }
}
function moveTraveller(c, dt, agents, ctx, nearby) {
  if (c.back > 0) {
    reverseStep(c, dt, agents, ctx);
    return;
  }
  if (c.rest > 0) {
    c.rest -= dt;
    c.target = 0;
    c.waiting = 'yield';
    c.steer = c.shift;
  }
  const old = c.speed;
  const accel = c.walk ? 1.5 : 2.25;
  c.speed = clamp(c.target, Math.max(0, old - 5 * dt), old + accel * dt);
  let distance = Math.max(0, (old + c.speed) * 0.5 * dt);
  if (distance >= c.space) {
    distance = c.space;
    c.speed = 0;
  }
  c.braking = old > c.speed + 0.01 || c.speed < 0.2;
  const start = c.at,
    shift = c.shift,
    p = c.p,
    u = c.u,
    y = c.y;
  const rate = Math.min(dt * 2.55, 0.29 * distance);
  c.shift += clamp(c.steer - shift, -rate, rate);
  c.at += distance;
  const crossing = c.at >= c.edge.len && c.next.length;
  const prev = crossing ? c.prev.slice() : null,
    edge = c.edge,
    trips = c.trips;
  while (c.at >= c.edge.len && c.next.length) {
    c.at -= c.edge.len;
    c.prev.unshift(c.edge);
    if (c.prev.length > 6) c.prev.pop();
    c.edge = c.next.shift();
    c.trips++;
    c.speed = Math.min(c.speed, c.edge.limit);
  }
  placeTraveller(c);
  const obstruction = () =>
    agents.find(b => overlapCar(c, b)) ||
    (nearby ? nearby(ctx.obstacles, c, true) : ctx.obstacles)?.find(b => overlapCar(c, b)) ||
    (ctx.clearLane && !ctx.clearLane(c.p, c.u, c.y));
  let blocked =
    distance &&
    (c.walk
      ? (ctx.walkable && !ctx.walkable(c.p, c.y)) || agents.some(b => !b.walk && overlapCar(b, c))
      : obstruction());
  // Two cars may have passed nose to nose but their rear corners still
  // overlap longitudinally. Continue straight until it is safe to tuck in.
  if (blocked && !c.walk && !c.stop) {
    if (shift !== c.shift) {
      c.shift = shift;
      placeTraveller(c);
      blocked = obstruction();
    }
    if (blocked?.curb || (blocked?.edge && !blocked.walk)) {
      const side = cross(c.u, sub(blocked.p, c.p));
      const limit = c.edge.width / 2 - 1.02;
      const nudge = shift - Math.sign(side) * rate;
      if (Math.abs(c.edge.offset + nudge) <= limit) {
        c.shift = nudge;
        placeTraveller(c);
        blocked = obstruction();
      }
    }
  }
  if (blocked) {
    if (crossing) {
      c.next = c.prev
        .slice(0, c.trips - trips - 1)
        .reverse()
        .concat([c.edge], c.next);
      c.prev = prev;
      c.edge = edge;
      c.trips = trips;
    }
    c.at = start;
    c.shift = shift;
    c.p = p;
    c.u = u;
    c.y = y;
    c.speed = 0;
    c.waiting = 'queue';
    if (c.walk) c.terminal = true;
    else relieve(c, blocked, agents, ctx);
    c.braking = true;
  } else c.metres += distance;
  c.stopped = c.speed < 0.18 ? c.stopped + dt : 0;
}

export class StreetLife {
  constructor(network, seed, save, carSize) {
    this.carSize = carSize;
    this.net = network;
    this.seed = seed;
    this.travellers = [];
    this.serial = 0;
    this.attempt = 0;
    this.untilRefresh = 0;
    this.bays = new Map();
    this.delayed = new Set();
    this.trafficCheck = 0;
    this.pending = [];
    if (save && validStreetSnapshot(save)) {
      this.serial = save.serial;
      this.attempt = save.attempt;
      this.pending = save.agents.slice();
      this.populated = !!this.pending.length;
    }
  }
  enter(edge, at, options = {}) {
    const id = options.id || 'street/' + ++this.serial;
    const seed = hash(id, this.seed);
    const walk = edge.walk;
    const pace = walk ? 1.04 + roll(seed, 2) * 0.48 : 0.87 + roll(seed, 2) * 0.13;
    const c = {
      id,
      seed,
      edge,
      risk: roll(seed, 64),
      failAt: 74 + roll(seed, 65) * 151,
      shift: 0,
      at: clamp(at, 0, edge.len),
      walk,
      pace,
      speed: clamp(options.speed || 0, 0, edge.limit),
      next: [],
      prev: [],
      trips: 0,
      stopped: 0,
      metres: 0
    };
    if (!walk && this.carSize) {
      const size = this.carSize(c);
      c.width = size.width;
      c.length = size.length;
    }
    planAhead(this.net, c, this.delayed);
    placeTraveller(c);
    this.travellers.push(c);
    return c;
  }
  park(c, bay, seconds, canPlace) {
    if (c.walk || c.stop || this.bays.has(bay.id) || !c.edge.bays.includes(bay) || c.at > bay.at) return false;
    if (!bayClear(c.edge, bay, canPlace)) return false;
    this.bays.set(bay.id, c.id);
    c.stop = { bay, remaining: seconds };
    return true;
  }
  snapshot() {
    return streetSnapshot(this);
  }
  strand(c, kind) {
    if (c.walk || !['breakdown', 'abandoned'].includes(kind)) return false;
    c.speed = 0;
    c.incident = kind;
    c.waiting = kind;
    c.grant = null;
    c.indicator = 2;
    c.braking = true;
    return true;
  }
  remove(c) {
    const index = this.travellers.indexOf(c);
    if (index < 0) return;
    if (c.stop) this.bays.delete(c.stop.bay.id);
    this.travellers.splice(index, 1);
  }
  step(dt, ctx) {
    if (this.version !== this.net.version) {
      this.version = this.net.version;
      if (this.pending.length) restoreStreets(this);
      for (const c of this.travellers.slice()) {
        if (this.net.edges.get(c.edge.id) !== c.edge) this.remove(c);
      }
    }
    this.trafficCheck -= dt;
    if (this.trafficCheck <= 0) {
      this.trafficCheck = 0.7;
      surveyDelays(this);
    }
    this.untilRefresh -= dt;
    if (ctx.auto !== false && this.untilRefresh <= 0) {
      refreshStreets(this, ctx);
      this.untilRefresh = 0.85;
    }
    if (!dt) return;
    const nearby = this.travellers.length >= 8 && obstacleIndex(ctx.obstacles);
    for (const c of this.travellers) {
      if (c.incident) continue;
      if (c.walk && c.terminal && c.stopped > 1.2) {
        const back = c.edge.to.next.find(e => e.to === c.edge.from && e.way === c.edge.way);
        if (back) {
          c.edge = back;
          c.at = back.len - c.at;
          [c.prev, c.next] = [reversePath(c.next), reversePath(c.prev)];
          c.stopped = 0;
        }
      }
      planAhead(this.net, c, this.delayed);
      surveyRoad(c, ctx);
      tendParking(this, c, dt, ctx);
      wear(this, c, ctx);
      avoidProps(c, ctx);
      for (const other of this.travellers) yieldTo(c, other);
      const obstacles = nearby ? nearby(ctx.obstacles, c) : ctx.obstacles;
      if (obstacles) for (const obj of obstacles) yieldTo(c, obj, this.travellers);
    }
    directTraffic(this.travellers);
    for (const c of this.travellers) if (!c.incident) moveTraveller(c, dt, this.travellers, ctx, nearby);
  }
}
