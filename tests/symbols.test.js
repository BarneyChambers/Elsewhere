import test from 'node:test';
import assert from 'node:assert/strict';
import { develop } from '../src/blocks.js';
import { poiSymbol, loadSymbols } from '../src/render.js';
import { icons, colors } from '../src/style.js';
import { extract, World, toGeoJSON, toOSM } from '../src/index.js';
import { centerBox, Grid, rectangle } from '../src/math.js';

const fixtures = [
  [0, 'christian', 'christian'],
  [9, 'muslim', 'muslim'],
  [10, 'hindu', 'hinduist'],
  [7, 'buddhist', 'buddhist'],
  [6, 'shinto', 'shintoist']
];

test('worship markers follow the religion on both a building and a standalone point', () => {
  for (const [l, religion, ico] of fixtures) {
    for (const [w, kind] of [
      [2, 'point'],
      [60, 'area']
    ]) {
      const c = [0, 0],
        axis = [1, 0];
      const b = {
        id: 'parcel',
        c,
        axis,
        kind: 'church',
        s: 781,
        A: w * w,
        ps: rectangle(c, axis, w, w),
        roads: Array(4).fill({ tags: {} })
      };
      const site = develop(b, { l, name: 'Town' }, new Grid(60)).find(f => f.tags.amenity === 'place_of_worship');
      assert.equal(site.kind, kind);
      assert.equal(site.tags.religion, religion);
      assert.deepEqual(poiSymbol(site.tags), [ico, colors['religious-icon']]);
      assert.ok(icons[ico].includes('<svg '));
    }
  }
  for (const religion of [undefined, 'other', 'none', 'toString']) {
    assert.equal(poiSymbol({ amenity: 'place_of_worship', religion })[0], 'place_of_worship');
  }
});

test('the temple by the surveyed river is identified consistently in both exports', () => {
  const data = extract(new World('Survey-5a47af32'), centerBox([1732, 3282], 100));
  const feature = toGeoJSON(data).features.find(f => f.id === 'p0/0/0/ward/3t~bbbbaaaab/main');
  assert.equal(feature.properties.religion, 'hindu');
  assert.equal(poiSymbol(feature.properties)[0], 'hinduist');
  assert.ok(toOSM(data).includes('k="religion" v="hindu"'));
});

test('the viewer decodes each offline icon once with the correct palette', async () => {
  const original = globalThis.Image,
    decoded = [];
  globalThis.Image = class {
    async decode() {
      decoded.push(decodeURIComponent(this.src.split(',')[1]));
    }
  };
  try {
    await loadSymbols();
    assert.equal(decoded.length, Object.keys(icons).length);
    assert.equal(new Set(decoded).size, decoded.length);
    for (const tags of [
      ...fixtures.map(([, religion]) => ({ amenity: 'place_of_worship', religion })),
      { amenity: 'place_of_worship' },
      { railway: 'subway_entrance' },
      { shop: 'bakery' },
      { amenity: 'pharmacy' }
    ]) {
      const [name, col] = poiSymbol(tags);
      const svg = icons[name].replace('<svg ', '<svg fill="' + col + '" ').replace(/#000000/g, col);
      assert.ok(decoded.includes(svg), name + ' was not decoded with the display colour');
    }
  } finally {
    if (original === undefined) delete globalThis.Image;
    else globalThis.Image = original;
  }
});
