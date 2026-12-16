import { add, clamp, dist2, hash, roll } from './math.js';

// Capacity follows lengths of usable lanes and explicit walking paths.
// Nearby floors weight the morning and evening peaks. Warmer night-time
// activity near centres never turns an empty rural tile into a city.
export function streetDemand(mode, minutes, area, residents, laneMetres, footMetres) {
  if (mode !== 'explore' && mode !== 'survival') return { cars: 0, walkers: 0 };
  const hour = (minutes / 60) % 24;
  const peak = (at, spread) => Math.exp(-(((hour - at) / spread) ** 2));
  const rush = peak(8.1, 1.55) + peak(17.6, 1.8);
  const day = clamp((hour - 5) / 3) * clamp((23 - hour) / 4);
  const homes = clamp((residents * 104) / Math.max(1, area));
  const occupied = mode === 'explore';
  const density = occupied ? 0.16 + 0.55 * day + 0.56 * rush : 0.043 + 0.072 * day;
  const errands = occupied ? 0.06 + 0.75 * day + 0.22 * peak(13.1, 2) + 0.26 * rush : 0.025 + 0.035 * day;
  return {
    cars: Math.min(52, Math.round((laneMetres * density * (0.3 + 0.7 * homes)) / 245)),
    walkers: Math.min(36, Math.round((footMetres * errands * (0.09 + 0.91 * homes)) / 153))
  };
}

function streetsInView(net, ctx) {
  const { focus, radius = 280 } = ctx;
  const cars = [],
    walkers = [];
  let laneMetres = 0,
    footMetres = 0,
    area = 0,
    residents = 0;
  for (const patch of net.patches.values()) {
    const [x, y, r, b] = patch.box;
    if (
      focus &&
      (x > focus[0] + radius || r < focus[0] - radius || y > focus[1] + radius || b < focus[1] - radius)
    )
      continue;
    area += (r - x) * (b - y);
    residents += patch.residents;
    for (const e of patch.edges) {
      if (focus && dist2(add(e.from.p, e.u, e.len * 0.5), focus) > radius * radius) continue;
      if (e.walk) footMetres += e.len;
      else laneMetres += e.len;
      if (e.len < (e.walk ? 5 : 24)) continue;
      (e.walk ? walkers : cars).push(e);
    }
  }
  const byId = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  cars.sort(byId);
  walkers.sort(byId);
  return { cars, walkers, demand: streetDemand(ctx.mode, ctx.minute, area, residents, laneMetres, footMetres) };
}

function fill(sim, ctx, edges, wanted, walk, initial) {
  const total = edges.length;
  if (!total || wanted <= 0) return;
  const seed = hash(walk ? 'sidewalks' : 'motorists', sim.seed);
  const radius = ctx.radius || 280;
  let left = Math.min(96 - sim.travellers.length - sim.pending.length, initial ? wanted : Math.min(4, wanted));
  for (let i = 0; i < Math.min(160, 12 * left + 24) && left > 0; i++) {
    const n = ++sim.attempt;
    const e = edges[Math.floor(roll(seed, n * 3) * total)];
    if (sim.delayed.has(e)) continue;
    const inset = walk ? 1 : 10;
    const at = inset + (e.len - 2 * inset) * roll(seed, n * 3 + 1);
    if (walk && (at < e.walkStart || e.len - at < e.walkEnd)) continue;
    if (!walk && e.len - at < (e.clearance || 0) + 2) continue;
    const p = add(add(e.from.p, e.u, at), e.n, e.offset);
    if (ctx.focus) {
      const r = dist2(ctx.focus, p);
      if (r > radius ** 2 || r < (initial ? (walk ? 4 : 12) : Math.min(walk ? 44 : 74, radius * 0.55)) ** 2)
        continue;
    }
    if (sim.travellers.some(a => dist2(a.p, p) < (walk && a.walk ? 2.4 : walk || a.walk ? 2.8 : 14) ** 2))
      continue;
    if (ctx.obstacles?.some(o => dist2(p, o.p) < (walk ? 1.8 : o.curb ? 14 : 8) ** 2)) continue;
    if (ctx.canPlace && !ctx.canPlace(p, e, walk ? 'walk' : 'drive')) continue;
    const speed = walk ? 1.19 : Math.min(e.limit * 0.58, (e.len - at) * 0.28);
    const c = sim.enter(e, at, { speed });
    if (!walk && e.bays.length && roll(seed, n * 3 + 2) < 0.53) {
      const bay = e.bays.find(b => b.at > at + 13 && !sim.bays.has(b.id));
      if (bay) sim.park(c, bay, 8 + roll(c.seed, 91) * 28, ctx.canPlace);
    }
    left--;
  }
}

export function refreshStreets(sim, ctx) {
  const initial = !sim.populated;
  const view = streetsInView(sim.net, ctx);
  if (!view.cars.length && !view.walkers.length) return;
  sim.populated = true;
  sim.demand = view.demand;
  let cars = 0,
    walkers = 0;
  for (const c of sim.travellers.slice()) {
    const far = ctx.focus && dist2(ctx.focus, c.p) > ((ctx.radius || 280) + 38) ** 2;
    const extra = c.walk ? walkers >= view.demand.walkers : cars >= view.demand.cars;
    const hidden = !ctx.focus || dist2(ctx.focus, c.p) > 110 ** 2;
    if (!c.incident && (far || (extra && hidden && !c.stop) || (c.terminal && c.stopped > 2 && hidden))) {
      sim.remove(c);
      continue;
    }
    if (c.walk) walkers++;
    else cars++;
  }
  fill(sim, ctx, view.cars, view.demand.cars - cars, false, initial);
  fill(sim, ctx, view.walkers, view.demand.walkers - walkers, true, initial);
}
