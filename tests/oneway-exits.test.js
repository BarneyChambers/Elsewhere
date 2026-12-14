import test from 'node:test';
import assert from 'node:assert/strict';
import { World, route, roadGraph, extract, toOSM } from '../src/index.js';
import { centerBox, inside, dist } from '../src/math.js';
import { balanceStreetEnds } from '../src/fringe.js';

const joint = [-65304.392456, 32384.820999];
const w = new World('Survey-5041e70f');
const ids = ['p1/-4/2/blgv7xt~a/s', 'p1/-4/2/blgv7xt~ab/s'];

test('drivers can arrive and leave by the public streets, pedestrians keep both direct walks', () => {
  for (const [i, p] of [
    [-65239.807271, 32287.590572],
    [-65528.634161, 32320.674128]
  ].entries()) {
    const journey = (from, to, mode) => route(w, from, to, { mode, buffer: 1100, maxSnap: 0.05 });
    for (const mode of ['drive', 'walk']) {
      const inbound = journey(p, joint, mode),
        outbound = journey(joint, p, mode);
      assert.deepEqual(inbound.ways, [ids[i]]);
      assert.ok(Math.abs(inbound.metres - [118.77, 244.28][i]) < 0.02);
      if (mode === 'drive' && i === 1) {
        assert.ok(outbound.metres > inbound.metres && outbound.metres < 600);
        assert.equal(outbound.ways[0], ids[0]);
        assert.ok(!outbound.ways.includes(ids[1]));
      } else assert.deepEqual(outbound.ways, [ids[i]]);
    }
  }
});
test('full, street-only and XML crops agree on the shared end and remaining one-way', () => {
  const arms = fs => ids.map(id => fs.find(f => f.id === id));
  const roads = arms(w.query(centerBox(joint, 340), 18));
  assert.deepEqual(
    roads.map(f => f.tags.oneway),
    [undefined, 'yes']
  );
  for (const offset of [-12, 12])
    for (const roadsOnly of [true, false]) {
      const clipped = arms(w.query(centerBox([joint[0] + offset, joint[1]], 20), 18, { roadsOnly }));
      for (const [i, f] of clipped.entries()) {
        assert.equal(f.tags.oneway, roads[i].tags.oneway);
        assert.ok(dist(f.p.at(-1), joint) < 0.001);
      }
    }
  const xml = toOSM(extract(w, centerBox(joint, 70))).split('\n');
  const ways = roads.map(f =>
    xml.find(
      line => line.startsWith('<way ') && line.includes('k="highway"') && line.includes('v="' + f.tags.name + '"')
    )
  );
  assert.deepEqual(
    ways.map(line => line.includes('k="oneway" v="yes"')),
    [false, true]
  );
  const ends = ways.map(line => Array.from(line.matchAll(/<nd ref="(.*?)"/g)).at(-1)[1]);
  assert.equal(ends[0], ends[1]);
});
test('a second town and two mixed controls retain one-way traffic without sources or sinks', () => {
  for (const [seed, p] of [
    ['Halcyon', [-12419.271, -47651.073]],
    ['Survey-68271ec3', [239805, -62201]],
    ['Survey-de01223c', [-17781794, 3944125]]
  ]) {
    const fs = new World(seed).query(centerBox(p, 2750), 13, { roadsOnly: true }),
      { nodes } = roadGraph(fs);
    assert.ok(fs.some(f => f.tags.oneway === 'yes'));
    const reached = new Set();
    for (const n of nodes) for (const [b] of n.next) reached.add(b);
    for (const n of nodes)
      if (inside(n.p, centerBox(p, 2240)))
        assert.equal(Boolean(n.next.length), reached.has(n.id), seed + ' ' + n.p);
  }
});
test('a pair pointing away from the same end also needs a public entry', () => {
  const road = (id, p, tags) => ({ kind: 'line', id, p, tags: { highway: 'residential', ...tags } });
  const a = road(
      'a',
      [
        [0, 0],
        [30, 0]
      ],
      { oneway: 'yes' }
    ),
    b = road(
      'b',
      [
        [0, 0],
        [0, 50]
      ],
      { oneway: 'yes' }
    );
  const foot = road(
    'foot',
    [
      [-20, 0],
      [0, 0]
    ],
    { highway: 'footway' }
  );
  const yard = road(
    'yard',
    [
      [0, -18],
      [0, 0]
    ],
    { access: 'private' }
  );
  balanceStreetEnds(
    [a, b, foot, yard],
    [
      road('main', [
        [30, 0],
        [0, 50]
      ])
    ]
  );
  assert.deepEqual(
    [a.tags.oneway, b.tags.oneway, foot.tags.highway, yard.tags.access],
    [undefined, 'yes', 'footway', 'private']
  );
});
