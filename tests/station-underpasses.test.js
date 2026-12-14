import test from 'node:test';
import assert from 'node:assert/strict';
import { World, roadGraph, pathfind, route, extract, toOSM, renderMap } from '../src/index.js';
import { centerBox, hits, dist, segDist2, intersection, contains, lerp, line, polygon } from '../src/math.js';
import { stationPassage } from '../src/detail.js';

for (const [seed, c, distance] of [
  ['Survey-1b9df058', [1078.039, -1317.341], 52.04],
  ['Station-Stair-7', [393.284, -5370.737], 62]
]) {
  test(seed + ' has a public stair-only underpass at the station, with separate rail and vehicle networks', () => {
    const w = new World(seed),
      box = centerBox(c, 96),
      scene = w.query(box, 17);
    const member = f => f.id.includes('/underpass/');
    const parts = scene.filter(member);
    assert.equal(parts.length, 5);
    const [a, down, tunnel, up, b] = parts;
    assert.equal(tunnel.tags.highway, 'footway');
    assert.equal(tunnel.tags.tunnel, 'yes');
    assert.equal(tunnel.tags.layer, '-1');
    assert.equal(tunnel.tags.wheelchair, 'no');
    assert.deepEqual([down.tags.incline, up.tags.incline], ['down', 'up']);
    for (const step of [down, up]) {
      assert.equal(step.tags.highway, 'steps');
      assert.equal(step.tags.ramp, 'no');
      assert.equal(step.tags.wheelchair, 'no');
      assert.equal(step.tags.handrail, 'yes');
    }
    const buildings = scene.filter(f => f.tags.building);
    for (let i = 0; i < parts.length; i++) {
      const f = parts[i];
      if (i) assert.deepEqual(f.p[0], parts[i - 1].p.at(-1));
      assert.equal(f.tags.access, 'yes');
      assert.equal(f.tags.motor_vehicle, 'no');
      for (let j = 0; j <= 20; j++) {
        const p = lerp(f.p[0], f.p[1], j / 20);
        assert.ok(!buildings.some(g => contains(p, g.p)));
        for (const g of buildings)
          assert.ok(g.p.every((q, k) => segDist2(p, q, g.p[(k + 1) % g.p.length]) > 1.4 ** 2));
      }
    }
    const from = a.p[0],
      to = b.p.at(-1);
    for (const p of [from, to])
      assert.ok(scene.some(f => f.layout && f.tags.highway && !f.tags.access && f.p.some(q => dist(p, q) < 0.01)));
    const cfg = { mode: 'walk', maxSnap: 0.1 };
    const data = extract(w, box, { zoom: 17 });
    for (const trip of [
      route(w, from, to, cfg),
      pathfind(roadGraph(scene, cfg), from, to, cfg),
      pathfind(roadGraph(data.features, { ...cfg, noded: true }), from, to, cfg)
    ]) {
      assert.ok(trip && Math.abs(trip.metres - distance) < 1);
      assert.equal(trip.ways.filter(id => id.includes('/underpass/')).length, 5);
    }
    assert.equal(roadGraph(parts).edges.length, 0);
    const car = route(w, from, to, { maxSnap: 0.1 });
    assert.ok(car?.metres > 800 && !car.ways.some(id => id.includes('/underpass/')));
    const deck = data.features.find(f => f.id === tunnel.id);
    assert.equal(deck.p.length, 2);
    const rail = data.features.find(
      f => f.tags.railway === 'rail' && f.p.some((p, i) => i && intersection(f.p[i - 1], p, ...deck.p))
    );
    assert.ok(rail);
    assert.ok(!data.features.some(f => ['level_crossing', 'crossing'].includes(f.tags.railway)));
    const xml = toOSM(data).split('\n');
    const foot = xml.find(s => s.includes('k="highway" v="footway"') && s.includes('k="tunnel" v="yes"'));
    const tracks = xml.filter(s => s.includes('k="railway" v="rail"'));
    assert.ok(foot && tracks.length);
    for (const id of foot.match(/<nd ref="\d+"\/>/g)) assert.ok(!tracks.some(s => s.includes(id)));
    assert.equal(
      xml.filter(s => s.includes('k="highway" v="steps"') && s.includes('k="wheelchair" v="no"')).length,
      2
    );
    const tiny = centerBox(lerp(...deck.p, 0.5), 0.6);
    assert.deepEqual(
      w.query(tiny, 16, { display: true }).filter(member),
      parts.filter(f => hits(f.box, tiny))
    );
    assert.deepEqual(w.query(box, 14, { roadsOnly: true }).filter(member), parts);
    const ctx = new Proxy(
      {
        steps: 0,
        stroke() {
          if (this.strokeStyle === '#c46f66') this.steps++;
        }
      },
      { get: (o, k) => o[k] ?? (() => {}) }
    );
    renderMap(ctx, parts, { x: c[0], y: c[1], w: 800, h: 600, z: 18 }, { layers: { labels: false } });
    assert.ok(ctx.steps > 0);
  });
}

test('a nearby crossing, low housing density, wet approach or inaccessible road rules out new stairs', () => {
  const w = new World('Survey-1b9df058');
  const p = (x, y) => [1078 + x, -1317 + y],
    station = { id: 'station', p: [p(0, 0)] };
  const rail = line('rail', [p(20, -170), p(20, 170)], { railway: 'rail', usage: 'main' });
  const lane = (id, a, b) => line(id, [a, b], { highway: 'residential' }, { layout: 'grid' });
  const roads = [
    rail,
    lane('a', p(-200, 0), p(5, 0)),
    lane('b', p(38, 0), p(220, 0)),
    ...[-60, -90, 60, 90].map(y => lane('side' + y, p(-180, y), p(0, y)))
  ];
  const check = (streets, water = []) => stationPassage(w, station, streets, water, [], [rail]);
  assert.equal(check(roads).length, 5);
  assert.deepEqual(check(roads.slice(0, 3)), []);
  assert.deepEqual(check(roads.concat(lane('across', p(-120, 42), p(140, 42)))), []);
  assert.deepEqual(
    check(roads, [
      polygon('pond', [p(8, -30), p(45, -30), p(45, 30), p(8, 30)], { natural: 'water' }, { surface: 'basin' })
    ]),
    []
  );
  roads[2].tags.access = 'private';
  assert.deepEqual(check(roads), []);
});
