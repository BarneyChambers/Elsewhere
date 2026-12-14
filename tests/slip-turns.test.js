import test from 'node:test';
import assert from 'node:assert/strict';
import { World, route, roadGraph, pathfind, extract, toOSM } from '../src/index.js';
import { centerBox, dist, lerp, line, dot, sub } from '../src/math.js';

test('partial M74 approaches cannot reverse onto either exit, including with the default fallback radius', () => {
  const w = new World('Survey-a27172ef');
  for (const [wrong, right, goal] of [
    [
      [9423.986, 1626.854],
      [9274.013, 1759.167],
      [9423.211, 1588.173]
    ],
    [
      [9844.583, 1251.164],
      [9993.268, 1117.401],
      [9844.942, 1289.698]
    ]
  ]) {
    const opts = { mode: 'drive', buffer: 800, maxSnap: 0.05 };
    assert.ok(Math.abs(route(w, right, goal, opts).metres - 230) < 0.02);
    for (const maxSnap of [0.05, 650]) {
      const bad = route(w, wrong, goal, { ...opts, maxSnap });
      assert.ok(!bad || bad.metres > 600);
    }
  }
});

function restrictionCount(xml) {
  const ways = new Map(
    [...xml.matchAll(/<way id="(\d+)".*?>(.*?)<\/way>/g)].map(m => [
      m[1],
      [...m[2].matchAll(/<nd ref="(\d+)"\/>/g)].map(q => q[1])
    ])
  );
  const seen = new Set();
  for (const match of xml.matchAll(/<relation id=".*?>(.*?)<\/relation>/g)) {
    if (!match[1].includes('k="type" v="restriction"')) continue;
    assert.match(match[1], /k="restriction" v="no_u_turn"/);
    const members = [...match[1].matchAll(/member type="(way|node)" ref="(\d+)" role="([a-z]+)"/g)];
    assert.deepEqual(
      members.map(m => [m[1], m[3]]),
      [
        ['way', 'from'],
        ['node', 'via'],
        ['way', 'to']
      ]
    );
    const [from, via, to] = members.map(m => m[2]);
    const id = from + '/' + via + '/' + to;
    assert.ok(!seen.has(id));
    seen.add(id);
    for (const ref of [from, to]) {
      const ids = ways.get(ref);
      assert.ok(ids && (ids[0] === via || ids.at(-1) === via));
    }
  }
  return seen.size;
}

for (const [seed, centre] of [
  ['Survey-a27172ef', [9634, 1439]],
  ['Halcyon', [-3672, -9430]]
]) {
  test(seed + ' keeps legal departures, arrivals and through trips in both directions', () => {
    const w = new World(seed),
      box = centerBox(centre, 650),
      fs = w.query(box, 13, { roadsOnly: true }),
      graph = roadGraph(fs),
      opts = { maxSnap: 0.02 };
    const links = fs.filter(f => f.tags.highway === 'motorway_link');
    assert.equal(links.length, 4);
    const main = new Set(fs.filter(f => f.tags.highway === 'motorway').map(f => f.id));
    for (const link of links) {
      const exit = !!link.tags.destination;
      const p = exit ? link.p[0] : link.p.at(-1);
      const j = graph.nodes.find(n => dist(n.p, p) < 0.02);
      const edges = graph.edges.filter(e => e.a === j.id || e.b === j.id);
      const sample = e => lerp(p, graph.nodes[e.a === j.id ? e.b : e.a].p, Math.min(0.6, 42 / e.metres));
      const ramp = sample(edges.find(e => e.way === link.id));
      const sides = edges.filter(e => main.has(e.way)).map(sample);
      assert.equal(sides.length, 2);
      for (const q of sides) {
        const [a, b] = exit ? [q, ramp] : [ramp, q];
        const plan = pathfind(graph, a, b, opts),
          span = dist(a, p) + dist(p, b);
        if (dot(sub(p, a), sub(b, p)) > 0) assert.ok(plan && Math.abs(plan.metres - span) < 0.05);
        else assert.ok(!plan || plan.metres > span + 100);
        assert.ok(pathfind(graph, q, p, opts));
        assert.ok(pathfind(graph, p, q, opts));
      }
      for (const [a, b] of [sides, [sides[1], sides[0]]]) {
        const trip = pathfind(graph, a, b, opts);
        assert.ok(trip?.ways.every(id => main.has(id)));
      }
    }
    assert.equal(restrictionCount(toOSM(extract(w, box, { zoom: 13 }))), 6);
    const tip = links[0].tags.destination ? links[0].p[0] : links[0].p.at(-1);
    const crop = centerBox([tip[0] + 28, tip[1]], 40);
    assert.ok(restrictionCount(toOSM(extract(w, crop, { zoom: 15 }))) > 0);
  });
}

test('an acute local turn is legal and a motorway shape point cannot act as a U-turn', () => {
  const make = highway =>
    line(
      'main',
      [
        [-120, 0],
        [-70, 0],
        [0, 0],
        [100, 0]
      ],
      { highway }
    );
  const slip = line(
    'exit',
    [
      [0, 0],
      [100, 20]
    ],
    { highway: 'motorway_link', oneway: 'yes' }
  );
  const opts = { maxSnap: 0.01 };
  const s = [40, 0],
    end = [55, 11];
  assert.ok(pathfind(roadGraph([make('secondary'), slip]), s, end, opts));
  const graph = roadGraph([make('motorway'), slip]);
  assert.equal(pathfind(graph, s, end, opts), null);
  assert.ok(pathfind(graph, [0, 0], end, opts));
  assert.ok(pathfind(graph, [-20, 0], end, opts));
});
