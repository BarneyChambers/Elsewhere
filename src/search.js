// Category search is local to a game world. No external places API is used.
import { nearestShires } from './shire-survey.js';
import { landmarkKinds } from './landmarks.js';
import { entranceRadius } from './detail.js';
import { nearestFacilities } from './facilities.js';
import { atLocalTime, categorySchedules } from './commerce.js';
import { centerBox, dist2, centroid } from './math.js';

const searchAliases = {
  fuel: 'petrol|petrol station|petrol stations|gas station|gas stations|fuel station|filling station',
  camp_site: 'camp|camps|campsite|campsites|campground',
  water_tower: 'water towers|water tank|water tanks',
  water_well: 'well|wells|water wells',
  ruins: 'ruin|abandoned building|ruined buildings',
  scrap_yard: 'scrap yard|scrapyard|scrapyards|breaker yard',
  farmyard: 'farm|farms|farmhouse|farmhouses',
  warehouse: 'warehouse|warehouses|freight depot',
  checkpoint: 'checkpoint|road block|roadblock',
  construction_site: 'building site|construction|construction sites',
  rest_area: 'layby|lay by|laybys|rest areas',
  english_village: 'english villages|english countryside|english countryside village|english countryside villages|shire village|shire villages|cotswolds|thatched cottages',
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
  passenger_terminal:
    'airport terminal|airport terminals|passenger terminal|passenger terminals|passenger airport|passenger airports|terminal|terminals',
  international_airport: 'international airports|international hub|international hubs|hub airports',
  regional_airport: 'regional airports|regional airfield|regional airfields',
  cargo_airport: 'cargo airports|cargo hub|cargo hubs|freight airport|freight airports|air freight|air cargo',
  airstrip: 'airstrips|small airfield|small airfields|landing strip|landing strips',
  private_airfield: 'private airports|private airport|private airfields|private airstrip|private airstrips',
  flying_club: 'flying clubs|flight school|flight schools|training airfield|training airfields',
  remote_airstrip: 'remote airstrips|remote airport|remote airports|bush airstrip|bush airstrips',
  seaplane:
    'seaplanes|seaplane base|seaplane bases|water aerodrome|water aerodromes|water airport|floatplane|floatplanes',
  heliport: 'heliports|helipad|helipads|helicopter base|helicopter bases',
  emergency_aviation: 'emergency heliport|emergency heliports|air ambulance|medical heliport|rescue heliport',
  disused_aerodrome:
    'disused airfield|disused airfields|disused airport|disused airports|abandoned airport|abandoned airports|former airport|former airports|closed airport|closed airports',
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
  bicycle_parking: 'bicycle parking|cycle parking|bike parking|bike rack|cycle stands|bicycle stands',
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
  university: 'universities|college|colleges|campus|campuses|university campus|university campuses',
  pumping_station: 'pumping stations|pump house|pump houses|drainage pump|pumps',
  polder: 'polders|reclaimed land',
  monastery: 'monasteries|abbey|abbeys|cliff monastery|cliff monasteries',
  ghost_town: 'ghost town|ghost towns|abandoned settlement|abandoned settlements|abandoned village',
  substation: 'substations|switchyard|switchyards',
  transmission: 'power lines|transmission lines|pylons|power line',
  water_works: 'waterworks|drinking water|water treatment|water treatment works',
  wastewater: 'wastewater treatment|sewage|sewage works',
  wind_farm: 'wind farm|wind farms|wind turbines',
  solar_farm: 'solar farm|solar farms|solar panels',
  district_heating: 'district heating|heating plant|heat station',
  recycling: 'landfill|recycling centre|waste facility|waste',
  radio_station: 'communication towers|radio masts|radio mast|cell tower|satellite dishes',
  glasshouses: 'glasshouse|greenhouse|greenhouses|polytunnels',
  old_quarry: 'quarry|quarries|clay pit|clay pits|abandoned quarry|old quarry',
  former_works: 'abandoned works|old works|brickworks|stone works',
  windmill: 'windmills|drainage mill',
  canal_district: 'canal district|canal city|canal quarter|canal cities',
  waterbus: 'water bus|water buses|waterbus|waterbuses|canal boat|canal boats',
  lighthouse: 'lighthouses|harbour light',
  dam: 'dams|hydroelectric dams|hydroelectric dam',
  reservoir: 'reservoirs',
  turbine_hall: 'turbine halls|turbine hall|hydroelectric station|hydroelectric stations|hydropower',
  container_port: 'container ports|container port|freight port|freight ports|container terminal',
  dormitory: 'dormitories|student residence|student residences|student housing',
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
    .replace(/^aerodrome:type\s*=\s*(international|regional)$/, '$1 airport')
    .replace(
      /^(shop|amenity|tourism|leisure|railway|aeroway|landuse|historic|castle type|man made|tower:type)\s*=\s*/,
      ''
    )
    .replace(/\s+(near me|nearby)$/, '');
  if (/^e [01][a-z0-9]{6}$/.test(value)) return 'airport_code';
  return categoryIndex.get(value) || categoryIndex.get(value.replace(/s$/, '')) || null;
}
const friendlyTypes = {
  english_village: 'English countryside village',
  landmark: 'Landmark',
  palace: 'Palace',
  residence: 'Official residence',
  observation_tower: 'Observation tower',
  opera_house: 'Opera house',
  aerodrome: 'Airport',
  airport_code: 'Airport reference',
  passenger_terminal: 'Passenger terminal',
  seaplane: 'Seaplane base',
  disused_aerodrome: 'Disused airfield',
  military: 'Military area',
  weapons: 'Gun shop',
  cafe: 'Café',
  convenience: 'Convenience store',
  clothes: 'Clothes shop',
  books: 'Bookshop',
  bicycle: 'Bicycle shop',
  bicycle_parking: 'Bicycle parking',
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
const closer = (a, b) => a.distance - b.distance || a.id.localeCompare(b.id, 'en');
const landmarkCategory = type => type === 'landmark' || landmarkKinds.includes(type);
const airSearch = {
  aerodrome: () => true,
  airport_code: (a, term) => searchText(a.code) === term.replace(/\s+(near me|nearby)$/, ''),
  passenger_terminal: a =>
    a.access === 'public' &&
    a.roles.includes('passenger') &&
    a.terminal !== 'none' &&
    a.arrival.walk &&
    a.arrival.drive,
  international_airport: a => a.type === 'international',
  regional_airport: a => a.type === 'regional',
  cargo_airport: a => a.roles.includes('cargo'),
  airstrip: a => a.type === 'airstrip',
  private_airfield: a => a.access === 'private',
  flying_club: a => a.roles.includes('flying_club') || a.roles.includes('training'),
  remote_airstrip: a => a.roles.includes('remote'),
  seaplane: a => a.surface === 'water',
  heliport: a => a.pads > 0,
  emergency_aviation: a => a.roles.includes('emergency'),
  disused_aerodrome: a => a.status === 'disused'
};
export const regionalCategory = type =>
  Object.hasOwn(airSearch, type) || type === 'military' || type === 'english_village' || landmarkCategory(type);
const foodKinds = new Set(['restaurant', 'fast_food', 'cafe', 'pub', 'bar', 'bakery', 'deli', 'ice_cream']);
// Expand only until the requested number of neighbours is present in a full
// circle. A lower-detail map can therefore find businesses in unloaded blocks.
// Track coordinates belong to the railway graph. A visitor needs the same
// entrance the street query actually built, including its below-ground
// clearance checks. Only resolve stations that match the query.
function stopEntrance(world, f) {
  if (f.tags.railway !== 'station' || (f.tags.station !== 'subway' && !f.tags.train)) return;
  if (f.focus) return f.focus;
  return world.stationEntries.get(f.id, () => {
    const features = world.query(centerBox(f.p[0], 1), 17);
    if (f.tags.train) {
      const station = features.find(g => g.id === f.id);
      return station?.railStop?.platforms[0]?.p.slice() ?? null;
    }
    const platform = features.find(g => g.id === f.id + '/platforms');
    return platform?.underworld?.entry?.slice() ?? null;
  })?.slice();
}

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
  if (category === 'english_village') return open ? [] : nearestShires(world, origin, radius, limit);
  if (landmarkCategory(category)) {
    for (const s of world.landmarksIn(centerBox(origin, radius + 380))) {
      if ((category !== 'landmark' && s.type !== category) || (open && !open(s.feature.tags))) continue;
      const p = s.feature.arrival || s.p;
      const distance = Math.sqrt(dist2(p, origin));
      if (distance <= radius)
        matches.push({
          id: s.id,
          type: s.type,
          name: s.name,
          p,
          centre: s.centre,
          span: s.span,
          city: s.city,
          distance,
          feature: s.feature
        });
    }
    return matches.sort(closer).slice(0, limit);
  }
  if (regional) {
    const included = new Set();
    const cutoff = () => (matches.length < limit ? radius : matches[limit - 1].distance);
    for (const site of nearestFacilities(world, origin, radius, cutoff)) {
      const a = site.aviation;
      if (open && !open(site.zone.tags)) continue;
      if (a) {
        if (
          category === 'military' ||
          (a.status === 'disused' && category !== 'disused_aerodrome' && category !== 'airport_code')
        )
          continue;
        if (!airSearch[category](a, term)) continue;
      } else if (category !== site.kind) continue;
      for (const terminal of category === 'passenger_terminal' ? a.terminals : [null]) {
        if (terminal && (!terminal.arrival.walk || !terminal.arrival.drive)) continue;
        const p = terminal ? terminal.arrival.walk : site.p;
        const distance = Math.sqrt(dist2(p, origin));
        if (distance > radius) continue;
        const feature = terminal ? site.features.find(f => f.id === terminal.id) : site.zone;
        if (!feature || included.has(feature.id) || (open && !open(feature.tags))) continue;
        included.add(feature.id);
        matches.push({
          id: feature.id,
          type: category,
          name: terminal ? terminal.name : site.name,
          p,
          distance,
          feature,
          ...(terminal ? { terminalId: terminal.id, terminal } : {}),
          ...(a ? { airportId: site.id, aviation: a, city: a.context.city } : {})
        });
      }
      if (matches.length >= limit) matches.sort(closer).length = limit;
    }
    return matches.sort(closer);
  }
  const seen = new Set();
  const holdingTypes = {
    water: 'water_tower', well: 'water_well', camp: 'camp_site', fuel: 'fuel', salvage: 'scrap_yard',
    relay: 'radio_station', ruin: 'ruins', quarry: 'old_quarry', farm: 'farmyard', works: 'construction_site',
    depot: 'warehouse', checkpoint: 'checkpoint', substation: 'substation', layby: 'rest_area'
  };
  // Search from the public endpoint, including an off-screen building,
  // station or platform. Keep ordinary shop searches at the smaller halo.
  const halo = !category || category === 'all' ? 380 : category === 'station' ? entranceRadius : 24;
  for (let r = Math.min(radius, 360); ; r = Math.min(radius, r * 2.6)) {
    for (const f of world.query(centerBox(origin, r + halo), 14, { poisOnly: true })) {
      const t = f.tags;
      if (f.site && !f.landmark && !f.campus) continue;
      const type =
        f.landmark ||
        (f.fringe?.part === 'yard' && holdingTypes[f.fringe.kind]) ||
        (f.polder &&
          {
            polder: 'polder',
            quarter: 'canal_district',
            pump: 'pumping_station',
            mill: 'windmill',
            beacon: 'lighthouse',
            waterbus: 'waterbus'
          }[f.polder.kind]) ||
        (f.hydro && { dam: 'dam', pool: 'reservoir', hall: 'turbine_hall' }[f.hydro.kind]) ||
        (f.yard?.type === 'lot' && {
          grid:'substation', pylons:'transmission', water:'water_works', sewage:'wastewater',
          wind:'wind_farm', solar:'solar_farm', heat:'district_heating', waste:'recycling',
          radio:'radio_station', glass:'glasshouses'
        }[f.yard.code]) ||
        (f.ghost && { town: 'ghost_town', pit: 'old_quarry', works: 'former_works' }[f.ghost.kind]) ||
        (f.port?.kind === 'port' && 'container_port') ||
        t.shop ||
        (t.amenity === 'ferry_terminal' && t.ferry === 'no' ? 'landing_stage' : t.amenity) ||
        (f.campus?.kind === 'building' && (t.building === 'dormitory' ? 'dormitory' : 'academic_building')) ||
        t.tourism ||
        (f.aviation?.status === 'disused'
          ? 'disused_aerodrome'
          : f.aviation || t.aeroway === 'aerodrome'
            ? 'aerodrome'
            : t.landuse === 'military'
              ? 'military'
              : null) ||
        (t.railway === 'station' ? 'station' : t.leisure === 'park' ? 'park' : null);
      if (!type || (f.kind === 'line' && type !== 'dam' && type !== 'waterbus') || seen.has(f.id)) continue;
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
      const entrance = stopEntrance(world, f);
      if (!entrance && t.railway === 'station' && (t.station === 'subway' || t.train)) continue;
      const p =
        entrance ||
        f.arrival ||
        f.abbey?.door ||
        f.abbey?.centre ||
        f.yard?.start ||
        f.ghost?.door ||
        f.ghost?.centre ||
        f.polder?.door ||
        (f.polder?.kind === 'waterbus' && world.lowlands().stops[0].stop.p[0]) ||
        f.hydro?.door ||
        f.hydro?.c ||
        (f.hydro && f.centre) ||
        f.campus?.door ||
        f.focus ||
        (f.kind === 'point' ? f.p[0] : centroid(f.p));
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
        feature: entrance ? { ...f, focus: p } : f
      });
    }
    if (matches.length >= limit || r === radius) break;
  }
  return matches
    .sort((a, b) => a.distance - b.distance || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .slice(0, limit);
}
