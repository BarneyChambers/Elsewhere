import test from 'node:test';
import assert from 'node:assert/strict';
import { World, extract, toGeoJSON, toOSM } from '../src/index.js';
import { centerBox } from '../src/math.js';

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
