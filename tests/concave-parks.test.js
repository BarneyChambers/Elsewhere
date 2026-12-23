import assert from 'node:assert/strict';
import test from 'node:test';
import { World, extract, pathfind, roadGraph, route } from '../src/index.js';
import { area, bounds, centerBox, centroid, contains, dist, line, pad, polygon, rectangle, ringsIntersect, segDist2 } from '../src/math.js';
import { corridorIndex, develop, zone } from '../src/blocks.js';

const walking = { mode: 'walk', maxSnap: 0.05, buffer: 320 };
const town = { k: 2, l: 2, name: 'Bend' };
const street = { highway: 'residential' };

// Only the short western remnant of the old road still meets the town.
// The large central gap is outside both the block and its mapped inset.
function horseshoe(tags = street, obstruct = [], detached = false) {
  const ps = [[0, 0], [120, 0], [120, 130], [91, 130], [91, 28], [29, 28], [29, 130], [0, 130]];
  const roads = ps.map((p, i) => line('edge' + i, [p, ps[(i + 1) % ps.length]], i ? {} : street));
  const block = { id: 'bend', kind: 'park', c: centroid(ps), A: area(ps), s: 350, ps, roads };
  const frontage = line('edge0_shore1', [[0, 0], [44, 0]], tags);
  const feeder = line('feeder', [[-32, -20], [0, 0]], street);
  const index = corridorIndex(detached ? [frontage] : [frontage, feeder, ...obstruct], pad(bounds(ps), 96));
  return { block, frontage, feeder, index };
}

test('the street survey selects a real surviving frontage and a dry interior point', () => {
  const { block, frontage, feeder, index } = horseshoe();
  const site = zone(block, town, index);
  assert.ok(!contains(block.c, block.ps));
  assert.ok(!contains(centroid(site.p), site.p));
  const [walk] = develop(block, town, index, 13);
  assert.equal(walk.id, 'bend/walk0');
  assert.ok(dist(walk.p[0], [30, 0]) < 1e-10);
  assert.deepEqual(site.arrival, walk.p[1]);
  assert.ok(contains(site.arrival, site.p));
  assert.deepEqual(develop(block, town, index), [walk]);
  const ways = [walk, frontage, feeder];
  const trip = pathfind(roadGraph(ways, walking), feeder.p[0], site.arrival, walking);
  assert.deepEqual(trip.ways, [feeder.id, frontage.id, walk.id]);
  assert.ok(!roadGraph(ways).edges.some(e => e.way === walk.id));
});

test('a recovered park cannot cross private land, detached roads, elevated approaches, rail or water', () => {
  const reject = ({ block, index }) => {
    assert.deepEqual(develop(block, town, index, 13), []);
    assert.equal(zone(block, town, index).arrival, undefined);
  };
  reject(horseshoe(street, [], true));
  for (const change of [{ foot: 'no' }, { foot: 'private' }, { access: 'private' }, { access: 'customers' },
    { access: 'no' }, { bridge: 'yes' }, { tunnel: 'yes' }, { highway: 'motorway' }, { highway: 'construction' }])
    reject(horseshoe({ ...street, ...change }));
  for (const tags of [{ railway: 'rail' }, { barrier: 'wall' }, { highway: 'service', access: 'private' }])
    reject(horseshoe(street, [line('barrier', [[-1, 6], [122, 6]], tags)]));
  // The centreline is dry but a corner of the paving would reach the water.
  const wet = polygon('pool', rectangle([31.2, 7], [1, 0], 0.6, 3), { natural: 'water' }, { surface: 'sea' });
  reject(horseshoe(street, [wet]));
  const bank = horseshoe();
  bank.index.banks = [wet];
  reject(bank);
  const analytic = horseshoe();
  analytic.index.onLand = ([, y]) => y < 2 || y > 9;
  reject(analytic);
  // A dry centre point does not suffice if its turning area is wet.
  const { block, index } = horseshoe();
  index.banks = [polygon('bank', rectangle([30, 18.7], [1, 0], 8, 0.4), { natural: 'water' })];
  const [shorter] = develop(block, town, index, 13);
  assert.ok(dist(shorter.p[1], [30, 11]) < 1e-10);
});

