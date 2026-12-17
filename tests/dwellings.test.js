import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as atlas from '../src/index.js';
import { centerBox } from '../src/math.js';
import { displayQuery, visibleBuildings } from '../src/display.js';
import { studyParcel } from '../tools/fabric-lab.mjs';

test('each inhabited lot retains its household requirements through compact map transport and regeneration', () => {
  const area = centerBox([363, -407], 195), source = new atlas.World('Unbound');
  const lots = source.query(area, 19).filter(f => f.tags['elsewhere:dwelling']);
  assert(lots.length > 12, 'no household records on the real street');
  const packet = displayQuery(new atlas.World('Unbound'), area, 15);
  const map = new Map([...visibleBuildings(packet.houses), ...packet.fs].map(f => [f.id, f]));
  const households = new Set();
  let neighbours = 0;
  for (const f of lots) {
    const base = atlas.householdBrief(f.tags);
    assert.deepEqual(atlas.householdBrief(map.get(f.id).tags), base);
    assert(base.people > 0 && base.year <= 2025);
    households.add(base.seed);
    if (Number(f.tags['building:levels']) > 1) {
      const above = atlas.householdBrief(f.tags, 1);
      assert.equal(above.riser, base.riser);
      assert.equal(above.year, base.year);
      assert.notEqual(above.seed, base.seed);
      neighbours++;
    }
  }
  assert(neighbours && households.size > lots.length * .95);
  const ger = studyParcel(104);
  assert.equal(atlas.householdBrief(ger.f.tags).craft, 'felt');
  assert.throws(() => atlas.householdBrief({'elsewhere:dwelling': '99/0/0'}), /Unsupported/);
});

test('offices and converted properties share the floor service contract with homes', () => {
  for (const use of ['commercial', 'retail', 'apartments']) {
    const { f } = studyParcel(77, { use, levels: 4 });
    const brief = atlas.householdBrief(f.tags);
    assert.equal(brief.use, use);
    for (const level of [1, 2, 3]) {
      const next = atlas.householdBrief(f.tags, level);
      assert.equal(next.riser, brief.riser);
      assert.equal(next.year, brief.year);
      assert.notEqual(next.seed, brief.seed);
    }
  }
});

test('the installed geometry contract rejects empty witnesses and does not infer fittings from hobbies', () => {
  assert.equal(atlas.INSTALLATION_VERSION, 2);
  assert.equal(atlas.installationCatalog.gallery, 300004031);
  assert.equal(atlas.installationCatalog.basin, 300052632);
  assert.throws(() => atlas.installationRecord('music', 0, 485));
  assert.throws(() => atlas.installationRecord('guitar', 16, 16));
  assert.throws(() => atlas.installationRecord('table', -1, 87));
  assert.throws(() => atlas.installationRecord('toString', 0, 3));
  assert.deepEqual(atlas.installationRecord('desk', 11, 75), {
    selector: 'installed.desk', id: '300039338', first: 11, count: 64
  });
});

test('a paired gallery requires an upper residential conversion with a real roof storey', () => {
  let seen = 0;
  for (let i = 0; i < 280; i++) {
    const { f } = studyParcel(i, { levels: 4, use: 'apartments' });
    if (!f.tags['elsewhere:dwelling']) continue;
    assert.equal(atlas.galleryLevel(f.tags, 2), null);
    const lower = atlas.householdBrief(f.tags, 2);
    const level = atlas.galleryLevel(f.tags, 4);
    assert.equal(level, lower.conversion && !lower.radial ? 2 : null);
    if (level) seen++;
  }
  assert(seen > 0 && seen < 280);
});

test('the office installation composes bounded period-appropriate desks on independent streams', () => {
  const kits = new Set(), left = new Set(), right = new Set();
  for (let i = 0; i < 512; i++) {
    const brief = atlas.householdBrief(studyParcel(i, { use: 'commercial' }).f.tags);
    const kit = atlas.officeStation(brief, 1.74, 3);
    assert.deepEqual(atlas.officeStation(brief, 1.74, 3), kit);
    assert.notEqual(kit.seed, atlas.officeStation(brief, 1.74, 4).seed);
    assert.equal(atlas.officeStation({ ...brief, fittingsYear: 1960 }, 1.74, 3).machine, 'typewriter');
    assert.equal(atlas.officeStation({ ...brief, fittingsYear: 2020 }, 1.74, 3).machine, 'flat');
    assert.notEqual(atlas.officeStation(brief, 1.54, 3).left, 'printer');
    if (kit.machine === 'typewriter') assert.notEqual(kit.left, 'printer');
    if (kit.right === 'fan') assert(brief.heat > .38);
    kits.add([kit.machine, kit.left, kit.right, kit.pinned].join('/'));
    left.add(kit.left); right.add(kit.right);
  }
  assert(kits.size > 32);
  for (const name of ['trays', 'printer', 'binders', 'reports']) assert(left.has(name), name);
  for (const name of ['phone', 'fan', 'pencils', 'cup']) assert(right.has(name), name);
});

