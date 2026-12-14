import test from 'node:test';
import assert from 'node:assert/strict';
import { World, extract, toOSM, route, pathfind, roadGraph } from '../src/index.js';
import { centerBox, dist, length, segDist2 } from '../src/math.js';

for (const [seed, id, center, metres] of [
  ['Survey-8f0e547f', 'bay/ward/ib~aabbaaaba', [-170780.15302626643, 287471.33812910144], 19.728],
  ['Survey-7c776457', 'p0/0/0/ward/2s~bbaaaaa', [-1674.565336177054, -22.772961209050766], 27.528],
  ['Survey-27879f9c', 'p2/-4233/-2511/btxswji~aab', [-17693594.532463796, -10494925.190098513], 34.199]
]) {
  test(seed + ' school door shares one point with its wall and the walk to the street', () => {
    const w = new World(seed),
      box = centerBox(center, 100);
    const fs = w.query(box, 18),
      main = fs.find(f => f.id === id + '/main'),
      walk = fs.find(f => f.id === id + '/walk0'),
      door = fs.find(f => f.id === main.id + '/door');
    assert.equal(main.tags.building, 'school');
    assert.equal(door.tags.entrance, 'main');
    assert.deepEqual(door.p[0], walk.p.at(-1));
    assert.ok(dist(door.p[0], center) < 0.001);
    assert.ok(Math.abs(length(walk.p) - metres) < 0.001);
    assert.equal(main.p.filter(q => dist(q, center) < 0.001).length, 1);
    assert.ok(
      fs.some(
        f =>
          f !== walk &&
          f.kind === 'line' &&
          f.tags.highway &&
          !f.tags.access &&
          f.p.some((p, i) => i && segDist2(walk.p[0], f.p[i - 1], p) < 0.001 ** 2)
      )
    );
    const trip = route(w, walk.p[0], door.p[0], { mode: 'walk', maxSnap: 0.05, buffer: 240 });
    assert.ok(trip?.ways.includes(walk.id));
    const fresh = new World(seed);
    const compact = fresh.query(box, 15, { display: true, compact: [] });
    assert.deepEqual(compact.find(f => f.id === main.id).p, main.p);
    assert.ok(!compact.some(f => f.id === door.id));
    const narrow = fresh.query(centerBox(center, 0.3), 17);
    assert.deepEqual(
      narrow.find(f => f.id === door.id),
      door
    );
    assert.deepEqual(
      narrow.find(f => f.id === main.id),
      main
    );

    for (const r of [100, 2, 0.5]) {
      const bundle = extract(w, centerBox(center, r)),
        features = bundle.features,
        wall = features.find(f => f.id === main.id),
        link = features.find(f => f.id === walk.id);
      const entries = features.filter(f => f.tags.entrance && dist(f.p[0], center) < 0.05);
      assert.equal(entries.length, 1);
      const at = entries[0].p[0];
      assert.equal(wall.p.filter(q => dist(q, at) < 0.004).length, 1);
      assert.ok(dist(link.p.at(-1), at) < 0.001);
      const graph = roadGraph(features, { mode: 'walk' });
      assert.ok(pathfind(graph, link.p[0], at, { maxSnap: 0.005 }));
      const xml = toOSM(bundle).split('\n');
      const building = xml.find(row => row.includes('k="building" v="school"'));
      const common = xml
        .filter(row => row.includes('k="entrance" v="main"'))
        .map(row => row.match(/<node id="(\d+)"/)[1])
        .filter(node => building.includes('<nd ref="' + node + '"/>'));
      assert.equal(common.length, 1);
      assert.ok(
        xml.some(row => row.includes('k="highway" v="footway"') && row.includes('<nd ref="' + common[0] + '"/>'))
      );
    }
  });
}
