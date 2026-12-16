import { clamp, hashInt, pick, roll } from './math.js';
import { fabricFor } from './fabric.js';

// One installation per building. Decode it before planning a floor. Never
// seed domestic choices from the order in which a street is streamed.
export const DWELLING_VERSION = 1;
const dwellingKey = 'elsewhere:dwelling';
const dwellingCodes = ['en', 'ar', 'ja', 'zh', 'hi', 'bn', 'ur', 'id', 'tr', 'es', 'pt', 'fr', 'ru', 'sv'];
const dwellingUses = new Set(['house', 'terrace', 'residential', 'detached', 'semidetached_house',
  'apartments', 'retail', 'commercial', 'office']);

export function recordDwelling(c, seed, tags) {
  if (!c || !dwellingUses.has(tags.building)) return;
  const n = x => Math.round(15 * clamp(x));
  const bits = n(c.heat) | n(c.wet) << 4 | n(c.wealth) << 8 | n(c.density) << 12 |
    Math.max(0, dwellingCodes.indexOf(c.lang)) << 16 | +!!c.rural << 20 | +!!c.historic << 21 |
    +!!c.coast << 22 | +!!c.slope << 23;
  const year = Math.max(1680, Math.min(2025, Math.round(c.year + roll(seed, 943) * 70 - 24)));
  tags[dwellingKey] = [DWELLING_VERSION, (seed >>> 0).toString(36), bits.toString(36), year].join('/');
}

// These choices specify construction and daily activities. They are not a
// layout. The 3D client must fit them to the final walkable floor polygon.
export function householdBrief(tags, level = 0) {
  const wire = tags[dwellingKey];
  if (!wire) return null;
  const fields = wire.split('/');
  const key = parseInt(fields[1], 36), bits = parseInt(fields[2], 36);
  if (fields.length !== 4 || fields[0] !== String(DWELLING_VERSION) ||
      !/^[a-z0-9]{1,7}$/.test(fields[1]) || key > 0xffffffff ||
      !/^[a-z0-9]{1,5}$/.test(fields[2]) || bits > 0xffffff ||
      !/^\d{4}$/.test(fields[3]) || +fields[3] < 1680 || +fields[3] > 2025 ||
      !Number.isInteger(level) || level < 0 || level > 128) throw Error('Unsupported dwelling record');
  const d = fabricFor(tags);
  const year = d?.year ?? +fields[3], seed = hashInt(key ^ Math.imul(level + 1, 0x6d2b79f5));
  const heat = (bits & 15) / 15, wet = (bits >> 4 & 15) / 15;
  const density = (bits >> 12 & 15) / 15, rural = !!(bits & 1 << 20), language = dwellingCodes[bits >> 16 & 15];
  const wealth = clamp((bits >> 8 & 15) / 15 + roll(seed, 2) * .34 - .17);
  const renovated = !!d?.renovated || year < 1985 && roll(seed, 3) < .19 + .38 * wealth;
  const century = year >= 1970 || renovated;
  const radial = d?.plan === 'radial', wall = d?.wall || tags['building:material'];
  const style = d?.tradition;
  const craft = d?.type === 'ger' ? 'felt' : radial ? d.cover === 'thatch' ? 'reed' : 'clay'
    : d?.type === 'riad' ? 'zellij' : d?.type === 'haveli' || style === 'southAsian' ? 'carved'
    : style === 'japanese' ? 'tatami' : style === 'chinese' ? 'lattice'
    : wall === 'bamboo' || style === 'indonesian' ? 'cane'
    : d?.structure === 'earth' && !century ? 'clay'
    : d?.structure === 'log' ? 'log' : style === 'deco' ? 'deco'
    : ['brutalist', 'international'].includes(style) ? 'modern'
    : language === 'ja' && !century && roll(key, 87) < .62 ? 'tatami'
    : language === 'ar' && heat > .54 && !century && roll(key, 88) < .5 ? 'zellij'
    : wall === 'wood' || rural && !century ? 'timber' : 'mixed';
  // Service risers align across storeys. A household's chosen renovations,
  // hobbies and size are independent of the downstairs tenant.
  const riser = roll(key, 960) < .5 ? -1 : 1;
  const people = 1 + Math.floor((radial ? 3 : 2.9 + 2 * density + (rural ? .9 : 0)) * roll(seed, 4) ** 1.26);
  const activity = pick(['music', 'reading', 'graphics', 'cooking', 'gaming', 'garden', 'textiles', 'records',
    'ceramics', 'study', 'repair', 'photography', 'writing', 'collecting', 'entertaining', 'travel'], seed, 8);
  const use = tags.building;
  const conversion = !radial && (renovated || year >= 1970) && (wall === 'brick' || wall === 'concrete') && roll(key, 18) < .39;
  const fittingsYear = radial && !renovated ? year : Math.max(year, Math.round(1950 +
    Math.min(75, 75 * (roll(seed, 7) * .75 + wealth * .24 + (renovated ? .32 : 0)))));
  return { version: DWELLING_VERSION, seed, year, fittingsYear, craft, activity, people, riser, use,
    radial, renovated, conversion, heat, wet, density, wealth, rural, coast: !!(bits & 1 << 22),
    hillside: !!(bits & 1 << 23), wear: d?.wear ?? clamp((2026 - year) / 350 + .24 * wet - .31 * wealth) };
}