test('large floors request separate rooms by household and available space without changing the base record', () => {
  const rooms = new Set();
  for (let seed = 0; seed < 512; seed++) {
    const b = atlas.householdBrief(studyParcel(seed, { use: 'apartments' }).f.tags, 2);
    const before = JSON.stringify(b);
    assert.deepEqual(atlas.floorWings(b, 72, 2), []);
    assert.deepEqual(atlas.floorWings({ ...b, radial: true }, 487, 2), []);
    const extra = atlas.floorWings(b, 480, 2);
    assert.deepEqual(extra, atlas.floorWings(b, 480, 2));
    assert.equal(JSON.stringify(b), before);
    assert.ok(extra.length >= 2 && extra.length <= 4);
    assert.equal(new Set(extra.map(w => w.seed)).size, extra.length);
    for (const wing of extra) {
      rooms.add(wing.role);
      assert.ok(atlas.installationCatalog[wing.role]);
      assert.ok(wing.side === 1 || wing.side === -1);
    }
    const shared = { ...b, density: .95, wealth: .24, rural: false };
    assert.equal(atlas.floorWings(shared, 410, 2)[0].role, 'studioApartment');
    assert.ok(!atlas.floorWings({ ...shared, rural: true }, 380, 0).some(w => w.role === 'studioApartment'));
  }
  for (const key of ['den', 'privateStudy', 'musicRoom', 'libraryRoom', 'guestRoom', 'studioApartment'])
    assert.ok(rooms.has(key), key);
});

test('a stack of apartments shares its service wall and circulation, not its occupants', () => {
  const types = new Set(), jobs = new Set(), finishes = new Set(), spans = new Set();
  for (let seed = 41; seed < 115; seed++) {
    const { f } = studyParcel(seed, { use: 'apartments', levels: 5, width: 21, depth: 17,
      context: { density: .88, wealth: .49, rural: false, year: 1982 } });
    const plan = atlas.apartmentBlock(f.tags, 5);
    if (!plan) continue;
    assert.equal(plan.version, atlas.APARTMENT_VERSION);
    assert.deepEqual(atlas.apartmentBlock(structuredClone(f.tags), 5), plan);
    assert.ok(plan.clear >= 1.5 && plan.clear <= 2.4);
    assert.ok(['hallStand', 'umbrellaStand', 'coatTree'].includes(plan.reception));
    const climate = atlas.householdBrief(f.tags);
    if (climate.wet > .72) assert.equal(plan.reception, 'umbrellaStand');
    if (climate.heat < .29 && climate.wet <= .72) assert.equal(plan.reception, 'hallStand');
    spans.add(Math.round(plan.clear * 100));
    const flat = (level, slot, w = 7.9, d = 7.2) =>
      atlas.flatBrief(plan, atlas.householdBrief(f.tags, level), slot, w, d);
    assert.equal(flat(2, 'east/0', 3.1), null);
    assert.equal(flat(2, 'east/0', NaN), null);
    const first = flat(1, 'east/0');
    assert.equal(flat(1, 'east/0', 6.1, 5.97).rooms, 1);
    assert.notEqual(first.seed, flat(1, 'east/2').seed);
    for (let level = 1; level <= 4; level++) {
      const home = flat(level, 'east/0');
      assert.deepEqual(home, flat(level, 'east/0'));
      assert.equal(home.stack, first.stack);
      assert.equal(home.rooms, first.rooms);
      assert.ok(home.people >= 1 && home.people <= home.rooms * 2);
      if (level > 1) assert.notEqual(home.seed, first.seed);
      types.add(home.rooms);
      jobs.add(home.activity);
      finishes.add(home.finish);
    }
    assert.notEqual(first.stack, flat(2, 'west/1').stack);
    assert.ok(atlas.pocketEntry(first, 'apartment', 2.56, 1.38, 'stud'));
  }
  assert.ok(spans.size >= 8 && jobs.size >= 8 && types.size >= 2 && finishes.size >= 3);
  for (const use of ['house', 'detached']) {
    const { f } = studyParcel(102, { use, levels: 4 });
    assert.equal(atlas.apartmentBlock(f.tags, 4), null);
  }
  assert.equal(atlas.apartmentBlock({}, 4), null);
});

