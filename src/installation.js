import { hashInt, pick, roll } from './math.js';
import { householdBrief } from './dwellings.js';

// An installation is evidence from an occupied floor, after the spatial
// solve. Neither an intent in householdBrief nor a rejected candidate
// grants a selector. IDs are Getty AAT concepts, never array ordinals.
export const INSTALLATION_VERSION = 1;
export const installationCatalog = Object.freeze({
  gallery: 300004031, opening: 300002765, guard: 300002019, balustrade: 300001989,
  baluster: 300003287, handrail: 300002022, beam: 300001497, partition: 300002538,
  divider: 300002547, curtain: 300037564, blinds: 300204075, rug: 300185749,
  switch: 300425040, fan: 300375263, pendant: 300182417, floorLamp: 300037643,
  tableLamp: 300037644, deskLamp: 300182550, bulb: 300037663, radiator: 300052261,
  bedroom: 300004364, bed: 300038697, nightTable: 300039745, wardrobe: 300039237,
  futon: 300424702, cabinet: 300038888, bathroom: 300004197, shower: 300004239,
  toilet: 300052638, basin: 300052632, faucet: 300079037, sink: 300052634,
  kitchen: 300004514, kitchenCabinet: 300427791, counterTop: 300375691, refrigerator: 300215748,
  hood: 300375097, oven: 300003650, table: 300039548, diningTable: 300039648,
  diningChair: 300038379, chair: 300037772, stool: 300038418, armchair: 300037776,
  sofa: 300038634, coffeeTable: 300039640, bookcase: 300143716, television: 300456600,
  console: 300432282, controller: 300432283, speaker: 300250653, guitar: 300042025,
  desk: 300039338, monitor: 300422213, officeChair: 300164515, files: 300038936,
  locker: 300249762, bench: 300038494, board: 300422959, counter: 300121378,
  workbench: 300161823, barstool: 300038422,
  tileFloor: 300014867, baseboard: 300002681, curtainRod: 300375278, fluorescent: 300182921,
  ceilingFixture: 300181215, lampShade: 300037661, doormat: 300186842, pillow: 300236074,
  throwPillow: 300250455, mug: 300043248, dishTowel: 300216638, cuttingBoard: 300215863,
  kettle: 300195349, saucepan: 300042987, dishRack: 300411571, coffeeMaker: 300215520,
  phone: 300424521, printer: 300024535, binder: 300252997, paperTray: 300428867,
  pencil: 300022439, deskFan: 300375264, typewriter: 300189134, keyboard: 300422212,
  mouse: 300168291, wallClock: 300041592, recordPlayer: 300310108, record: 300028643,
  headphones: 300266751, microphone: 300266322, amplifier: 300024543, pictureFrame: 300404391,
  poster: 300027221, recordSleeve: 300429821,
  suite: 300004050, apartment: 300004063, studioApartment: 300004071, kitchenette: 300004517,
  den: 300004416, libraryRoom: 300004433, musicRoom: 300004520, privateStudy: 300081781,
  guestRoom: 300248355,
  slidingDoor: 300002855, pocketDoor: 300127735, recessedPull: 300078186, doorTrack: 300423610
});

export function installationRecord(key, first, end) {
  if (!Object.hasOwn(installationCatalog, key) || !Number.isSafeInteger(first) ||
      !Number.isSafeInteger(end) || first < 0 || end - first < 3) {
    throw Error('Unknown or empty installation ' + key);
  }
  return { selector: 'installed.' + key, id: String(installationCatalog[key]), first, count: end - first };
}

// A proposal only. The client still has to verify uses, stairs, the
// opening, the geometry of both returns and a reachable upper dwelling.
export function galleryLevel(tags, storeys) {
  if (!tags || !Number.isInteger(storeys) || storeys < 3 || storeys > 128) return null;
  const level = storeys - 2;
  const brief = householdBrief(tags, level);
  return brief?.conversion && !brief.radial ? level : null;
}

