import test from 'node:test';
import assert from 'node:assert/strict';
import { World, extract, pathfind, roadGraph } from '../src/index.js';
import { coastalPlaces } from '../src/coast.js';
import { metroLayout } from '../src/metro.js';
import { centerBox, dist, key, lerp, segDist2 } from '../src/math.js';
import { land } from '../src/terrain.js';

const baySeed = 'Survey-951a746e';

test('clipped bay arteries stay dry and end at public junctions', () => {
  // Include multiple successive coves, a short detached sliver and an
  // arterial which continues onto a village approach at a two-way node.
  for (const [seed, outer] of [
    [baySeed, [6, 7]],
    ['barney', [6, 7]],
    ['tidal-2', [2, 5, 6, 7]],
    ['tidal-6', [6, 7]],
    ['tidal-8', [2, 6, 7]],
    ['tidal-19', [5, 6, 7]]
  ]) {
    const w = new World(seed),
      site = coastalPlaces(w).find(t => t.metro);
    const model = metroLayout(w, site),
      graph = roadGraph(model.network);
    const arterial = model.network.filter(f => f.id.includes('/artery'));
    assert.equal(arterial.length, 8, seed);
    const nodes = new Map(graph.nodes.map(n => [key(n.p, 100), n]));
    for (const f of arterial) {
      assert.doesNotMatch(f.id, /_shore/);
      for (let i = 1; i < f.p.length; i++) {
        const a = f.p[i - 1],
          b = f.p[i],
          steps = Math.ceil(dist(a, b) / 29);
        for (let j = 0; j <= steps; j++) assert.ok(land(w, ...lerp(a, b, j / steps)) > 0, f.id);
      }
    }
    for (const i of outer) {
      const f = arterial.find(g => g.id === 'bay/metro/artery' + i),
        p = f.p.at(-1);
      const node = nodes.get(key(p, 100));
      assert.ok(
        node.next.some(([, , id]) => id !== f.id),
        seed + ' ' + f.id
      );
      assert.ok(pathfind(graph, site.p, p, { maxSnap: 0.1 }), f.id);
    }
  }
});

test('Р-41 and Р-6 carry trips past the coves on their original references', () => {
  const w = new World(baySeed),
    site = coastalPlaces(w).find(t => t.metro);
  const model = metroLayout(w, site),
    graph = roadGraph(model.network);
  // Fixed points on the old dry arms, well past either former shoreline.
  for (const [i, ref, start, end, centre] of [
    [0, 'Р-41', [-61580.08, 331246.19], [-57090.6, 327871.69], [-59447.23, 329323.77]],
    [2, 'Р-6', [-35639.72, 330655.86], [-29739.67, 332293.23], [-32253.01, 331135.17]]
  ]) {
    const id = 'bay/metro/artery' + i;
    const trip = pathfind(graph, start, end, { maxSnap: 0.1 });
    assert.deepEqual(trip?.ways, [id]);
    assert.ok(trip.metres < 1.3 * dist(start, end));
    const b = centerBox(centre, 150);
    const way = features =>
      features.find(
        f =>
          f.id.startsWith(id + ':') &&
          f.tags.ref === ref &&
          f.p.slice(1).some((p, j) => segDist2(centre, f.p[j], p) < 0.5)
      );
    const road = way(w.query(b, 14));
    assert.ok(road && !road.tags.bridge);
    assert.deepEqual(way(w.query(centerBox(centre, 75), 17)).p, road.p);
    assert.ok(way(extract(w, b, { zoom: 14 }).features));
  }
  const crossing = [-59215, 329022];
  assert.ok(
    extract(w, centerBox(crossing, 25), { zoom: 14 }).features.some(
      f => f.tags.railway === 'level_crossing' && dist(f.p[0], crossing) < 1
    )
  );
  const access = model.water.find(f => f.id.endsWith('/access'));
  const drive = pathfind(graph, site.p, access.p.at(-1), { maxSnap: 0.1 });
  assert.ok(drive.ways.includes(access.id));
});
