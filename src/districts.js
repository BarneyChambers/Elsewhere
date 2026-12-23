import { add, clamp, dist, noise, rectangle, roll } from './math.js';
import { writeFabric } from './fabric.js';
import { languages } from './languages.js';

const districtKey = 'elsewhere:district';
const officeCentre = 312;
const largeCity = (region, town) => town.metro || town.population >= (region === 'ru' ? 154000 : 115000);

// Leave room below the 64-floor boundary in glass and shutter addresses.
export const maxTowerStoreys = 56;

// The location of the district comes from the block, not from a particular
// viewport or from whichever tenant happened to open its front door first.
export const districtNames = Object.freeze({
  finance: 'Business avenue', gardens: 'Residential towers in gardens', workUnits: 'Walk-up compounds',
  lilong: 'Lane houses', quay: 'Waterside lanes', arcade: 'Arcaded shopping street', mill: 'Mill district',
  exchange: 'New office quarter', perimeter: 'Courtyard blocks', estate: 'Apartment estate',
  timber: 'Timber streets', foundry: 'Factory quarter',
  boulevard: 'Commercial boulevard', souk: 'Covered market streets', courts: 'Inland courtyard quarter',
  coastal: 'Port merchants’ quarter', hillside: 'Stone terraces', villas: 'Garden walls', depot: 'Trade yards'
});

export function districtFor(tags) {
  const value = tags[districtKey];
  if (!value) return null;
  const [region, district, form, extra] = value.split('/');
  if (!['zh', 'ru', 'ar'].includes(region) || !Object.hasOwn(districtNames, district) ||
      !form || extra !== undefined) return null;
  return { region, district, form };
}

// Spacing is centre-to-centre along a street. Depth and setback are proposals
// in metres. The usual gate, water, crossing and neighbour tests can still
// shrink or refuse them. Small plots and roadside strips keep their reserves.
const districtPlots = {
  finance:   [33, 22, 3.4], exchange: [35, 23, 4.1], boulevard: [34, 24, 4.5],
  gardens:   [34, 19, 5.7], workUnits: [31, 14, 2.9], estate: [44, 16, 6.2],
  lilong:    [9.4, 17, 1.1], quay: [10.3, 16, 1.5], arcade: [12.2, 17, 2.3],
  perimeter: [22, 19, 1.1], timber: [18, 12, 4.1],
  souk:      [9.6, 16, 2.5], courts: [17, 18, 1.4], coastal: [13, 16, 1.7],
  hillside:  [15, 13, 2.2], villas: [23, 17, 4.8]
};

// Choose extensions to the centre from the finished street plan. A road
// crop must never decide which part of the skyline is built. Prefer a
// long frontage on a through road and an approach with no large offices.
export function markOfficeAvenues(town, blocks) {
  if (town.t !== 0 || town.metro) return;
  const region = languages[town.l]?.code;
  if (region !== 'zh' && region !== 'ru' && region !== 'ar') return;
  if (region !== 'zh' && !largeCity(region, town)) return;
  const radius = region === 'zh' && town.population >= 210000 ? 650 : 576;
  const sites = [], centres = [];
  for (const b of blocks) {
    if (b.kind !== 'commercial' || b.A < 4200 || b.roadOffset) continue;
    const d = dist(town.p, b.c);
    if (d <= officeCentre) {
      // Broad central offices already have space for a cluster.
      if (b.A >= 6450) centres.push(b.c);
      continue;
    }
    if (d > radius || b.fringe > 0.35) continue;
    let access = 0;
    for (let i = 0; i < b.ps.length; i++) {
      const road = b.roads[i]?.tags.highway;
      if (!road || road === 'footway' || road === 'path') continue;
      const factor = road === 'primary' ? 1.5 : road === 'secondary' ? 1.3 : 1;
      access = Math.max(access, factor * dist(b.ps[i], b.ps[(i + 1) % b.ps.length]));
    }
    if (access < 50) continue;
    const quality = Math.min(135, access) + Math.min(120, Math.sqrt(b.A)) - Math.abs(d - 440) * 0.36;
    sites.push({ b, quality });
  }
  // Limit expansion to the strongest approaches. Stop once the city
  // has six candidate blocks including its broad central offices.
  const limit = region === 'zh' ? (centres.length < 3 ? 4 : 3) : region === 'ru' ? 2 : 1;
  const count = Math.min(limit, Math.max(0, 6 - centres.length));
  for (let i = 0; i < count; i++) {
    let best, top = -Infinity;
    for (const site of sites) {
      let gap = region === 'zh' ? 580 : 380;
      for (const p of centres) gap = Math.min(gap, dist(p, site.b.c));
      if (gap < 145) continue;
      const score = site.quality + gap * 0.51;
      if (score > top || (score === top && site.b.id < best.id)) {
        best = site.b;
        top = score;
      }
    }
    if (!best) break;
    best.officeAvenue = true;
    centres.push(best.c);
  }
}

