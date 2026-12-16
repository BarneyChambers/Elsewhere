import test from 'node:test';
import assert from 'node:assert/strict';
import { World, roadGraph, pathfind, extract, toOSM } from '../src/index.js';
import { centerBox, dist, line, segDist2, dot, unit, sub } from '../src/math.js';
import { site } from '../src/network.js';
import { retireEmptyEnds } from '../src/fringe.js';

test('Fairport loses the empty Bath Street spur but keeps the A494 and homes on Millbrook Lane', () => {
  const w = new World('Halcyon'),
    box = centerBox([316512.7, 69202.81], 224);
  const id = 'p0/6/1/bdkdw66~aaab/s';
  for (const fs of [w.query(box, 13, { roadsOnly: true }), w.query(box, 19)]) {
    assert.ok(!fs.some(f => f.id === id || f.id.startsWith(id + '/')));
    assert.ok(fs.some(f => f.tags.ref === 'A494'));
    assert.ok(fs.some(f => f.tags.name === 'Millbrook Lane'));
  }
  w.clear();
  const data = extract(w, box, { zoom: 18 });
  assert.ok(data.features.some(f => f.tags.building && f.tags['addr:street'] === 'Millbrook Lane'));
  const xml = toOSM(data);
  assert.doesNotMatch(xml, /v="Bath Street"/);
  assert.match(xml, /v="Millbrook Lane"/);
});

test('Fairport’s four northern streets reach town in both directions without field hairpins', () => {
  const w = new World('Halcyon'),
    t = site(w, 0, 6, 1),
    box = centerBox(t.p, 5100);
  const fs = w.query(box, 13, { roadsOnly: true }),
    graph = roadGraph(fs),
    { nodes } = graph;
  const tips = [
    [319484, 68426],
    [318894, 68379],
    [318332, 68091],
    [317702, 68396]
  ];
  for (const [k, tip] of tips.entries()) {
    assert.ok(!nodes.some(n => dist(n.p, tip) < 3));
    const id = t.id + '/spine/' + k;
    const sections = fs.filter(f => f.id === id || f.id.startsWith(id + ':'));
    const end = sections.flatMap(f => f.p).sort((a, b) => a[1] - b[1])[0];
    const here = nodes.find(n => dist(n.p, end) < 0.02);
    assert.ok(here && here.next.length >= 2, id);
    if (here.next.length === 2) {
      const [a, b] = here.next.map(([i]) => unit(sub(nodes[i].p, end)));
      assert.ok(dot(a, b) < Math.cos((35 * Math.PI) / 180), id);
    }
    for (const [a, b] of [
      [end, t.p],
      [t.p, end]
    ])
      assert.ok(pathfind(graph, a, b, { maxSnap: 0.05 }), id);
  }
  const base = t.id + '/brg4vf7~aabbaa/';
  const head = fs.find(f => f.id === base + 's').turningHead;
  assert.ok(fs.find(f => f.id === base + 'walk').p.some(p => dist(p, head) < 0.01));
  const wet = t.id + '/bzfbqg4~bbb/s';
  const shore = fs.find(f => f.id === wet);
  assert.ok(shore && pathfind(graph, t.p, shore.p[0], { maxSnap: 0.05 }));
});

test('the two valley roads at Yarovka turn into town instead of doubling back through empty fields', () => {
  const w = new World('Sable-15INVYF'),
    tip = [8496621.69, -11855311.86],
    ends = [
      [8496381.457, -11854658.499],
      [8496302.821, -11854800.116]
    ];
  const prefix = 'p1/541/-755/spine/';
  const crop = centerBox(tip, 150);
  for (const fs of [w.query(crop, 19), extract(w, crop, { zoom: 18 }).features])
    assert.ok(!fs.some(f => f.id.startsWith(prefix)), 'the old tip still has road or pavement');

  w.clear();
  const roads = w.query(centerBox(tip, 1000), 13, { roadsOnly: true });
  for (const [i, p] of ends.entries()) {
    const f = roads.find(f => f.id === prefix + i);
    assert.ok(f && dist(f.p[0], p) < 0.01, 'stop at the first side street');
    const near = w.query(centerBox(p, 20), 19).find(g => g.id === f.id);
    assert.deepEqual(near.p, f.p);
  }
  for (const mode of ['drive', 'walk']) {
    const graph = roadGraph(roads, { mode });
    for (const p of ends) {
      const turn = graph.nodes.find(n => dist(n.p, p) < 0.01);
      assert.equal(turn.next.length, 2);
      const [a, b] = turn.next.map(([i]) => unit(sub(graph.nodes[i].p, turn.p)));
      assert.ok(dot(a, b) < 0.5, 'the remaining corner opens at least 60 degrees');
    }
    for (const [a, b] of [ends, ends.slice().reverse()]) {
      const trip = pathfind(graph, a, b, { maxSnap: 0.01 });
      assert.ok(trip && trip.metres < 500 && trip.ways.includes('p1/541/-755/btkpa7x~b/s'));
    }
  }
});

