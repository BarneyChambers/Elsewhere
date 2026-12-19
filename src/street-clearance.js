import { add, clamp, cross, dot, normal } from './math.js';

export function limitSpeed(c, speed, gap, reason) {
  const target = Math.sqrt(speed * speed + 7.4 * Math.max(0, gap));
  if (target < c.target) {
    c.target = target;
    c.waiting = reason;
  }
  if (!speed) c.space = Math.min(c.space, Math.max(0, gap));
}

// A car on the far kerb after a bend can be dead ahead in the current
// view. Measure clearance in its actual lane, including clipped pieces on
// either side of a tile seam. Use distance along the route for the approach.
function parkingLine(c, other) {
  let line,
    best = Infinity;
  function project(edge, start) {
    const x = other.p[0] - edge.from.p[0],
      y = other.p[1] - edge.from.p[1];
    const at = x * edge.u[0] + y * edge.u[1];
    if (at < -3 || at > edge.len + 3 || at + start < -5.2 || at + start > 28) return;
    const side = y * edge.u[0] - x * edge.u[1],
      sine = Math.abs(cross(edge.u, other.u));
    if (sine > 0.705 || Math.abs(side) > edge.width / 2 + 1.5) return;
    const cost = Math.abs(side) + 4 * sine + Math.max(0, -at, at - edge.len);
    if (cost < best) {
      best = cost;
      line = { edge, ahead: start + at, side, sine };
    }
  }
  project(c.edge, -c.at);
  let d = c.edge.len - c.at;
  for (const next of c.next) {
    if (d > 31) break;
    project(next, d);
    d += next.len;
  }
  d = -c.at;
  for (const prev of c.prev) {
    if (d < -8.2) break;
    d -= prev.len;
    project(prev, d);
  }
  return line;
}

function passParked(c, other, dx, dy, agents) {
  if (c.walk || c.stop || c.edge.deck || !other.u) return false;
  if (dx * dx + dy * dy > 30 ** 2) return true;
  const line = parkingLine(c, other);
  if (!line) {
    // A parked car on the extension of our current street does not
    // occupy the exit we are actually turning into.
    const forward = dx * c.edge.u[0] + dy * c.edge.u[1];
    return c.next.length && forward > c.edge.len - c.at + 4.8;
  }
  const { edge, ahead, side, sine } = line;
  const tight = c.nearest < 12 && c.speed < 2.35;
  const clearance =
    (tight ? Math.max(1.005, (c.width || 0) / 2 + 0.012) : 1.085) +
    Math.max(tight ? 1.005 : 1.03, (other.width || 0) / 2 + 0.012) * Math.abs(dot(edge.u, other.u)) +
    Math.max(tight ? 2.27 : 2.35, (other.length || 0) / 2 + 0.012) * sine;
  const shift = side - edge.offset - clearance;
  if (side < 0.6) return side < -0.6 && edge.offset - side >= clearance;
  if (shift >= 0) return true;
  if (shift + edge.offset < 1.04 - edge.width * 0.5) return false;
  const approach = 5.3 + Math.abs(shift) / 0.24;
  // Only the leading oncoming driver can take the gap. A queue behind
  // them must not cast several competing votes for right of way.
  if (ahead > approach - 1 && c.shift > -0.65 && c.shift > shift + 0.12) {
    let front = Infinity,
      lead;
    for (const b of agents) {
      if (b === c || b.walk || dot(b.u, edge.u) > -0.85) continue;
      if (c.y !== undefined && b.y !== undefined && Math.abs(c.y - b.y) > 2.8) continue;
      const x = b.p[0] - c.p[0],
        y = b.p[1] - c.p[1];
      const q = x * c.u[0] + y * c.u[1];
      if (q <= 4.6 || q >= front || q >= ahead + 10 + 3.2 * b.speed) continue;
      if (Math.abs(y * c.u[0] - x * c.u[1] + c.shift - shift) < 2.7) {
        lead = b;
        front = q;
      }
    }
    if (
      lead &&
      (lead.stopped <= 1.2 ||
        lead.incident ||
        lead.parked ||
        lead.grant ||
        (!c.grant && c.speed <= 0.2 && c.id > lead.id))
    ) {
      limitSpeed(c, 0, ahead - approach, 'queue');
      return true;
    }
  }
  if (ahead < approach + 5 && (!c.giveWay || ahead < 5.4)) {
    // When passing an oncoming car, use the empty space between
    // staggered bays before moving out around the next one.
    const extra = c.nearest < 12 ? Math.max(0, ahead - 5.75) * 0.15 : 0;
    c.steer = Math.min(c.steer, shift + extra);
    c.indicator = ahead > 5 ? -1 : 0;
  }
  limitSpeed(c, 4.75, ahead - approach, 'passing');
  return true;
}