export function districtPlanFor(c, town, b) {
  const region = c?.lang;
  if (region !== 'zh' && region !== 'ru' && region !== 'ar') return null;
  const city = town.t === 0, village = town.t === 2;
  const office = b.kind === 'commercial', shop = b.kind === 'retail';
  const industry = b.kind === 'industrial', coast = c.coast || town.form === 'riverside';
  const d = dist(b.c, town.p);
  const edge = c.rural || d > (town.metro ? 11700 : town.r * 0.71);
  // Neighbours usually share an era. Along the seams keep some of the
  // original plots between newer developments. Hills interrupt the grid.
  const phase = noise(town.s + 57631, b.c[0] / 420, b.c[1] / 375) + 0.21 * (roll(b.s, 812) - 0.5);
  const large = largeCity(region, town);
  const business = city && (region === 'zh' || large || (region === 'ar' && town.port));
  const centre = d <= (town.metro ? 690 : officeCentre);
  const core = !!(business && (centre || b.officeAvenue) && office && b.A >= 3800 && !b.roadOffset);
  const growth = city && !edge && !b.hillside;
  let district;
  if (region === 'zh') {
    district = industry ? 'mill' : office && city ? 'finance' : shop || office ? 'arcade'
      : growth && (phase > 0.19 || centre && phase > -0.26) ? 'gardens'
      : !village && !edge && (growth && phase > -0.41 || !c.historic && phase > 0.28) ? 'workUnits'
      : coast && !c.slope ? 'quay' : 'lilong';
  } else if (region === 'ru') {
    district = industry ? 'foundry' : office && city ? 'exchange'
      : shop || office ? 'perimeter'
      : village || edge || c.garden || (!city && !c.historic && phase < 0.22) ? 'timber'
      : (growth || !c.historic) && phase > (city ? 0.04 : 0.42) ? 'estate' : 'perimeter';
  } else {
    district = industry ? 'depot' : office && city && (large || centre) ? 'boulevard'
      : shop || office ? 'souk' : c.slope || town.form === 'terraces' ? 'hillside'
      : coast && (phase < 0.48 || !city) ? 'coastal'
      : c.garden || edge && !village || phase > 0.56 ? 'villas' : 'courts';
  }
  // Retain surveyed frontage at quays, metro entrances, hillside streets,
  // small-town businesses and established irregular blocks. Rebuild within
  // those reservations, keeping their addresses and their paths to transit.
  const inherited = !!(industry || town.metro || town.t === 1 || c.shoreline || b.roadOffset ||
    (village && town.form === 'riverside') || (city && !business && town.population < 100000) || b.hillside || b.A < 1250 || (b.kind === 'residential' && c.historic && b.A < 4200));
  const plan = { region, district, core, city, village, inherited };
  if (core) {
    const lead = region === 'zh' ? 46 : region === 'ru' ? 40 : 43;
    if (region === 'zh') plan.focus = town.p;
    plan.peak = lead + (town.metro ? 5 : large ? 1 : -3) - (centre ? 0 : 5);
  }
  if (inherited) return plan;
  const [pitch, depth, verge] = districtPlots[district];
  const wide = (district === 'lilong' || district === 'quay') && roll(b.s, 816) < (village ? 0.74 : 0.44);
  plan.spacing = (wide ? 17.2 : pitch) * (0.91 + roll(b.s, 813) * 0.2);
  plan.depth = depth * (0.93 + roll(b.s, 814) * 0.14);
  plan.verge = verge * (0.82 + roll(b.s, 815) * 0.36);
  plan.attached = !wide && ['perimeter', 'lilong', 'quay', 'souk', 'arcade'].includes(district);
  if (b.kind === 'residential') {
    plan.flats = ['gardens', 'workUnits', 'estate', 'perimeter'].includes(district) ||
      (!village && !edge && (district === 'coastal' || district === 'hillside') && phase < -0.14);
  }
  return plan;
}

