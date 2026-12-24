import test from 'node:test';
import assert from 'node:assert/strict';
import { World, pathfind, roadGraph } from '../src/index.js';
import { centerBox, dist, intersection, segDist2 } from '../src/math.js';
import { site, transport } from '../src/network.js';
import { joinThroughBridge } from '../src/shire-junctions.js';
import { segments } from '../src/topology.js';

const crossings = [
  // Seed, site, road in service, redirected lane, local ends retained.
  ['Weald', -2237, -2363, 'Lockbridge', 'Brierworth', 2],
  ['Weald', -2987, -2348, 'Canterden', 'Claystead', 2],
  ['Cotswold', -150, 2287, 'Glenheath', 'Kirkwell', 2],
  ['Quay', -2549, 333, 'Westbury', 'Claystone', 2],
  ['Quay', -1321, -2639, 'Bishopwell', 'Sandcliff', 1],
  ['Willowbrook', -3175, -2225, 'Marshaven', 'Fleetmill', 1],
  ['Willowbrook', -3335, -2163, 'Ashill', 'Deerhill', 1]
];

for (const [seed, x, y, main, lane, ends] of crossings) {
  test(lane + ' Road shares a single crossing with ' + main + ' Road', () => {
    const w = new World(seed), town = site(w, 2, x, y);
    const box = centerBox(town.p, 720);
    const fs = w.query(box, 19), water = fs.filter(f => f.tags.waterway);
    const roads = fs.filter(f => f.tags.highway);
    const decks = roads.filter(f => f.tags.bridge && f.tags.name === main + ' Road' &&
      water.some(g => g.p.some((b, j) => j && f.p.some((a, i) =>
        i && intersection(f.p[i - 1], a, g.p[j - 1], b)))));
    assert.equal(decks.length, 1);
    const [deck] = decks;
    assert.ok(!roads.some(f => f.tags.name === lane + ' Road' && f.tags.bridge));
    // No other road enters the deck, even if the router would treat it
    // as an overpass or ignore the shared interior segment.
    for (const f of roads) if (f !== deck) for (let i = 1; i < deck.p.length; i++) {
      for (let j = 1; j < f.p.length; j++) {
        const hit = intersection(deck.p[i - 1], deck.p[i], f.p[j - 1], f.p[j]);
        if (hit) assert.ok(Math.min(dist(hit.p, deck.p[0]), dist(hit.p, deck.p.at(-1))) < 0.02, f.id);
      }
    }

    const branches = transport(w, box).filter(f => f.tags.name === lane + ' Road');
    assert.equal(branches.length, ends);
    const graph = roadGraph(fs);
    let destination;
    for (const f of branches) {
      const stub = f.id.endsWith('/approach/' + town.id);
      const path = f.to === town.id ? f.p.slice().reverse() : f.p;
      const junction = stub ? path.at(-1) : path[0];
      if (stub) assert.deepEqual(path[0], town.p);
      else destination = path[3];
      const node = graph.nodes.find(n => dist(n.p, junction) < 0.02);
      assert.ok(node && !node.level && node.next.length >= 3, 'ground-level fork');
      for (let j = 1; j < deck.p.length; j++)
        assert.ok(segDist2(junction, deck.p[j - 1], deck.p[j]) >= 17 ** 2, 'beyond the abutment');
      const crop = transport(new World(seed), centerBox(junction, 5));
      assert.deepEqual(crop.find(g => g.id === f.id)?.p, f.p, 'stable from either bank');
    }
    for (const network of [graph, roadGraph(fs, { mode: 'walk' })]) {
      for (const [a, b] of [[town.p, destination], [destination, town.p]]) {
        const trip = pathfind(network, a, b, { maxSnap: 0.05 });
        assert.ok(trip?.ways.includes(deck.id), 'cross the river on the shared deck');
      }
    }
  });
}

test('a nearby elevated, controlled, private or rail crossing cannot take a village lane', () => {
  const w = new World('Weald'), town = site(w, 2, -2237, -2363);
  const survey = centerBox(town.p, 740), water = w.query(survey, 19).filter(f => f.tags.waterway);
  const wet = segments(water, 136, survey).grid;
  const roads = transport(w, survey, 1), host = roads.find(f => f.tags.name === 'Lockbridge Road');
  const stream = water.find(f => f.id === 'river/724/-331');
  const { p: [x, y] } = town;
  const lane = {
    id: 'side', stream: stream.id, p: [x - 301, y + 271], direction: [-0.84, 0.54],
    i: 1, ps: [town.p, [x - 450, y + 405], [x - 520, y + 465]]
  };
  const env = { survey, wet, water, roads };
  assert.ok(joinThroughBridge(w, lane, [host], env)?.stub);
  for (const tags of [{ bridge: 'yes' }, { tunnel: 'yes' }, { railway: 'rail' }, { oneway: 'yes' },
    { highway: 'motorway' }, { motorroad: 'yes' }, { lanes: '4' }, { layer: '1' }, { access: 'private' }]) {
    const excluded = { ...host, tags: { ...host.tags, ...tags } };
    assert.equal(joinThroughBridge(w, lane, [excluded], env), undefined, JSON.stringify(tags));
  }
});
