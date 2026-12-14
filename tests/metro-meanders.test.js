import test from 'node:test';
import assert from 'node:assert/strict';
import { World, route, extract, toOSM } from '../src/index.js';
import {
  bounds,
  centerBox,
  contains,
  dist,
  hits,
  overlaps,
  length,
  along,
  pad,
  key,
  segDist2
} from '../src/math.js';
import { rivers } from '../src/drainage.js';
import { metroLayout, metroLandmarks } from '../src/metro.js';

test('a river detour does not renumber unrelated wards when it splits or removes a face', () => {
  // Compare the same graph before and after moving its riverside connector.
  // Include a lost ward and a net gain so both ordinal shifts are exercised.
  for (const [seed, delta] of [
    ['Survey-22e0779f', -1],
    ['Survey-297319e3', 2]
  ]) {
    const w = new World(seed);
    const getWards = () => {
      metroLandmarks(w, w.home);
      const values = w.subdivisions.map.get(w.home.id).parcels;
      assert.equal(new Set(values.map(d => d.id)).size, values.length);
      return new Map(values.map(d => [JSON.stringify(d.face.ps), d.id]));
    };
    const actual = getWards();
    w.subdivisions.clear();
    const model = metroLayout(w, w.home);
    assert.ok(model.survey?.size);
    model.network = model.network.map(road => model.survey.get(road.id) ?? road);
    model.survey = null;
    const original = getWards();
    assert.equal(actual.size - original.size, delta);
    let unchanged = 0;
    for (const [outline, id] of actual) {
      if (!original.has(outline)) continue;
      assert.equal(id, original.get(outline));
      unchanged++;
    }
    assert.ok(unchanged > 700);
    assert.ok(unchanged < actual.size);
  }
});

const seed = 'Survey-60472282';
const prefix = 'p0/0/0/metro/connector/';
const opts = { mode: 'drive', maxSnap: 0.5, buffer: 210 };
for (const [s, link, river, distance] of [
  [seed, '0-197', '0/-1', 2646.89],
  ['Bend-29', '30-143', '0/-1', 2184.96]
])
  test('same-bank metro link ' + link + ' follows dry land through the meander', () => {
    const w = new World(s),
      id = prefix + link,
      road = w.cityNetwork(w.home, { roadsOnly: true }).find(f => f.id === id);
    assert.ok(Math.abs(length(road.p) - distance) < 0.01);
    const [a, b] = [road.p[0], road.p.at(-1)];
    const box = pad(bounds(road.p), 130);
    const ways = w.query(box, 17, { roadsOnly: true });
    assert.ok(!ways.some(f => f.source === id && f.tags.bridge));
    assert.deepEqual(ways.find(f => f.id === id).p, road.p);
    const water = rivers(w, box, 14),
      bank = water.find(f => f.id === 'river/' + river + '/banks');
    for (let d = 0; d < distance; d++) assert.ok(!contains(along(road.p, d), bank.p));
    const trips = [route(w, a, b, opts), route(w, b, a, opts), route(new World(s), a, b, opts)];
    for (const trip of trips) assert.ok(trip?.ways.includes(id) && Math.abs(trip.metres - distance) < 2);
    assert.ok(Math.abs(trips[0].metres - trips[1].metres) < 0.01);
    if (s === seed) {
      assert.deepEqual(a, [0, 0]);
      assert.ok(dist(b, [1840.551, -1780.689]) < 0.001);
      const over = ways.find(f => f.source === prefix + '0-190' && f.tags.bridge);
      assert.ok(Math.abs(length(over.p) - 130.184) < 0.01 && over.tags.layer === '1');
      const region = centerBox([1280, -970], 270),
        fs = new World(seed).query(region, 17);
      assert.deepEqual(fs.find(f => f.id === id).p, road.p);
      assert.deepEqual(fs.find(f => f.id === bank.id).p, bank.p);
      const buildings = fs.filter(g => g.tags.building && hits(g.box, road.box));
      assert.ok(buildings.length > 60);
      for (const g of buildings) {
        for (let i = 1; i < road.p.length; i++) {
          const p = road.p[i - 1],
            q = road.p[i];
          assert.ok(!overlaps([p, q], g.p), g.id);
          assert.ok(
            g.p.every(r => segDist2(r, p, q) > 5 ** 2),
            g.id
          );
        }
      }
    }
  });

for (const [s, id, metres] of [
  ['Bend-36', '148-183', 146.69],
  ['Survey-8d8afa50', '46-47', 194.106]
])
  test('opposite banks retain one passable bridge at ' + id, () => {
    const w = new World(s),
      link = prefix + id;
    const road = w.cityNetwork().find(f => f.id === link),
      box = pad(road.box, 120);
    const ways = w.query(box, 17, { roadsOnly: true }).filter(f => f.source === link);
    assert.equal(ways.length, 3);
    const deck = ways.find(f => f.tags.bridge);
    assert.equal(deck.tags.layer, '1');
    assert.ok(Math.abs(length(deck.p) - metres) < 0.02);
    const bank = rivers(w, box, 14).find(f => f.surface === 'river' && contains(along(deck.p, metres / 2), f.p));
    assert.ok(bank);
    for (const f of ways.filter(g => !g.tags.bridge)) {
      assert.ok(f.p.some(p => deck.p.some(q => key(p) === key(q))));
      assert.ok(f.p.every((p, i) => !i || !overlaps([f.p[i - 1], p], bank.p)));
    }
    const trip = route(w, road.p[0], road.p.at(-1), opts);
    assert.ok(trip?.ways.includes(deck.id));
    const slice = extract(w, centerBox(deck.p[0], 12), { zoom: 17 });
    const exported = slice.features.find(f => f.id === deck.id);
    assert.equal(exported.tags.bridge, 'yes');
    assert.equal(exported.tags.layer, '1');
    assert.ok(exported.p.some(p => key(p) === key(deck.p[0])));
    assert.ok(toOSM(slice).includes('k="bridge" v="yes"'));
  });
