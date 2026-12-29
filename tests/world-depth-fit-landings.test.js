import test from 'node:test';
import assert from 'node:assert/strict';
import { coastalPlaces } from '../src/coast.js';
import { indoorGraph, indoorRoute } from '../src/indoor.js';
import { add, contains, dist, lerp, normal, segDist2 } from '../src/math.js';
import { World } from '../src/world.js';
import { fitVenue } from '../src/world-depth/fit/contract.js';
import { resolveRole } from '../src/world-depth/id/contract.js';
import { resolveRole as lookup } from '../src/world-depth/resolve.js';

const options = { mode: 'wheelchair' };
const up = { startLevel: 0, endLevel: 1, maxSnap: 0.01 };
const down = { startLevel: 1, endLevel: 0, maxSnap: 0.01 };
const xyz = ([x, z], y) => [x, y, z];
const reverse = list => list.slice().reverse();

// Use the tower's measured pavement, both lift stops, lobby and five gallery
// spans. Only the proposed counters, staff allocation and dressing are new.
function inspectTower(seed) {
  const world = new World(seed, { cacheScale: 0.06 });
  const bay = coastalPlaces(world).find(place => place.id === 'bay');
  const site = world.landmarkSites(bay).find(row => row.type === 'observation_tower');
  const { viewing, arrival, design } = site.feature;
  const { lift, deck, base, elevation } = viewing;
  const walk = site.parts.find(f => f.id === lift + '/walk');
  const floor = site.parts.find(f => f.id === deck);
  const start = walk.p[0];
  const graph = indoorGraph(site.parts, options);
  const ring = graph.edges.filter(edge => edge.way === deck + '/gallery');
  assert.equal(ring.length, 5);
  const gallery = ring.map(({ a }) => graph.nodes[a].p);
  for (const [i, edge] of ring.entries()) {
    assert.equal(edge.b, ring[(i + 1) % ring.length].a);
    assert.ok(contains(gallery[i], floor.p));
  }
  const [lobby, near, counter, far, bend] = gallery;
  const { centre, axis } = design;
  const here = (x, z = 0) => add(add(centre, axis, x), normal(axis), z);
  const staff = [here(-10), here(-4)];
  for (const [from, to] of [staff, reverse(staff)]) {
    const trip = indoorRoute(graph, from, to, { maxSnap: 0.01 });
    assert.ok(Math.abs(trip.metres - 6) < 0.001);
  }
  const planKey = JSON.stringify([world.generatorId, seed, 'world', 1]);
  const state = { planKey, revision: 7, lastReceipt: { role: 'prior', revision: 7 } };
  const atlas = 'd503a2a2908e063d26bc231b20223ebe8b2cbb86';
  const pair = { generator: world.generatorId, atlas, pin: atlas, game: 'adc87a8fc013c4ca48474f098cf2940808e88925' };
  const role = 'T010-0001', canonical = 'T011-0001';
  const plan = { key: planKey, seed, version: 1, bindings: [
    { role, aliasOf: canonical, slot: 0 },
    { role: canonical, id: walk.id, siteId: site.id, level: 0, slot: 0, at: xyz(start, base) }
  ] };
  const identity = resolveRole(state, { planKey, schema: 1, role, entity: walk.id, level: 0, slot: 0 },
    { pair, plan, lookup });
  assert.equal(identity.ok, true);
  assert.equal(identity.receipt.canonicalRole, canonical);

  const point = (id, p, level, access = 'public') => ({ id, at: xyz(p, level ? elevation : base), level, access });
  const points = [
    point('street', start, 0), point('plaza', arrival, 0), point('deck', arrival, 1),
    point('lobby', lobby, 1), point('near', near, 1), point('counter', counter, 1),
    point('far', far, 1), point('bend', bend, 1),
    point('service', staff[0], 0, 'staff'), point('store', staff[1], 0, 'staff')
  ];
  const way = (id, from, to, access = 'public') => ({ id, from, to, access, kind: 'passage', width: 1.6, height: 2.4 });
  // Offer the lift before either supporting horizontal passage.
  const portals = [
    { ...way(lift, 'plaza', 'deck'), kind: 'lift' },
    { ...way(walk.id, 'street', 'plaza'), width: Number(walk.tags.width) },
    way('aisle', 'deck', 'lobby'), way('short', 'lobby', 'near'), way('queue', 'near', 'counter'),
    way('other', 'lobby', 'bend'), way('across', 'bend', 'far'), way('return', 'far', 'counter'),
    way('loading', 'service', 'store', 'staff')
  ];
  const socket = (room, fixture) => {
    const { at, access } = points.find(row => row.id === room);
    return { id: room + '/use', room, at, access, fixture };
  };
  const input = { parcel: site.id, door: walk.id, returnId: 'street', level: 0, portals,
    rooms: points.map(p => p.id).filter(id => id !== 'street' && id !== 'service'),
    sockets: [socket('counter', 'desk'), socket('store', 'stock')] };
  const solid = (id, kind, p, metres, y = elevation) => ({ id, kind, at: xyz(p, y), metres });
  const pack = { recipe: 'beacon', source: 'shell', fallback: 'simple', collision: 'box', metres: [1, 1, 1] };
  const desk = add(counter, axis, -1.35);
  assert.ok(contains(desk, floor.p));
  const solids = [
    solid('desk', 'fixture', desk, [0.65, 1, 0.65]),
    solid('stock', 'fixture', here(-2.65), [0.65, 1, 0.65], base),
    solid('obstruction', 'decor', lerp(arrival, lobby, 0.5), pack.metres),
    solid('clear', 'decor', here(0, -7), pack.metres)
  ];
  const context = { pair, seed, entrance: identity.receipt, points, service: 'service', closed: [], solids, pack };
  const inspect = (changes = {}, request = input) => {
    const args = [state, request, { ...context, ...changes }];
    const before = structuredClone(args);
    const result = fitVenue(...args);
    assert.deepEqual(args, before);
    assert.equal(result.next, state);
    assert.deepEqual(result.events, []);
    return result;
  };
  const refuse = (changes, reason, field, request) => {
    const result = inspect(changes, request);
    assert.equal(result.ok, false);
    assert.equal(result.reason, reason);
    assert.deepEqual(result.receipt, { field });
  };
  const queue = lerp(near, counter, 0.5);
  const occupied = solid('visitors', 'occupied', queue, [1, 1.8, 1]);
  const common = [walk.id, lift, 'aisle'];
  const measure = busy => {
    const result = inspect({ solids: busy ? [...solids, occupied] : solids });
    assert.equal(result.ok, true, result.reason);
    const { routes, blocked, suppressed } = result.receipt;
    assert.deepEqual(blocked, busy ? ['queue'] : []);
    assert.deepEqual(suppressed, ['obstruction']);
    const path = common.concat(busy ? ['other', 'across', 'return'] : ['short', 'queue']);
    assert.deepEqual(routes, input.sockets.map(({ id, room, access, fixture }, i) => {
      const inbound = i ? ['loading'] : path;
      return { socket: id, room, access, fixture, inbound, outbound: reverse(inbound) };
    }));
    // Independently close the occupied span in a copy of the real atlas
    // graph. Keep both snap candidates and adjacency consistent.
    const available = structuredClone(graph);
    if (busy) {
      const { a, b } = ring[1];
      available.edges = available.edges.filter(edge => edge.a !== a || edge.b !== b);
      for (const [u, v] of [[a, b], [b, a]]) {
        const node = available.nodes[u];
        node.next = node.next.filter(([to]) => to !== v);
      }
    }
    const expected = [start, arrival, lobby, ...(busy ? [bend, far] : [near]), counter];
    for (const [from, to, levels, steps] of [[start, counter, up, expected], [counter, start, down, reverse(expected)]]) {
      const trip = indoorRoute(available, from, to, levels);
      assert.deepEqual(trip.legs.map(leg => leg.role), ['approach', 'lift', 'exit']);
      assert.equal(trip.legs[1].fixture, lift);
      assert.equal(trip.legs[1].metres, viewing.height);
      assert.equal(trip.p.length, steps.length);
      trip.p.forEach((p, i) => assert.ok(dist(p, steps[i]) < 0.001));
      const aisle = trip.legs.find(leg => leg.level === 1).p;
      const nearest = Math.min(...aisle.slice(1).map((p, i) => segDist2(queue, aisle[i], p)));
      assert.ok(busy ? nearest > 1.2 ** 2 : nearest < 1e-8);
    }
    return result.receipt;
  };
  const idle = measure(false);
  const diverted = measure(true);
  assert.deepEqual(measure(false), idle);
  assert.deepEqual(fitVenue(...JSON.parse(JSON.stringify([state, input, context]))).receipt, idle);

  const inaccessible = ['no_accessible_route', 'input.sockets[0].room'];
  for (const [portal, feature] of [[walk.id, walk.id], [lift, lift], ['aisle', deck + '/lobby']]) {
    refuse({ closed: [portal] }, ...inaccessible);
    const cut = indoorGraph(site.parts, { ...options, closed: [feature] });
    assert.equal(indoorRoute(cut, start, counter, up), null);
    assert.equal(indoorRoute(cut, counter, start, down), null);
  }
  refuse({ closed: ['loading'] }, 'no_staff_route', 'input.sockets[1].room');
  refuse({ closed: ['other'], solids: [...solids, occupied] }, ...inaccessible);
  refuse({ solids: [...solids, solid('wall', 'structure', lerp(arrival, lobby, 0.5), [1, 2, 1])] }, ...inaccessible);
  refuse({ solids: [...solids, solid('crowd', 'occupied', counter, [1, 1.8, 1])] },
    'blocked_use_space', 'input.sockets[0].at');
  // A screen can interrupt the hand path outside the clear turning disc.
  const face = desk.map((n, i) => Math.max(n - 0.325, Math.min(counter[i], n + 0.325)));
  const screen = solid('screen', 'structure', lerp(counter, face, 0.9), [0.05, 0.12, 0.05], elevation + 0.94);
  refuse({ solids: [...solids, screen] }, 'blocked_interaction', 'input.sockets[0].fixture');
  refuse({ seed: seed === '0' ? '00' : '0' }, 'version_conflict', 'state.planKey');

  // A socket exactly at the top stop still needs an open horizontal
  // connection. A tiny stub below survey resolution must not count.
  const landing = { ...input, rooms: ['plaza', 'deck', 'store'],
    portals: [portals[0], portals[1], portals.at(-1)], sockets: [socket('deck', 'desk'), input.sockets[1]] };
  const upper = { points: points.filter(p => p.level === 0 || p.id === 'deck'),
    solids: [solid('desk', 'fixture', add(arrival, axis, -1.35), [0.65, 1, 0.65]), solids[1]] };
  assert.equal(indoorRoute(indoorGraph(site.parts, { ...options, closed: [deck + '/lobby'] }),
    start, arrival, up), null);
  refuse(upper, ...inaccessible, landing);
  const aisle = { ...landing, rooms: [...landing.rooms, 'lobby'], portals: [...landing.portals, portals[2]] };
  const stub = metres => ({ ...upper, points: [...upper.points, point('lobby', add(arrival, axis, metres), 1)] });
  refuse(stub(0.009), ...inaccessible, aisle);
  assert.equal(inspect(stub(0.02), aisle).ok, true);
  assert.equal(inspect({ ...upper, points: [...upper.points, point('lobby', lobby, 1)] }, aisle).ok, true);
  return { seed, name: site.name, height: viewing.height, idle, diverted };
}

for (const seed of ['0', '00']) {
  test('a tower counter needs a clear horizontal landing and a return route on seed ' + seed, t => {
    const { name, height } = inspectTower(seed);
    t.diagnostic(name + ', ' + height + ' m lift');
  });
}
