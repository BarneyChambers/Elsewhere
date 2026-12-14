import { contains, gridHash, noise, pick, roll } from './math.js';

const shops = [
  'bakery',
  'florist',
  'beauty',
  'clothes',
  'optician',
  'bicycle',
  'convenience',
  'books',
  'butcher',
  'shoes',
  'hairdresser',
  'jewelry',
  'deli',
  'gift',
  'supermarket',
  'laundry',
  'greengrocer',
  'electronics'
];
// Empty slots can still accommodate one of the district services below.
const services = [
  'bank',
  'cafe',
  'restaurant',
  null,
  'pub',
  'bar',
  'doctors',
  'cafe',
  null,
  'restaurant',
  'dentist',
  'fast_food',
  'restaurant',
  'ice_cream',
  'cafe',
  'hotel',
  'restaurant',
  'pub',
  'bar',
  'fast_food',
  'cafe',
  'restaurant',
  'cafe',
  'restaurant',
  'bar',
  'bank'
];

// A local service needs a catchment as well as an available frontage.
// The cell only picks a demand point. The block that contains that point
// offers its first suitable lot, in the same stable order used for buildings.
// There is no dependency on which other blocks have already been requested.
function servesArea(b, seed, step) {
  const [x0, y0, x1, y1] = b.box;
  const ox = roll(seed, 1),
    oy = roll(seed, 2);
  const xMax = Math.floor(x1 / step - ox),
    yMax = Math.floor(y1 / step - oy);
  for (let i = Math.floor(x0 / step - ox); i <= xMax; i++) {
    for (let j = Math.floor(y0 / step - oy); j <= yMax; j++) {
      const key = gridHash(seed, i, j);
      const x = step * (i + ox + 0.17 + 0.66 * roll(key, 3));
      if (x < x0 || x > x1) continue;
      const y = step * (j + oy + 0.17 + 0.66 * roll(key, 4));
      if (y >= y0 && y <= y1 && contains([x, y], b.ps)) return true;
    }
  }
  return false;
}

// These are relative retention rates for the proposed shop mix. A busy
// centre can support many restaurants, but consecutive bookshops or dental
// practices on a quiet residential street should be unusual.
const demand = {
  bakery: 0.29,
  florist: 0.26,
  beauty: 0.66,
  clothes: 0.97,
  optician: 0.23,
  bicycle: 0.16,
  convenience: 0.85,
  books: 0.15,
  butcher: 0.29,
  shoes: 0.42,
  hairdresser: 0.94,
  jewelry: 0.26,
  deli: 0.34,
  gift: 0.18,
  supermarket: 0.73,
  laundry: 0.32,
  greengrocer: 0.5,
  electronics: 0.38,
  bank: 0.35,
  cafe: 0.27,
  pub: 0.4,
  bar: 0.4,
  doctors: 0.32,
  dentist: 0.23,
  fast_food: 0.8,
  ice_cream: 0.27
};
export function marketPlan(b, town) {
  const activity = noise(town.s + 6871, b.c[0] / 365, b.c[1] / 365);
  const intensity =
    (b.kind === 'retail' ? 1.37 : b.kind === 'commercial' ? 1.18 : b.layout === 'garden' ? 0.42 : 0.69) *
    (1 + 0.5 * activity);
  return {
    post: servesArea(b, town.s + 6714, 875),
    pharmacy: servesArea(b, town.s + 6715, 452),
    intensity
  };
}

