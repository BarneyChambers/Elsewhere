import test from 'node:test';
import assert from 'node:assert/strict';
import { World, extract, toGeoJSON, toOSM } from '../src/index.js';
import { centerBox } from '../src/math.js';
import { gridStreetName } from '../src/names.js';

test('adjacent street branches have distinct addresses in a clipped Portuguese ward', () => {
  const seed = 'Survey-22e0779f',
    centre = [2320, 6779],
    w = new World(seed);
  const lots = ['6-0', '4-0', '6-1', '4-1'].map(n => 'p0/0/0/ward/7m~bbaababa/lot' + n);
  const streets = ['p0/0/0/ward/7m~bbaabab/s', 'p0/0/0/ward/7m~bbaaba/s'];
  const box = centerBox(centre, 100),
    full = w.query(box, 18);
  const tags = new Map(full.map(f => [f.id, f.tags]));
  const names = streets.map(id => tags.get(id).name);
  assert.equal(names[1], 'Rua da Fonte');
  assert.notEqual(names[0], names[1]);
  const address = t => [t['addr:city'], t['addr:street'], t['addr:housenumber']].join(' ');
  assert.equal(new Set(lots.map(id => address(tags.get(id)))).size, 4);
  const geo = new Map(toGeoJSON(extract(w, box)).features.map(f => [f.id, f.properties]));
  const xml = toOSM(extract(w, box));
  const detail = new Map(new World(seed).query(centerBox(centre, 49), 19).map(f => [f.id, f.tags]));
  for (const [i, id] of lots.entries()) {
    assert.equal(tags.get(id)['addr:street'], names[i % 2]);
    assert.equal(address(tags.get(id)), address(geo.get(id)));
    assert.equal(address(tags.get(id)), address(detail.get(id)));
    assert.ok(xml.includes('k="addr:street" v="' + names[i % 2] + '"'));
  }
  const hotel = w.nearby(centre, 'hotel', { radius: 90 }).find(r => r.id === lots[2] + '/business');
  assert.ok(hotel);
  assert.equal(address(hotel.feature.tags), address(tags.get(lots[2])));
  assert.equal(address(geo.get(hotel.id)), address(tags.get(lots[2])));
});

test('separate side streets in Åkerby do not share a pair of full addresses', () => {
  const seed = 'Survey-10e39129',
    p = [-1050, -460],
    box = centerBox(p, 155),
    prefix = 'p0/0/0/ward/41~';
  const w = new World(seed);
  const open = w.query(box, 18);
  const byId = new Map(open.map(f => [f.id, f.tags]));
  const geo = new Map(toGeoJSON(extract(w, box)).features.map(f => [f.id, f.properties]));
  const names = new Set();
  for (const [branch, doorA, doorB, x] of [
    ['aaabba', 'a/lot8-2', 'b/lot6-0', -1144],
    ['aabbbaa', 'a/lot5-1', 'b/lot5-1', -994]
  ]) {
    const street = byId.get(prefix + branch + '/s').name;
    names.add(street);
    const crop = new World(seed).query(centerBox([x, -460], 65), 17);
    for (const [lot, number] of [
      [doorA, '38'],
      [doorB, '19']
    ]) {
      const id = prefix + branch + lot;
      for (const tags of [byId.get(id), geo.get(id), crop.find(f => f.id === id)?.tags]) {
        assert.equal(tags['addr:street'], street);
        assert.equal(tags['addr:housenumber'], number);
      }
    }
  }
  assert.equal(names.size, 2);
});

test('grid street naming is independent of order, distant indices and previously visited districts', () => {
  const first = { seed: 45963, anchor: [122, -453] };
  const second = { seed: first.seed, anchor: [...first.anchor] };
  const keys = [];
  for (let i = -24; i < 24; i++) keys.push('h' + i, 'v' + i);
  for (const language of [4, 9, 12]) {
    const lookup = (grid, k) => gridStreetName(language, grid, k);
    const list = keys.map(k => lookup(first, k));
    assert.equal(new Set(list).size, list.length);
    assert.equal(lookup(first, 'v738'), lookup(second, 'v738'));
    assert.deepEqual(
      keys
        .slice()
        .reverse()
        .map(k => lookup(second, k))
        .reverse(),
      list
    );
  }
});

test('continuous grid fragments keep a shared street name and numbering line', () => {
  const fs = new World('Survey-5e84131d').query(centerBox([5423, 291], 780), 16, { roadsOnly: true });
  const groups = new Map();
  for (const f of fs) {
    if (!f.numbering?.u || !f.tags.name) continue;
    const [x, y] = f.numbering.u,
      [a, b] = f.p[0];
    const k = [...f.numbering.origin, x, y, Math.round(-a * y + b * x)].join('/');
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(f.tags.name);
  }
  const repeated = [...groups.values()].filter(list => list.length >= 3);
  assert.ok(repeated.length > 4);
  for (const group of repeated) assert.equal(new Set(group).size, 1);
});