test('pocket entries use the measured return, leaving a pull and clear opening on each side', () => {
  const brief = { seed: 73, wealth: .72, wear: .31, fittingsYear: 1983 };
  const labels = { slidingDoor: 300002855, pocketDoor: 300127735, recessedPull: 300078186, doorTrack: 300423610 };
  for (const [key, id] of Object.entries(labels)) assert.equal(atlas.installationCatalog[key], id);
  const design = (role, pier, material = 'stud') =>
    atlas.pocketEntry(brief, role, pier, 1.38, material);
  assert.equal(design('bathroom', .46), null);
  assert.equal(design('meeting', 2.4, 'glass'), null);
  assert.equal(design('studioApartment', Number.NaN), null);
  assert.equal(design('prep', 3.4), null);
  const finishes = new Set();
  for (const [role, pier, count] of [['studioApartment', 3.9, 1], ['treatment', 2.5, 1],
    ['bathroom', .83, 2], ['bedroom', 1.77, 1]]) {
    const a = design(role, pier);
    assert.deepEqual(a, design(role, pier));
    assert.equal(a.leaves, count);
    assert(a.pocket <= pier);
    assert(a.travel > 1 && a.travel <= a.pocket * count);
    assert(a.handle > .9 && a.handle < 1.2);
    assert(a.reveal >= .14);
    finishes.add(a.finish);
  }
  assert(finishes.size >= 3);
});

test('an apartment fit-out distinguishes circulation, fittings and services by AAT ID', () => {
  const expected = {
    corridor: 300004294, entranceHall: 300004263, mailbox: 300003853, wainscot: 300002691,
    threshold: 300002800, peephole: 300003036, plumbingPipe: 300430511, pipeFitting: 300375079,
    bunkBed: 300038704, dryingRack: 300435395,
    bulletinBoard: 300266704, hallStand: 300079639, coatTree: 300375675, umbrellaStand: 300039852
  };
  for (const [key, id] of Object.entries(expected)) {
    assert.deepEqual(atlas.installationRecord(key, 21, 27),
      { selector: 'installed.' + key, id: String(id), first: 21, count: 6 });
  }
});

test('wet rooms, screened stalls and shower baths have distinct fittings and measured envelopes', () => {
  const keys = {
    bathtub: 300052625, showerBath: 300255978, drainCover: 300423694, showerHead: 300375078,
    showerCurtain: 300203998, curtainRing: 300375238, medicineCabinet: 300427338,
    towelBar: 300172736, handTowel: 300426959, bathroomHook: 300077940,
    bathTowel: 300216634, bathMat: 300420859, bathroomSink: 300420872
  };
  for (const [key, id] of Object.entries(keys)) {
    assert.equal(atlas.installationCatalog[key], id);
    assert.equal(atlas.installationRecord(key, 7, 10).id, String(id));
  }
  const surfaces = new Set(), types = new Set();
  let cold = 0, warm = 0;
  for (let seed = 0; seed < 2048; seed++) {
    const b = { seed, fittingsYear: 1956 + seed % 70, heat: .18, people: 4, wealth: .63, wet: .47 };
    const fit = atlas.washroomFit(b, .878, 1.20);
    assert.deepEqual(atlas.washroomFit(b, .878, 1.20), fit);
    assert.equal(atlas.washroomFit(b, .85, .92).kind, 'level');
    assert.equal(atlas.washroomFit(b, .878, 1.19).kind, 'stall');
    assert.equal(atlas.washroomFit(b, .878, 1.20, true).kind, 'stall');
    assert.equal(atlas.washroomFit(b, .518, 1.20), null);
    assert.equal(atlas.washroomFit(b, .85, NaN), null);
    types.add(fit.kind);
    surfaces.add(fit.metal);
    if (fit.kind === 'bath') cold++;
    if (atlas.washroomFit({ ...b, heat: .86 }, .878, 1.20).kind === 'bath') warm++;
  }
  assert.deepEqual(types, new Set(['stall', 'bath']));
  assert.deepEqual(surfaces, new Set(['nickel', 'bronze', 'black']));
  assert(warm > 80 && cold > warm + 210 && cold < 1200);
});