export function tenant(plan, seed, lr, main, area) {
  const service = lr() < 0.5;
  const proposal = !service && roll(seed, 967) < 0.0038 ? 'weapons' : lr.pick(service ? services : shops);
  // Consume a cuisine draw only when the original lot stream calls for it.
  // This keeps neighbouring paths, doors and landscaping independent of demand.
  // A small shopfront can house a takeaway. A full dining room or
  // a hotel usually needs more space than a narrow terrace provides.
  if (proposal === 'restaurant') {
    const cuisine = lr.pick(['regional', 'pizza', 'italian', 'asian', 'indian', 'local']);
    if (area < 85 && !main && roll(seed, 970) > area / 142) return null;
    return { key: 'amenity', type: proposal, cuisine };
  }
  if (proposal === 'hotel' && area >= 112) return { key: 'tourism', type: proposal };
  if (!service && proposal === 'weapons') return { key: 'shop', type: proposal };
  if (area >= 65 && plan.post) {
    plan.post = false;
    return { key: 'amenity', type: 'post_office' };
  }
  if (area >= 52 && plan.pharmacy) {
    plan.pharmacy = false;
    return { key: 'amenity', type: 'pharmacy' };
  }
  if (!proposal || proposal === 'hotel') return null;
  const score = plan.intensity * (main ? 1.52 : 1) * Math.min(1, area / 98);
  if (roll(seed, 968) > demand[proposal] * score) return null;
  const type = proposal === 'supermarket' && area < 310 ? 'convenience' : proposal;
  return { key: service ? 'amenity' : 'shop', type };
}

// Use the lot seed directly so assigning hours never advances the building,
// tenant or landscaping random streams. Each group has a small repertoire
// of weekly schedules in OpenStreetMap opening_hours notation.
const venueHours = new Map();
const compiledHours = new Map();
const openingDays = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
function registerHours(types, patterns) {
  Object.freeze(patterns);
  for (const type of types.split(' ')) venueHours.set(type, patterns);
  for (const text of patterns) {
    const week = weeklyIntervals(text);
    if (!week) throw new Error('Invalid venue schedule ' + text);
    compiledHours.set(text, week);
  }
}
registerHours('restaurant', [
  'Tu-Su 11:30-14:30,17:30-22:00',
  'We-Mo 12:00-15:00,18:00-22:30',
  'Mo-Sa 11:00-22:00',
  'Mo-Su 11:30-23:00',
  'Tu-Su 17:00-23:30',
  'Mo-Th 12:00-21:30; Fr-Su 12:00-23:30'
]);
registerHours('cafe', [
  'Mo-Fr 06:30-17:00; Sa-Su 08:00-16:00',
  'Tu-Su 07:00-18:00',
  'Mo-Sa 07:30-16:30',
  'Mo-Su 08:00-20:00'
]);
registerHours('pub bar', [
  'Tu-Su 17:00-01:00',
  'We-Su 18:00-02:00',
  'Mo-Su 16:00-00:30',
  'Mo-Th 15:00-23:00; Fr-Sa 14:00-01:30'
]);
registerHours('fast_food', ['Mo-Su 10:00-23:00', 'Tu-Su 11:00-01:00', 'Mo-Su 10:30-00:30']);
registerHours('ice_cream', ['Tu-Su 12:00-20:00', 'Mo-Su 11:00-21:00']);
registerHours('bakery', ['Mo-Sa 06:00-16:00', 'Tu-Su 06:30-15:30', 'Mo-Fr 05:30-16:30; Sa 06:30-13:00']);
registerHours('butcher deli greengrocer', [
  'Mo-Sa 07:00-18:00',
  'Tu-Sa 08:00-17:30',
  'Mo-Fr 08:00-18:00; Sa 08:00-14:00'
]);
registerHours('hotel', ['24/7']);
registerHours('convenience', ['Mo-Su 06:00-23:00', 'Mo-Su 07:00-22:00', 'Mo-Su 07:00-24:00', '24/7']);
registerHours('supermarket', ['Mo-Sa 07:00-22:00; Su 10:00-16:00', 'Mo-Su 08:00-21:00', 'Mo-Su 06:00-23:00']);
registerHours('pharmacy', ['Mo-Sa 08:00-20:00', 'Mo-Fr 09:00-18:00; Sa 09:00-13:00', 'Mo-Su 08:00-22:00']);
registerHours('doctors dentist', [
  'Mo-Fr 08:00-12:00,13:00-17:00',
  'Mo-Fr 08:30-17:30',
  'Mo-Fr 09:00-18:00; Sa 09:00-12:00'
]);
registerHours('bank post_office', ['Mo-Fr 09:00-17:00', 'Mo-Fr 08:30-16:30; Sa 09:00-12:30', 'Mo-Fr 09:30-16:00']);
registerHours('hairdresser beauty', [
  'Tu-Sa 09:00-18:00',
  'Mo-Sa 10:00-19:00',
  'Tu-Sa 10:00-19:30; Su 10:00-15:00'
]);
registerHours('laundry', ['Mo-Su 07:00-22:00', 'Mo-Sa 08:00-20:00', '24/7']);
registerHours('florist clothes optician bicycle books shoes jewelry gift electronics weapons', [
  'Mo-Sa 09:00-18:00',
  'Mo-Fr 09:30-18:30; Sa 10:00-16:00',
  'Tu-Sa 10:00-19:00',
  'Mo-Sa 10:00-19:00; Su 11:00-16:00'
]);

