import { add, clamp, pick, roll } from './math.js';
import { languages } from './languages.js';
import { climatePoint } from './relief.js';
import { roofDetails } from './roof-details.js';
import { roofLife } from './roof-life.js';
import { masonryConcepts } from './masonry.js';
import { courtConcepts } from './courts.js';
import { rainConcepts } from './rain.js';
import { entranceConcepts } from './entrance.js';

// Getty IDs are the wire values. Local forms remain distinct until there is
// an exact match. Never assign an ancestor's ID to a more specific form.
export const FABRIC_VERSION = 1;
export const fabricCatalog = {
  tradition: {
    mongol: 300387497, indonesian: 300018704, chinese: 300018322, japanese: 300018519,
    southAsian: 300018863, deco: 300021426, brutalist: 300112048, international: 300021472, none: '-'
  },
  roof: {
    flat: 300002117, gabled: 300002126, hipped: 300002147, 'half-hipped': 300002138, pyramidal: 300002150,
    skillion: 300002162, saltbox: 'ew-saltbox', gambrel: 300002142, mansard: 300002155,
    butterfly: 300002113, sawtooth: 300002167, barrel: 300002108, 'pointed-barrel': 'ew-ogival',
    monitor: 300003066, bonnet: 'ew-bonnet', ogee: 'ew-ogee', tiered: 'ew-tiered', curved: 'ew-swept',
    cone: 300411464, dome: 300001280, beehive: 300001283, tented: 300266643
  },
  wall: {
    plaster: 300014922, brick: 300010463, wood: 300011914, concrete: 300010737, stone: 300011700,
    adobe: 300081138, bamboo: 300011873, metal: 300444223, felt: 300014107, cob: 300010735, glass: 300010797
  },
  cover: {
    slate: 300389711, roof_tiles: 300010699, metal: 300444280, concrete: 300444265, thatch: 300395477,
    grass: 300014358, earth: 300011734, wood: 300264606, fabric: 300014078, copper: 300011020
  },
  type: {
    house: 300005433, apartments: 300005707, warehouse: 300007722, industrial: 300006231,
    commercial: 300007043, retail: 300005361, roundhouse: 300458810, rondavel: 300045533,
    beehive: 300005447, ger: 300005701, logCabin: 300005605, courtyard: 300005449,
    terrace: 300132989, suburban: 300005584, bungalow: 300005495, cottage: 300005500, stilt: 300005454,
    riad: 300457665, haveli: 300457840
  },
  foundation: { plinth: 300001749, raft: 300000924, piers: 300444904, bank: 300002514, posts: 300000923 },
  structure: {
    timber: 300001484, braced: 300125479, masonry: 300404383, concrete: 300010775,
    steel: 300015341, earth: 300404382, bamboo: 'ew-bamboo-frame', log: 300164026
  },
  window: {
    sash: 300266766, casement: 300002998, louver: 300003026, jali: 300250984,
    lattice: 300163920, hood: 300003565, shutter: 300425214, brise: 300003113, plain: 300002944, none: '-'
  },
  portal: {
    segmental: 300001059, pointed: 300001072, lintel: 300003161, fanlight: 300002983,
    canopy: 300069732, plain: 300002767
  },
  balcony: { gallery: 300002588, cantilever: 300001845, screened: 'ew-screened', juliet: 300002589, none: '-' },
  ornament: {
    dentil: 300001806, chevron: 300009766, tile: 300010723, corbel: 300003610,
    fret: 300165040, band: 300002637, none: '-'
  },
  outlet: { wind: 300248218, pots: 300003961, stack: 300052392, vent: 300002372, crown: 'ew-ger-ring', none: '-' },
  plan: {
    hall: 'ew-hall', addition: 300445666, cross: 'ew-cross', court: 'ew-u', radial: 300343664,
    bay: 300010286, ring: 300004095, inherited: 'ew-inherited'
  }
};
export const roofForms = Object.freeze(Object.keys(fabricCatalog.roof));
const fabricKeys = Object.keys(fabricCatalog);
const fabricLookup = fabricKeys.map(key => new Map(Object.entries(fabricCatalog[key]).map(([k, id]) => [String(id), k])));
const signature = 'elsewhere:fabric';

