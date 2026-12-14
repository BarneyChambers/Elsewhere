import test from 'node:test';
import assert from 'node:assert/strict';
import { World, extract, pathfind, roadGraph, route, toOSM } from '../src/index.js';
import { coastalPlaces } from '../src/coast.js';
import { along, centerBox, dist, hits, overlaps, segDist2 } from '../src/math.js';

const separation = (p, way) => Math.sqrt(Math.min(...way.p.slice(1).map((q, i) => segDist2(p, way.p[i], q))));

for (const [seed, link] of [
  ['Survey-9e645b76', '0-211'],
  ['junction-6', '0-48']
]) {
  test('district road shares the bay avenue to a dry fork in ' + seed, () => {
    const w = new World(seed),
      town = coastalPlaces(w).find(t => t.metro);
    const roads = w.cityNetwork(town, { roadsOnly: true });
    const arm = roads.find(f => f.id === 'bay/metro/connector/' + link),
      avenue = roads.find(f => f.id === 'bay/inner'),
      harbour = roads.find(f => f.id === 'bay/waterfront/access');
    assert.ok(avenue && arm && harbour);
    const fork = arm.p[0],
      shared = dist(fork, town.p),
      destination = along(arm.p, 270);
    assert.ok(shared > 185 && separation(fork, avenue) < 0.01);
    assert.ok(separation(along(arm.p, 75), avenue) > 35);
    let parallel = 0;
    for (let d = 1; d <= 500; d++) if (separation(along(arm.p, d), avenue) < 5) parallel++;
    assert.ok(parallel <= 10);
    const graph = roadGraph(roads);
    const trip = pathfind(graph, harbour.p.at(-1), destination, { maxSnap: 0.1 });
    assert.deepEqual(trip?.ways, [harbour.id, avenue.id, arm.id]);
    const fs = w.query(centerBox(fork, 620), 19);
    const node = roadGraph(fs).nodes.find(v => dist(v.p, fork) < 0.01);
    assert.equal(node.next.length, 3);
    assert.ok(node.next.every(([, metres]) => metres > 5));
    for (const mode of ['drive', 'walk']) {
      const trip = route(w, town.p, destination, { mode, maxSnap: 0.1, buffer: 230 });
      assert.ok(Math.abs(trip?.metres - shared - 270) < 0.1);
      assert.ok(trip.ways[0].startsWith(avenue.id) && trip.ways.at(-1).startsWith(arm.id));
    }

    const near = fs.filter(
      f => f.kind === 'line' && (f.id.startsWith(arm.id + '/') || f.id.startsWith(avenue.id + '/'))
    );
    const buildings = fs.filter(f => f.tags.building);
    for (const road of [avenue, arm]) {
      assert.ok(buildings.some(f => f.tags['addr:street'] === road.tags.name));
      assert.ok(near.some(f => f.id.startsWith(road.id + '/') && f.tags.footway === 'sidewalk'));
    }
    for (const f of near)
      for (const house of buildings) {
        if (!hits(f.box, house.box)) continue;
        for (let i = 1; i < f.p.length; i++)
          assert.ok(!overlaps([f.p[i - 1], f.p[i]], house.p), house.id + ' ' + f.id);
      }
    if (seed === 'Survey-9e645b76') {
      // The inside pavements should meet without sending walkers into a
      // driveway or onto the carriageway.
      const a = near.find(f => f.id === avenue.id + '/part/0/pavement1/1'),
        b = near.find(f => f.id === arm.id + '/part/0/pavement-1/1');
      const walk = pathfind(
        roadGraph([a, b], { mode: 'walk' }),
        along(a.p, dist(a.p[0], fork) + 65),
        along(b.p, 60),
        { maxSnap: 0.1 }
      );
      assert.deepEqual(walk?.ways, [a.id, b.id]);
      assert.ok(walk.metres < 120);
    }

    // Fresh crops plan the same fork even when the roads-only graph has
    // never been requested. There is a single shared vertex in OSM XML.
    const tiny = centerBox(fork, 110),
      data = extract(new World(seed), tiny, { zoom: 19 });
    const xml = toOSM(data).split('\n');
    const refs = road => {
      const f = data.features.find(g => g.tags.name === road.tags.name && g.tags.highway === road.tags.highway);
      assert.ok(f.p.some(p => dist(fork, p) < 0.01));
      const way = xml.find(
        s =>
          s.startsWith('<way ') && s.includes('k="highway"') && s.includes('k="name" v="' + road.tags.name + '"')
      );
      return [...way.matchAll(/<nd ref="([^"]+)"/g)].map(m => m[1]);
    };
    const sharedRefs = refs(avenue),
      branch = refs(arm);
    assert.deepEqual(
      sharedRefs.filter(x => branch.includes(x)),
      [branch[0]]
    );
  });
}
