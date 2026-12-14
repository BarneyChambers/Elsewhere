import test from 'node:test';
import assert from 'node:assert/strict';
import { World, extract, toGeoJSON, toOSM } from '../src/index.js';
import { avenueNumbering, frontageAddress } from '../src/addresses.js';
import { centerBox } from '../src/math.js';

test('avenue numbers follow a bend, keep side parity and survive a split before the origin', () => {
  const path = [
      [-42000, 0],
      [0, 0],
      [100, 0],
      [100, 150]
    ],
    numbering = avenueNumbering(path, [0, 19]);
  const full = { p: path, numbering },
    fragment = { p: path.slice(2), numbering };
  assert.equal(numbering.zero, 42000);
  const n = (p, side, r = full) => frontageAddress(p, r, side);
  assert.equal(n([0, 0], [0, 1]), '1');
  assert.equal(n([14, 0], [0, -1]), '6');
  assert.equal(n([14, 0], [0, 1]), '5');
  assert.equal(n([-14, 0], [0, -1]), '6A');
  assert.equal(n([-14, 0], [0, 1]), '5A');
  assert.equal(n([100, 80], [-1, 0]), '63');
  assert.equal(n([100, 80], [-1, 0], fragment), '63');
  assert.equal(n([100, 80], [1, 0], fragment), '64');
});

test('Viale Dante agrees across local queries, nearby venues and synthetic exports', () => {
  const w = new World('Survey-6fa9cce3');
  const b = [-106, 77, 262, 295],
    addressed = f => f.tags['addr:street'] === 'Viale Dante';
  const all = w.query(b, 18).filter(addressed);
  const houses = all.filter(f => f.tags.building),
    no = f => f.tags['addr:housenumber'];
  assert.ok(houses.length >= 8);
  assert.equal(new Set(houses.map(no)).size, houses.length);
  for (const f of houses) assert.ok(Number.parseInt(no(f)) < 140);
  const forward = houses.filter(f => Number(no(f)) % 2 === 0).sort((a, b) => a.p[0][1] - b.p[0][1]);
  assert.ok(forward.length > 5);
  for (let i = 1; i < forward.length; i++) assert.ok(+no(forward[i]) > +no(forward[i - 1]));
  const full = new Map(all.map(f => [f.id, no(f)]));
  w.clear();
  for (const crop of [
    [-65, 77, 262, 295],
    [-106, 77, 50, 295]
  ]) {
    const part = w.query(crop, 17).filter(addressed);
    assert.ok(part.length > 2);
    for (const f of part) assert.equal(no(f), full.get(f.id));
  }
  const venue = all.find(f => f.tags.amenity === 'cafe') || all.find(f => f.id.endsWith('/business'));
  assert.ok(venue);
  const nearby = w.nearby(venue.p[0], venue.tags.amenity || venue.tags.shop || venue.tags.tourism, { radius: 50 });
  const match = nearby.find(q => q.id === venue.id);
  assert.ok(match);
  assert.equal(no(match.feature), no(venue));
  const block = extract(w, centerBox(venue.p[0], 95));
  const geo = toGeoJSON(block).features.find(f => f.id === venue.id);
  assert.equal(geo.properties['addr:housenumber'], no(venue));
  assert.equal(geo.properties['addr:street'], 'Viale Dante');
  const record = toOSM(block)
    .split('</node>')
    .find(s => s.includes('v="' + venue.tags.name + '"'));
  assert.ok(record?.includes('k="addr:housenumber" v="' + no(venue) + '"'));
});