export const roundCatalog = Object.freeze({
  eaves: 300002268, openEaves: 300002273, plate: 300001868, rafters: 300002424, split: 300011874,
  vent: 300002943, louver: 300003166, lattice: 300163920, corbel: 300003610
});

export function fabricConcepts(d) {
  const elements = fabricKeys.map(key => fabricCatalog[key][d[key]]).filter(Number.isInteger).map(String);
  if (d.plan === 'radial') {
    const c = roundCatalog;
    if (d.cover === 'thatch') elements.push(c.eaves, c.openEaves, c.plate, c.rafters);
    if (d.wall === 'bamboo') elements.push(c.split);
    if (d.type === 'ger') elements.push(c.lattice);
    else elements.push(c.vent, c.louver);
    if (d.type === 'beehive') elements.push(c.corbel);
  }
  return [...new Set(elements.map(String).concat(roofDetails(d.roof, d.cover), roofLife(d), masonryConcepts(d),
    courtConcepts(d), rainConcepts(d), entranceConcepts(d)))];
}

// Joining a row is a block-wide operation after all of the lots are known.
// A narrow frontage alone is insufficient evidence for a party wall.
export function joinFabric(tags) {
  if (!tags[signature]) return;
  const fields = tags[signature].split('/');
  fields[4 + fabricKeys.indexOf('type')] = fabricCatalog.type.terrace;
  tags[signature] = fields.join('/');
}

// A compact map, the worker, a full survey and an OSM round trip all carry
// exactly the same resolved choices. No PRNG or neighbourhood lookup on read.
export function fabricFor(tags) {
  if (!tags[signature]) return null;
  const [version, year, wear, work, ...codes] = tags[signature].split('/');
  if (+version !== FABRIC_VERSION || codes.length !== fabricKeys.length ||
      !/^\d{4}$/.test(year) || !/^\d{1,2}$/.test(wear) || !/^[01]$/.test(work))
    throw Error('Unsupported architectural record');
  const d = { year: +year, wear: +wear / 100, renovated: work === '1' };
  for (let i = 0; i < codes.length; i++) {
    const name = fabricLookup[i].get(codes[i]);
    if (!name) throw Error('Unknown ' + fabricKeys[i] + ' ' + codes[i]);
    d[fabricKeys[i]] = name;
  }
  if (d.roof !== tags['roof:shape'] || d.wall !== tags['building:material'] || d.cover !== tags['roof:material'])
    throw Error('Architecture and surface tags disagree');
  return d;
}

export function fabricDefects(tags, holes) {
  let d;
  try {
    d = fabricFor(tags);
  } catch {
    return ['record'];
  }
  if (!d) return [];
  const issues = [];
  const n = +tags['building:levels'], h = +tags['roof:height'];
  if (!Number.isInteger(n) || n < 1) issues.push('storeys');
  if (d.roof === 'flat' ? !!h : !(h >= 0.55 && h <= 7.2)) issues.push('rise');
  const radial = ['cone', 'beehive', 'dome', 'tented'].includes(d.roof);
  if (radial !== (d.plan === 'radial') || (radial && (n !== 1 || d.window !== 'none'))) issues.push('round plan');
  if (!!holes?.length !== (d.plan === 'ring') || (holes?.length && d.roof !== 'flat')) issues.push('courtyard');
  if (['riad', 'haveli'].includes(d.type) && (d.plan !== 'ring' || d.structure !== 'masonry' || n > 4))
    issues.push('court house');
  if (n < 2 && d.balcony !== 'none') issues.push('balcony');
  if (['posts', 'piers'].includes(d.foundation) &&
      (n > 2 || !['timber', 'bamboo', 'braced', 'log'].includes(d.structure))) issues.push('supports');
  if (d.wall === 'felt' && (d.roof !== 'tented' || d.cover !== 'fabric')) issues.push('felt');
  if (d.cover === 'earth' && !['dome', 'beehive', 'barrel', 'pointed-barrel', 'flat'].includes(d.roof)) issues.push('earth');
  if (d.roof === 'flat' && !['earth', 'concrete'].includes(d.cover)) issues.push('deck');
  if (d.outlet === 'wind' && (radial || d.roof !== 'flat')) issues.push('wind tower');
  if (d.structure === 'earth' && n > 2) issues.push('earth wall');
  if (d.structure === 'log' && d.wall !== 'wood') issues.push('logs');
  if (d.roof === 'sawtooth' && d.structure !== 'steel') issues.push('sawtooth');
  return issues;
}