function districtForm(plan, tags, seed, w, h, holes) {
  const { district, city, village } = plan;
  const use = tags.building;
  if (use === 'industrial' || use === 'warehouse') return 'works';
  if (use === 'commercial') return city ? 'office' : 'merchant';
  if (use === 'retail') return 'market';
  if (holes) return 'court';
  const big = w > 13 && h > 11.5;
  if (district === 'gardens' && big && use === 'apartments') return city && w < 35 ? 'point' : 'walkup';
  if (district === 'estate' && big && use === 'apartments') {
    if (w >= h * 1.45 && w > 22) return 'slab';
    if (city && roll(seed, 847) < 0.22) return 'point';
    return 'walkup';
  }
  if (district === 'perimeter') return 'mansion';
  if (use === 'apartments') return 'walkup';
  if (district === 'timber') return 'cottage';
  if (district === 'villas') return 'villa';
  if (district === 'coastal') return 'merchant';
  if (district === 'hillside') return 'terrace';
  return village ? 'homestead' : 'row';
}

function districtLevels(plan, form, seed, current, small) {
  const { region, city, village } = plan;
  const n = roll(seed, 848);
  const between = (a, b) => a + Math.floor((b + 1 - a) * n);
  if (form === 'works' || (plan.inherited && current >= 5 && form !== 'office' && form !== 'point')) return current;
  if (village) return Math.min(3, current);
  switch (form) {
    case 'point': return region === 'zh' ? between(11, 18) : between(10, 16);
    case 'slab': return city ? (n > 0.6 ? 9 : 5) : 5;
    case 'office': return city && small >= 12 ? between(5, 10) : between(3, 5);
    case 'walkup': return small >= 9 ? between(4, city ? 6 : 5) : between(2, 4);
    case 'mansion': return city ? between(4, 6) : between(2, 4);
    case 'market': return region === 'ru' && city ? between(3, 5) : between(2, 3);
    case 'cottage': return n < 0.72 ? 1 : 2;
    case 'merchant': return city ? between(3, 5) : between(2, 4);
    case 'terrace': return between(2, 4);
    case 'court': return between(1, 3);
    default: return between(1, 2) + Number(city && n > 0.7);
  }
}

// Courtyard houses keep a front room deep enough for the tenant point.
// The two returns and the rear range each have at least 3.6 m clear.
export function districtCourt(plan, seed, origin, u, v, w, h, tags) {
  if (w < 13.4 || h < 14.2 || tags.building === 'apartments' ||
      !['house', 'detached', 'semidetached_house'].includes(tags.building)) return;
  const chance = plan.district === 'courts' ? 0.82 : plan.district === 'villas' ? 0.44 :
    plan.district === 'lilong' || plan.district === 'quay' ? 0.65 : 0;
  if (roll(seed, 849) >= chance) return;
  return [rectangle(add(origin, v, h * 0.56), u, Math.min(w - 7.6, w * 0.46), h * 0.36).reverse()];
}

