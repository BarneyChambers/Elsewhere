import test from 'node:test';
import assert from 'node:assert/strict';
import { World, extract, landmarkKinds, toGeoJSON, toOSM, categoryOf, regionalCategory } from '../src/index.js';
import { pad, centerBox, contains, dist2, segDist2, overlaps } from '../src/math.js';

test('a seeded tour visits the six actual sites and keeps the same plans across zooms and cache eviction', () => {
  const w = new World('Halcyon'),
    sights = w.landmarks();
  assert.deepEqual(new Set(sights.map(s => s.type)), new Set(landmarkKinds));
  assert.equal(new Set(sights.map(s => s.id)).size, sights.length);
  assert.ok(sights.every((s, i) => !i || s.distance >= sights[i - 1].distance));
  assert.ok(!w.query(centerBox([0, 0], 8500), 10).some(f => f.landmark));
  for (const s of sights) {
    const b = pad(s.box, 80),
      fs = w.query(b, 18),
      ground = fs.find(f => f.id === s.id + '/grounds');
    assert.ok(ground && contains(s.p, ground.p));
    assert.deepEqual(
      fs.find(f => f.id === s.id),
      s.feature
    );
    assert.deepEqual(
      w.query(centerBox(s.p, 100), 12, { display: true }).find(f => f.id === s.id),
      s.feature
    );
    assert.ok(
      fs.some(
        f =>
          f.kind === 'line' &&
          f.tags.highway &&
          !f.site &&
          f.p.some((p, i) => i && segDist2(s.front, p, f.p[i - 1]) < 0.000004)
      )
    );
    assert.ok(fs.some(f => f.site === s.id && f.tags.highway && dist2(s.front, f.p[0]) < 1e-8));
    assert.ok(fs.filter(f => f.tags.building && f.id !== s.id).every(f => !overlaps(ground.p, f.p)));
    const arrival = s.type === 'residence' ? s.front : s.type === 'observation_tower' ? s.feature.arrival : s.p;
    for (const query of [s.type, 'landmarks', s.name]) {
      const found = w.nearby(arrival, query, { radius: 60 })[0];
      assert.equal(found.id, s.id);
      assert.deepEqual(found.p, arrival);
    }
  }
  w.clear();
  assert.deepEqual(w.landmarks(), sights);
});

test('rare architecture keeps real footprints, courtyard holes, tower height and local names in exports', () => {
  const w = new World('barney'),
    sites = w.landmarks();
  assert.equal(categoryOf('royal palaces'), 'palace');
  assert.equal(categoryOf('tower:type=observation_tower'), 'observation_tower');
  assert.ok(regionalCategory('landmark'));
  for (const s of sites) {
    const t = s.feature.tags;
    assert.equal(t.name, t['name:bn']);
    assert.ok(+t.height > 0 && +t.start_date < 2025);
    if (s.type === 'palace') {
      assert.equal(t.castle_type, 'palace');
      assert.equal(t.historic, 'castle');
      assert.ok(s.feature.p.length > 22);
    }
    if (s.type === 'residence') assert.equal(t.building, 'mansion');
    if (s.type === 'observation_tower') {
      assert.equal(t['tower:type'], 'observation');
      assert.equal(t.man_made, 'tower');
      assert.ok(+t.height >= 150);
    }
    if (s.type === 'museum') {
      assert.equal(s.feature.holes.length, 2);
      const model = extract(w, pad(s.box, 20));
      const building = model.features.find(f => f.id === s.id);
      assert.equal(building.landmark, 'museum');
      assert.equal(building.holes.length, 2);
      const item = toGeoJSON(model).features.find(f => f.properties.name === t.name);
      assert.equal(item.geometry.type, 'Polygon');
      assert.equal(item.geometry.coordinates.length, 3);
      const xml = toOSM(model);
      assert.ok(xml.includes(t.name) && xml.includes('role="inner"'));
    }
  }
  assert.throws(() => w.landmarksIn([-1e9, 0, 1e9, 1e9]), RangeError);
  assert.throws(() => w.landmarks(Infinity, 0), TypeError);
  assert.throws(() => w.nearby([0, 0], 'palaces', { radius: 255000 }), RangeError);
});

test('coastal access survives trimming and an elongated plot stays clear of the river bank', () => {
  for (const seed of ['Kleiner', 'estate.150']) {
    const w = new World(seed);
    const site = w.landmarks().find(s => s.type === (seed === 'Kleiner' ? 'observation_tower' : 'residence'));
    const fs = w.query(pad(site.box, 70), 17),
      ground = fs.find(f => f.id === site.id + '/grounds');
    assert.ok(
      fs.some(
        f =>
          f.kind === 'line' &&
          f.tags.highway &&
          !f.site &&
          f.p.some((p, i) => i && segDist2(site.front, p, f.p[i - 1]) < 0.000004)
      )
    );
    assert.ok(
      fs.filter(f => f.tags.natural === 'water' && f.site !== site.id).every(f => !overlaps(ground.p, f.p))
    );
  }
});

test('rectangular palace pools share each corner with exactly one incoming path in the map and XML', () => {
  for (const seed of ['Survey-6366cc91', 'Pond']) {
    const w = new World(seed);
    const palace = w.landmarkSites(w.home).find(s => s.type === 'palace');
    const walks = palace.parts.filter(f => f.tags.highway === 'footway');
    const circuit = walks.find(f => f.id.endsWith('/path/94'));
    assert.equal(circuit.p.length, 5);
    assert.deepEqual(circuit.p[0], circuit.p.at(-1));
    const pool = palace.parts.find(f => f.tags.water === 'pond');
    assert.ok(pool.p.every(p => contains(p, circuit.p)));
    const bundle = extract(w, centerBox(circuit.p[0], 110));
    const xml = toOSM(bundle);
    const ways = xml.match(/<way\b[^>]*>[\s\S]*?<\/way>/g);
    const refs = ways.filter(s => s.includes('k="highway" v="footway"')).map(s =>
      [...s.matchAll(/<nd ref="(-?\d+)"/g)].map(m => m[1]));
    const loop = refs.find(v => v.length === 5 && v[0] === v.at(-1));
    assert.ok(loop);
    for (const id of loop.slice(1)) assert.ok(refs.some(s => s !== loop && s.includes(id)));
    for (const [i, end] of circuit.p.slice(1).entries()) {
      const approach = walks.filter(f => f !== circuit && dist2(f.p.at(-1), end) < 1e-8);
      assert.equal(approach.length, 1);
      assert.ok(segDist2(approach[0].p.at(-2), circuit.p[i], end) > 1);
    }
  }
});