// Place selects a climate and local practice. Historical phases and access
// to resources vary by street, then by parcel within each street.
export function fabricContext(w, town, b) {
  if (!w?.earth) return null;
  const { heat, wet, height } = climatePoint(w, ...b.c, {});
  const lang = languages[town.l]?.code;
  const density = clamp(1 - b.density);
  const historic = b.layout === 'historic';
  return {
    heat, wet, lang, density, historic, garden: b.layout === 'garden',
    slope: !!b.hillside || height > 1250, coast: !!(town.port || town.coast), shoreline: !!town.coast,
    wealth: clamp(0.19 + 0.69 * roll(b.s, 601) - (b.fringe || 0) * 0.13),
    year: Math.floor((historic ? 1730 : 1856) + roll(b.s, 602) * (historic ? 194 : 155)),
    craft: roll(town.s, 603), rural: town.t === 2 || (b.fringe || 0) > 0.6
  };
}

// The straight entry chord must fit a usable door even on a small circle.
// All other vertices lie on one arc tangent to the original side limits.
function roundPlan(q, w, h, seed) {
  const diameter = Math.min(w, h, 6.3 + roll(seed, 619) * 1.9);
  const r = diameter / 2, a = Math.asin(1.34 / r), count = diameter < 7.2 ? 12 : 16;
  return Array.from({ length: count }, (_, i) => {
    const angle = i ? a + (i - 1) * (Math.PI - a) * 2 / (count - 1) : -a;
    return q(0.5 + Math.sin(angle) * r / w, i < 2 ? 0 : r * (Math.cos(a) - Math.cos(angle)) / h);
  });
}

function fabricRing(plan, q, w, h, seed, original) {
  const p = (...pairs) => pairs.map(([x, y]) => q(x, y));
  const y = 0.53 + roll(seed, 620) * 0.23, x = 0.24 + roll(seed, 621) * 0.15;
  const front = [[0, 0], [1, 0]];
  switch (plan) {
    case 'radial': return roundPlan(q, w, h, seed);
    case 'court': return p(...front, [1, 1], [1-x, 1], [1-x, y], [x, y], [x, 0.94], [0, 0.94]);
    case 'addition': {
      const offset = roll(seed, 622) < 0.5 ? 0 : 1;
      return offset ? p(...front, [1, 1], [x, 1], [x, y], [0, y])
        : p(...front, [1, y], [1-x, y], [1-x, 1], [0, 1]);
    }
    case 'cross': return p(...front, [1, y], [1-x, y], [1-x, 1], [x, 1], [x, y], [0, y]);
    case 'bay': return p([0.26, 0], [0.74, 0], [0.74, 0.18], [1, 0.18], [1, 1], [0, 1], [0, 0.18], [0.26, 0.18]);
    case 'hall': return p(...front, [1, 1], [0, 1]);
    default: return original;
  }
}

