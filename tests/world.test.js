import test from 'node:test';
import assert from 'node:assert/strict';
import { World, languageList, chunkSize } from '../src/index.js';
import { centerBox, contains, roll } from '../src/math.js';

test('world chunks have a stable identity and coherent negative coordinates', () => {
  const w = new World('Halcyon'),
    size = chunkSize(16);
  const one = w.chunk(-1, 0, 16);
  assert.deepEqual(one.bounds, [-size, 0, 0, size]);
  w.clear();
  assert.deepEqual(w.chunk(-1, 0, 16), one);
  assert.notEqual(new World('Mint').chunk(-1, 0, 16).id, one.id);
  assert.throws(() => w.chunk(0.25, 0));
  assert.throws(() => w.query([0, 0, Infinity, 500]));
  assert.throws(() => w.query([0, 0, 5e6, 5e6], 16));
});
test('the home, bay and coast inherit their surrounding region', () => {
  for (const name of ['Halcyon', 'barney', 'North', 'Arcadia', 'Solace', 'Vela', 'Orion']) {
    const w = new World(name);
    const cities = w.languageDestinations();
    assert.equal(cities.length, languageList.length);
    assert.equal(new Set(cities.map(d => d.language.code)).size, 16);
    for (const d of cities) assert.equal(w.languageAt(...d.p).code, d.language.code);
    for (const d of w.destinations().slice(0, 2)) {
      const t = w.placesIn(centerBox(d.p, 4), 0)[0];
      assert.equal(t.tags['name:' + w.languageAt(...t.p).code], d.name);
    }
  }
  assert.equal(new World('Halcyon').home.name, 'Northwick');
  assert.equal(new World('barney').languageAt(5922101, 7531259).code, 'es');
});
test('nearby places usually share a language and distant areas differ', () => {
  let near = 0,
    far = 0;
  for (let i = 0; i < 8; i++) {
    const w = new World('Language ' + i);
    for (let j = 0; j < 300; j++) {
      const x = (roll(w.s, 2 * j) - 0.5) * 2e7,
        y = (roll(w.s, 2 * j + 1) - 0.5) * 2e7;
      const a = w.languageAt(x, y).code;
      if (a === w.languageAt(x + 250000, y).code) near++;
      if (a === w.languageAt(x, y + 4000000).code) far++;
    }
  }
  assert.ok(near > 2400 * 0.8 && far < 2400 * 0.34);
});
test('language overlay and settlements agree, with no internal borders', () => {
  const w = new World('barney'),
    regions = w.languageRegions(centerBox([0, 0], 13e6), 4.7);
  const borders = new Set();
  for (const f of regions) {
    assert.ok(contains(f.anchor, f.p));
    assert.equal(w.languageAt(...f.anchor).code, f.lang.code);
    for (const e of f.edges) {
      assert.notEqual(f.lang.code, e.other);
      borders.add([f.lang.code, e.other].sort().join('/'));
    }
  }
  for (const pair of ['ar/es', 'es/hi', 'ar/hi', 'fr/ja', 'bn/de']) assert.ok(!borders.has(pair), pair);
  for (const pair of ['es/pt', 'de/fr', 'hi/ur', 'bn/hi', 'ar/tr', 'ja/zh']) assert.ok(borders.has(pair), pair);
});
import { roadGraph, pathfind, route, categoryOf, extract, toOSM } from '../src/index.js';
import { line, dist, overlaps } from '../src/math.js';

