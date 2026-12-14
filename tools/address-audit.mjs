// Count address reuse by different building footprints. A tenant point that
// repeats its building's address is expected and never adds to this count.
import { readFileSync } from 'node:fs';
import { World } from '../src/index.js';
import { centerBox, centroid, dist, inside } from '../src/math.js';

const round = Number(process.argv[2] || 3);
if (!Number.isSafeInteger(round) || round < 1) throw Error('Expected a review number');
const file = new URL('../docs/reviews/' + String(round).padStart(2, '0') + '/locations.json', import.meta.url);
const { picks } = JSON.parse(readFileSync(file, 'utf8'));
const centres = [
  'Halcyon',
  'barney',
  'Survey-5a47af32',
  'Survey-00af9e7b',
  'Survey-6fa9cce3',
  'Grid8',
  'Twelve',
  'Solace',
  'Quay',
  'Sol-188',
  'Beacon',
  'Bears',
  'Lisbon',
  'Malaga',
  'Glimmer',
  'Leaf-195',
  'Seine',
  'Mist 92',
  'Noon',
  'Navarre',
  'Sand',
  'Dover',
  'Bridge',
  'Ikebana',
  'Taurus'
];
const sites = [...picks.slice(3), ...centres.map(seed => ({ seed, x: 0, y: -165 }))];
const total = { buildings: 0, repeated: 0, near: 0, endsA: 0, over2000: 0 };
const windows = [];
for (const { seed, x, y, slug } of sites) {
  const world = new World(seed),
    box = centerBox([x, y], 950);
  const stats = { seed, slug, x, y, buildings: 0, repeated: 0, near: 0, endsA: 0, over2000: 0 };
  const addresses = new Map();
  for (const { tags, p } of world.query(box, 18)) {
    const number = tags['addr:housenumber'];
    if (!tags.building || !number) continue;
    const centre = centroid(p);
    if (!inside(centre, box)) continue;
    stats.buildings++;
    const key = [tags['addr:city'], tags['addr:street'], number].join('\t');
    let entries = addresses.get(key);
    if (!entries) addresses.set(key, (entries = []));
    if (entries.length) stats.repeated++;
    if (entries.some(q => dist(q, centre) < 200)) stats.near++;
    entries.push(centre);
    if (number.endsWith('A')) stats.endsA++;
    if (Number.parseInt(number, 10) > 2000) stats.over2000++;
  }
  windows.push(stats);
  for (const k of Object.keys(total)) total[k] += stats[k];
}
console.log(JSON.stringify({ round, sideMetres: 1900, total, windows }, null, 2));
