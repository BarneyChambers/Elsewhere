import { add, contains, dist, dist2, gridHash, hash, hits, inside, lerp, normal, pad, roll, segDist2, sub, TAU, unit } from './math.js';

// The yard picks an eligible design within the drawn class. The odds are
// stated in ten-thousandths so adding a design cannot change its class.
// Deep-water moorings require seaworthy craft, absent in the first class.
const berthOdds = {
  marina: [6390, 2480, 884, 218, 28],
  harbour: [7080, 2130, 660, 115, 15],
  pier: [7800, 1750, 399, 47, 4],
  fishing: [8640, 1180, 157, 22, 1],
  mooring: [7550, 1890, 466, 85, 9],
  offshore: [0, 7300, 2180, 480, 40]
};
const berthClasses = ['common', 'uncommon', 'rare', 'epic', 'legendary'];

export function boatTier(seed, site, offshore = false) {
  if (!Object.hasOwn(berthOdds, site) || site === 'offshore' || (offshore && site !== 'mooring'))
    throw new RangeError('Unknown boat site');
  const weights = offshore ? berthOdds.offshore : berthOdds[site];
  let value = roll(hash('berth/' + seed), 3) * 10000;
  return berthClasses[weights.findIndex(n => (value -= n) < 0)];
}

function berthRecord(w, id, site, water, p, u, details = {}) {
  const seed = hash(id, w.s);
  const tier = boatTier(seed, site, details.offshore);
  return { id: 'boat/' + id, seed, site, water, p, u, tier, ...details };
}

function berthObstructed(fs, source, p) {
  for (const f of fs) {
    if (f.id === source || !inside(p, pad(f.box, 14))) continue;
    const t = f.tags;
    if (t.amenity === 'ferry_terminal' || t.man_made === 'lighthouse') return true;
    if (t.man_made === 'ship' || t.building || f.polder?.kind === 'boat') return true;
    if (t.route !== 'ferry' && !t.bridge && t.man_made !== 'pier' && t.man_made !== 'breakwater') continue;
    const gap = t.route === 'ferry' ? 13 : 8 + (+t.width || 5) * 0.5;
    for (let i = 1; i < f.p.length; i++) if (segDist2(p, f.p[i - 1], f.p[i]) < gap * gap) return true;
  }
  return false;
}

// The end station is always on the full last segment of the mapped finger.
// Align a gate with the middle of a four-metre rail unit. Never alter a
// terminal finger, bridge, breakwater, cargo wall or its public approach.
function boatPiers(w, fs, f, box, emit) {
  if (f.kind !== 'line' || f.tags.bridge || f.tags.access === 'private' || f.id.endsWith('/pier0')) return;
  const k = f.p.length - 1, a = f.p[k - 1], b = f.p[k];
  const u = unit(sub(b, a)), v = normal(u), length = dist(a, b);
  const half = (+f.tags.width || 5) / 2;
  const salt = hash(f.id, w.s);
  const stride = 4 * (8 + Math.floor(roll(salt, 9) * 5));
  for (let x = 4 * Math.floor((length - 16) / 4), i = 0; x >= 12; x -= stride, i++) {
    if (i && roll(salt, i + 20) > 0.69) continue;
    const side = roll(salt, i + 400) < 0.5 ? -1 : 1;
    const along = add(a, u, x + 2), edge = add(along, v, side * half);
    const p = add(edge, v, side * 1.65);
    if (!inside(p, box) || berthObstructed(fs, f.id, p)) continue;
    const marina = fs.some(g => g.tags.leisure === 'marina' && contains(p, g.p));
    const site = marina ? (/\/pier-?2$/.test(f.id) ? 'harbour' : 'marina') : 'pier';
    // Reject stations on a headland, in the drying band, or where the
    // boat could float amidships but its bow would be on the beach.
    let depth = Infinity;
    for (const offset of [-7, 0, 10]) {
      const q = add(p, u, offset);
      depth = Math.min(depth, w.seafloorAt(...q)?.depth ?? 0);
    }
    if (depth < 0.57) continue;
    const gate = { id: f.id, k, x, side };
    emit(berthRecord(w, f.id + '/' + k + '/' + x, site, 'sea', p, u, { edge, side, gate, depth }));
  }
}