test('ordinary park spokes and cycling access retain their original positions', () => {
  const c = [0, 0], ps = rectangle(c, [1, 0], 118, 90);
  const roads = ps.map((p, i) => line('way' + i, [p, ps[(i + 1) % ps.length]], street));
  const block = { id: 'green', c, ps, kind: 'park', A: 118 * 90, axis: [1, 0], roads, s: 621 };
  const index = corridorIndex(roads, pad(bounds(ps), 35));
  index.parkSurvey = () => assert.fail('a valid park must not need a second survey');
  const fs = develop(block, town, index, 13);
  const walks = fs.filter(f => f.id.startsWith('green/walk'));
  assert.equal(walks.length, 4);
  assert.ok(walks.every(f => f.p[1] === c));
  assert.ok(fs.some(f => f.bikeStand));
  assert.equal(zone(block, town, index).arrival, undefined);
});

for (const [name, seed, root, pin, start, inside] of [
  ['Fonte del Sole', 'Halcyon', 'p0/52/96/b1rln0wj~abbbababaa', [2758229.843, 5144966.05],
    [2758165.750429826, 5144884.562530745], true],
  ['Granbro', 'Salt-1XQQGTC', 'p0/53/7/buj3qcb', [2823170.618, 379881.766],
    [2823109.7361443522, 380089.96324093227], false]
]) test(name + ' public walk reaches its search pin across map, street and export surveys', () => {
  const world = new World(seed), box = centerBox(pin, 470);
  const fs = world.query(box, 18);
  const site = fs.find(f => f.id === root + '/use');
  const walk = fs.find(f => f.id === root + '/walk0'), [gate, hub] = walk.p;
  assert.equal(contains(centroid(site.p), site.p), inside);
  assert.ok(contains(hub, site.p));
  if (inside) assert.deepEqual(hub, centroid(site.p));
  assert.deepEqual(site.arrival, hub);
  assert.ok(fs.some(f => f !== walk && !f.tags.access && !f.tags.bridge && f.tags.highway &&
    f.p.some((p, i) => i && segDist2(gate, p, f.p[i - 1]) < 1e-6)));
  for (const f of fs) if (['sea', 'river', 'basin'].includes(f.surface)) assert.ok(!ringsIntersect(walk.p, f.p));

  const other = new World(seed);
  const far = site.p.slice().sort((a, b) => dist(b, hub) - dist(a, hub))[0];
  const tiny = centerBox(far, 1);
  for (const zoom of [12, 13, 18])
    assert.deepEqual(other.query(tiny, zoom).find(f => f.id === site.id).arrival, hub);
  const nearby = other.nearby(hub, 'park', { limit: 30, radius: 350 });
  assert.deepEqual(nearby.find(f => f.id === site.id).p, hub);
  const compact = other.query(centerBox(gate, 1), 14, { display: true, compact: [] });
  assert.deepEqual(compact.find(f => f.id === walk.id).p, walk.p);
  const streets = other.query(box, 13, { roadsOnly: true, walkAccess: true });
  for (const features of [fs, streets, extract(world, box, { zoom: 18 }).features]) {
    assert.deepEqual(features.find(f => f.id === walk.id).p, walk.p);
    const trip = pathfind(roadGraph(features, walking), start, hub, walking);
    assert.equal(trip.ways.at(-1), walk.id);
    assert.ok(dist(trip.p.at(-1), hub) < 0.05);
  }
  const trip = route(other, start, hub, walking);
  assert.equal(trip.ways.at(-1), walk.id);
  assert.ok(dist(trip.p.at(-1), hub) < 0.05);
});
