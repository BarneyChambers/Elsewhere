import test from 'node:test';
import assert from 'node:assert/strict';
import { extract, toGeoJSON, toOSM, World } from '../src/index.js';
import { polygon, line, point, area, centerBox, dist2, overlaps, hits } from '../src/math.js';

function sample(features) {
  return extract({ seed: 'test', query: () => features }, [-80, -80, 80, 80]);
}
test('a point with a large placement box exports only when its actual marker is in the district', () => {
  const a = point('off-crop', [-82, 10], { railway: 'station' }, { box: [-85, 1, -70, 30] });
  const b = point('edge', [80, 0], { natural: 'waterfall' }, { box: [76, -8, 110, 30] });
  const bundle = sample([a, b]);
  assert.deepEqual(bundle.features.map(f => f.id), ['edge']);
  assert.deepEqual(toGeoJSON(bundle).features.map(f => f.id), ['edge']);
  assert.doesNotMatch(toOSM(bundle), /station/);
});

test('cropped entries are attached to one building vertex and keep their tagged OSM node', () => {
  const door = [10.0001, -9.9999];
  const block = polygon(
    'b',
    [
      [0, -10],
      [10, -10],
      [10, 10],
      [0, 10]
    ],
    { building: 'house' }
  );
  const model = sample([block, point('b/door', door, { entrance: 'main' })]);
  const ring = model.features[0].p;
  assert.equal(ring.length, 4);
  assert.equal(ring.filter(p => dist2(p, door) < 1e-8).length, 1);
  const xml = toOSM(model);
  const id = xml.match(/<node id="(\d+)" [^>]*><tag k="entrance"/)[1];
  assert.ok(xml.includes('<nd ref="' + id + '"/>'));
});
test('rounding a hole into the exterior makes a notch in both geographic formats', () => {
  const p = [
    [-40, -40],
    [40, -40],
    [40, 40],
    [-40, 40]
  ];
  const hole = [
    [0, -10],
    [0, 10],
    [39.999999, 10],
    [39.999999, -10]
  ];
  const f = polygon('wood', p, { natural: 'wood' }, { holes: [hole] });
  const data = sample([f]);
  const projected = toGeoJSON(data).features[0].geometry;
  assert.equal(projected.type, 'Polygon');
  assert.equal(projected.coordinates.length, 1);
  const [ring] = projected.coordinates;
  assert.equal(ring.length, 9);
  assert.ok(area(ring) > 0);
  assert.ok(!toOSM(data).includes('role="inner"'));
});
test('a sliver can split into two disjoint areas without losing either part', () => {
  const p = [
    [-40, -40],
    [40, -40],
    [40, 40],
    [-40, 40]
  ];
  const hole = [
    [-10, -39.999999],
    [-10, 39.999999],
    [10, 39.999999],
    [10, -39.999999]
  ];
  const data = sample([polygon('cover', p, { natural: 'wood' }, { holes: [hole] })]);
  const geom = toGeoJSON(data).features[0].geometry;
  assert.equal(geom.type, 'MultiPolygon');
  assert.equal(geom.coordinates.length, 2);
  assert.equal(toOSM(data).match(/role="outer"/g).length, 2);
});
test('lines shorter than the coordinate precision do not create empty ways', () => {
  const model = sample([
    line(
      'short',
      [
        [0, 0],
        [0.00001, 0]
      ],
      { highway: 'service' }
    )
  ]);
  assert.equal(toGeoJSON(model).features.length, 0);
  assert.ok(!toOSM(model).includes('<way '));
});
test('buildings at a tight harbour setback clear the rendered shoreline', () => {
  const w = new World('Lemon'),
    fs = w.query(centerBox([233605, 10652], 225), 18);
  const shore = fs.filter(s => s.surface === 'sea');
  assert.ok(shore.length > 0 && fs.some(f => f.tags.building));
  for (const b of fs)
    if (b.tags.building)
      for (const f of shore)
        if (hits(f.box, b.box)) {
          assert.ok(!overlaps(f.p, b.p), b.id);
        }
});
