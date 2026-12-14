import test from 'node:test';
import assert from 'node:assert/strict';
import { World, roadGraph, pathfind } from '../src/index.js';
import { transport } from '../src/network.js';
import { centerBox, dist, key, lerp, segDist2 } from '../src/math.js';

test('incoming routes share a bypass with separate one-way ramps and no turn from the bridge', () => {
  const world = new World('Halcyon');
  const region = transport(world, centerBox(world.home.p, 24000), 0);
  const spine = region.find(f => f.id === world.home.id + '/bypass');
  assert.ok(spine?.junctions.length >= 2);
  const attachments = new Set();
  for (const f of region)
    if (f.tags.highway === 'motorway' && f !== spine) {
      for (const p of [f.p[0], f.p.at(-1)]) if (spine.p.some(q => dist(p, q) < 0.01)) attachments.add(key(p));
    }
  assert.ok(attachments.size >= 2);
  for (let j = 0; j < spine.junctions.length; j += 2) {
    const a = spine.junctions[j].p[0],
      b = spine.junctions[j + 1].p[0];
    const window = centerBox(lerp(a, b, 0.5), 710),
      features = world.query(window, 15);
    const ramps = features.filter(f => f.tags.highway === 'motorway_link');
    assert.equal(ramps.length, 4);
    const main = features.filter(f => f.tags.highway === 'motorway');
    const links = new Set(main.map(f => f.id));
    const graph = roadGraph(features);
    const walk = roadGraph(features, { mode: 'walk' });
    assert.ok(walk.edges.every(e => !links.has(e.way) && !ramps.some(f => f.id === e.way)));
    const nodes = new Map(graph.nodes.map(n => [key(n.p, 100), n]));
    for (const f of ramps) {
      assert.equal(f.tags.oneway, 'yes');
      assert.equal(f.tags.bridge, undefined);
      for (const p of [f.p[0], f.p.at(-1)]) assert.ok(nodes.get(key(p, 100)).next.length >= 3, f.id);
      const trip = pathfind(graph, f.p[0], f.p.at(-1), { maxSnap: 0.1 });
      assert.ok(trip.metres < 1.35 * dist(f.p[0], f.p.at(-1)));
    }
    assert.ok(features.some(f => f.tags.highway && f.tags.bridge));
    for (const n of graph.nodes)
      if (n.next.some(e => links.has(e[2]))) {
        assert.ok(n.next.every(e => links.has(e[2]) || ramps.some(f => f.id === e[2])));
      }
    for (const f of features) {
      if (f.kind !== 'line' || !['residential', 'living_street', 'footway', 'service'].includes(f.tags.highway))
        continue;
      for (const q of [...main, ...ramps])
        for (const p of [f.p[0], f.p.at(-1)]) {
          assert.ok(
            q.p.slice(1).every((b, k) => segDist2(p, q.p[k], b) > 0.01),
            f.id
          );
        }
    }
  }
});
test('a route to the airport arrives and leaves via the terminal forecourt', () => {
  const w = new World('Halcyon');
  const site = w.startingFacilities().find(s => s.terminal);
  const start = w.home.p,
    end = site.terminal;
  const b = [
    Math.min(0, end[0]) - 1300,
    Math.min(0, end[1]) - 1300,
    Math.max(0, end[0]) + 1300,
    Math.max(0, end[1]) + 1300
  ];
  const graph = roadGraph(w.query(b, 13, { roadsOnly: true }));
  const to = pathfind(graph, start, end),
    back = pathfind(graph, end, start);
  assert.ok(to && back);
  assert.equal(to.ways.at(-1), site.id + '/forecourt');
  assert.equal(back.ways[0], site.id + '/forecourt');
  assert.ok(to.snap[1] < 130 && back.snap[0] < 130);
});