const lookAhead = c => (c.walk ? 4 : 22 + c.speed * 1.35 + (c.speed * c.speed) / 7);
const contactRange2 = 45;
const longBody = b => b.length > 6;

// The host supplies one ordered fleet per step. Cars can be spread over
// many sectors. A cell holds bits for the original array positions, so a
// lookup across cells still yields ties and the first contact in host order.
// Wrapping distant cells into the same slot only adds narrow-phase checks.
const cellSize = 48;
const cellSlot = (x, y) => (x & 15) + ((y & 15) << 4);
export function obstacleIndex(list) {
  if (
    !Array.isArray(list) ||
    list.length < 64 ||
    list.length > 16384 ||
    list[Symbol.iterator] !== Array.prototype[Symbol.iterator] ||
    list.find !== Array.prototype.find ||
    list.some !== Array.prototype.some
  )
    return;
  const count = list.length,
    words = Math.ceil(count / 32);
  const cells = new Uint32Array(256 * words),
    always = new Uint32Array(words),
    flags = new Uint32Array(words);
  for (let i = 0; i < count; i++) {
    const b = list[i];
    // The simulation changes its own travellers in sequence. A host may
    // include one of them here too. Never freeze a moving body's position.
    if (b.edge || b.walk || b.speed || longBody(b)) {
      always[i >>> 5] |= 1 << (i & 31);
      continue;
    }
    const p = b.p;
    if (!p || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) return;
    const slot = cellSlot(Math.floor(p[0] / cellSize), Math.floor(p[1] / cellSize));
    cells[slot * words + (i >>> 5)] |= 1 << (i & 31);
  }
  // Queries are consumed synchronously. Reuse the same scratch array for
  // each proposal, including a second try after changing lane or steering.
  const result = [];
  return (current, c, contact = false) => {
    if (current !== list || list.length !== count) return current;
    const r = (contact ? Math.sqrt(contactRange2) : lookAhead(c)) + 0.001;
    const x = c.p[0],
      y = c.p[1];
    const left = Math.floor((x - r) / cellSize),
      top = Math.floor((y - r) / cellSize);
    const width = Math.floor((x + r) / cellSize) - left + 1,
      height = Math.floor((y + r) / cellSize) - top + 1;
    if (!(width * height < 128)) return list;
    flags.set(always);
    for (let i = 0; i < width; i++) {
      for (let j = 0; j < height; j++) {
        const base = cellSlot(left + i, top + j) * words;
        for (let k = 0; k < words; k++) flags[k] |= cells[base + k];
      }
    }
    let size = 0;
    for (let k = 0; k < words; k++) {
      // Extract the lowest remaining bit, including bit 31 of a full word.
      for (let bits = flags[k]; bits; bits &= bits - 1) {
        const pos = 31 - Math.clz32(bits & -bits);
        result[size++] = list[k * 32 + pos];
      }
    }
    result.length = size;
    return result;
  };
}

