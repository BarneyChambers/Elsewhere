import test from 'node:test';
import assert from 'node:assert/strict';
import { World, extract, toGeoJSON, toOSM } from '../src/index.js';
import { avenueNumbering, frontageAddress } from '../src/addresses.js';
import { centerBox, centroid, inside } from '../src/math.js';

test('grid numbers progress on both arms without letters, duplicate pairs or a restart at a crop', () => {
  const datum = { origin: [100, 200], u: [0.6, 0.8] };
  const seen = new Set();
  for (const sign of [-1, 1]) {
    for (const side of [-1, 1]) {
      let last = 0;
      for (let i = 0; i < 200; i++) {
        const d = sign * (2.8 + i * 5.9);
        const value = frontageAddress([100 + d * 0.6, 200 + d * 0.8], { numbering: datum }, [
          -0.8 * side,
          0.6 * side
        ]);
        assert.match(value, /^[1-9]\d*$/);
        assert.equal(+value % 2, side === 1 ? 1 : 0);
        assert.ok(+value > last);
        assert.ok(!seen.has(value));
        seen.add(value);
        last = +value;
      }
    }
  }
});

test('Suka Utara house numbers are numeric and agree across street, search and export views', () => {
  const p = [-18216, 327378],
    seed = 'Survey-8dfade37',
    w = new World(seed);
  const m = 100000 / 2 ** 18.87,
    box = centerBox(p, 640 * m, 377.5 * m);
  const fs = w.query(box, 18);
  const no = f => f.tags['addr:housenumber'];
  const buildings = fs.filter(f => f.tags.building && no(f) && inside(centroid(f.p), box));
  assert.ok(buildings.length > 170);
  const addresses = buildings.map(f => {
    assert.match(no(f), /^[1-9]\d*$/);
    return [f.tags['addr:city'], f.tags['addr:street'], no(f)].join('/');
  });
  assert.equal(new Set(addresses).size, buildings.length);
  const expected = new Map(buildings.map(f => [f.id, no(f)]));
  const crop = centerBox(p, 60);
  const part = new World(seed).query(crop, 17);
  // The query includes bounding boxes that only touch a corner of the
  // crop. Give the export room to retain the complete footprints.
  const data = extract(w, centerBox(p, 135));
  const geo = new Map(toGeoJSON(data).features.map(f => [f.id, f.properties]));
  const shared = part.filter(f => expected.has(f.id));
  assert.ok(shared.length > 25);
  for (const f of shared) {
    assert.equal(no(f), expected.get(f.id));
    assert.equal(geo.get(f.id)['addr:housenumber'], no(f));
  }
  const venue = part.find(f => f.id.endsWith('/business') && no(f));
  const near = w.nearby(venue.p[0], venue.tags.name, { radius: 40 }).find(r => r.id === venue.id);
  assert.equal(no(near.feature), no(venue));
  assert.equal(no(venue), expected.get(venue.id.slice(0, -9)));
});

test('regional numbering starts at the local end and follows bends past intermediate towns', () => {
  const path = [
    [0, 0],
    [60000, 0],
    [60000, 25000]
  ];
  const road = { p: path, from: 'a', to: 'b' };
  const a = { id: 'a', p: [-12, 0] },
    b = { id: 'b', p: [60000, 25024] },
    station = { id: 'c', p: [60000, 10000] };
  const nearB = [60000, 24986];
  assert.equal(frontageAddress([14, 0], road, [0, 1], a), '5');
  assert.equal(frontageAddress(nearB, road, [1, 0], b), '5');
  const reverse = { p: path.slice().reverse(), from: 'b', to: 'a' };
  assert.equal(frontageAddress(nearB, reverse, [1, 0], b), '5');
  assert.equal(frontageAddress(nearB, road, [-1, 0], b), '6');
  const values = [];
  for (const d of [-14, 14])
    for (const sign of [-1, 1]) values.push(frontageAddress([60000, 10000 + d], road, [sign, 0], station));
  assert.equal(new Set(values).size, 4);
  assert.ok(values.every(value => +value < 20));
  assert.equal(frontageAddress([60000, 14], road, [-1, 0], a), String(Math.floor(60014 / 5.75) * 2 + 1));
});

test('regional addresses agree in four towns, independent queries and exports', () => {
  for (const [seed, p, id, number] of [
    // The wider contour block has a shorter row. Both original points
    // must still find 90 and 92 on the same regional route.
    ['Survey-986148f6', [12643351, 5495194], 'p0/237/103/b16yq5nw~bba/lot0-2', '90'],
    ['Survey-986148f6', [12643348, 5495186], 'p0/237/103/b16yq5nw~bba/lot0-1', '92'],
    ['Survey-10e39129', [-549, -1067], 'p0/0/0/ward/4i~baaaa/lot1-4', '39'],
    ['Survey-a87bd493', [-10253143, -16990811], 'p0/-192/-318/bxdf3hd~baaababb/lot0-6', '6'],
    ['Halcyon', [-542, -967], 'p0/0/0/ward/2v~ba/lot1-1', '13']
  ]) {
    const w = new World(seed),
      box = centerBox(p, 55);
    const fresh = w.query(centerBox(p, 3), 17).find(f => f.id === id);
    const no = f => f.tags['addr:housenumber'];
    assert.equal(no(fresh), number);
    if (seed === 'Survey-986148f6') assert.equal(fresh.tags['addr:street'], 'شارع رأس الندى الرئيسي');
    const full = w.query(centerBox(p, 310), 18);
    const found = full.find(f => f.id === id);
    assert.deepEqual(found, fresh);
    const pack = extract(w, box);
    const tags = toGeoJSON(pack).features.find(f => f.id === id).properties;
    assert.equal(tags['addr:housenumber'], number);
    assert.equal(tags['addr:street'], fresh.tags['addr:street']);
    assert.equal(tags['addr:city'], fresh.tags['addr:city']);
    assert.ok(toOSM(pack).includes('k="addr:housenumber" v="' + number + '"'));
    const venue = full.find(f => f.id === id + '/business');
    if (venue) {
      assert.equal(no(venue), number);
      const nearby = w.nearby(venue.p[0], venue.tags.name, { radius: 30 });
      assert.equal(no(nearby.find(r => r.id === venue.id).feature), number);
    }
  }
});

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