// Resolve the envelope first. Each later choice is constrained by that
// geometry. Draw numbers are independent of the lot and occupant streams.
export function designLot(context, seed, tags, origin, u, v, w, h, attached, original, holes, commission = false) {
  if (!context) return original;
  const { heat, wet, lang, density, historic, slope, coast, craft, rural } = context;
  const chance = i => roll(seed, 700 + i);
  const choose = (list, i) => pick(list, seed, 700 + i);
  const hot = heat > 0.61, dry = wet < 0.33 && heat > 0.39;
  const cold = heat < 0.32, humid = heat > 0.57 && wet > 0.54;
  const east = ['zh', 'ja'].includes(lang), south = ['hi', 'ur', 'bn'].includes(lang);
  const arch = dry || south || lang === 'tr' || lang === 'ar';
  const levels = +tags['building:levels'], use = tags.building;
  const works = ['warehouse', 'industrial'].includes(use), publicUse = works || ['commercial', 'retail'].includes(use);
  const apartment = use === 'apartments', home = !publicUse && !apartment;
  const resources = clamp(context.wealth + chance(1) * 0.38 - 0.19);
  const poor = resources < 0.34;
  const year = Math.max(works ? 1880 : publicUse || levels >= 5 ? 1950 : 1680,
    Math.min(2025, Math.round(context.year + 106 * (chance(2) - 0.42))));
  const contemporary = year >= 1950 || levels >= 5;
  const incremental = !works && home && !attached && poor && !historic && !cold && year > 1910 && chance(3) < 0.55;
  const radial = home && !attached && !holes && rural && levels === 1 && !slope && !context.shoreline &&
    Math.min(w, h) > 5.9 && h < 15 && chance(4) < (craft < 0.27 ? 0.47 : 0.1);
  // Keep established regional streets, including their specialised trim and
  // attics. New construction and conversions can occur on the same street.
  if (!commission && !radial && !incremental && !(holes && home) &&
      chance(5) < (works ? 0.33 : east || lang === 'ar' ? 0.6 : 0.39)) return original;

  let type = home ? 'house' : use;
  let wall = tags['building:material'] || (works ? 'metal' : 'plaster');
  let roof = tags['roof:shape'], cover = tags['roof:material'] || 'roof_tiles';
  let plan = holes ? 'ring' : 'inherited';
  let structure;
  const small = Math.min(w, h);
  if (radial) {
    plan = 'radial';
    if (cold || (!hot && wet < 0.36)) {
      type = 'ger'; roof = 'tented'; cover = 'fabric'; wall = 'felt'; structure = 'timber';
    } else if (dry && craft < 0.54) {
      type = 'beehive'; roof = 'beehive'; cover = 'earth'; wall = 'adobe'; structure = 'earth';
    } else if (dry && chance(6) < 0.5) {
      type = 'roundhouse'; roof = 'dome'; cover = 'earth'; wall = 'cob'; structure = 'earth';
    } else {
      type = hot ? 'rondavel' : 'roundhouse'; roof = 'cone'; cover = 'thatch';
      wall = humid && craft > 0.55 ? 'bamboo' : hot ? 'cob' : 'stone';
    }
  } else if (works) {
    roof = choose(['sawtooth', 'barrel', 'monitor', 'skillion', 'pointed-barrel', 'monitor'], 7);
    cover = 'metal'; structure = 'steel';
    wall = choose(['metal', 'brick', 'concrete'], 8);
    plan = 'hall';
  } else if (holes || levels > 4 || use === 'commercial') {
    roof = 'flat'; cover = 'concrete'; structure = 'concrete';
    wall = use === 'commercial' && resources > 0.51 ? 'glass' : choose(['concrete', wall, 'plaster'], 9);
    if (holes && home) {
      type = 'courtyard';
      if (levels <= 4 && resources > 0.33 && !cold && (historic || year < 1960)) {
        if (lang === 'ar' && wet < 0.62) type = 'riad';
        if (south) type = 'haveli';
        if (type !== 'courtyard') {
          structure = 'masonry';
          wall = type === 'riad' ? 'plaster' : 'stone';
        }
      }
    }
  } else if (incremental) {
    roof = 'skillion'; cover = 'metal'; wall = choose(['metal', 'brick', 'wood'], 10);
    structure = wall === 'brick' ? 'masonry' : 'timber';
    plan = h > 8 ? 'addition' : 'hall';
  } else {
    if (home && !attached && w >= 9.5 && h > 9 && (dry || arch || east || hot) && chance(11) < 0.46) {
      plan = 'court'; type = 'courtyard';
    } else if (home && !attached && w > 7.4 && h > 8 && chance(12) < 0.39) {
      plan = choose(['addition', 'addition', 'cross', 'bay'], 13);
    }
    if (levels <= 2 && dry && chance(14) < 0.59) {
      wall = choose(['adobe', 'plaster', 'cob'], 15); structure = 'earth';
      roof = choose(['flat', 'flat', 'barrel', 'pointed-barrel'], 16);
      cover = 'earth';
    } else if (levels <= 2 && humid && !attached && chance(17) < 0.54) {
      const woven = rural && resources < 0.61;
      wall = woven ? 'bamboo' : 'wood';
      roof = choose(['bonnet', 'curved', 'hipped', 'tiered', 'ogee'], 18);
      cover = woven ? 'thatch' : year >= 1890 && chance(19) < 0.54 ? 'metal' : 'roof_tiles';
    } else if (contemporary && chance(20) < (density > 0.63 ? 0.48 : 0.25)) {
      roof = cold ? 'skillion' : choose(['butterfly', 'flat', 'skillion', 'flat'], 21);
      wall = choose(['plaster', 'concrete', 'brick'], 22); structure = 'concrete';
    } else if (east && chance(23) < 0.61) {
      roof = choose(['curved', 'tiered', 'hipped', 'ogee'], 24);
      cover = 'roof_tiles'; structure = 'timber'; wall = chance(25) < 0.67 ? 'plaster' : 'wood';
    } else if (cold || slope) {
      roof = choose(['gabled', 'half-hipped', 'gambrel', 'saltbox', 'gabled'], 26);
      if (home && rural && !attached && levels <= 2 && chance(27) < 0.37) {
        wall = 'wood'; structure = 'log'; type = 'logCabin'; plan = 'hall';
        cover = choose(['wood', 'grass', 'metal'], 28);
      }
    } else if (chance(29) < 0.47) {
      roof = historic || density > 0.67 ? choose(['mansard', 'gambrel', 'hipped', 'gabled'], 30)
        : choose(['bonnet', 'saltbox', 'skillion', 'half-hipped', 'gabled', 'hipped'], 31);
    }
    if (type === 'house' && context.garden && !attached) type = 'suburban';
    if (type === 'house' && levels === 1 && !attached && plan !== 'court') {
      if (w >= h && roof === 'hipped') type = 'bungalow';
      else if (rural && small < 8 && roof === 'gabled') type = 'cottage';
    }
    if (roof === 'flat' && cover !== 'earth') cover = 'concrete';
    if (roof !== 'flat' && cover === 'concrete') cover = cold ? 'slate' : 'roof_tiles';
    if (roof === 'butterfly' || roof === 'skillion') cover = 'metal';
    if (roof === 'mansard') cover = resources > 0.75 && chance(32) < 0.28 ? 'copper' : 'slate';
  }
  // The coastline cutter has already allocated the sand around these exact
  // footprints. Keep the protected frontage while adapting its construction.
  if (context.shoreline && !holes) {
    if (type === 'courtyard') type = 'house';
    plan = 'inherited';
  }
  if (!structure) structure = wall === 'bamboo' ? 'bamboo' : wall === 'wood'
    ? (historic && !radial && chance(33) < 0.6 ? 'braced' : 'timber')
    : wall === 'cob' ? 'earth' : wall === 'concrete' ? 'concrete' : 'masonry';
  const light = ['timber', 'bamboo', 'braced', 'log'].includes(structure);
  const foundation = slope ? 'bank' : structure === 'concrete' || works ? 'raft'
    : !radial && light && levels <= 2 && !attached && (humid || coast) ? coast ? 'posts' : 'piers' : 'plinth';
  if (home && foundation === 'posts') type = 'stilt';
  const window = radial ? 'none' : works ? 'louver' : hot && contemporary ? choose(['brise', 'louver', 'hood'], 40)
    : south || dry ? choose(['jali', 'lattice', 'shutter'], 41) : east ? 'lattice'
    : humid ? choose(['louver', 'shutter'], 42) : choose(['sash', 'casement', 'hood', 'shutter', 'plain'], 43);
  const portal = publicUse ? 'plain' : light || radial ? 'lintel' : arch ? choose(['pointed', 'segmental', 'lintel'], 44)
    : contemporary ? 'canopy' : choose(['fanlight', 'segmental', 'lintel'], 45);
  const balcony = levels < 2 || publicUse || w < 5 || plan === 'bay' || chance(46) > resources * 0.76 + 0.15 ? 'none'
    : arch ? 'screened' : contemporary ? 'cantilever' : hot || light ? 'gallery' : 'juliet';
  const ornament = works || poor || type === 'ger' ? 'none' : radial ? 'chevron'
    : contemporary ? 'band' : light ? choose(['chevron', 'fret'], 47)
    : choose(['dentil', 'corbel', 'band', 'tile'], 48);
  const outlet = type === 'ger' ? 'crown' : radial || holes || publicUse ? 'none'
    : roof === 'flat' && dry && small > 6 ? 'wind'
    : roof === 'flat' && levels < 4 ? 'vent'
    : ['gambrel', 'saltbox', 'mansard'].includes(roof) && !hot && small > 5 ? (poor ? 'stack' : 'pots') : 'none';
  const wear = Math.round(99 * clamp((2026-year) / 272 + 0.24 * wet + 0.23 * chance(49) - resources * 0.41));
  const renovated = plan === 'addition' || (year < 1985 && chance(50) < 0.12 + resources * 0.46);
  const q = (x, y) => add(add(origin, u, (x - 0.5) * w), v, y * h);
  const ring = fabricRing(plan, q, w, h, seed, original);
  const pitch = (cold ? 0.36 : 0.22) + chance(51) * 0.17;
  const rise = roof === 'skillion' || roof === 'butterfly' ? small * (0.09 + 0.12 * chance(52))
    : ['monitor', 'sawtooth'].includes(roof) ? 1.39 + 1.56 * chance(53)
    : cover === 'earth' && !radial ? 1.11 + 0.77 * chance(54)
    : radial ? Math.min(w, h, 6.3 + roll(seed, 619) * 1.9) * (roof === 'cone' ? 0.51 : roof === 'beehive' ? 0.59 : roof === 'dome' ? 0.41 : 0.19)
    : small * (cover === 'thatch' ? 0.51 : pitch);
  const d = { type, foundation, structure, window, portal, balcony, ornament, outlet, plan, roof, wall, cover };
  // A tradition is a relationship between details, never a nationality
  // assigned to the occupants. Preserve mixed streets and later alterations.
  d.tradition = 'none';
  if (type === 'riad') Object.assign(d, { portal: 'pointed', ornament: 'tile', window: 'lattice' });
  if (type === 'haveli') Object.assign(d, { tradition: 'southAsian', portal: 'pointed', ornament: 'corbel', window: 'jali' });
  if (type === 'ger') d.tradition = 'mongol';
  else if (!radial && !works) {
    if (wall === 'glass' && contemporary) {
      Object.assign(d, { tradition: 'international', window: 'plain', ornament: 'band' });
    } else if (structure === 'concrete' && year >= 1950 && year < 1985 && levels >= 3 && roof === 'flat') {
      Object.assign(d, { tradition: 'brutalist', window: 'brise', ornament: 'band', wall: 'concrete' });
    } else if (year >= 1925 && year < 1950 && levels >= 2 && roof === 'flat' && !light && cover !== 'earth') {
      Object.assign(d, { tradition: 'deco', ornament: 'chevron', window: 'casement' });
    } else if (lang === 'id' && humid && light && (foundation === 'piers' || foundation === 'posts')) {
      Object.assign(d, { tradition: 'indonesian', window: 'louver', ornament: 'fret' });
    } else if (east && structure === 'timber' && cover === 'roof_tiles' && !contemporary) {
      Object.assign(d, { tradition: lang === 'ja' ? 'japanese' : 'chinese', window: 'lattice',
        ornament: lang === 'ja' ? 'band' : 'fret' });
    } else if (south && !light && home && !contemporary && !poor) {
      Object.assign(d, { tradition: 'southAsian', window: 'jali', portal: 'pointed', ornament: 'corbel' });
    }
  }
  writeFabric(tags, d, year, wear, renovated, rise);
  return ring;
}

export function writeFabric(tags, d, year, wear, renovated, rise) {
  tags['roof:shape'] = d.roof;
  tags['roof:material'] = d.cover;
  tags['building:material'] = d.wall;
  if (d.roof !== 'flat') tags['roof:height'] = clamp(rise, 0.55, 7.2).toFixed(2);
  else if (tags['roof:height']) delete tags['roof:height'];
  tags[signature] = [FABRIC_VERSION, year, wear, +renovated, ...fabricKeys.map(k => fabricCatalog[k][d[k]])].join('/');
}