const limit = centerBox([0, 0], 900);
const street = (key, p, attrs = {}) => line(key + '/s', p, { highway: 'residential', ...attrs });
const field = (...roads) => ({ kind: 'meadow', roads });
test('an empty return is measured past bends but never past a footpath or occupied frontage', () => {
  const a = street('a', [
      [0, 0],
      [8, 90],
      [24, 155],
      [30, 200]
    ]),
    b = street('b', [
      [30, 200],
      [45, 130],
      [60, 0]
    ]),
    link = street('link', [
      [-10, 0],
      [70, 0]
    ]);
  const local = [a, b],
    blocks = [field(a, b)];
  assert.deepEqual(retireEmptyEnds(local, blocks, [link], limit), []);
  assert.deepEqual(retireEmptyEnds(local, blocks, [link], limit, { grade: 0.15 }), local);
  const oneWay = street('link', link.p, { oneway: 'yes' });
  assert.deepEqual(retireEmptyEnds(local, blocks, [oneWay], limit), local);
  const walk = street(
    'walk',
    [
      [8, 90],
      [-30, 90]
    ],
    { highway: 'footway' }
  );
  const front = { kind: 'residential', roads: [a], ps: a.p.slice(0, 2) };
  for (const plan of [
    retireEmptyEnds(local, blocks, [link, walk], limit),
    retireEmptyEnds(local, [...blocks, front], [link], limit)
  ]) {
    assert.equal(plan.length, 1);
    assert.deepEqual(plan[0].p, a.p.slice(0, 2));
  }
});

test('a shortcut across two empty arms must be a public, two-way connection', () => {
  const a = street('a', [
      [0, 0],
      [30, 200]
    ]),
    b = street('b', [
      [30, 200],
      [60, 0]
    ]);
  const spur = street('spur', [
    [30, 200],
    [30, 280]
  ]);
  spur.turningHead = spur.p.at(-1);
  const local = [a, b, spur],
    blocks = [field(...local)];
  const run = tags =>
    retireEmptyEnds(
      local,
      blocks,
      [
        street(
          'link',
          [
            [-40, 0],
            [110, 0]
          ],
          tags
        )
      ],
      limit
    );
  assert.deepEqual(run({}), []);
  for (const tags of [
    { oneway: 'yes' },
    { access: 'private' },
    { motor_vehicle: 'no' },
    { highway: 'footway' },
    { foot: 'no' }
  ])
    assert.deepEqual(run(tags), [a, b]);
  const walk = street(
    'walk',
    [
      [30, 280],
      [39, 306]
    ],
    { highway: 'footway' }
  );
  const full = [...local, walk];
  assert.deepEqual(
    retireEmptyEnds(
      full,
      blocks,
      [
        street('link', [
          [-40, 0],
          [110, 0]
        ])
      ],
      limit
    ),
    full
  );
});

test('retain a developed side if the coast clipped one or both original corners', () => {
  const a = street('short', [
    [0, 0],
    [0, 75]
  ]);
  const trunk = street('road', [
    [-80, 0],
    [80, 0]
  ]);
  for (const y of [-15, 0]) {
    const blocks = [
      field(a),
      {
        kind: 'residential',
        roads: [a],
        ps: [
          [0, y],
          [0, 90]
        ]
      }
    ];
    assert.deepEqual(retireEmptyEnds([a], blocks, [trunk], limit), [a]);
  }
  const cross = street('cross', [
    [-40, 40],
    [40, 40]
  ]);
  const [part] = retireEmptyEnds([a], [field(a)], [trunk, cross], limit);
  assert.deepEqual(part.p, [
    [0, 0],
    [0, 40]
  ]);
  assert.equal(segDist2(part.p.at(-1), ...cross.p), 0);
  assert.deepEqual(a.p, [
    [0, 0],
    [0, 75]
  ]);
});

test('sub-centimetre overshoots and nearly straight shared ends produce one through junction', () => {
  for (const [seed, p, streets] of [
    [
      'Edge-58574061',
      [-8968341.251951, 9082322.823831],
      ['p0/-168/170/b11hhw98~bb/s', 'p0/-168/170/b11hhw98~bbba/s']
    ],
    [
      'Edge-3b099f59',
      [8939229.368057, 14423745.66393],
      ['p0/167/270/b1pkg3xf~abba/s', 'p0/167/270/b1pkg3xf~abbb/s']
    ]
  ]) {
    const w = new World(seed);
    const fs = w.query(centerBox(p, 140), 13, { roadsOnly: true });
    for (const order of [fs, fs.slice().reverse()])
      for (const mode of ['walk', 'drive']) {
        const graph = roadGraph(order, { mode });
        const near = graph.nodes.filter(n => dist(n.p, p) < 0.75);
        assert.equal(near.length, 1, seed);
        assert.ok(dist(near[0].p, p) < 0.0001);
        const arms = streets.map(id => near[0].next.find(e => e[2] === id));
        assert.ok(arms.every(Boolean));
        const [a, b] = arms.map(e => graph.nodes[e[0]].p);
        const trip = pathfind(graph, a, b, { maxSnap: 0.001 });
        assert.ok(trip && trip.ways.includes(streets[0]) && trip.ways.includes(streets[1]));
      }
  }
});
