// Category search is local to a game world. No external places API is used.
import { landmarkKinds } from './landmarks.js';
import { atLocalTime, categorySchedules } from './commerce.js';
import { centerBox, dist2, centroid } from './math.js';

const searchAliases = {
  landmark: 'landmarks|sightseeing|attractions|historic sites|sights',
  palace:
    'palaces|royal palace|royal palaces|castle|castles|palacio|palais|schloss|palácio|palazzo|宮殿|宫殿|महल|প্রাসাদ|قصر|дворец|saray',
  observation_tower:
    'observation towers|tower|towers|viewpoint|viewpoints|observation deck|lookout|展望塔|观光塔|برج|মিনার|башня|torre',
  residence:
    'official residence|official residences|presidential residence|residences|government house|state house|mansion',
  museum: 'museums|musée|museo|博物館|博物馆|संग्रहालय|জাদুঘর|متحف|музей',
  opera_house: 'opera|opera houses|opera house|theatre|theater|operas|opéra|歌劇場|剧院|أوبرا',
  monument: 'monuments|memorial|memorials|記念碑|纪念碑|نصب|мемориал',
  aerodrome:
    'airports|airport|airfield|airfields|aerodromes|aeropuerto|flughafen|aeroport|aeroporto|runway|runways',
  military:
    'military areas|military area|military zone|military zones|restricted area|restricted areas|military base|military bases',
  cafe: 'café|cafes|cafés|coffee|coffee shop|coffee shops|coffeehouse|espresso|kaffee|kaffeehaus|caffè|kafe|kahve|кофейня|кафе|咖啡店|カフェ|مقهى|कैफ़े|ক্যাফে|کیفے',
  restaurant:
    'restaurants|dining|eatery|restaurante|restaurantes|ristorante|restoran|ресторан|餐厅|饭店|レストラン|مطعم|रेस्तरां|রেস্তোরাঁ|ریستوران',
  weapons: 'gun shop|gun shops|gun store|gun stores|guns|gunsmith|firearms|weapons shop',
  food: 'eat|food and drink|places to eat',
  fast_food: 'fast food|takeaway|takeaways|take out',
  ice_cream: 'ice cream|gelato',
  bar: 'bars|cocktail bar',
  pub: 'pubs|tavern|inn',
  bakery: 'bakeries|baker|bread|boulangerie|bäckerei|panadería|padaria|panetteria',
  supermarket: 'supermarkets|grocery|groceries|grocery store|super market|supermercado',
  convenience: 'convenience store|corner shop|minimart|mini mart|corner store',
  clothes: 'clothing|clothing store|fashion',
  books: 'bookshop|bookstore|book shop|book store',
  jewelry: 'jewellery|jeweller|jewelers',
  bicycle: 'bike|bikes|bike shop|bicycle shop',
  hairdresser: 'barber|hairdressers|barbershop|hair salon',
  greengrocer: 'produce|greengrocers',
  electronics: 'electronics shop|computer shop',
  beauty: 'salon|beauty salon',
  gift: 'gifts|gift shop',
  shoes: 'shoe store|shoe shop',
  florist: 'flowers|flower shop',
  optician: 'opticians|glasses',
  laundry: 'laundromat|laundrette',
  butcher: 'butchers|butcher shop',
  deli: 'delicatessen',
  pharmacy: 'chemist|chemists|pharmacies|drugstore|apotheke|pharmacie|farmacia|аптека|药店|薬局',
  doctors: 'doctor|clinic|medical',
  dentist: 'dental|dentists',
  bank: 'banks|banking',
  post_office:
    'post|post office|post offices|poste|bureau de poste|postfiliale|correos|oficina de correos|postombud|郵便局|邮局|डाकघर|مكتب بريد|ডাকঘর|correios|kantor pos|ڈاک خانہ|почтовое отделение|почта|postanesi|ufficio postale',
  hotel: 'hotels|lodging|accommodation',
  shop: 'shops|store|stores|retail|shopping|all shops',
  station: 'rail|railway station|train station|subway|metro|stations',
  park: 'parks|green space',
  school: 'schools|education',
  hospital: 'hospitals',
  ferry_terminal: 'ferry|ferries|ferry terminal|passenger ferry',
  landing_stage: 'landing stage|inactive ferry|unserved pier|harbour pier',
  parking: 'car park|car parks|parking lot',
  place_of_worship: 'church|churches|temple|shrine|mosque',
  all: 'all places|businesses|all businesses|nearby|poi'
};
export function searchText(value) {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[’‘ʼ]/g, "'")
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[-_\s]+/g, ' ');
}
const categoryIndex = new Map();
for (const [key, aliases] of Object.entries(searchAliases)) {
  for (const term of [key, ...aliases.split('|')]) categoryIndex.set(searchText(term), key);
}
export function categoryOf(query) {
  const value = searchText(query)
    .replace(
      /^(shop|amenity|tourism|leisure|railway|aeroway|landuse|historic|castle type|man made|tower:type)\s*=\s*/,
      ''
    )
    .replace(/\s+(near me|nearby)$/, '');
  return categoryIndex.get(value) || categoryIndex.get(value.replace(/s$/, '')) || null;
}
const friendlyTypes = {
  landmark: 'Landmark',
  palace: 'Palace',
  residence: 'Official residence',
  observation_tower: 'Observation tower',
  opera_house: 'Opera house',
  aerodrome: 'Airport',
  military: 'Military area',
  weapons: 'Gun shop',
  cafe: 'Café',
  convenience: 'Convenience store',
  clothes: 'Clothes shop',
  books: 'Bookshop',
  bicycle: 'Bicycle shop',
  gift: 'Gift shop',
  doctors: 'Doctor’s office',
  shoes: 'Shoe shop',
  station: 'Station',
  landing_stage: 'Landing stage · no passenger service',
  ferry_terminal: 'Passenger ferry terminal',
  all: 'All places',
  shop: 'Shops'
};
export function categoryLabel(type) {
  return (
    friendlyTypes[type] ||
    String(type || 'place')
      .replaceAll('_', ' ')
      .replace(/^./, c => c.toUpperCase())
  );
}
const landmarkCategory = type => type === 'landmark' || landmarkKinds.includes(type);
export const regionalCategory = type => type === 'aerodrome' || type === 'military' || landmarkCategory(type);
const foodKinds = new Set(['restaurant', 'fast_food', 'cafe', 'pub', 'bar', 'bakery', 'deli', 'ice_cream']);
// Expand only until the requested number of neighbours is present in a full
// circle. A lower-detail map can therefore find businesses in unloaded blocks.
export function nearby(world, origin, query = '', options = {}) {
  const term = searchText(query),
    category = categoryOf(term),
    regional = regionalCategory(category);
  const radius = options.radius ?? (regional ? 80000 : 2500),
    limit = options.limit ?? 12;
  if (!Array.isArray(origin) || origin.length !== 2 || !origin.every(Number.isFinite))
    throw new TypeError('Expected [x,y] in game metres');
  const maxRadius = regional ? 250000 : 5000;
  if (
    !Number.isFinite(radius) ||
    radius <= 0 ||
    radius > maxRadius ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 250
  )
    throw new RangeError('Radius must be in (0,' + maxRadius + '] metres and limit in [1,250]');
  const matches = [];
  const open = options.openAt === undefined ? null : atLocalTime(options.openAt);
  // Do not expand through thousands of empty blocks for a category whose
  // entire schedule is closed at this hour.
  const hours = open && categorySchedules(category);
  if (hours && !hours.some(opening_hours => open({ opening_hours }))) return [];
  if (landmarkCategory(category)) {
    for (const s of world.landmarksIn(centerBox(origin, radius))) {
      if ((category !== 'landmark' && s.type !== category) || (open && !open(s.feature.tags))) continue;
      const distance = Math.sqrt(dist2(s.p, origin));
      if (distance <= radius)
        matches.push({
          id: s.id,
          type: s.type,
          name: s.name,
          p: s.p,
          centre: s.centre,
          span: s.span,
          city: s.city,
          distance,
          feature: s.feature
        });
    }
    return matches.sort((a, b) => a.distance - b.distance || a.id.localeCompare(b.id, 'en')).slice(0, limit);
  }
  if (regional) {
    for (const site of world.facilitiesIn(centerBox(origin, radius))) {
      if (site.kind !== category || (open && !open(site.zone.tags))) continue;
      const distance = Math.sqrt(dist2(site.p, origin));
      if (distance <= radius)
        matches.push({ id: site.id, type: site.kind, name: site.name, p: site.p, distance, feature: site.zone });
    }
    return matches.sort((a, b) => a.distance - b.distance || a.id.localeCompare(b.id, 'en')).slice(0, limit);
  }
  const seen = new Set();
  for (let r = Math.min(radius, 360); ; r = Math.min(radius, r * 2.6)) {
    // A station marker is on the rail, up to six metres from its public
    // boarding point. Include the marker before testing the true distance.
    for (const f of world.query(centerBox(origin, r + 6), 14, { poisOnly: true })) {
      const t = f.tags;
      if (f.site && !f.landmark) continue;
      const type =
        f.landmark ||
        t.shop ||
        (t.amenity === 'ferry_terminal' && t.ferry === 'no' ? 'landing_stage' : t.amenity) ||
        t.tourism ||
        (t.aeroway === 'aerodrome' ? 'aerodrome' : t.landuse === 'military' ? 'military' : null) ||
        (t.railway === 'station' ? 'station' : t.leisure === 'park' ? 'park' : null);
      if (!type || f.kind === 'line' || seen.has(f.id)) continue;
      if (
        category === 'shop'
          ? !t.shop
          : category === 'food'
            ? !foodKinds.has(type)
            : category && category !== 'all'
              ? type !== category
              : category !== 'all' &&
                term &&
                !searchText(t.name).includes(term) &&
                !searchText(t.cuisine).split(';').includes(term)
      )
        continue;
      const p = f.focus || (f.kind === 'point' ? f.p[0] : centroid(f.p));
      const d2 = dist2(p, origin);
      if (!Number.isFinite(d2) || d2 > r * r) continue;
      if (open && !open(t)) continue;
      seen.add(f.id);
      matches.push({
        id: f.id,
        type,
        name: t.name || categoryLabel(type),
        p,
        distance: Math.sqrt(d2),
        feature: f
      });
    }
    if (matches.length >= limit || r === radius) break;
  }
  return matches
    .sort((a, b) => a.distance - b.distance || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .slice(0, limit);
}
