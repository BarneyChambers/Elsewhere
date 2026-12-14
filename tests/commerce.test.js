import test from 'node:test';
import assert from 'node:assert/strict';
import { World, metersPerPixel, extract, toGeoJSON, toOSM } from '../src/index.js';
import { centerBox, area } from '../src/math.js';
import { facilityName } from '../src/names.js';
import { categoryOf } from '../src/search.js';

test('a busy riverfront has shops and restaurants but only a few district services', () => {
  const w = new World('Survey-5a47af32'),
    m = metersPerPixel(17.09);
  const view = centerBox([1087, 2501], 640 * m, 377.5 * m);
  const fs = w.query(view, 17.09);
  const shops = fs.filter(f => f.id.endsWith('/business'));
  const count = type => shops.filter(f => f.tags.amenity === type).length;
  assert.ok(shops.length > 150);
  assert.ok(count('restaurant') >= 30 && count('cafe') >= 6);
  assert.ok(count('cafe') <= 35 && count('post_office') <= 2);
  assert.ok(count('pharmacy') >= 1 && count('pharmacy') <= 5);
  const buildings = new Map(fs.filter(f => f.tags.building).map(f => [f.id, f]));
  const allocated = new Set();
  for (const { id, tags } of shops) {
    const type = tags.amenity || tags.shop || tags.tourism;
    const required = { post_office: 65, pharmacy: 52, hotel: 112, supermarket: 310 }[type];
    if (!required) continue;
    const building = buildings.get(id.slice(0, -9));
    assert.ok(building && Math.abs(area(building.p)) >= required, id);
    if (type === 'pharmacy' || type === 'post_office') {
      const key = id.split('/lot')[0] + '/' + type;
      assert.ok(!allocated.has(key));
      allocated.add(key);
    }
  }
});

test('a post office survives window changes, search, levels of detail and both exports', () => {
  const seed = 'Survey-10d7022a',
    p = [670, 86];
  const world = new World(seed),
    box = centerBox(p, 90);
  const site = world.nearby(p, 'post offices', { radius: 100 })[0];
  assert.ok(site && site.name.endsWith(' Post Office'));
  for (const z of [14, 16, 18]) {
    const branch = new World(seed).query(centerBox(p, z === 16 ? 220 : 35), z).find(f => f.id === site.id);
    assert.equal(branch.tags.name, site.name);
    assert.equal(branch.tags.amenity, 'post_office');
    assert.deepEqual(branch.p[0], site.p);
  }
  const data = extract(world, box);
  assert.equal(toGeoJSON(data).features.find(f => f.id === site.id).properties.name, site.name);
  assert.ok(toOSM(data).includes('k="name" v="' + site.name + '"'));
});

test('the same category works with local post office names in every naming profile', () => {
  const labels = [
    'Bureau de poste',
    'Postfiliale',
    'Post Office',
    'Oficina de Correos',
    'Postombud',
    'Post Office',
    '郵便局',
    '邮局',
    'डाकघर',
    'مكتب بريد',
    'ডাকঘর',
    'Correios',
    'Kantor Pos',
    'ڈاک خانہ',
    'Почтовое отделение',
    'Postanesi',
    'Ufficio postale'
  ];
  for (const [i, label] of labels.entries()) {
    assert.ok(facilityName(i, 88, 'post_office', 'Town').includes(label));
    assert.equal(categoryOf(label), 'post_office');
  }
});
