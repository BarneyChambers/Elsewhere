// The graph is much larger than the executable subset. Give every node an
// explicit row. An implemented child never promotes its parent or siblings.
import { writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import { FABRIC_VERSION, fabricCatalog, roundCatalog, fabricConcepts } from '../src/fabric.js';
import { roofDetailCatalog } from '../src/roof-details.js';
import { roofLifeCatalog } from '../src/roof-life.js';
import { INSTALLATION_VERSION, installationCatalog } from '../src/installation.js';
import { STAIR_VERSION, stairCatalog } from '../src/stair-concepts.js';
import { masonryCatalog } from '../src/masonry.js';
import { courtCatalog } from '../src/courts.js';
import { rainCatalog } from '../src/rain.js';
import { entranceCatalog } from '../src/entrance.js';
import { readArchive, studyParcel } from './fabric-lab.mjs';

const facets = {
  ...fabricCatalog, round: roundCatalog, masonry: masonryCatalog,
  detail: roofDetailCatalog, terrace: roofLifeCatalog, stair: stairCatalog, court: courtCatalog, rain: rainCatalog,
  entrance: entranceCatalog, installed: installationCatalog
};
const routes = {
  tradition: ['aat-styles#districtBays', 'architecture-integration'],
  roof: ['aat-roofs#drawAatRoof', 'aat-roofs'],
  wall: ['buildings#building', 'architecture-integration'],
  cover: ['buildings#building', 'architecture-integration'],
  type: ['buildings#building', 'architecture-integration'],
  foundation: ['aat-foundations#footing', 'architecture-integration'],
  structure: ['aat-facades#articulateFacade', 'aat-facades'],
  outlet: ['aat-foundations#roofOutlet', 'architecture-integration'],
  plan: ['aat-layouts#orientHome', 'aat-interiors'],
  round: ['aat-round#roundFrame', 'aat-round'],
  masonry: ['aat-masonry#masonryCourses', 'aat-masonry'],
  court: ['aat-courts#enclosedCourt', 'aat-courts'],
  rain: ['aat-rain#rainDetail', 'aat-rain'],
  entrance: ['aat-entrance#entranceDetail', 'aat-entrance'],
  detail: ['aat-roofs#drawAatRoof', 'aat-roofs'],
  terrace: ['aat-terraces#drawTerrace', 'aat-terraces']
};
const stairs = {
  'stairs#stairMesh': 'stairs staircase stairway stairwell landing halfTurn halfpace dogleg openNewel straight quarterpace doubleReturn',
  'stair-parts#flight': 'flight step riser tread nosing flier stone spandrel carpet runner rods flying hanging',
  'stair-timber#timberFrame': 'string openString apron faceString wallString',
  'stair-timber#carriage': 'carriage',
  'stair-turret#turretStep': 'turret',
  'stair-turn#turningFlight': 'quarterTurn',
  'stair-timber#starter': 'bullnose commode',
  'stair-rails#guardFlight': 'handrail bracket baluster cap collar newel landingNewel newelStairs railing drop railBolt newelBolt geometrical',
  'stair-landing#landingLight': 'wallLamp sconce',
  'stair-casework#stoneRecess': 'niche pilaster impost',
  'stair-casework#arcade': 'voussoir spandrelWall',
  'stair-wind#spiral': 'threeQuarter spiral solidNewel winder wreath'
};
const installations = {
  'gallery#galleryStructure': 'gallery opening guard balustrade baluster handrail',
  'gallery#galleryLights': 'bulb',
  'common-hall#commonHall': 'corridor entranceHall',
  'common-hall#letterBoxes': 'mailbox',
  'common-hall#bulletinBoard': 'bulletinBoard',
  'hall-storage#hallStand': 'hallStand',
  'hall-storage#umbrellaStand': 'umbrellaStand',
  'hall-storage#coatTree': 'coatTree',
  'common-hall#dado': 'wainscot',
  'common-hall#wetServices': 'plumbingPipe pipeFitting',
  'common-hall#airer': 'dryingRack',
  'bedchamber#bunk': 'bunkBed',
  'pocket-panels#viewer': 'peephole',
  'partitions#partitions': 'partition divider files bedroom bathroom threshold',
  'pocket-panels#pocketLeaf': 'slidingDoor pocketDoor recessedPull',
  'pocket-panels#doorTrack': 'doorTrack',
  'interior#roomBatch': 'curtain refrigerator curtainRod baseboard suite apartment studioApartment den libraryRoom musicRoom privateStudy guestRoom',
  'ceiling#studioCeiling': 'beam fan',
  'ceiling#officeCeiling': 'blinds fluorescent wallClock',
  'room-style#layFloor': 'tileFloor',
  'room-style#floorTextiles': 'rug doormat',
  'interior-services#interiorLights': 'switch pendant ceilingFixture',
  'bedchamber#bedchamber': 'bed nightTable futon tableLamp lampShade pillow',
  'interior-fixtures#drawFitting': 'toilet basin bathroomSink medicineCabinet',
  'bath-linen#bathLinen': 'towelBar handTowel bathroomHook bathTowel bathMat',
  'shower-fitting#showerFitting': 'shower showerHead showerBath',
  'shower-fitting#curtain': 'showerCurtain curtainRing',
  'shower-fitting#drain': 'drainCover',
  'shower-fitting#tub': 'bathtub',
  'kitchen#kitchen': 'kitchen kitchenCabinet counterTop sink faucet hood oven stool dishTowel cuttingBoard kettle saucepan dishRack coffeeMaker kitchenette',
  'sitting-room#sittingRoom': 'wardrobe cabinet table diningTable diningChair chair armchair sofa coffeeTable floorLamp radiator bench throwPillow',
  'fitting-tools#mug': 'mug',
  'collections#tvUnit': 'television console',
  'collections#controller': 'controller',
  'collections#speaker': 'speaker',
  'collections#acoustic': 'guitar',
  'collections#shelving': 'bookcase recordPlayer record recordSleeve',
  'collections#gallery': 'pictureFrame poster',
  'workstations#workstation': 'desk monitor officeChair deskLamp typewriter keyboard mouse',
  'desk-objects#officeKit': 'phone printer binder paperTray pencil deskFan',
  'desk-objects#studioKit': 'headphones microphone amplifier',
  'service-fittings#serviceFitting': 'locker board counter workbench barstool'
};
const main = new Set(['flat', 'gabled', 'hipped', 'half-hipped', 'pyramidal']);
function binding(facet, key) {
  if (facet === 'installed' || facet === 'stair') {
    const table = facet === 'stair' ? stairs : installations;
    const matches = Object.keys(table).filter(path => table[path].split(' ').includes(key));
    if (matches.length !== 1) throw Error('Expected one fitting renderer for ' + key);
    const [file, fn] = matches[0].split('#');
    if (facet === 'stair') return {
      selector: 'stair.' + key, geometry: 'src/' + file + '.js#' + fn,
      test: 'tests/stair-construction.test.mjs', example: 'tests/stair-witnesses.json#' + key
    };
    return { selector: facet + '.' + key, geometry: 'src/' + file + '.js#' + fn,
      test: 'tests/installed-geometry.test.mjs', example: 'tests/installation-witnesses.json#' + key };
  }
  let [generator, test] = routes[facet] || routes.structure;
  if (facet === 'roof' && main.has(key)) generator = 'buildings#building';
  if (facet === 'tradition' && key === 'mongol') [generator, test] = routes.round;
  if (facet === 'type' && (key === 'riad' || key === 'haveli')) [generator, test] = routes.court;
  if (facet === 'entrance' && Object.keys(entranceCatalog).indexOf(key) < Object.keys(entranceCatalog).indexOf('frame'))
    generator = 'aat-entrance#entranceLeaf';
  const [file, fn] = generator.split('#');
  return { selector: facet + '.' + key, geometry: 'src/' + file + '.js#' + fn, test: 'tests/' + test + '.test.mjs' };
}

export function coverage() {
  const ontology = readArchive('ontology'), evidence = readArchive('evidence');
  const bindings = new Map(), local = [];
  for (const [facet, values] of Object.entries(facets)) {
    for (const [key, id] of Object.entries(values)) {
      if (id === '-') continue;
      const route = binding(facet, key);
      if (typeof id === 'string') {
        local.push({ id, ...route });
        continue;
      }
      const k = String(id);
      if (!bindings.has(k)) bindings.set(k, []);
      bindings.get(k).push(route);
    }
  }
  // A witness demonstrates eligibility in the shared grammar. Attachment
  // can still be suppressed at runtime by a neighbour, door or garage.
  const witnesses = new Map();
  for (let seed = 0; seed < 4096; seed++) {
    const { design } = studyParcel(seed);
    for (const id of fabricConcepts(design)) if (!witnesses.has(id)) witnesses.set(id, seed);
  }
  const rows = {}, counts = {};
  for (const c of ontology.concepts) {
    const generators = bindings.get(c.id) ?? [];
    const status = generators.length ? 'implemented' : !c.selected ? 'outside-review'
      : c.kind !== 'concept' ? 'group' : 'unimplemented';
    const row = rows[c.id] = {
      status, hasDefinition: !!c.definition, evidence: evidence.byAat[c.id] ?? [], generators,
      tests: generators.length ? ['tests/fabric.test.js', 'Elsewhere-3D/tests/architecture-integration.test.mjs'] : []
    };
    if (generators.length) {
      if (!c.selected) throw Error('Missing review root for ' + c.id);
      if (witnesses.has(c.id)) row.parcelSeed = witnesses.get(c.id);
      else if (!generators.every(g => /^(stair|installed)\./.test(g.selector))) throw Error('No grammar witness for ' + c.id);
      row.notes = 'Architecture.md';
      if (generators.some(g => g.selector.startsWith('stair.'))) {
        row.tests.push('tests/stair-construction.test.js', 'Elsewhere-3D/tests/stair-construction.test.mjs');
        row.notes = 'Stairs.md';
      }
      if (generators.some(g => g.selector.startsWith('installed.'))) {
        row.tests.push('tests/dwellings.test.js', 'Elsewhere-3D/tests/installed-geometry.test.mjs');
        row.placement = 'Installed-interiors.md';
        if (generators.some(g => /^src\/(shower-fitting|bath-linen)\.js/.test(g.geometry)))
          row.tests.push('Elsewhere-3D/tests/shower.test.mjs');
      }
    }
    counts[status] = (counts[status] ?? 0) + 1;
    bindings.delete(c.id);
  }
  if (bindings.size) throw Error('Unknown AAT identifiers ' + [...bindings.keys()].join(', '));
  const digest = createHash('sha256').update(JSON.stringify([facets, INSTALLATION_VERSION, installations, STAIR_VERSION, stairs])).digest('hex');
  return { version: FABRIC_VERSION, stairVersion: STAIR_VERSION, installationVersion: INSTALLATION_VERSION, digest, date: ontology.source.consulted, roots: ontology.roots, counts, local, rows };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const path = new URL('../architecture/coverage.json.gz', import.meta.url), data = coverage();
  if (process.argv.includes('--write')) writeFileSync(path, gzipSync(JSON.stringify(data), { level: 9 }));
  else if (JSON.stringify(readArchive('coverage')) !== JSON.stringify(data))
    throw Error('Stale architecture coverage. Run node tools/fabric-coverage.mjs --write and review the diff.');
  console.log(data.counts, data.digest);
}