test('snap to a segment without mutating a cached graph or reversing one-way streets', () => {
  const rd = line(
    'test',
    [
      [0, 0],
      [250, 0]
    ],
    { highway: 'secondary', oneway: 'yes' }
  );
  const graph = roadGraph([rd]),
    before = JSON.stringify(graph);
  const res = pathfind(graph, [15, 3], [51, -2]);
  assert.deepEqual(res.p, [
    [15, 0],
    [51, 0]
  ]);
  assert.equal(res.metres, 36);
  assert.deepEqual(res.snap, [3, 2]);
  assert.equal(pathfind(graph, [51, 0], [15, 0]), null);
  assert.equal(pathfind(graph, [15, 0], [40, 25], { maxSnap: 20 }), null);
  assert.equal(JSON.stringify(graph), before);
  const foot = pathfind(roadGraph([rd], { mode: 'walk' }), [51, 0], [15, 0]);
  assert.equal(foot.metres, 36);
});
test('an in-world search finds businesses outside the current camera', () => {
  const w = new World(),
    origin = [0, 0];
  for (const q of ['cafés', 'restaurants', 'gun shops', 'shop=books', 'pharmacy']) {
    const results = w.nearby(origin, q, { radius: 2500 });
    assert.ok(results.length && results.length <= 12, q);
    for (const [i, a] of results.entries()) {
      assert.equal(a.type, categoryOf(q));
      assert.equal(a.distance, dist(a.p, origin));
      assert.ok(a.distance <= 2500);
      assert.ok(i === 0 || a.distance >= results[i - 1].distance);
    }
  }
  const first = w.nearby(origin, 'coffee', { limit: 1, radius: 1200 })[0];
  assert.ok(route(w, origin, first.p).metres > 0);
  assert.throws(() => w.nearby(origin, 'coffee', { radius: 5001 }));
});
test('airports and military areas have stable footprints, names and regional searches', () => {
  const w = new World('Halcyon'),
    origin = [0, 0];
  const [a, m] = w.startingFacilities();
  assert.equal(a.zone.tags.aeroway, 'aerodrome');
  assert.equal(m.zone.tags.landuse, 'military');
  assert.equal(m.zone.tags.access, 'private');
  assert.equal(overlaps(a.zone.p, m.zone.p), false);
  for (const item of a.features)
    if (item !== a.zone)
      assert.ok(
        item.p.every(p => contains(p, a.zone.p)),
        item.id
      );
  for (const type of ['runway', 'taxiway', 'apron', 'terminal', 'hangar', 'gate'])
    assert.ok(
      a.features.some(f => f.tags.aeroway === type),
      type
    );
  for (const [q, c] of [
    ['airport', a],
    ['military zones', m],
    ['aeroway=aerodrome', a],
    ['landuse=military', m]
  ]) {
    assert.ok(w.nearby(origin, q).some(r => r.id === c.id));
    assert.ok(!w.nearby(origin, q, { radius: 5000 }).some(r => r.id === c.id));
    assert.equal(w.nearby(c.p, q, { radius: 30 })[0].distance, 0);
    for (const z of [9, 12, 14, 19]) {
      const zone = w.query(centerBox(c.p, 82), z).find(f => f.id === c.id);
      assert.deepEqual(zone, c.zone);
    }
  }
  assert.ok(route(w, a.gate, a.terminal)?.metres > 0);
  assert.ok(route(w, a.terminal, a.gate)?.metres > 0);
  const extractA = extract(w, centerBox(a.p, 2500));
  const access = extractA.features.find(f => f.id.startsWith(a.id + '/entrance'));
  assert.ok(
    extractA.features.some(
      f => f.tags.highway && !f.id.startsWith(a.id) && f.p.some(p => dist(p, access.p[0]) < 0.03)
    )
  );
  const raw = toOSM(extractA);
  assert.match(raw, /k="aeroway" v="runway"/);
  assert.match(raw, /k="aeroway" v="terminal"/);
  assert.ok(!extractA.features.some(f => f.tags.highway === 'track' && overlaps(a.zone.p, f.p)));
  w.clear();
  assert.deepEqual(w.startingFacilities()[0].zone, a.zone);
});

test('regional and street detail keep unique feature keys across recursive cuts', () => {
  const w = new World('barney');
  const fs = w.query(centerBox([0, 0], 37000), 11);
  assert.equal(new Set(fs.map(f => f.id)).size, fs.length);
  const overview = fs.filter(f => f.surface === 'metro');
  assert.ok(overview.length > 1);
  assert.ok(overview.some(f => f.holes?.length));
  assert.ok(fs.some(f => f.surface === 'districtGreen'));
  const blocks = w.query(centerBox([0, 0], 1550), 16);
  assert.equal(new Set(blocks.map(f => f.id)).size, blocks.length);
  assert.ok(!blocks.some(f => f.surface === 'metro'));
});
