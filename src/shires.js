// A cultural landscape within the existing grass and woodland climates.
// Only the founding site can confer the designation. Roads, plots and
// streaming clients inherit it from that site, never from the viewport.
import { climatePoint } from './relief.js';
import {
  add, bounds, contains, cross, dist, dist2, hash, hits, intersection, lerp, normal, pick,
  pad, rectangle, roll, segDist2, sub, unit
} from './math.js';

export const shireKey = 'elsewhere:village';
export const isShire = feature => feature?.tags?.[shireKey] === 'english';

// Include approaches beyond the last gardens. Plan the terrain and
// road junctions against exactly the same part of the floodplain.
export const shireRiverReach = town => town.r * 1.65 + 225;

// English has two geography profiles. The Atlantic shires use naming
// style 2. Prairie grids use style 5 even though both say "en" in a map.
// Check the settlement profile independently as well as its language.
export function shireSite(w, t) {
  if (t.t !== 2 || t.l !== 2 || !(t.k >= 0 && t.k < 5) || t.metro || t.coast || t.port ||
      !(t.population > 0 && t.population <= 500 && t.r > 0 && t.r <= 315)) return false;
  const { biome, heat, wet, height } = climatePoint(w, ...t.p, {});
  return (biome === 'grass' || biome === 'forest') && height < 850 &&
    heat >= 0.34 && heat <= 0.67 && wet >= 0.4 && wet < 0.8;
}

const villageStreetNames = ['The Street', 'Manor Lane', 'The Firs', 'Back Lane', 'Chapel Lane', 'Orchard Lane',
  'Old School Lane', 'Pound Lane', 'The Hollow', 'Well Lane', 'Bramble Hill', 'Tithe Lane', 'Vicarage Lane',
  'Beech Lane', 'Holloway', 'Coppice Lane', 'Church End', 'The Croft', 'Dairy Lane', 'Lower Fold',
  'Barley Close', 'The Paddocks', 'Rosemary Lane', 'Church Lane', 'Quarry Lane', 'The Limes',
  'Meadow Lane', 'Rectory Lane', 'Honeysuckle Row', 'Shepherds Lane', 'The Batch', 'Pinfold Lane'];
export function shireStreet(seed, villageSpine) {
  return villageSpine ? pick(['The Street', 'High Street', 'The Green', 'Church Lane'], seed, 849) :
    pick(villageStreetNames, seed, 850);
}

export function shireLane(tags) {
  tags[shireKey] = 'english';
  const h = tags.highway;
  if (h === 'footway' || h === 'path') {
    tags.surface = 'fine_gravel';
    return;
  }
  // Retain two-way movement, including the entire fire-engine route.
  // Narrow local lanes leave room for a grass verge and a low boundary.
  if (h === 'residential' || h === 'living_street' || h === 'service') {
    delete tags.oneway;
    tags.width = h === 'service' ? '3.6' : '4.9';
  } else if (h === 'tertiary' || h === 'unclassified') tags.width = '5.6';
  tags.lane_markings = 'no';
  tags.maxspeed = h === 'service' || h === 'living_street' ? '20' : '30';
}

// Ease a long straight approach through one shallow bend. The gate and
// the last survey station have their original bearings. This runs before
// terrain alignment and street subdivision so frontage, route and paint
// all follow the same line. Leave already winding approaches alone.
export function shireBend(town, ps, s) {
  const a = ps[0], b = ps[1], length = dist(a, b);
  if (length < 108) return ps;
  const run = Math.min(length, town.r * 1.12, 269);
  const u = unit(sub(b, a)), v = normal(u);
  const offset = (roll(s, 581) < 0.5 ? -1 : 1) * run * (0.039 + roll(s, 582) * 0.023);
  const n = Math.max(4, Math.round(run / 39));
  const out = [a];
  for (let j = 1; j < n; j++) {
    const t = j / n;
    out.push(add(add(a, u, t * run), v, offset * Math.sin(t * Math.PI) ** 2));
  }
  if (length - run > 23) out.push(add(a, u, run));
  return out.concat(ps.slice(1));
}

// Store only approved crossings. Keep a full block between two new
// bridges over the same reach. An upstream street should feed the
// existing crossing when there is no room for another pair of ramps.
export function reserveShireSpan(ps, water, spans) {
  for (let i = 1; i < ps.length; i++) {
    const a = ps[i - 1], b = ps[i];
    for (const g of water.query(bounds([a, b]))) {
      const hit = intersection(a, b, g.a, g.b);
      if (hit) spans.push({ id: g.f.id, p: hit.p });
    }
  }
}

