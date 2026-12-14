import test from 'node:test';
import assert from 'node:assert/strict';
import { World, route, roadGraph, pathfind, extract, toOSM } from '../src/index.js';
import { centerBox, dist, line, polygon } from '../src/math.js';
import { streetDetails } from '../src/detail.js';
import { corridorIndex } from '../src/blocks.js';

test('paired pavements connect through the marked street node in the graph and OSM', () => {
  const w = new World('Survey-986148f6'),
    // The terrace plan moves the paired sidewalks along the hillside.
    at = [12641925.671878, 5494425.269629];
  const a = [12641926.091419, 5494421.14089],
    b = [12641925.252337, 5494429.398368];
  const box = centerBox(at, 25),
    opts = { maxSnap: 0.3, mode: 'walk' };
  const fs = w.query(box, 17),
    cross = fs.find(f => f.tags.footway === 'crossing');
  assert.equal(cross.tags.highway, 'footway');
  assert.ok(dist(cross.p[1], at) < 0.001);
  assert.deepEqual(
    new World(w.seed).query(centerBox(a, 0.1), 18).find(f => f.id === cross.id),
    cross
  );
  const trip = route(new World(w.seed), a, b, opts);
  assert.ok(Math.abs(trip.metres - dist(a, b)) < 0.005);
  assert.ok(trip.ways.includes(cross.id));
  assert.equal(route(w, a, b, { maxSnap: 0.3 }), null);
  const data = extract(w, box, { zoom: 17 });
  for (const graph of [roadGraph(fs, opts), roadGraph(data.features, { ...opts, noded: true })]) {
    const walk = pathfind(graph, a, b, opts);
    assert.ok(Math.abs(walk.metres - 8.3) < 0.005);
    for (const p of cross.p) {
      const node = graph.nodes.find(n => dist(n.p, p) < 0.001);
      assert.ok(node.next.some(e => e[2] !== cross.id));
    }
  }
  const ways = toOSM(data).match(/<way .*?<\/way>/g);
  const connector = ways.find(w => w.includes('k="footway" v="crossing"'));
  const refs = connector.match(/<nd ref="\d+"\/>/g);
  assert.equal(refs.length, 3);
  for (const [i, ref] of refs.entries())
    assert.ok(
      ways.some(
        v => v.includes(ref) && v.includes(i === 1 ? 'k="highway" v="tertiary"' : 'k="footway" v="sidewalk"')
      )
    );
});
test('one-sided, private and flooded streets do not generate a crossing shortcut', () => {
  const box = centerBox([0, 0], 100),
    town = { t: 0, r: 350, p: [0, 0] };
  function links(s, tags = {}, blockers = []) {
    const main = line(
      'host',
      [
        [-80, 0],
        [80, 0]
      ],
      { highway: 'tertiary', ...tags }
    );
    const constraints = corridorIndex([main, ...blockers], box);
    return streetDetails({ s }, [main], [town], box, 17, null, constraints);
  }
  const normal = links(10);
  assert.ok(normal.some(f => f.tags.footway === 'crossing'));
  const water = polygon(
    'pond',
    [
      [-35, 2],
      [35, 2],
      [35, 15],
      [-35, 15]
    ],
    { natural: 'water' },
    { surface: 'basin' }
  );
  const other = line(
    'other',
    [
      [-80, 5],
      [80, 5]
    ],
    { highway: 'residential' }
  );
  const implicit = links(9);
  assert.ok(implicit.some(f => f.tags.highway === 'crossing'));
  for (const fs of [
    implicit,
    links(10, { access: 'private' }),
    links(10, { foot: 'no' }),
    links(10, {}, [water]),
    links(10, {}, [other])
  ])
    assert.ok(!fs.some(f => f.tags.footway === 'crossing'));
});
