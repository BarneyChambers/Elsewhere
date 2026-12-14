import test from 'node:test';
import assert from 'node:assert/strict';
import { World, metersPerPixel, extract, toOSM, toGeoJSON } from '../src/index.js';
import { displayQuery } from '../src/display.js';
import { facilityName } from '../src/names.js';
import { centerBox, inside } from '../src/math.js';

const suffixes = {
  hairdresser: '理发店',
  beauty: '美容院',
  optician: '眼镜店',
  laundry: '洗衣店',
  butcher: '鲜肉店',
  convenience: '便利店',
  deli: '熟食店',
  bicycle: '自行车行',
  greengrocer: '果蔬店',
  electronics: '数码店',
  gift: '礼品店',
  jewelry: '珠宝店',
  shoes: '鞋店'
};
for (const [seed, x, y, z] of [
  ['Survey-c9877a4f', -21627300, 19979878, 17.98],
  ['Survey-42b6922a', -15859786, 21367028, 17.63]
]) {
  test('shop listings, selectable labels and exports share Chinese trade names in ' + seed, () => {
    const p = [x, y],
      m = metersPerPixel(z),
      b = centerBox(p, 640 * m, 377.5 * m);
    const w = new World(seed),
      fs = w.query(b, 19);
    const stores = fs.filter(f => f.kind === 'point' && f.tags.shop && inside(f.p[0], b));
    assert.ok(stores.length >= 30);
    if (seed === 'Survey-c9877a4f') {
      for (const [type, n] of Object.entries({ hairdresser: 7, beauty: 6, optician: 2, laundry: 2 }))
        assert.equal(stores.filter(f => f.tags.shop === type).length, n);
      const door = stores.find(f => f.tags.name === '金台理发店');
      assert.equal(door.tags['addr:street'], '长江大道');
      assert.equal(door.tags['addr:housenumber'], '104');
    }
    const another = new World(seed),
      visible = displayQuery(another, b, 16).fs;
    const data = extract(another, b, { zoom: 18 });
    const geo = new Map(toGeoJSON(data).features.map(f => [f.id, f.properties]));
    const xml = toOSM(data);
    for (const f of stores) {
      const { shop, name } = f.tags;
      assert.ok(!name.endsWith('商店') && !name.includes('@'));
      if (suffixes[shop]) assert.ok(name.endsWith(suffixes[shop]));
      assert.equal(visible.find(g => g.id === f.id)?.tags.name, name);
      assert.equal(geo.get(f.id)?.name, name);
      assert.equal(geo.get(f.id)?.shop, shop);
      assert.ok(xml.includes('k="name" v="' + name + '"'));
    }
    for (const type of ['hairdresser', 'optician', 'laundry']) {
      const first = stores.find(f => f.tags.shop === type);
      const matches = w.nearby(first.p[0], type, { radius: 12 });
      assert.equal(matches.find(g => g.id === first.id)?.name, first.tags.name);
      assert.equal(another.nearby(first.p[0], first.tags.name, { radius: 12 })[0]?.id, first.id);
    }
  });
}
test('a shop retains its proprietor and non-Chinese templates are unchanged', () => {
  for (const [type, suffix] of Object.entries(suffixes))
    assert.equal(facilityName(7, 238516, type, '常台'), '太平' + suffix);
  assert.equal(facilityName(11, 238516, 'hairdresser', 'Test'), 'Salão Arco das Pedras');
  assert.equal(facilityName(16, 238516, 'optician', 'Test'), 'Ottica Forte delle Rose');
  assert.equal(facilityName(6, 238516, 'convenience', 'Test'), '柳宮スーパー');
});
