import test from 'node:test';
import assert from 'node:assert/strict';
import { World, clipFeatures } from '../src/index.js';
import { centerBox, inside } from '../src/math.js';
import { findSites } from '../src/network.js';
import { forestControls } from '../tools/wilderness-audit.mjs';

test('a fertile upland can remain uncultivated without losing its soil or vegetation', () => {
  const world = new World('Halcyon');
  const x = 2729686,
    y = -15195233;
  const a = world.habitatAt(x, y);
  assert.ok(a.fertile > 0.3);
  assert.equal(a.natural, 'wood');
  assert.equal(a.isolation, 1);
  assert.equal(a.cultivation, 0);
  assert.equal(world.contextAt(x, y).isolation, a.isolation);
  const farms = world
    .query(centerBox([x, y], 1100), 17)
    .filter(f => ['farmland', 'farmyard', 'orchard', 'vineyard'].includes(f.tags.landuse));
  assert.deepEqual(
    farms.map(f => f.id),
    []
  );
  const home = world.habitatAt(0, 0);
  assert.equal(home.cultivation, home.fertile);
});
test('wet highland hollows share their surrounding isolation, with working towns on the accessible side', () => {
  for (const [key, seed, x, y] of forestControls.slice(0, 4)) {
    const w = new World(seed);
    assert.ok(w.contextAt(x, y).isolation > 0.65, key);
    assert.deepEqual(
      findSites(w, centerBox([x, y], 39000, 17000)).map(t => t.id),
      [],
      key
    );
  }
  const settled = new World('barney');
  const towns = findSites(settled, centerBox([4654265, 10382141], 39000, 17000));
  assert.ok(towns.length >= 4);
  assert.ok(settled.query(centerBox(towns[0].p, 800), 17).some(f => f.tags.building));
});
test('the wilderness list locates real peaks, survives cache order and screens through routes', () => {
  const w = new World('Jacaranda'),
    cold = w.wildernessDestinations();
  assert.ok(cold.length > 0 && cold.length <= 3);
  assert.equal(new Set(cold.map(v => v.name)).size, cold.length);
  for (const view of cold) {
    const b = view.bounds;
    assert.ok(inside(view.peak, b));
    const map = w.query(b, 12);
    const summit = map.find(f => f.id === view.peakId);
    assert.ok(summit);
    assert.deepEqual(summit.p[0], view.peak);
    assert.equal(summit.tags.name, view.name);
    assert.equal(Number(summit.tags.ele), view.elevation);
    assert.deepEqual(findSites(w, b), []);
    const paths = map.filter(f => f.tags.highway || f.tags.railway || f.tags.aeroway);
    assert.deepEqual(
      clipFeatures(paths, b).map(f => f.id),
      []
    );
  }
  const warm = new World('Jacaranda', { cacheScale: 0.35 });
  const b = centerBox(cold[0].peak, 900);
  const before = warm.query(b, 16);
  assert.deepEqual(warm.wildernessDestinations(), cold);
  assert.deepEqual(warm.query(b, 16), before);
});
for (const seed of ['Watershed-36', 'RangeAudit-54'])
  test('a crowded initial sample finds a later group without changing geography in ' + seed, () => {
    const w = new World(seed);
    const [spot] = w.wildernessDestinations();
    assert.ok(spot);
    assert.ok(w.query(centerBox(spot.peak, 150), 12).some(f => f.id === spot.peakId));
  });
