import { booleanRings, ringExterior } from '../src/geometry.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { World, extract, toOSM } from '../src/index.js';
import { centerBox, centroid, bounds, contains, hits, inside } from '../src/math.js';

const fields = fs => fs.filter(f => f.surface === 'field');
function assertClear(fs, b) {
  const built = fs.filter(f => f.tags.building && inside(centroid(f.p), b));
  assert.ok(built.length > 100);
  const crops = fields(fs);
  for (const building of built) {
    const p = centroid(building.p);
    assert.ok(
      !crops.some(f => inside(p, f.box) && contains(p, f.p) && !f.holes?.some(h => contains(p, h))),
      building.id
    );
  }
}
test('a built-up bay and its inland counterpart have the same occupied ground in the game and export', () => {
  const w = new World('Survey-e49fe6ab');
  for (const p of [
    [-48076, 273739],
    [8645, 13464],
    [-59377, -77855]
  ]) {
    const b = centerBox(p, p[0] === -48076 ? 810 : 720),
      all = w.query(b, 16);
    assertClear(all, b);
    assert.ok(fields(all).length);
    if (p[0] === -59377) assert.ok(all.some(f => f.tags.landuse === 'farmyard'));
    const focus = centerBox(p, 430);
    assertClear(extract(w, focus, { zoom: 16 }).features, focus);
    w.fieldCuts.clear();
    for (const dx of [350, -350, 0]) {
      const q = centerBox([p[0] + dx, p[1]], 350, 630);
      const cropped = w.query(q, 16);
      assert.deepEqual(
        fields(cropped),
        fields(all).filter(f => hits(f.box, q))
      );
      if (p[0] !== -59377) assertClear(cropped, q);
    }
  }
});

// Read the persisted node references and multipolygon roles. A green
// clearing in the painter alone cannot satisfy this export check.
function coverFromXml(bundle) {
  const xml = toOSM(bundle), nodes = new Map(), ways = new Map(), result = [];
  for (const [, id, x, y] of xml.matchAll(/<node id="(\d+)"[^>]* lon="([^"]+)" lat="([^"]+)"/g))
    nodes.set(id, [(+x - bundle.anchor.lon) * 70000, (bundle.anchor.lat - y) * 111111]);
  function add(text, p, holes = []) {
    const wooded = text.includes('<tag k="natural" v="wood"/>');
    const cultivated = /<tag k="landuse" v="(farmland|vineyard|orchard|meadow)"\/>/.test(text);
    if (!wooded && !cultivated) return;
    assert.ok(p?.length >= 4);
    for (const ring of [p, ...holes]) assert.deepEqual(ring[0], ring.at(-1));
    result.push({ p, holes, box: bounds(p), wooded, cultivated });
  }
  for (const [, id, text] of xml.matchAll(/<way id="(\d+)"[^>]*>(.*?)<\/way>/gs)) {
    const p = Array.from(text.matchAll(/<nd ref="(\d+)"/g), m => nodes.get(m[1]));
    ways.set(id, p);
    add(text, p);
  }
  for (const [, text] of xml.matchAll(/<relation [^>]*>(.*?)<\/relation>/gs)) {
    const rings = Array.from(text.matchAll(/<member type="way" ref="(\d+)" role="(outer|inner)"/g));
    const outer = rings.filter(m => m[2] === 'outer');
    if (outer.length === 1)
      add(text, ways.get(outer[0][1]), rings.filter(m => m[2] === 'inner').map(m => ways.get(m[1])));
  }
  return result;
}

function disjointCover(woods, farms) {
  assert.ok(woods.length && farms.length);
  for (const wood of woods) for (const farm of farms) if (hits(wood.box, farm.box)) {
    const pieces = booleanRings(ringExterior(wood), [ringExterior(farm)], 'intersect');
    assert.equal(pieces.length, 0, [wood.id, farm.id, JSON.stringify(pieces[0])].join(' '));
  }
}

test('field rings cut the canopy across windows, exports and independent woodland regions', () => {
  const woods = fs => fs.filter(f => f.surface === 'cover' && f.tags.natural === 'wood');
  const crops = fs => fields(fs).filter(f => f.tags.landuse !== 'forest');
  for (const [seed, p] of [
    ['Survey-eb6e8bb1', [419319.264, 18169192.703]],
    ['Survey-e49fe6ab', [-59377, -77855]]
  ]) {
    const w = new World(seed), b = centerBox(p, 920);
    const all = w.query(b, 14);
    disjointCover(woods(all), crops(all));
    if (seed === 'Survey-eb6e8bb1') {
      const atPoint = f => contains(p, f.p) && !f.holes?.some(h => contains(p, h));
      assert.ok(crops(all).some(atPoint));
      assert.ok(!woods(all).some(atPoint));
    }
    if (seed === 'Survey-e49fe6ab') assert.ok(all.some(f => f.tags.highway));
    for (const dx of [-280, 0, 280]) {
      const crop = centerBox([p[0] + dx, p[1]], 480);
      w.clear();
      const local = w.query(crop, 14);
      assert.deepEqual(woods(local), woods(all).filter(f => hits(f.box, crop)));
      assert.deepEqual(crops(local), crops(all).filter(f => hits(f.box, crop)));
    }
    const bundle = extract(w, b, { zoom: 14 });
    disjointCover(woods(bundle.features), crops(bundle.features));
    const xml = coverFromXml(bundle);
    disjointCover(xml.filter(f => f.wooded), xml.filter(f => f.cultivated));
  }
});