// A side lane may cross the brook, but it needs two dry approaches and
// room for a turn off the bridge. Reject a shallow cut before reserving
// either frontage. The next subdivision trial can serve the same lots.
export function shireWetCut(cut, water, spans) {
  for (let i = 1; i < cut.length; i++) {
    const a = cut[i - 1], b = cut[i], u = unit(sub(b, a));
    if (water.test(pad(bounds([a, b]), 144), g => {
      const w = (g.f.widths?.[g.i] ?? g.f.width ?? 8) * 0.5;
      const first = segDist2(a, g.a, g.b), last = segDist2(b, g.a, g.b);
      if ((i === 1 && first < (w + 14) ** 2) ||
          (i === cut.length - 1 && last < (w + 14) ** 2)) return true;
      const hit = intersection(a, b, g.a, g.b);
      if (hit && spans?.some(z => z.id === g.f.id && dist2(hit.p, z.p) < 74 ** 2)) return true;
      if (Math.abs(cross(u, unit(sub(g.b, g.a)))) >= 0.55) return false;
      return !!hit ||
        Math.min(first, last, segDist2(g.a, a, b), segDist2(g.b, a, b)) < (w + 6) ** 2;
    })) return true;
  }
  return false;
}

function shireCrossing(f, water) {
  const t = f.tags;
  if (t.bridge !== 'yes' || t.tunnel || t.railway || t.oneway === 'yes' || +t.lanes > 2 ||
      !['tertiary', 'unclassified', 'secondary', 'residential', 'living_street', 'service',
        'track', 'pedestrian', 'path', 'footway', 'cycleway'].includes(t.highway)) return false;
  let length = 0;
  for (let i = 1; i < f.p.length; i++) length += dist(f.p[i - 1], f.p[i]);
  if (length < 8 || length > 65 || dist(f.p[0], f.p.at(-1)) < 0.96 * length) return false;
  for (const stream of water) {
    if (!stream.tags.waterway || !hits(stream.box, f.box) || !/^(river|brook)\//.test(stream.id)) continue;
    for (let j = 1; j < stream.p.length; j++) {
      const a = stream.p[j - 1], b = stream.p[j];
      for (let i = 1; i < f.p.length; i++) {
        const c = f.p[i - 1], d = f.p[i];
        if (intersection(a, b, c, d) && Math.abs(cross(unit(sub(a, b)), unit(sub(c, d)))) >= 0.52)
          return true;
      }
    }
  }
  return false;
}

// Regional roads are shared by several settlements. Only their surveyed
// pieces inside the village and short river spans at its edge inherit it.
// Copy tags, as the rest of that route can be cached and served elsewhere.
export function shireBridges(roads, towns, water, crossings = []) {
  const villages = towns.filter(isShire);
  if (!villages.length) return roads;
  return roads.map(f => {
    if (!f.tags.bridge || !f.tags.highway || f.structure || f.tags.ele != null) return f;
    const p = lerp(f.p[0], f.p.at(-1), 0.5);
    if (!villages.some(t => dist2(p, t.p) <= (t.r * 1.4 + 60) ** 2) || !shireCrossing(f, water)) return f;
    // A water and motorway crossing can be combined into one deck.
    // Never put dressed piers across the other right of way below it.
    if (crossings.some(g => {
      const margin = g.tags.highway === 'motorway' ? 17 : 8;
      if (g.tags.tunnel || !hits(f.box, pad(g.box, margin))) return false;
      for (let i = 1; i < f.p.length; i++) for (let j = 1; j < g.p.length; j++) {
        const a = f.p[i - 1], b = f.p[i], c = g.p[j - 1], d = g.p[j];
        if (intersection(a, b, c, d) || Math.min(segDist2(a, c, d), segDist2(b, c, d),
          segDist2(c, a, b), segDist2(d, a, b)) < margin * margin) return true;
      }
      return false;
    })) return f;
    const tags = { ...f.tags, 'bridge:material': 'stone' };
    shireLane(tags);
    return { ...f, tags };
  });
}

// Allocate the parish and traders on the complete set of blocks. A crop
// at a street corner must not create a second pub or move a church.
export function shireBlocks(town, blocks, hydro) {
  const choices = [];
  for (const b of blocks) {
    if (b.kind === 'open' || b.kind === 'landmark' || (b.fringe === 1 && b.kind === 'meadow')) continue;
    let front = 0, gate = Infinity, bearing = b.axis, run = 0;
    for (let j = 0; j < b.roads.length; j++) {
      const f = b.roads[j];
      if (!['secondary', 'tertiary', 'unclassified', 'residential', 'living_street'].includes(f.tags.highway)) continue;
      const a = b.ps[j], z = b.ps[(j + 1) % b.ps.length], len = dist(a, z);
      if (len < 17) continue;
      const d = Math.sqrt(segDist2(town.p, a, z));
      const main = f.from || f.id.endsWith('/lane');
      gate = Math.min(d + (main ? 0 : 32), gate);
      run += (len - 9) * (main ? 1.12 : 0.79);
      if (len > front) {
        bearing = unit(sub(z, a));
        front = len;
      }
    }
    // A village can support a grocer and inn in the row. Large retail
    // parks and industrial zoning would swallow the central green.
    b.kind = b.A < 450 || !run || gate > town.r * 1.02 && b.density > 0.63 ? 'meadow' : 'residential';
    delete b.urbanTerrace;
    if (b.kind === 'residential' && front > 0) choices.push({ b, gate, front, bearing, run });
  }
  choices.sort((a, b) => a.gate - b.gate || b.front - a.front || (a.b.id < b.b.id ? -1 : 1));
  if (!choices.length) return;
  // Keep both sides of the main street inhabited in very small hamlets.
  if (choices.length >= 3 && (town.population >= 85 || roll(town.s, 612) < 0.4)) {
    let church, score = -Infinity;
    for (const site of choices) {
      const { b, gate, front, bearing } = site;
      if (b.hillside || b.A < 1800 || front < 29 || gate > town.r * 0.94 || !contains(b.c, b.ps)) continue;
      const nave = rectangle(b.c, bearing, 32, 15);
      if (!nave.every(p => contains(p, b.ps))) continue;
      const margin = Math.min(...b.ps.map((a, j) => segDist2(b.c, b.ps.at(j - 1), a)));
      if (margin < 13 ** 2 || hydro.some(f => f.p.some((q, i) => i &&
          segDist2(b.c, f.p[i - 1], q) < (0.5 * (f.width || 8) + 27) ** 2))) continue;
      const value = Math.min(45, Math.sqrt(margin)) + Math.min(95, front) * 0.14 -
        Math.abs(Math.sqrt(b.A) - 82) * 0.55 - dist(town.p, b.c) * 0.19 - gate * 0.13;
      if (value > score) {
        church = site;
        score = value;
      }
    }
    if (church) {
      church.b.kind = 'church';
      church.b.axis = church.bearing;
    }
  }
  const homes = choices.filter(({ b }) => b.kind === 'residential');
  if (homes.length >= 4) {
    const green = homes.slice(2).find(({ b, gate }) => b.A > 900 && b.A < 16900 &&
      !b.hillside && gate < town.r * 0.52 && contains(b.c, b.ps));
    if (green) Object.assign(green.b, { kind: 'grass', shireGreen: true });
  }
  const street = homes.filter(({ b, front }) => b.kind === 'residential' && b.A >= 1350 && front > 26);
  const tenants = [];
  if (town.population >= 68) tenants.push('pub');
  if (town.population >= 128) tenants.push('convenience');
  if (town.population >= 218) tenants.push('bakery');
  if (town.population >= 332) tenants.push(roll(town.s, 345) < 0.5 ? 'cafe' : 'florist');
  if (street.length)
    for (let i = 0; i < tenants.length; i++) (street[i % street.length].b.shireTrades ??= []).push(tenants[i]);

  // The estate is bounded by population as well as buildable land.
  // Spread houses by usable frontage, with a strong preference for the
  // old village spine. Keep contiguous runs and leave a paddock where
  // the last, most distant group cannot support even a pair of homes.
  let remaining = Math.ceil(town.population / 2.16);
  const lots = [];
  for (const { b, gate, run } of homes) {
    if (b.kind !== 'residential') continue;
    const trading = b.shireTrades?.length || 0;
    b.shirePlots = trading;
    const { spacing } = shireFront(town, b);
    const capacity = Math.max(1, Math.ceil(run / spacing));
    const weight = Math.sqrt(capacity) / (0.27 + (gate / town.r) ** 1.68);
    lots.push({ b, weight, capacity: capacity - trading, used: 0 });
  }
  while (remaining && lots.length) {
    let best = null, priority = 0;
    for (const lot of lots) {
      const score = lot.weight / (lot.used + 1);
      if (lot.used < lot.capacity && score > priority) {
        best = lot;
        priority = score;
      }
    }
    if (!best) break;
    best.used++;
    best.b.shirePlots++;
    remaining--;
  }
  for (const { b } of lots) if (b.shirePlots < 2 && !b.shireTrades && lots.length > 2) {
    b.kind = 'meadow';
    delete b.shirePlots;
  }
}

const shirePubs = ['The White Hart', 'The Bell', 'The Fox & Hounds', 'The Red Lion', 'The Wheatsheaf',
  'The Swan', 'The Crown', 'The Lamb', 'The Plough', 'The Golden Fleece', 'The Hare & Hounds', 'The Old Mill'];
export function shireTrade(town, type) {
  const name = type === 'pub' ? pick(shirePubs, town.s, 670) :
    type === 'convenience' ? town.name + ' Stores' :
    type === 'bakery' ? 'The Bread Oven' : type === 'florist' ? 'The Potting Shed' : 'The Old Tea Room';
  return { key: type === 'pub' || type === 'cafe' ? 'amenity' : 'shop', name, type };
}

// Group houses along the same frontage. The larger gaps and orchard plots
// are on side lanes and the approaches beyond the oldest run of cottages.
export function shireFront(town, b) {
  const road = b.roads.some(f => f.from || f.id.endsWith('/lane'));
  const centre = b.density < 0.65 || b.shireTrades;
  const row = !!(road && centre && roll(b.s, 352) < 0.61 || b.shireTrades && roll(b.s, 357) < 0.63);
  return {
    attached: row,
    flats: false,
    spacing: row ? 9.3 + 2.1 * roll(b.s, 353) : centre ? 14.1 + 4.2 * roll(b.s, 353) : 18.6 + 6.4 * roll(b.s, 353),
    depth: row ? 7.75 : 8.85,
    // A shallow forecourt for the sign and telephone, integral to
    // the row so that a shop never pulls a party wall out of line.
    verge: b.shireTrades?.includes('pub') ? 2.53 : row ? (b.shireTrades ? 1.27 : 0.49) :
      centre ? 1.4 + 1.95 * roll(b.s, 354) : 3.1 + 3.4 * roll(b.s, 354)
  };
}

const shireStone = ['#c6b89d', '#bfae8d', '#ccbb98', '#b9ac93', '#cec0a7', '#b6a994', '#ae9c7b'];
const shireRoofs = {
  thatch: ['#c69a5a', '#b78d53', '#ab875a', '#978065', '#827262', '#796a58'],
  stone: ['#8e7d68', '#786b5e', '#665d52', '#746e62', '#9a8b72'],
  slate: ['#565960', '#575657', '#70706d', '#494947', '#686563'],
  roof_tiles: ['#915943', '#9d6553', '#814e3f']
};

export function shireHouse(town, b, seed, tags, w, h, shop) {
  const church = tags.building === 'church';
  const shared = hash(b.id, town.s), period = roll(town.s, 550);
  const thatched = period < 0.32 ? 0.57 : period < 0.7 ? 0.29 : 0.12;
  const r = roll(seed, 559) * 0.63 + roll(shared, 552) * 0.37;
  const cover = church ? 'stone' : r < thatched && !shop ? 'thatch' :
    r < 0.72 ? 'stone' : r < 0.933 ? 'slate' : 'roof_tiles';
  const wash = !church && roll(seed, 563) < (cover === 'thatch' ? 0.34 : 0.12);
  const tone = roll(seed, 555) < 0.58 ? shared : seed;
  const two = shop || church || roll(seed, 557) < (cover === 'thatch' ? 0.16 : b.density < 0.7 ? 0.65 : 0.4);
  const pitch = church ? 0.415 : cover === 'thatch' ? 0.58 : cover === 'stone' ? 0.508 : 0.437;
  const rise = Math.min(church ? 6.7 : 5.8, Math.min(w, h) * (pitch + roll(tone, 556) * 0.038));
  Object.assign(tags, {
    [shireKey]: 'english',
    'building:levels': two ? '2' : '1',
    'building:material': wash ? 'plaster' : 'stone',
    'building:colour': wash ? pick(['#e6dbc0', '#dedacc', '#e7d5b1'], seed, 562) : pick(shireStone, tone, 560),
    'roof:colour': pick(shireRoofs[cover], seed, 561),
    'roof:height': rise.toFixed(2),
    'roof:material': cover,
    'roof:shape': 'gabled'
  });
  if (church) tags.denomination = 'anglican';
  if (shop) {
    tags.building = 'retail';
    tags.name = shop.name;
  }
}
