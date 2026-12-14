import { contains, gridHash, noise, roll } from './math.js';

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
