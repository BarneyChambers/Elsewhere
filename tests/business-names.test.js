import test from 'node:test';
import assert from 'node:assert/strict';
import { World, extract, toGeoJSON, toOSM } from '../src/index.js';
import { centerBox, dist } from '../src/math.js';

test('neighbouring restaurants have stable names in search, nested views and exports', () => {
  const seed = 'Survey-6fa9cce3';
  const world = new World(seed);
  const origin = [31, 226],
    box = centerBox(origin, 55);
  const restaurants = world.nearby(origin, 'restaurant', { radius: 60 });
  const names = new Set();
  const view = new Map(new World(seed).query(centerBox(origin, 185), 16).map(f => [f.id, f.tags.name]));
  const data = extract(world, box);
  const geo = new Map(toGeoJSON(data).features.map(f => [f.id, f.properties.name]));
  const xml = toOSM(data);
  for (const p of [
    [9, 228],
    [31, 205],
    [63, 249]
  ]) {
    const r = restaurants.find(q => dist(q.p, p) < 1);
    assert.ok(r);
    names.add(r.name);
    assert.equal(view.get(r.id), r.name);
    assert.equal(geo.get(r.id), r.name);
    assert.ok(xml.includes('k="name" v="' + r.name + '"'));
  }
  assert.equal(names.size, 3);
});

test('distinct local trade names limit duplicate pairs within 250 metres', () => {
  for (const [seed, x, y, mpp, z] of [
    ['Survey-22e0779f', 2688, 7062, 1.0422, 16.55],
    ['Survey-10d7022a', 797, 192, 1.2055, 16.34],
    ['Survey-6fa9cce3', 78, 186, 0.2871, 18.41]
  ]) {
    // Include the full duplicate-check radius on both axes even at street zoom.
    const shops = new World(seed)
      .query(centerBox([x, y], Math.max(250, 640 * mpp), Math.max(250, 377.5 * mpp)), z)
      .filter(f => f.id.endsWith('/business'));
    assert.ok(shops.length >= 30);
    let pairs = 0;
    const byName = new Map();
    for (const { tags, p } of shops) {
      assert.ok(tags.name && !tags.name.includes('@'));
      if (!byName.has(tags.name)) byName.set(tags.name, []);
      const positions = byName.get(tags.name);
      for (const q of positions) if (dist(q, p[0]) <= 250) pairs++;
      positions.push(p[0]);
    }
    assert.ok(
      pairs < shops.length * 0.015,
      seed + ' repeated ' + pairs + ' pairs among ' + shops.length + ' venues'
    );
  }
});
