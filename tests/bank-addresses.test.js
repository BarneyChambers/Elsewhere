import test from 'node:test';
import assert from 'node:assert/strict';
import { World, extract, metersPerPixel, toGeoJSON, toOSM } from '../src/index.js';
import { centerBox } from '../src/math.js';
import { avenueNumbering } from '../src/addresses.js';

test('both riverbanks number frontages from the city centre across developed sections', () => {
  const seed = 'Survey-5a47af32',
    w = new World(seed),
    m = metersPerPixel(17.09);
  const centre = [1087, 2501];
  const fs = w.query(centerBox(centre, 640 * m, 377.5 * m), 18);
  const banks = fs.filter(f => f.bank);
  assert.deepEqual(new Set(banks.map(f => f.bank)), new Set([-1, 1]));
  const no = f => f.tags['addr:housenumber'];
  const view = new Map();
  for (const f of banks) {
    assert.equal(f.numbering.zero, avenueNumbering(f.numbering.path, w.home.p).zero);
    assert.ok(f.numbering.path.length > f.p.length);
    const houses = fs.filter(g => g.tags.building && g.tags['addr:street'] === f.tags.name);
    assert.ok(houses.length > 12);
    assert.equal(new Set(houses.map(no)).size, houses.length);
    for (const g of houses) {
      assert.ok(no(g).endsWith('A') && Number.parseInt(no(g)) < 1000);
      assert.equal(Number.parseInt(no(g)) % 2, f.bank === 1 ? 1 : 0);
    }
    for (const g of fs) if (g.tags['addr:street'] === f.tags.name) view.set(g.id, no(g));
  }
  const extended = new World(seed).query(centerBox(centre, 900), 17);
  assert.ok(extended.filter(f => f.bank === -1).length >= 2);
  for (const f of extended) {
    if (view.has(f.id)) assert.equal(no(f), view.get(f.id));
    if (f.bank) assert.deepEqual(f.numbering, banks.find(g => g.bank === f.bank).numbering);
  }
  const venue = fs.find(f => f.id.endsWith('/business') && view.has(f.id));
  assert.ok(venue);
  const near = w.nearby(venue.p[0], venue.tags.name, { radius: 45 }).find(q => q.id === venue.id);
  assert.equal(no(near.feature), no(venue));
  const data = extract(w, centerBox(venue.p[0], 70));
  const geo = toGeoJSON(data).features.find(g => g.id === venue.id);
  assert.equal(geo.properties['addr:housenumber'], no(venue));
  const record = toOSM(data)
    .split('</node>')
    .find(s => s.includes('v="' + venue.tags.name + '"'));
  assert.ok(record.includes('k="addr:housenumber" v="' + no(venue) + '"'));
});
