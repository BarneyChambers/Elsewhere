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

for (const [seed, expected] of [['Survey-ad0c9d70', 394], ['barney', 189]]) {
  test(seed + ' visitors reach the ground lift without joining the deck at a crossing', () => {
    const w = new World(seed),
      bay = coastalPlaces(w).find(t => t.id === 'bay'),
      site = w.landmarkSites(bay).find(s => s.type === 'observation_tower'),
      { viewing, arrival } = site.feature,
      { lift, elevation, height, shaft, deck } = viewing,
      data = extract(w, centerBox(site.p, 160), { zoom: 19 }),
      xml = toOSM(data),
      platform = data.features.find(f => f.id === deck),
      bottom = data.features.find(f => f.id === lift + '/0'),
      top = data.features.find(f => f.id === lift + '/1');
    if (expected === 394) assert.ok(dist(site.p, [-58918.694, 288676.424]) < 0.001);
    assert.equal(+site.feature.tags.height, expected);
    assert.equal(height, expected === 394 ? 365 : 177);
    assert.equal(elevation, w.groundAt(...arrival) + height);
    assert.ok(contains(arrival, platform.p) && contains(shaft, platform.p));
    assert.equal(platform.structure.start, elevation);
    assert.equal(top.structure.start, platform.structure.start);
    assert.ok(top.stratum.level !== 0 && !bottom.stratum);
    assert.equal(top.tags.level, '1');
    assert.equal(bottom.tags.level, '0');
    assert.equal(bottom.tags.entrance, 'main');
    for (const f of [bottom, top]) {
      assert.deepEqual(f.p[0], arrival);
      assert.equal(f.lift, lift);
      assert.equal(f.tags.wheelchair, 'yes');
    }
    const nodes = [...xml.matchAll(/<node [^>]+>(?:(?!<node )[\s\S])*?<\/node>/g)]
      .map(m => m[0]).filter(n => n.includes('k="highway" v="elevator"'));
    assert.equal(nodes.length, 2);
    for (const node of nodes) {
      const id = /id="(-?\d+)"/.exec(node)[1];
      assert.equal(xml.includes('<nd ref="' + id + '"'), node.includes('k="level" v="0"'));
    }
    const result = nearby(w, site.p, 'tower', { radius: 20 })[0];
    assert.deepEqual(result.p, arrival);
    assert.ok(dist(arrival, site.p) > 6);
    for (const start of [site.p, site.front, site.parts.find(f => f.id.endsWith('/garden-walk')).p[0]]) {
      const walk = route(w, start, arrival, { mode: 'walk', maxSnap: 0.1, buffer: 500 });
      assert.ok(walk?.ways.includes(lift + '/walk'));
      assert.ok(dist(walk.p.at(-1), arrival) < 0.01);
      assert.ok(!walk.p.some(p => dist(p, shaft) < 2.5));
    }
    assert.ok(!route(w, site.front, arrival, { mode: 'drive', maxSnap: 0.1, buffer: 500 }));
    const small = extract(w, centerBox(arrival, 1), { zoom: 19 });
    assert.equal(small.features.find(f => f.id === deck).structure.start, elevation);
    assert.equal(small.features.filter(f => f.tags.highway === 'elevator').length, 2);
  });
}
