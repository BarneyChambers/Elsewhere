import test from 'node:test';
import assert from 'node:assert/strict';
import { World, extract, roadGraph, pathfind, metersPerPixel } from '../src/index.js';
import { centerBox, pad, hits, centroid, inside, dist, length, segDist2, intersection, key } from '../src/math.js';

test('a connected field track and one short branch serve the large cultivated patch', () => {
  const seed = 'Survey-b88cdd26',
    w = new World(seed),
    p = [-15556952, -15294875],
    m = metersPerPixel(14.63);
  const b = centerBox(p, 640 * m, 377.5 * m),
    fs = w.query(pad(b, 1200), 17);
  const fields = fs.filter(f => f.surface === 'field' && f.tags.landuse !== 'forest' && inside(centroid(f.p), b));
  const roads = fs.filter(f => f.tags.highway && f.kind === 'line');
  const distances = fields.map(f => {
    const c = centroid(f.p);
    return Math.sqrt(Math.min(...roads.flatMap(g => g.p.slice(1).map((q, i) => segDist2(c, g.p[i], q)))));
  });
  assert.equal(fields.length, 226);
  assert.ok(distances.filter(d => d > 1000).length <= 75);
  assert.ok(distances.filter(d => d > 500).length <= 140);
  const lanes = roads.filter(f => f.tags.highway === 'track' && hits(b, f.box));
  assert.equal(lanes.length, 2);
  const first = lanes.find(f => f.id.endsWith('/track')),
    branch = lanes.find(f => f.id === first.id + '/spur');
  assert.ok(first.p.some(q => dist(q, branch.p[0]) < 0.001));
  assert.ok(length(first.p) + length(branch.p) < 2500);
  const all = extract(w, b, { zoom: 17 }).features,
    walk = roadGraph(all, { mode: 'walk' }),
    drive = roadGraph(all);
  const link = walk.nodes.find(n => key(n.p) === key(branch.p[0]));
  assert.equal(link.next.length, 3);
  for (const f of lanes) {
    assert.equal(f.tags.access, 'agricultural');
    assert.ok(!drive.edges.some(e => e.way === f.id));
    const trip = pathfind(walk, first.p[0], f.p.at(-1), { maxSnap: 0.1 });
    assert.ok(trip.metres > 1500 && trip.metres < 1800);
    assert.ok(trip.ways.includes(first.id) && trip.ways.includes(f.id));
    const clip = centerBox(f.p.at(-1), 3);
    assert.deepEqual(
      new World(seed).query(clip, 13).find(g => g.id === f.id),
      f
    );
    const part = extract(new World(seed), clip, { zoom: 17 }).features.find(g => g.id.startsWith(f.id));
    assert.ok(part.p.some(q => dist(q, f.p.at(-1)) < 0.001));
    for (const obstacle of fs.filter(
      g =>
        hits(g.box, f.box) &&
        (g.tags.waterway || g.tags.building || g.tags.railway || g.tags.barrier || g.tags.natural === 'water')
    )) {
      for (let i = 1; i < f.p.length; i++)
        for (let j = 0; j < obstacle.p.length; j++) {
          if (j === 0 && obstacle.kind !== 'area') continue;
          assert.ok(!intersection(f.p[i - 1], f.p[i], obstacle.p[j], obstacle.p.at(j - 1)), obstacle.id);
        }
    }
  }
});
test('a boreal shore without a cultivated block gains no long tracks', () => {
  const w = new World('Survey-063b2abc');
  const fs = w.query(centerBox([12385454, -2095776], 4100, 2700), 13);
  assert.ok(!fs.some(f => f.tags.highway === 'track' && f.p.length > 4));
});