// Follow the planned route for other lane users. Check external vehicles
// and pedestrians against the footprint projected into our lane.
export function yieldTo(c, other, agents) {
  if (c === other || (c.walk && !other.walk)) return;
  const dx = other.p[0] - c.p[0],
    dy = other.p[1] - c.p[1];
  const look = lookAhead(c);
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

// A turn can sweep across an adjacent fork even when their centre lines
// never intersect. Check all four separating axes before committing motion.
export function overlapCar(c, b) {
  if (c === b || (!b.u && !b.walk)) return false;
  const x = b.p[0] - c.p[0],
    y = b.p[1] - c.p[1];
  if (x * x + y * y > contactRange2 && !longBody(b)) return false;
  if (c.y !== undefined && b.y !== undefined && Math.abs(c.y - b.y) > 2.8) return false;
  const tight = c.speed < 2.4 && (b.speed || 0) < 2.4;
  const half = tight ? 2.27 : 2.35,
    side = tight ? 0.99 : 1.03;
  const length = Math.max(half, (c.length || 0) * 0.5 + 0.01);
  const width = Math.max(side, (c.width || 0) * 0.5 + 0.01);
  if (b.walk)
    return Math.abs(x * c.u[0] + y * c.u[1]) < length + 0.34 && Math.abs(x * c.u[1] - y * c.u[0]) < width + 0.33;
  const otherLength = Math.max(half, (b.length || 0) * 0.5 + 0.01);
  const otherWidth = Math.max(side, (b.width || 0) * 0.5 + 0.01);
  const cos = Math.abs(dot(c.u, b.u)),
    sin = Math.abs(cross(c.u, b.u));
  return (
    Math.abs(x * c.u[0] + y * c.u[1]) < length + otherLength * cos + otherWidth * sin &&
    Math.abs(x * b.u[0] + y * b.u[1]) < otherLength + length * cos + width * sin &&
    Math.abs(x * c.u[1] - y * c.u[0]) < width + otherWidth * cos + otherLength * sin &&
    Math.abs(x * b.u[1] - y * b.u[0]) < otherWidth + width * cos + length * sin
  );
}

function leavePassingRoom(c, other, dx, dy) {
  if (c.walk || c.stop || dot(c.u, other.u) > -0.75) return;
  const front = dx * c.u[0] + dy * c.u[1];
  if (front < -5.1 || front > 26) return;
  const side = dy * c.u[0] - dx * c.u[1] + c.shift;
  const gap = side + Math.max(0, front * 0.48) * cross(c.u, other.u);
  if (Math.abs(gap) > 2.68 && Math.abs(gap - c.shift) > 2.68) return;
  // A driver who has already committed to passing a parked car needs
  // a whole vehicle length on the far side to rejoin their lane. Keep
  // the approach clear instead of rolling right up to their bumper.
  if (
    !c.grant &&
    dot(c.u, other.u) < -0.92 &&
    other.shift < -0.69 &&
    c.shift > -0.35 &&
    front > 5 &&
    Math.abs(gap) < 2.38
  ) {
    c.giveWay = true;
    // An oncoming driver can also be the second car in a stopped
    // queue. Creep forward if the gap ahead stays empty.
    limitSpeed(c, other.stopped > 1.5 ? 1.4 : 0, front - 12.2, 'yield');
  }
  const edge = c.edge.width * 0.5 - Math.max(0.99, (c.width || 0) / 2);
  const shift = clamp(gap + (gap > 0.15 ? -2.6 : 2.6), -c.edge.offset, edge - c.edge.offset);
  if (front < c.nearest && Math.abs(shift) > 0.03) {
    c.nearest = front;
    c.steer = shift;
    limitSpeed(c, 6, front - 5, 'passing');
  }
}

// A host can supply physical street furniture that is absent from
// the centreline map. Try a slow correction within the paved width.
export function avoidProps(c, ctx) {
  if (!ctx.clearLane || c.walk || c.stop || c.back || c.speed < 0.2) return;
  const p = add(c.p, c.u, 3.9);
  if (ctx.clearLane(p, c.u, c.y)) return;
  const n = normal(c.u),
    lane = c.edge.offset + c.shift;
  for (const delta of [-0.85, 0.85, -1.55, 1.55]) {
    if (Math.abs(lane + delta) > c.edge.width / 2 - 1.04) continue;
    if (ctx.clearLane(add(p, n, delta), c.u, c.y)) {
      c.steer = c.shift + delta;
      c.target = Math.min(3.7, c.target);
      return;
    }
  }
  limitSpeed(c, 2.5, 0, 'passing');
}
