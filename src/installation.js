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
  workbench: 300161823, barstool: 300038422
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