// A fit-out can outlast several tenants. Offices on the same floor
// share a refit year. Give each desk its own purchasing and wear history.
// Left and right accessory spaces are exclusive to keep them usable.
export function officeStation(brief, width, index) {
  const seed = hashInt(brief.seed ^ Math.imul(index + 1, 0x451fc7ab));
  const year = brief.fittingsYear, r = n => roll(seed, n);
  const refit = Math.max(0, year - Math.floor((1 - brief.wealth) * r(1) * 8));
  const machine = year < 1978 || refit < 1988 && r(2) < .67 ? 'typewriter' :
    year >= 2014 || refit >= 2002 && r(3) < .83 ? 'flat' : 'crt';
  const left = width >= 1.68 && machine !== 'typewriter' && r(4) < .17 ?
    'printer' : pick(['binders', 'reports', 'trays', 'reports'], seed, 5);
  const right = brief.heat > .38 && r(6) < brief.heat * .39 ? 'fan' :
    pick(['cup', 'phone', 'pencils', 'phone'], seed, 7);
  return { seed, machine, left, right, pinned: Math.floor(6 * r(8)),
    color: Math.floor(r(9) * 5), paper: 1 + Math.floor(r(10) * (2 + brief.wear * 4)) };
}

// Area excludes open courts, parking and stair space. Each tenant first
// gets a proposal. Only a client with the measured wall openings, landings
// and play capsule can decide which additional rooms actually fit.
export function floorWings(brief, area, level) {
  if (brief.radial || !Number.isFinite(area) || area < 144) return [];
  const { seed, density, wealth, activity, people, rural, riser } = brief;
  const count = Math.min(4, 1 + Math.floor((area - 144) / 88));
  const subdivision = !rural && area >= 210 && (level > 0 || brief.use === 'apartments') &&
    (density > .78 || roll(seed, 971) < .26 + density * .49 - wealth * .18);
  const extra = [];
  const hobbies = { music: 'musicRoom', reading: 'libraryRoom', collecting: 'libraryRoom',
    writing: 'privateStudy', study: 'privateStudy', photography: 'privateStudy' };
  for (let i = 0; i < count; i++) {
    const key = hashInt(seed ^ Math.imul(0x1c594df3, i + 1));
    const split = subdivision && (i === 0 || i === 2 && area >= 365 && roll(key, 1) < density);
    const guest = 'guestRoom';
    const options = [guest, people > 2 || rural ? guest : 'den', 'privateStudy', 'libraryRoom',
      wealth > .6 ? 'musicRoom' : 'den'];
    const used = new Set(extra.map(w => w.role));
    const preferred = hobbies[activity];
    const role = split ? 'studioApartment' :
      preferred && !used.has(preferred) ? preferred :
        pick(options.filter(r => !used.has(r)), key, 4) || guest;
    extra.push({ role, seed: key, side: (i % 2 ? -1 : 1) * (riser > 0 ? 1 : -1) });
  }
  return extra;
}

// Frame dimensions are metres. A pocket takes its full travel in the
// completed return, with space for the rear stop. A short run needs two
// staggered tracks. Keep both recessed pulls in front of the split jamb.
export function pocketEntry(brief, role, pier, opening, material) {
  if (!brief || brief.radial || !Number.isFinite(pier) || !Number.isFinite(opening) ||
      opening < 1.18 || opening > 1.38 || material === 'glass' ||
      !['studioApartment', 'guestRoom', 'bedroom', 'bathroom', 'treatment', 'privateStudy',
        'musicRoom', 'fitting'].includes(role)) return null;
  const clear = opening - .116, reveal = .168, width = clear + .024;
  const travel = clear + .012 - reveal, leaves = pier >= travel + .057 ? 1 : 2;
  const pocket = travel / leaves + .057;
  if (pocket > pier) return null;
  const { craft, seed, wealth, fittingsYear, wet, coast } = brief;
  const finish = role === 'treatment' ? 'clinical' : role === 'bathroom' ? 'wet' :
    craft === 'tatami' || craft === 'lattice' ? 'lattice' :
      fittingsYear < 1975 || craft === 'log' || craft === 'carved' ? 'fielded' :
        wealth > .55 && roll(seed, 172) < .75 ? 'walnut' : 'paint';
  return { finish, leaves, pocket, width, travel, reveal, handle: role === 'treatment' ? 1.03 : 1.006,
    steel: coast || wet > .66 || role === 'treatment' || role === 'bathroom' || fittingsYear > 1990,
    tone: Math.floor(roll(seed, 173) * 4) };
}