// A deliberate commission uses the same architectural record as any other
// lot. Plans and surface tags are also present in compact maps and exports.
function districtConstruction(plan, tags, seed, form, footprint, span) {
  const { region, district } = plan;
  const n = +tags['building:levels'], sample = index => roll(seed, 850 + index);
  const tower = form === 'tower', office = form === 'office' || tower;
  const works = form === 'works', home = !works && !office && tags.building !== 'commercial' && tags.building !== 'retail';
  const ring = footprint === 'ring', flat = ring || n > 6 || office;
  const zh = region === 'zh', ru = region === 'ru';
  const a = {
    type: home ? tags.building === 'apartments' ? 'apartments' : ring ? 'courtyard' : 'house' : tags.building,
    foundation: 'plinth', structure: 'masonry', wall: 'plaster', roof: 'flat', cover: 'concrete',
    plan: footprint, tradition: 'none', portal: 'lintel', window: 'casement',
    balcony: 'none', ornament: 'band', outlet: 'none'
  };
  let earliest = 1880, latest = 2018;
  if (works) {
    const roof = zh ? ['monitor', 'sawtooth', 'gabled'] : ru ? ['sawtooth', 'barrel', 'monitor']
      : ['skillion', 'monitor', 'barrel'];
    Object.assign(a, { structure: 'steel', cover: 'metal', roof: roof[Math.floor(sample(1) * 3)],
      wall: ru ? 'brick' : zh ? 'concrete' : 'metal', window: 'louver', ornament: 'none' });
    earliest = 1920;
  } else if (office) {
    const glass = tower || sample(2) < (ru ? 0.26 : 0.55);
    Object.assign(a, { foundation: 'raft', structure: tower ? 'steel' : 'concrete',
      wall: glass ? 'glass' : ru ? 'stone' : zh ? 'concrete' : 'plaster',
      window: glass ? 'plain' : region === 'ar' ? 'brise' : 'casement',
      tradition: glass ? 'international' : 'none', portal: 'canopy' });
    earliest = tower ? 1997 : 1974;
    latest = 2025;
  } else if (form === 'slab' || form === 'point' || form === 'walkup') {
    const precast = !zh || district === 'workUnits';
    Object.assign(a, { foundation: 'raft', structure: 'concrete', wall: sample(3) < 0.69 ? 'concrete' : 'plaster',
      portal: 'canopy', window: 'casement', balcony: n > 1 ? 'cantilever' : 'none' });
    earliest = form === 'point' ? (zh ? 1992 : 1972) : 1956;
    latest = precast ? 1996 : 2025;
  } else if (zh) {
    const wooden = district === 'quay' && sample(4) < 0.62;
    Object.assign(a, { structure: wooden ? 'timber' : 'masonry',
      wall: wooden ? 'wood' : sample(5) < (district === 'lilong' ? 0.38 : 0.18) ? 'brick' : 'plaster',
      tradition: 'chinese', window: 'lattice', ornament: 'fret',
      balcony: wooden && n > 1 && !ring ? 'gallery' : 'none' });
    if (!flat && (district !== 'arcade' || sample(6) < 0.39))
      Object.assign(a, { roof: sample(7) < 0.72 ? 'gabled' : 'hipped', cover: 'roof_tiles' });
    earliest = 1812;
    latest = 2007;
  } else if (ru) {
    if (district === 'timber' && !flat) {
      const log = sample(8) < 0.53;
      Object.assign(a, { type: log ? 'logCabin' : 'house', structure: log ? 'log' : 'timber', wall: 'wood',
        window: 'shutter', ornament: 'fret', outlet: 'stack',
        roof: sample(9) < 0.8 ? 'gabled' : 'half-hipped', cover: 'metal' });
    } else {
      Object.assign(a, { wall: sample(10) < 0.36 ? 'brick' : 'plaster',
        window: 'sash', portal: 'segmental', ornament: 'dentil', balcony: n > 1 ? 'juliet' : 'none' });
      if (!flat) Object.assign(a, { roof: sample(11) < 0.21 ? 'mansard' : 'hipped',
        cover: 'metal', outlet: 'pots' });
      earliest = 1780;
      latest = 1958;
    }
  } else {
    const merchant = district === 'coastal', stone = merchant || district === 'hillside';
    const clay = district === 'courts' && n <= 2 && sample(12) < 0.4;
    Object.assign(a, { wall: stone ? 'stone' : clay ? 'adobe' : 'plaster', structure: clay ? 'earth' : 'masonry',
      portal: merchant ? 'segmental' : 'pointed', window: merchant ? 'lattice' : 'louver',
      ornament: sample(13) < 0.46 ? 'tile' : 'corbel', cover: clay ? 'earth' : 'concrete',
      balcony: n >= 2 && (merchant || !ring && sample(14) < 0.35) ? 'screened' : 'none',
      outlet: !ring && !stone && span >= 8 && sample(15) < 0.18 ? 'wind' : 'none' });
    if (ring && a.type === 'courtyard' && n <= 4 && !clay && district === 'courts' && sample(16) < 0.32) {
      Object.assign(a, { type: 'riad', window: 'lattice', ornament: 'tile' });
    }
    earliest = stone ? 1806 : 1860;
  }
  const year = Math.round(earliest + sample(17) * (latest - earliest));
  const renovated = year < 1985 && sample(18) < 0.38;
  const wear = Math.round(99 * clamp((2026 - year) / 265 + sample(19) * 0.19 - (renovated ? 0.28 : 0)));
  const rise = (works ? 0.102 : ru ? form === 'cottage' ? 0.36 : 0.19 : 0.23) * span;
  writeFabric(tags, a, year, wear, renovated, rise);
}

