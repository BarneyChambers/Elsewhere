import {
  add,
  bounds,
  clamp,
  contains,
  dist,
  dist2,
  dot,
  Grid,
  hash,
  hits,
  intersection,
  key,
  normal,
  pad,
  rectangle,
  ringsIntersect,
  sub,
  unit
} from './math.js';

// Reserve a parallel pull-in at the outside shoulder. Survey the car's
// entire sweep and the door side. Mapped footways, doors, water, side
// streets, crossings and waiting platforms all have priority over parking.
function blocked(park, box, f) {
  if (!hits(box, f.box)) return false;
  if (f.kind === 'area') return ringsIntersect(park, f.p);
  if (f.kind === 'point') return contains(f.p[0], park);
  for (let i = 1; i < f.p.length; i++) {
    const a = f.p[i - 1],
      b = f.p[i];
    if (contains(a, park) || park.some((p, j) => intersection(a, b, p, park.at(j - 1)))) return true;
  }
  return false;
}

export function vergeSurvey(features, box) {
  const grid = new Grid(40);
  const near = pad(box, 22);
  for (const f of features) {
    const t = f.tags;
    if (!hits(near, f.box) || t.bridge || t.tunnel) continue;
    if (
      t.building ||
      t.waterway ||
      t.natural === 'water' ||
      t.railway ||
      t.highway ||
      t.barrier ||
      t.entrance ||
      t.natural === 'tree' ||
      (t.amenity && t.amenity !== 'parking')
    ) {
      const b = [
        Math.max(near[0], f.box[0]),
        Math.max(near[1], f.box[1]),
        Math.min(near[2], f.box[2]),
        Math.min(near[3], f.box[3])
      ];
      grid.add(b, f);
    }
  }
  return (lane, reverse) => {
    const a = reverse ? lane.b : lane.a,
      b = reverse ? lane.a : lane.b;
    const u = unit(sub(b, a)),
      n = normal(u),
      len = dist(a, b),
      pitch = 48;
    const offset = lane.width / 2 + 1.48;
    const shift = hash(lane.way + (reverse ? '-' : '+')) % pitch;
    // Anchor to the world, never to arrival order or a camera crop.
    const start = dot(a, u),
      bays = [];
    for (let at = Math.ceil((start + 15 - shift) / pitch) * pitch + shift - start; at < len - 15; at += pitch) {
      const p = add(add(a, u, at), n, offset);
      const swept = rectangle(add(p, n, -0.35), u, 16, 3.55);
      const box = bounds(swept);
      if (grid.test(box, f => f.id !== lane.way && blocked(swept, box, f))) continue;
      bays.push({ id: 'bay/' + key(p, 10), p, at, offset });
    }
    return bays;
  };
}

const turnSpan = 11;
export function parkingPosition(c) {
  if (!c.stop) return;
  const { bay } = c.stop;
  const d = c.at - bay.at;
  const t = clamp(1 - Math.abs(d) / turnSpan);
  const delta = bay.offset - c.edge.offset;
  const slope = (-Math.sign(d) * delta * 6 * t * (1 - t)) / turnSpan;
  c.p = add(c.p, c.edge.n, delta * t * t * (3 - 2 * t));
  c.u = unit(add(c.u, c.edge.n, slope));
  c.indicator = d <= 0 ? 1 : -1;
}
export function bayClear(edge, bay, canPlace) {
  if (!canPlace) return true;
  for (let i = -8; i <= 8; i++) {
    const at = bay.at + (turnSpan * i) / 8;
    const p = add(add(edge.from.p, edge.u, at), edge.n, edge.offset);
    const c = { at, edge, u: edge.u, p, stop: { bay } };
    parkingPosition(c);
    if (!canPlace(c.p, edge, 'park', c.u)) return false;
  }
  return true;
}
function safeToMerge(c, others) {
  const position = add(c.p, c.edge.n, c.edge.offset - c.stop.bay.offset);
  for (const a of others) {
    if (a === c || dist2(a.p, position) > 62 ** 2) continue;
    const delta = sub(a.p, position),
      d = dot(delta, c.edge.u);
    if (Math.abs(dot(delta, c.edge.n)) > 2.1 && !a.walk) continue;
    if (d < 13 && d > -Math.max(7, 3 * (a.speed || 0) + 4)) return false;
  }
  return true;
}
export function tendParking(sim, c, dt, ctx) {
  const stop = c.stop;
  if (!stop) return;
  const gap = stop.bay.at - c.at;
  if (gap < -turnSpan) {
    sim.bays.delete(stop.bay.id);
    c.stop = undefined;
    return;
  }
  if (gap <= 0.015 && !stop.leaving) {
    c.parked = true;
    c.at = stop.bay.at;
    c.speed = 0;
    stop.remaining -= dt;
    if (
      stop.remaining <= 0 &&
      safeToMerge(c, sim.travellers) &&
      (!ctx.obstacles || safeToMerge(c, ctx.obstacles))
    ) {
      c.parked = false;
      stop.leaving = true;
    }
  }
  if (!stop.leaving) {
    c.space = Math.min(c.space, Math.max(0, gap));
    c.target = Math.min(c.target, Math.sqrt(4.5 * Math.max(0, gap)), 3.6 + Math.max(0, gap - turnSpan) * 0.32);
    c.waiting = c.parked ? 'parked' : 'parking';
  } else c.target = Math.min(c.target, 4.1);
}