export function businessHours(type, seed) {
  return pick(venueHours.get(type), seed, 1235);
}

// Parse only recurring weekly intervals. Dates, holidays, solar times and
// other external rules are unknown to the fictional calendar. Never guess
// that a venue with missing or unsupported hours is closed.
function weeklyIntervals(text) {
  if (typeof text !== 'string' || !text || text.length > 512) return null;
  const week = Array.from({ length: 7 }, () => []);
  if (text === '24/7') return week.map(() => [[0, 1440]]);
  for (const rule of text.split(';')) {
    const fields = rule.trim().split(/\s+/);
    if (fields.length > 2) return null;
    const selected = new Set(),
      days = fields.length === 2 ? fields[0] : 'Mo-Su',
      hours = fields.at(-1);
    for (const range of days.split(',')) {
      const [first, last = first, ...extra] = range.split('-');
      const lo = openingDays.indexOf(first),
        hi = openingDays.indexOf(last);
      if (extra.length || lo < 0 || hi < 0) return null;
      for (let i = lo; i <= hi + (hi < lo ? 7 : 0); i++) selected.add(i % 7);
    }
    // A later rule replaces that weekday, including a previous spillover.
    for (const d of selected) week[d] = [];
    if (hours === 'off' || hours === 'closed') continue;
    for (const interval of hours.split(',')) {
      const match = /^(\d{2}):([0-5]\d)-(\d{2}):([0-5]\d)$/.exec(interval);
      if (!match) return null;
      const from = Number(match[1]) * 60 + Number(match[2]);
      let until = Number(match[3]) * 60 + Number(match[4]);
      if (from >= 1440 || from === until) return null;
      if (until < from) until += 1440;
      if (until - from > 1440) return null;
      for (const d of selected) {
        week[d].push([from, Math.min(until, 1440)]);
        if (until > 1440) week[(d + 1) % 7].push([0, until - 1440]);
      }
    }
  }
  return week;
}

// Monday is day 0. The caller supplies local game time, independent of
// the browser clock or host timezone. Opening is inclusive, closing exclusive.
export function atLocalTime(time) {
  const { day, minutes } = time || {};
  if (!Number.isInteger(day) || day < 0 || day > 6 || !Number.isInteger(minutes) || minutes < 0 || minutes >= 1440)
    throw new RangeError('Expected a local weekday (0 to 6) and minutes since midnight (0 to 1439)');
  return tags => {
    const text = tags?.opening_hours;
    const week = compiledHours.get(text) || weeklyIntervals(text);
    return week ? week[day].some(([a, b]) => minutes >= a && minutes < b) : null;
  };
}
export function isOpenAt(tags, time) {
  return atLocalTime(time)(tags);
}
export function categorySchedules(type) {
  return venueHours.get(type);
}
