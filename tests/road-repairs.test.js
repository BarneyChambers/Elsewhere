import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/world.js';
import { centerBox, dist, line, segDist2 } from '../src/math.js';
import { splitBridges } from '../src/topology.js';
import { extract } from '../src/export.js';
import { pathfind, roadGraph } from '../src/path.js';

function both(fs, a, b, mode = 'drive') {
  const graph = roadGraph(fs, { mode });
  for (const [from, to] of [
    [a, b],
    [b, a]
  ]) {
    assert(pathfind(graph, from, to, { maxSnap: 0.1 }), 'unreachable ' + from + ' → ' + to);
  }
}
test('the inner street and connector in Fengshan share one deck and keep their named approaches', () => {
  const w = new World('Survey-5ced7794'),
    box = centerBox([0, 0], 115);
  for (const features of [w.query(box, 19), extract(w, box).features]) {
    const decks = features.filter(f => f.tags.bridge && ['花园大街', '中峰南路'].includes(f.tags.name));
    assert.equal(decks.length, 1);
    const deck = decks[0];
    assert.equal(deck.tags.layer, '1');
    assert(deck.p.some(p => dist(p, [0, 0]) < 0.01));
    for (const name of ['花园大街', '中峰南路']) {
      const street = features.find(f => f.tags.name === name && !f.tags.bridge && f.p.at(-1)[0] > 80);
      assert(street);
      const a = street.p[0],
        b = street.p[1];
      assert(dist(deck.p.at(-1), a) < 0.01);
      const p = a.map((x, i) => x + (43 * (b[i] - x)) / dist(a, b));
      both(features, [0, 0], p);
    }
  }
});

test('a cut-off turning head on 红湖路 stays walkable without advertising an isolated car road', () => {
  const w = new World('Survey-13f01103');
  const start = [-19912622.142, 8886531.083],
    end = [-19912679.186, 8886334.36];
  const fs = w.query(centerBox(start, 310), 19);
  const f = fs.find(f => f.id === 'p0/-373/166/bt8c5zp~abaabbaaaa/s');
  assert.equal(f.tags.highway, 'footway');
  assert.equal(f.tags.name, '红湖路');
  assert(!f.tags.maxspeed && !fs.some(g => g.id === f.id + '/turn'));
  assert(!roadGraph(fs).edges.some(e => e.way === f.id));
  both(fs, start, end, 'walk');
});

test('the bus waiting pad and short approach both stay out of Via degli Ulivi', () => {
  const w = new World('Survey-c2bc4733'),
    at = [615750.098, 7015453.346];
  const fs = w.query(centerBox(at, 100), 19);
  const platform = fs.find(
    f => f.tags.highway === 'bus_stop' && f.tags.name === 'Corso di Fontana del Pozzo' && dist(f.p[0], at) < 20
  );
  const path = fs.find(f => f.boarding === platform.id);
  const other = fs.find(f => f.tags.name === 'Via degli Ulivi');
  for (const p of path.p) {
    for (let i = 1; i < other.p.length; i++) assert(segDist2(p, other.p[i - 1], other.p[i]) >= 4.15 ** 2);
  }
  assert(w.query(centerBox(platform.p[0], 2), 19).some(f => f.id === platform.id));
});

test('separately routed pedestrian and one-way spans keep independent decks', () => {
  const road = line(
    'road',
    [
      [-60, 0],
      [0, 0],
      [70, 0]
    ],
    { highway: 'tertiary' }
  );
  const stream = line(
    'river',
    [
      [0, -70],
      [0, 80]
    ],
    { waterway: 'stream', width: '10' }
  );
  for (const tags of [{ highway: 'footway' }, { highway: 'residential', oneway: 'yes' }]) {
    const branch = line(
      'side',
      [
        [0, 0],
        [70, 3]
      ],
      tags
    );
    const parts = splitBridges([road, branch], [stream], null, []);
    assert.equal(parts.filter(f => f.tags.bridge).length, 2);
  }
});
