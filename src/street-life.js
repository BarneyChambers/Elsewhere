import { add, clamp, cross, dist, dist2, dot, hash, lerp, normal, roll, sub, unit } from './math.js';
import { tendParking, parkingPosition } from './street-parking.js';
import { refreshStreets } from './street-demand.js';
import { streetSnapshot, restoreStreets, validStreetSnapshot } from './street-archive.js';
import { aspect } from './traffic-rules.js';

// The choice belongs to the traveller and the junction. Loading an unrelated
// road or processing the same batch in a different order cannot change it.
function chooseTurn(net, c, edge) {
  let choices = net.turns(edge);
  if (!c.walk && choices.length > 1) {
    const through = choices.filter(e => e.len > 21 || net.turns(e).length);
    if (through.length) choices = through;
  }
  if (choices.length < 2) return choices[0];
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

function planAhead(net, c) {
  if (c.version !== net.version) {
    const gap = c.next.findIndex(e => net.edges.get(e.id) !== e);
    if (gap >= 0) c.next.length = gap;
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
    const next = chooseTurn(net, c, tail);
    if (!next) break;
    c.next.push(next);
    reach += next.len;
    tail = next;
  }
}

function sampleStreet(c, d) {
  let e = c.edge,
    t = c.at + d;
  if (t < 0) {
    for (const prev of c.prev) {
      e = prev;
      t += e.len;
      if (t >= 0) break;
    }
  } else if (t > e.len) {
    for (const next of c.next) {
      t -= e.len;
      e = next;
      if (t <= e.len) break;
    }
  }
  return { p: add(e.from.p, e.u, t), offset: e.offset };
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

function limitSpeed(c, speed, gap, reason) {
  const target = Math.sqrt(speed * speed + 7.4 * Math.max(0, gap));
  if (target < c.target) {
    c.target = target;
    c.waiting = reason;
  }
  if (!speed) c.space = Math.min(c.space, Math.max(0, gap));
}

function surveyRoad(c, ctx) {
  c.waiting = null;
  c.terminal = false;
  c.nearest = Infinity;
  c.steer = 0;
  c.space = Infinity;
  c.target = c.walk ? c.pace : c.pace * c.edge.limit;
  c.indicator = 0;
  let edge = c.edge,
    d = edge.len - c.at;
  const horizon = 28 + c.speed * 1.2 + (c.speed * c.speed) / 7;
  for (let i = 0; d < horizon && i <= c.next.length; i++) {
    const next = c.next[i];
    if (!next) {
      c.terminal = d < 14;
      limitSpeed(c, 0, d - (c.walk ? 0.4 : 3), 'end');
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

// Follow the road around corners and across patch edges. For a player,
// stalled car or pedestrian, project the footprint onto the driver's lane.
function passParked(c, other, dx, dy, agents) {
  if (c.walk || c.stop || c.edge.deck || !other.u) return false;
  const ahead = dx * c.u[0] + dy * c.u[1];
  const side = dy * c.u[0] - dx * c.u[1] + c.shift;
  if (ahead < -5.2 || ahead > 27 || side + c.edge.offset < 0.6) return false;
  const cosine = Math.abs(dot(c.u, other.u)),
    sine = Math.abs(cross(c.u, other.u));
  if (cosine < 0.71) return false;
  const shift = side - 1.23 - (other.width || 1.9) * 0.5 * cosine - (other.length || 4.45) * 0.5 * sine;
  if (shift >= 0) return true;
  if (shift + c.edge.offset < 1.18 - c.edge.width * 0.5) return false;
  // Leave a full car length to pull out after an oncoming car goes by.
  // Once alongside the parked vehicle, stay out until our rear is clear.
  const approach = 5.3 + Math.abs(shift) / 0.24;
  if (
    ahead > approach - 1 &&
    c.shift > shift + 0.12 &&
    agents.some(b => {
      if (b === c || b.walk || dot(b.u, c.u) > -0.63) return false;
      const x = b.p[0] - c.p[0],
        y = b.p[1] - c.p[1];
      const q = x * c.u[0] + y * c.u[1];
      return q > -5 && q < ahead + 10 + 3.2 * b.speed && Math.abs(y * c.u[0] - x * c.u[1] + c.shift - shift) < 2.7;
    })
  ) {
    limitSpeed(c, 0, ahead - approach, 'queue');
    return true;
  }
  if (ahead < approach + 5) {
    c.steer = Math.min(c.steer, shift);
    c.indicator = ahead > 5 ? -1 : 0;
  }
  limitSpeed(c, 4.75, ahead - approach, 'passing');
  return true;
}
function yieldTo(c, other, agents) {
  if (c === other || (c.walk && !other.walk)) return;
  const dx = other.p[0] - c.p[0],
    dy = other.p[1] - c.p[1];
  const look = c.walk ? 4 : 22 + c.speed * 1.35 + (c.speed * c.speed) / 7;
  if (dx * dx + dy * dy > look * look) return;
  if (c.y !== undefined && other.y !== undefined && Math.abs(c.y - other.y) > 2.8) return;
  if (other.curb && passParked(c, other, dx, dy, agents)) return;
  let gap,
    pace = other.speed || 0;
  if (other.edge && c.walk === other.walk && !other.parked) {
    if (other.edge === c.edge) gap = other.at - c.at;
    else {
      let along = c.edge.len - c.at;
      for (const edge of c.next) {
        if (edge === other.edge) {
          gap = along + other.at;
          break;
        }
        along += edge.len;
        if (along > look) break;
      }
    }
    if (gap === undefined) {
      leavePassingRoom(c, other, dx, dy);
      return;
    }
    gap -= c.walk ? 1.02 : c.indicator || other.indicator ? 7.3 : 5.85;
  } else {
    const forward = dx * c.u[0] + dy * c.u[1];
    const lateral = Math.abs(dy * c.u[0] - dx * c.u[1]);
    const heading = other.u ? dot(c.u, other.u) : 1;
    const along = Math.abs(heading),
      side = Math.sqrt(Math.max(0, 1 - heading * heading));
    const width = (other.width || (other.walk ? 0.58 : 1.9)) * 0.5;
    const length = (other.length || (other.walk ? 0.58 : 4.45)) * 0.5;
    if (forward < 0 || lateral > 1.08 + width * along + length * side) return;
    gap = forward - (3.45 + length * along + width * side);
    pace = Math.max(0, pace * heading);
  }
  // Do not wait for a car behind. A standstill leaves enough space for
  // traffic to restart without any reversing or teleporting.
  if (gap < -(c.walk ? 1 : 5.2)) return;
  if (!pace && gap < 0.12) gap = 0;
  limitSpeed(c, pace, gap - (c.walk ? 0.2 : 0.78) * c.speed, other.walk ? 'crossing' : 'queue');
  c.space = Math.min(c.space, Math.max(0, gap));
}
// Reserve the intersection, not just an individual vertex. A staggered
// crossing has two vertices with one controller. Continue a committed turn
// through amber and keep a blocked exit free for crossing traffic.
function directTraffic(agents) {
  const active = [],
    requests = [];
  for (const c of agents) {
    if (c.walk || c.parked || c.incident) continue;
    if (c.grant && c.metres >= c.grant.release) c.grant = null;
    if (c.grant) active.push(c.grant);
    let edge = c.edge,
      d = edge.len - c.at;
    for (const next of c.next) {
      if (d > 28 + (c.speed * c.speed) / 7.4) break;
      if (edge.control || edge.to.junction) {
        const id = edge.control || edge.to.id,
          p = edge.to.p,
          clearance = Math.max(9, edge.clearance || 0);
        // A neighbouring junction may be closer than the length of a
        // vehicle. Keep the original reservation until the rear is clear.
        if (c.grant && (id === c.grant.id || dist2(p, c.grant.p) < 15 ** 2)) {
          c.grant.release = Math.max(c.grant.release, c.metres + d + 9.5);
        } else if (c.space > d - 5) {
          if (c.space < d + 4 && d > 8) limitSpeed(c, 0, d - 9, 'queue');
          else {
            const straight = dot(edge.u, next.u) > 0.96;
            const score =
              (d <= 6 ? 100 : 0) +
              edge.priority * 1.5 +
              (straight ? 0.4 : 0) +
              Math.min(20, c.stopped) -
              d / Math.max(3, c.speed);
            requests.push({ id, c, score, d, clearance, p, u: edge.u, straight, from: edge.from, to: next.to });
          }
        }
        break;
      }
      d += next.len;
      edge = next;
    }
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
    if (r.d < Math.min(11.2, r.clearance + 1)) {
      r.release = v.metres + r.d + 9.5;
      v.grant = r;
    }
  }
}
// A turn can sweep across an adjacent fork even when their centre lines
// never intersect. Check all four separating axes before committing motion.
function overlapCar(c, b) {
  if (c === b || b.walk || !b.u) return false;
  const x = b.p[0] - c.p[0],
    y = b.p[1] - c.p[1];
  if (x * x + y * y > 31) return false;
  if (c.y !== undefined && b.y !== undefined && Math.abs(c.y - b.y) > 2.8) return false;
  const cos = Math.abs(dot(c.u, b.u)),
    sin = Math.abs(cross(c.u, b.u));
  const along = 2.35 * (1 + cos) + 1.03 * sin,
    across = 1.03 * (1 + cos) + 2.35 * sin;
  return (
    Math.abs(x * c.u[0] + y * c.u[1]) < along &&
    Math.abs(x * b.u[0] + y * b.u[1]) < along &&
    Math.abs(x * c.u[1] - y * c.u[0]) < across &&
    Math.abs(x * b.u[1] - y * b.u[0]) < across
  );
}

function leavePassingRoom(c, other, dx, dy) {
  if (c.walk || c.stop || dot(c.u, other.u) > -0.75) return;
  const front = dx * c.u[0] + dy * c.u[1];
  if (front < -4 || front > 26) return;
  const side = dy * c.u[0] - dx * c.u[1] + c.shift;
  const gap = side + Math.max(0, front * 0.48) * cross(c.u, other.u);
  if (Math.abs(gap) > 2.68) return;
  const edge = c.edge.width * 0.5 - 1.13;
  const shift = clamp(gap + (gap > 0.15 ? -2.6 : 2.6), -c.edge.offset, edge - c.edge.offset);
  if (front < c.nearest && Math.abs(shift) > 0.03) {
    c.nearest = front;
    c.steer = shift;
    limitSpeed(c, 6, front - 5, 'passing');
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
function moveTraveller(c, dt, agents, ctx) {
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
  const rate = Math.min(dt * 2.3, 0.24 * distance);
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
  const blocked =
    distance &&
    (c.walk
      ? ctx.walkable && !ctx.walkable(c.p, c.y)
      : agents.some(b => overlapCar(c, b)) || ctx.obstacles?.some(b => overlapCar(c, b)));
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
    c.braking = true;
  } else c.metres += distance;
  c.stopped = c.speed < 0.18 ? c.stopped + dt : 0;
}

export class StreetLife {
  constructor(network, seed, save) {
    this.net = network;
    this.seed = seed;
    this.travellers = [];
    this.serial = 0;
    this.attempt = 0;
    this.untilRefresh = 0;
    this.bays = new Map();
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
    planAhead(this.net, c);
    placeTraveller(c);
    this.travellers.push(c);
    return c;
  }
  park(c, bay, seconds) {
    if (c.walk || c.stop || this.bays.has(bay.id) || !c.edge.bays.includes(bay) || c.at > bay.at) return false;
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
    this.untilRefresh -= dt;
    if (ctx.auto !== false && this.untilRefresh <= 0) {
      refreshStreets(this, ctx);
      this.untilRefresh = 0.85;
    }
    for (const c of this.travellers) {
      if (c.incident) continue;
      if (c.walk && c.terminal && c.stopped > 1.2) {
        const back = c.edge.to.next.find(e => e.to === c.edge.from);
        if (back) {
          c.edge = back;
          c.at = back.len - c.at;
          c.prev.length = c.next.length = 0;
          c.stopped = 0;
        }
      }
      planAhead(this.net, c);
      surveyRoad(c, ctx);
      tendParking(this, c, dt, ctx);
      wear(this, c, ctx);
      for (const other of this.travellers) yieldTo(c, other);
      if (ctx.obstacles) for (const obj of ctx.obstacles) yieldTo(c, obj, this.travellers);
    }
    directTraffic(this.travellers);
    for (const c of this.travellers) if (!c.incident) moveTraveller(c, dt, this.travellers, ctx);
  }
}
