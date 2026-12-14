import test from 'node:test';
import assert from 'node:assert/strict';
import { World, extract, route } from '../src/index.js';
import { centerBox, inside, pad, segDist2 } from '../src/math.js';
import { segments } from '../src/topology.js';

const seed = 'Survey-a87bd493';
test('customer walks meet the public street and front door without opening private drives', () => {
  for (const [world, x, y, mpp] of [
    ['Survey-10e39129', -620, -381, 0.8406868865],
    [seed, -10254022, -16991204, 0.5432320387],
    ['Survey-8dfade37', -18216, 327378, 0.2087199595]
  ]) {
    const w = new World(world),
      b = centerBox([x, y], mpp * 640, mpp * 377.5);
    const features = w.query(pad(b, 40), 19);
    const roads = features.filter(
      f =>
        f.kind === 'line' &&
        f.tags.highway &&
        !f.tags.access &&
        !f.tags.bridge &&
        !f.tags.tunnel &&
        !['motorway', 'motorway_link', 'footway', 'path', 'cycleway'].includes(f.tags.highway)
    );
    const index = segments(roads, 45, pad(b, 40)).grid,
      byId = new Map(features.map(f => [f.id, f]));
    const stores = features.filter(f => f.id.endsWith('/business') && inside(f.p[0], b));
    assert.ok(stores.length > 30);
    for (const f of stores) {
      const id = f.id.slice(0, -9),
        door = byId.get(id + '/door'),
        walk = byId.get(id + '/access');
      assert.equal(door?.tags.access, 'customers', id);
      assert.equal(walk?.tags.highway, 'footway', id);
      assert.equal(walk.tags.access, 'customers');
      const [curb, end] = walk.p;
      assert.deepEqual(end, door.p[0]);
      assert.ok(
        index.test(centerBox(curb, 0.1), g => segDist2(curb, g.a, g.b) < 0.001 ** 2),
        id
      );
    }
    const homes = features.filter(
      f =>
        f.id.includes('/lot') &&
        f.id.endsWith('/access') &&
        inside(f.p.at(-1), b) &&
        !byId.has(f.id.slice(0, -7) + '/business')
    );
    assert.ok(homes.length > 20);
    assert.ok(homes.every(f => f.tags.access === 'private'));
  }
});

test('the walk between the survey snack bar and café uses both entrances and loads only endpoint blocks', () => {
  const start = 'p0/-192/-318/bxdf3hd~abaaaa/lot0-0',
    end = 'p0/-192/-318/b1hqmyky~baaaaaa/lot2-2',
    w = new World(seed),
    box = centerBox([-10254022, -16991204], 380);
  const fs = w.query(box, 19),
    byId = new Map(fs.map(f => [f.id, f]));
  const fresh = new World(seed);
  fresh.query(box, 13, { roadsOnly: true });
  assert.equal(fresh.blocks.map.size, 0);
  const a = byId.get(start + '/door').p[0],
    b = byId.get(end + '/door').p[0];
  const opts = { buffer: 250, maxSnap: 0.05 },
    path = route(fresh, a, b, { ...opts, mode: 'walk' });
  assert.equal(path?.ways[0], start + '/access');
  assert.equal(path.ways.at(-1), end + '/access');
  assert.ok(fresh.blocks.map.size < 20);
  assert.equal(route(fresh, a, b, opts), null);
  for (const id of [start, end]) {
    const shop = byId.get(id + '/business'),
      entry = byId.get(id + '/door').p[0];
    assert.equal(w.nearby(shop.p[0], shop.tags.name, { radius: 50 })[0].id, shop.id);
    const narrow = new World(seed).query(centerBox(entry, 0.5), 17);
    const exported = extract(w, centerBox(entry, 42)).features;
    for (const suffix of ['/door', '/access']) {
      const feature = byId.get(id + suffix);
      assert.deepEqual(
        narrow.find(f => f.id === feature.id),
        feature
      );
      assert.deepEqual(exported.find(f => f.id === feature.id)?.tags, feature.tags);
    }
    assert.ok(exported.find(f => f.id === id).p.some(p => Math.hypot(p[0] - entry[0], p[1] - entry[1]) < 0.003));
  }
});
