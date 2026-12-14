import test from 'node:test';
import assert from 'node:assert/strict';
import { World, extract, toOSM, route, nearby, renderMap } from '../src/index.js';
import { coastalPlaces } from '../src/coast.js';
import { area, centerBox, centroid, contains, dist, polygon } from '../src/math.js';

function supportPaint(f) {
  const [x, y] = centroid(f.p),
    colors = [];
  const ctx = new Proxy(
    {
      fill() {
        colors.push(this.fillStyle);
      }
    },
    { get: (obj, k) => obj[k] ?? (() => {}) }
  );
  renderMap(ctx, [f], { x, y, z: 18, w: 450, h: 400 }, { layers: { labels: false } });
  return colors;
}

for (const [seed, height, footprint] of [
  ['Survey-ce34989c', '408', 667],
  ['barney', '189', 254]
]) {
  test(seed + ' tower stands on four separate columns above an open plaza', () => {
    const w = new World(seed),
      bay = coastalPlaces(w).find(t => t.id === 'bay'),
      site = w.landmarkSites(bay).find(s => s.type === 'observation_tower'),
      b = centerBox(site.p, 180),
      data = extract(w, b, { zoom: 19 }),
      xml = toOSM(data),
      main = data.features.filter(f => f.tags.man_made === 'tower'),
      supports = data.features.filter(f => f.tags.man_made === 'column');
    assert.equal(main.length, 1);
    assert.equal(main[0].kind, 'point');
    assert.equal(main[0].tags.height, height);
    assert.equal(main[0].tags.name, site.name);
    assert.equal(main[0].tags['tower:construction'], 'lattice');
    assert.deepEqual(
      nearby(w, site.p, 'tower', { radius: 120 }).map(r => r.id),
      [site.id]
    );
    if (height === '408') assert.ok(dist(site.p, [-110015.701, 286068.101]) < 0.001);
    assert.equal(supports.length, 4);
    assert.equal((xml.match(/k="man_made" v="column"/g) || []).length, 4);
    assert.doesNotMatch(xml, /k="building:part"/);
    assert.ok(!data.features.some(f => f.tags.building && contains(site.p, f.p)));
    for (const f of supports) {
      assert.equal(f.site, site.id);
      assert.equal(f.tags.material, 'stone');
      assert.equal(f.tags.height, '6');
      assert.equal(f.tags.area, 'yes');
      assert.equal(Math.round(Math.abs(area(f.p))), footprint);
      assert.ok(!contains(site.p, f.p));
      const crop = toOSM(extract(w, centerBox(centroid(f.p), 3), { zoom: 19 }));
      assert.equal((crop.match(/k="man_made" v="column"/g) || []).length, 1);
      assert.doesNotMatch(crop, /k="building:part"|v="tower"/);
    }
    const sample = supports[0],
      paint = supportPaint(sample);
    assert.ok(paint.includes('#c5b3a6'));
    assert.ok(!supportPaint({ ...sample, tags: { man_made: 'pier' } }).includes('#c5b3a6'));
    assert.equal(site.parts.filter(f => f.tags.natural === 'water').length, 4);
    const garden = site.parts.find(f => f.id.endsWith('/garden-walk'));
    for (const p of [site.front, garden.p[0]]) {
      const walk = route(w, p, site.p, { mode: 'walk', maxSnap: 0.1, buffer: 500 });
      assert.ok(walk && walk.metres < 200);
      assert.ok(walk.ways.every(id => id.startsWith(site.id + '/')));
      assert.ok(!supports.some(f => walk.p.some(q => contains(q, f.p))));
    }
  });
}

test('indoor wings still export as building parts inside a parent outline', () => {
  const ring = (x1, x2) => [
    [x1, -8],
    [x2, -8],
    [x2, 8],
    [x1, 8]
  ];
  const parts = [
    polygon('hall', ring(-20, 20), { building: 'yes' }),
    polygon('east', ring(0, 20), { 'building:part': 'yes', height: '9' }),
    polygon('west', ring(-20, 0), { 'building:part': 'yes', height: '6' })
  ];
  const xml = toOSM(extract({ seed: 'two-wings', query: () => parts }, centerBox([0, 0], 45)));
  assert.equal((xml.match(/k="building" v="yes"/g) || []).length, 1);
  assert.equal((xml.match(/k="building:part" v="yes"/g) || []).length, 2);
  assert.doesNotMatch(xml, /v="column"/);
});
