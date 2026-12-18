import test from 'node:test';
import assert from 'node:assert/strict';
import { World, route, pathfind, roadGraph, extract, toOSM } from '../src/index.js';
import { sharedAvenue } from '../src/city.js';
import { site, anchors } from '../src/network.js';
import { coastalPlaces } from '../src/coast.js';
import { centerBox, inside, centroid, dist, segDist2, along, length, line, hits } from '../src/math.js';

const near = (p, f, d) => f.p.some((q, i) => i && segDist2(p, f.p[i - 1], q) < d * d);
function run(f, g, d, crop) {
  let consecutive = 0,
    longest = 0;
  const total = length(f.p);
  for (let i = 0; i <= total; i++) {
    const p = along(f.p, i);
    consecutive = (!crop || inside(p, crop)) && near(p, g, d) ? consecutive + 1 : 0;
    longest = Math.max(longest, consecutive);
  }
  return longest;
}

test('Lövgatan and Vikgatan occupy distinct streets and the addresses still reach public roads', () => {
  const seed = 'Survey-3ff47f1c',
    w = new World(seed),
    town = site(w, 0, 167, -202);
  const c = [8927960, -10801379],
    crop = centerBox(c, 130, 77),
    box = centerBox(c, 180, 145);
  const scene = w.query(centerBox(c, 620), 18);
  const inner = scene.find(f => f.id === town.id + '/inner'),
    avenue = scene.find(f => f.id === town.id + '/spine/4');
  assert.equal(inner.tags.name, 'Vikgatan');
  assert.equal(avenue.tags.name, 'Lövgatan');
  assert.ok(run(inner, avenue, 2) < 24);
  assert.ok(run(inner, avenue, 5, crop) === 0);
  const corridor = scene.filter(f => f.id.startsWith(avenue.id + '/pavement'));
  const pavement = corridor.filter(f => f.kind === 'line');
  const kerbs = corridor.filter(f => f.kind !== 'line');
  assert.ok(kerbs.length > 0);
  for (const k of kerbs) {
    assert.equal(k.kind, 'point');
    assert.equal(k.tags.kerb, 'lowered');
    assert.equal(k.tags.tactile_paving, 'yes');
    assert.ok(pavement.some(walk => k.id.startsWith(walk.id + '/side/')));
  }
  assert.equal(pavement.length, 2);
  for (const f of pavement) assert.equal(run(f, inner, 3.5, crop), 0);
  const frontages = new Map(scene.filter(f => f.tags.building && inside(centroid(f.p), box)).map(f => [f.id, f]));
  const access = scene.filter(f => f.id.endsWith('/access') && frontages.has(f.id.slice(0, -7)));
  assert.ok(access.length > 55);
  for (const f of access) {
    const home = frontages.get(f.id.slice(0, -7));
    assert.ok(
      scene.some(g => g.tags.highway && g.tags.name === home.tags['addr:street'] && near(f.p[0], g, 0.05)),
      f.id
    );
  }
  const aisles = scene.filter(f => f.tags.service === 'parking_aisle' && inside(f.p.at(-1), box));
  assert.ok(aisles.length >= 2);
  for (const a of aisles)
    for (const [start, end] of [
      [a.p.at(-1), town.p],
      [town.p, a.p.at(-1)]
    ]) {
      assert.ok(route(w, start, end, { maxSnap: 0.05 })?.ways.includes(a.id));
    }
  for (const p of town.rim) assert.ok(route(w, p, town.p, { maxSnap: 0.05 }));
  const fresh = new World(seed, { cacheScale: 0.06 });
  const small = fresh.query(crop, 18);
  for (const f of [inner, avenue, ...pavement])
    if (hits(f.box, crop))
      assert.deepEqual(
        small.find(g => g.id === f.id),
        f
      );
  const data = extract(w, crop, { zoom: 18 }),
    xml = toOSM(data);
  for (const f of [inner, avenue]) assert.ok(xml.includes('k="name" v="' + f.tags.name + '"'));
  assert.equal(
    run(
      data.features.find(f => f.id === inner.id),
      data.features.find(f => f.id === avenue.id),
      5
    ),
    0
  );
});

test('a collinear cape high street owns the middle of its avenue exactly once', () => {
  const w = new World('Survey-b9ff7355'),
    t = coastalPlaces(w).find(t => t.id === 'cape/1');
  const inner = anchors(w, t)[1],
    box = centerBox(t.p, 470),
    scene = w.query(box, 16);
  const arms = scene.filter(f => f.id === t.id + '/spine/0' || f.id === t.id + '/spine/0/continuation');
  assert.equal(arms.length, 2);
  for (const f of arms) {
    assert.ok(run(inner, f, 0.1) <= 1);
    assert.equal([inner.p[0], inner.p.at(-1)].filter(p => near(p, f, 0.01)).length, 1);
    assert.equal(f.tags.name, arms[0].tags.name);
  }
  const start = along(arms[0].p, length(arms[0].p) - 40),
    end = along(arms[1].p, 40);
  const data = extract(w, box, { zoom: 16 });
  for (const mode of ['walk', 'drive']) {
    const opts = { mode, maxSnap: 0.05 };
    for (const trip of [route(w, start, end, opts), pathfind(roadGraph(data.features, opts), start, end, opts)]) {
      assert.ok(trip && Math.abs(trip.metres - dist(start, end)) < 0.05);
      assert.ok(trip.ways.includes(inner.id) && arms.every(f => trip.ways.includes(f.id)));
    }
  }
});

test('an acute crossing and paired one-way carriageways retain their own centre lines', () => {
  const approach = line(
    'approach',
    [
      [-210, 0],
      [210, 0]
    ],
    { highway: 'secondary' }
  );
  const acute = line(
    'cross',
    [
      [-85, -19],
      [0, 0],
      [85, 19]
    ],
    { highway: 'tertiary' }
  );
  assert.deepEqual(sharedAvenue(approach, acute), [approach]);
  const east = line(
    'east',
    [
      [-200, 3],
      [200, 3]
    ],
    { highway: 'secondary', oneway: 'yes' }
  );
  const west = line(
    'west',
    [
      [200, -3],
      [-200, -3]
    ],
    { highway: 'secondary', oneway: 'yes' }
  );
  const pair = [...sharedAvenue(east, west), ...sharedAvenue(west, east)];
  const graph = roadGraph(pair);
  for (const f of [east, west]) {
    assert.ok(pathfind(graph, ...f.p, { maxSnap: 0.1 }));
    assert.equal(pathfind(graph, ...f.p.slice().reverse(), { maxSnap: 0.1 }), null);
  }
  const ramp = line(
    'join',
    [
      [-140, 3],
      [140, 3]
    ],
    { highway: 'motorway_link', oneway: 'yes' }
  );
  assert.deepEqual(sharedAvenue(east, ramp), [east]);
});