// A small launch can be pulled up beside an accessible river or lake bank.
// Use original survey stations, never a clipped map edge or a sector corner.
// The fitted bank and draft are resolved against the generated terrain.
function boatBanks(w, fs, f, box, emit) {
  const channel = f.kind === 'line';
  const water = channel || f.tags.water === 'river' ? 'river' : 'lake';
  const salt = hash(f.id, w.s);
  const reach = pad(box, 22);
  for (let k = channel ? 1 : 0; k < f.p.length; k++) {
    const a = f.p.at(k - 1), b = f.p[k], span = dist(a, b);
    if (span < (channel ? 7.5 : 0.5) || roll(salt, k * 3) > Math.min(0.85, span / (channel ? 290 : 420))) continue;
    const t = 0.35 + roll(salt, k * 3 + 1) * 0.3;
    const centre = lerp(a, b, t), u = unit(sub(b, a)), v = normal(u);
    const half = channel ? (f.widths[k - 1] * (1 - t) + f.widths[k] * t) * 0.5 : 0;
    if (channel && (half < 5 || half > 22)) continue;
    if (!inside(centre, reach)) continue;
    const side = (channel ? roll(salt, k * 3 + 2) < 0.5 : contains(add(centre, v, 0.65), f.p)) ? 1 : -1;
    const edge = add(centre, v, -side * half);
    const fishing = roll(hash(f.id + '/' + k, w.s)) < 0.7;
    // The surveyed littoral shelves can be ankle deep for many metres.
    // Swing a small lake mooring outside them with its ladder towards land.
    const swim = water === 'lake' && (!!f.formation || !fishing);
    const p = add(edge, v, side * (swim ? 10.6 : 1.98));
    if (!inside(p, box) || berthObstructed(fs, f.id, p)) continue;
    if (!channel && (!contains(p, f.p) || f.holes?.some(h => contains(p, h)))) continue;
    // On broad rivers a surveyed bank can be a whole sector away from
    // its centreline. Use that bank directly, without duplicating narrow
    // channel records or placing a berth across a thin meander.
    if (!channel && water === 'river' && !contains(add(edge, v, side * 44), f.p)) continue;
    const site = !swim && fishing ? 'fishing' : 'mooring';
    const direction = swim && side < 0 ? [-u[0], -u[1]] : u;
    const details = swim ? { edge, side: 1, swim: true } : { edge, side };
    emit(berthRecord(w, f.id + '/bank/' + k, site, water, p, direction, details));
  }
}

// Sparse independent search cells, unrelated to view zoom or game tiles.
// A hull offshore is a drifting find. Keep it away from shore structures,
// marked ferry lanes and the approaches to port.
function boatDrifters(w, fs, box, emit) {
  const spacing = 680;
  const salt = hash('drifting vessels', w.s);
  for (let i = Math.floor(box[0] / spacing); i <= Math.floor(box[2] / spacing); i++)
    for (let j = Math.floor(box[1] / spacing); j <= Math.floor(box[3] / spacing); j++) {
      const key = gridHash(salt, i, j);
      if (roll(key) >= 0.125) continue;
      const p = [(i + 0.16 + 0.68 * roll(key, 1)) * spacing, (j + 0.16 + 0.68 * roll(key, 2)) * spacing];
      if (!inside(p, box)) continue;
      if (fs.some(f => inside(p, pad(f.box, 24)) &&
        (f.tags.leisure === 'marina' || f.tags.man_made || f.tags.route === 'ferry' || f.tags.highway))) continue;
      const depth = w.seafloorAt(...p)?.depth;
      if (!(depth > 14)) continue;
      const a = TAU * roll(key, 3), u = [Math.cos(a), Math.sin(a)];
      emit(berthRecord(w, 'drift/' + i + '/' + j, 'mooring', 'sea', p, u, { depth, offshore: true }));
    }
}

const berthRank = a => a.gate ? 0 : a.offshore ? 2 : 1;
const berthOrder = (a, b) => berthRank(a) - berthRank(b) || a.seed - b.seed || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

// Charted opportunities, before an individual vessel's beam, draught,
// boarding step and launch path are known. For workers the optional input
// is the already-loaded, unclipped set of source ways with a 48 m halo.
// The neighbourhood veto includes losers, making it independent of the
// order in which neighbouring sectors, crops and random visits arrive.
export function boatSites(w, box, features) {
  if (!Array.isArray(box) || box.length !== 4 || !box.every(x => Number.isFinite(x) && Math.abs(x) <= 2 ** 40) ||
      box[2] < box[0] || box[3] < box[1] || Math.max(box[2] - box[0], box[3] - box[1]) + 96 > 33800)
    throw new RangeError('Expected local bounds within a detail query');
  const fs = features ?? w.query(pad(box, 48), 19);
  const search = pad(box, 20), source = pad(search, 22);
  const records = new Map();
  const emit = f => records.set(f.id, f);
  let marine = false;
  for (const f of fs) {
    if (!hits(f.box, source)) continue;
    const t = f.tags;
    if (t.water === 'sea' || f.surface === 'sea') marine = true;
    if (t.man_made === 'pier') boatPiers(w, fs, f, search, emit);
    else if (!f.fall && !f.cataract && !t.tunnel && !t.covered && t.intermittent !== 'yes' &&
      ((t.waterway === 'river' && f.widths && f.kind === 'line') ||
       (f.kind === 'area' && (t.water === 'lake' || (f.surface === 'river' && t.water === 'river')))))
      boatBanks(w, fs, f, search, emit);
  }
  if (marine) boatDrifters(w, fs, search, emit);
  const sites = [...records.values()].sort(berthOrder);
  return sites.filter(a => inside(a.p, box) && !sites.some(b =>
    a !== b && dist2(a.p, b.p) < 20 ** 2 && berthOrder(b, a) < 0));
}