// Keep the foundations and interior circulation of inherited row houses,
// workshops and established tenants. They receive the local street design
// on the same footprint. Large redevelopment sites can still take a new
// residential block, court or office campus within these reservations.
export function keepStructure(plan, seed, tags, w, h, holes) {
  if (!plan?.inherited || tags.building === 'commercial') return false;
  const form = districtForm(plan, tags, seed, w, h, holes);
  if (form === 'slab' || form === 'point') return false;
  const yard = plan.district === 'courts' || plan.district === 'villas';
  return !yard || !plan.city || !!holes || tags.building === 'apartments' || Math.min(w, h) < 14;
}

export function describeStructure(plan, seed, tags, w, h, holes) {
  const form = districtForm(plan, tags, seed, w, h, holes);
  tags[districtKey] = plan.region + '/' + plan.district + '/' + form;
  return form;
}

export function districtLot(plan, seed, tags, origin, u, v, w, h, box, holes) {
  const form = describeStructure(plan, seed, tags, w, h, holes);
  const span = Math.min(w, h);
  tags['building:levels'] = String(districtLevels(plan, form, seed, +tags['building:levels'], span));
  let outline = box, footprint = holes ? 'ring' : 'hall';
  const q = (x, y) => add(add(origin, u, w * (x - 0.5)), v, h * y);
  // The door and the business are on the centre line at 0 and 36% of the
  // depth. Keep both in the main range even on very deep return wings.
  if (!holes && w >= 12 && h >= 12 && ['mansion', 'villa', 'row', 'homestead'].includes(form)) {
    const wing = 0.28 + roll(seed, 871) * 0.084;
    const end = 0.5 + roll(seed, 872) * 0.13;
    if (roll(seed, 873) < (form === 'mansion' ? 0.78 : 0.46)) {
      footprint = 'court';
      outline = [q(0, 0), q(1, 0), q(1, 1), q(1 - wing, 1), q(1 - wing, end), q(wing, end), q(wing, 1), q(0, 1)];
    } else {
      footprint = 'addition';
      outline = [q(0, 0), q(1, 0), q(1, end), q(wing, end), q(wing, 1), q(0, 1)];
    }
  } else if (!holes && form === 'point' && span > 13 && roll(seed, 874) < 0.57) {
    footprint = 'cross';
    outline = [q(0, 0), q(1, 0), q(1, 0.78), q(0.7, 0.78), q(0.7, 1), q(0.3, 1), q(0.3, 0.78), q(0, 0.78)];
  }
  districtConstruction(plan, tags, seed, form, footprint, span);
  return outline;
}

// A tower development is a group on a single street block. The parcel pass
// has already excluded junctions, water, corridors, courts and small retries.
// Never create a solitary skyscraper when fewer than three plots fit.
export function commissionTowers(plan, plots, hillsideGrade) {
  if (plots.length < 3) return;
  const occupied = [];
  const limit = plan.region === 'zh' && plots.length >= 8 && plan.peak >= 46 ? 4 : 3;
  // Give a broad floor plate on the inward edge first claim to the
  // landmark. Step down toward the houses at the edge of the quarter.
  const rank = lot => lot.score - (plan.focus ? dist(lot.centre, plan.focus) * 0.12 : 0);
  for (const lot of plots.slice().sort((a, b) => rank(b) - rank(a))) {
    if (occupied.some(p => dist(p.centre, lot.centre) < 24)) continue;
    // A hillside district can still have level sites on the same contour.
    // Reject a site needing more than one storey of retaining structure.
    if (hillsideGrade) {
      const footing = lot.home.p.map(p => hillsideGrade.height(...p));
      if (Math.max(...footing) - Math.min(...footing) > 3.18) continue;
    }
    occupied.push(lot);
    if (occupied.length === limit) break;
  }
  if (occupied.length < 3) return;
  const band = [30, 24, 20, 22];
  for (const [index, lot] of occupied.entries()) {
    const { tags, seed, w, h } = lot;
    tags[districtKey] = plan.region + '/' + plan.district + '/tower';
    const draw = roll(seed, 875);
    let levels = band[index] + Math.floor(draw * (index === 0 ? 5 : 4));
    if (index === 0 && plan.peak) {
      // Scale extra floors to the narrow dimension of the supporting
      // floor plate, allowing 26 m for rooftop plant and a crown.
      const envelope = Math.floor((Math.min(w, h) * 8.8 - 26) / 3.18);
      levels = Math.max(levels, Math.min(maxTowerStoreys, envelope, plan.peak + Math.floor(draw * 9) - 3));
    }
    tags['building:levels'] = String(levels);
    districtConstruction(plan, tags, seed, 'tower', 'hall', Math.min(w, h));
  }
}
