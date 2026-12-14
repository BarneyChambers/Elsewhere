import test from 'node:test';
import assert from 'node:assert/strict';
import { World, chunkSize, extract, isOpenAt, route, toGeoJSON, toOSM } from '../src/index.js';
import { centerBox, contains, dist, hits, intersection, overlaps, pad, segDist2 } from '../src/math.js';
import { airportMarket, localAviation, passengerProgramme } from '../src/aviation.js';
import { coastalPlaces } from '../src/coast.js';
import { facilitiesFor } from '../src/facilities.js';
import { metroGround } from '../src/growth.js';
import { findSites } from '../src/network.js';
import { inspectAirport } from '../tools/aviation-audit.mjs';

const exact = { maxSnap: 0.05, buffer: 180 };
const walk = { ...exact, mode: 'walk' };
const check = (w, a) => assert.deepEqual(inspectAirport(w, a, true).errors, [], a.id);

test('passenger search returns the actual public door and freight retains a separate road', () => {
  const w = new World('Halcyon');
  const sites = w.airportsIn(centerBox([0, 0], 42500));
  const [hub] = sites.filter(s => s.aviation.roles.includes('passenger'));
  const [cargo] = sites.filter(s => s.aviation.type === 'cargo');
  for (const a of [hub, cargo]) {
    check(w, a);
    assert.match(a.aviation.code, /^E-[A-Z0-9]{7}$/);
    assert.equal(a.aviation.code, a.zone.tags.ref);
    assert.equal(w.nearby(a.p, a.aviation.code, { radius: 1 })[0].id, a.id);
    assert.ok(a.aviation.context.catchment >= a.aviation.context.population);
    assert.ok(a.aviation.context.runwayRelief >= 0);
  }
  const arrival = hub.aviation.arrival;
  const [result] = w.nearby(arrival.walk, 'airport terminal', { radius: 1 });
  assert.equal(result.airportId, hub.id);
  assert.equal(result.id, hub.id + '/terminal');
  assert.deepEqual(result.p, arrival.walk);
  assert.equal(result.feature.tags.aeroway, 'terminal');
  assert.equal(result.aviation.control, 'towered');
  assert.ok(isOpenAt(result.feature.tags, { day: 1, minutes: 750 }));
  assert.ok(route(w, arrival.gate, result.p, walk));
  assert.equal(route(w, arrival.gate, result.p, exact), null);
  assert.ok(route(w, arrival.gate, arrival.drive, exact));
  assert.ok(cargo.aviation.warehouses >= 2);
  assert.ok(['primary', 'secondary'].includes(cargo.aviation.context.roadClass));
  assert.equal(cargo.aviation.terminal, 'none');
  assert.equal(cargo.aviation.arrival.walk, null);
  assert.equal(w.nearby(cargo.p, 'cargo airport', { radius: 2 })[0].id, cargo.id);
  assert.deepEqual(w.nearby(cargo.p, 'passenger terminal', { radius: 2000 }), []);
  assert.throws(() => w.airportsIn([1, 2, 0, 3]), RangeError);
  assert.throws(() => w.airportsIn([0, 0, 10, Infinity]), RangeError);
  assert.throws(() => w.airportsIn([0, 0, 700000, 0]), RangeError);
});

test('a midfield approach goes around one end and connects both platforms in both directions', () => {
  const w = new World('Survey-fc3c2768');
  const a = w.startingFacilities().find(s => s.terminal);
  check(w, a);
  const { arrival, terminal } = a.aviation;
  assert.equal(terminal, 'midfield');
  assert.equal(arrival.platforms.length, 2);
  const official = arrival.platforms.map(f => f.id).sort();
  for (const z of [15, 16, 18]) {
    const stops = w.query(a.zone.box, z).filter(f => f.tags.bus === 'yes' && contains(f.p[0], a.zone.p));
    assert.deepEqual(stops.map(f => f.id).sort(), official);
  }
  const gateStop = arrival.platforms.find(f => f.id.endsWith('/gateway-bus'));
  const hallStop = arrival.platforms.find(f => f.id.endsWith('/bus'));
  for (const [p, q] of [
    [arrival.gate, gateStop.p],
    [arrival.walk, hallStop.p]
  ]) {
    for (const [u, v] of [
      [p, q],
      [q, p]
    ]) {
      assert.ok(route(w, u, v, walk)?.metres < 130);
      assert.equal(route(w, u, v, exact), null);
    }
  }
  assert.ok(route(w, arrival.gate, arrival.drive, exact)?.metres > 3000);
  assert.ok(!a.features.some(f => f.tags.route));
  const farm = w.startingFacilities().find(s => s.aviation?.roles.includes('agricultural'));
  assert.equal(farm.aviation.surface, 'grass');
  assert.ok(farm.aviation.context.crops > 0.55);
  check(w, farm);
});

test('a retired field and an emergency heliport keep independent status and permissions', () => {
  const w = new World('ApronControl-4'),
    b = centerBox([0, 0], 43000);
  const [old] = w.airportsIn(b, { status: 'disused' });
  const [heli] = w.airportsIn(b, { role: 'emergency', access: 'emergency' });
  for (const s of [old, heli]) {
    check(w, s);
    assert.equal(s.aviation.terminal, 'none');
    assert.equal(s.aviation.runways, 0);
    assert.ok(s.roads.every(f => f.tags.access === 'private'));
    assert.deepEqual(w.nearby(s.p, 'airport terminal', { radius: 500 }), []);
  }
  assert.ok(heli.aviation.pads > 0);
  assert.equal(w.nearby(heli.p, 'helipad', { radius: 1 })[0].id, heli.id);
  assert.ok(heli.features.some(f => f.tags.aeroway === 'helipad' && f.kind === 'area'));
  assert.equal(old.aviation.control, 'none');
  assert.ok(old.features.some(f => f.tags['disused:aeroway'] === 'runway'));
  assert.ok(!old.features.some(f => f.tags.aeroway));
  assert.ok(!w.airportsIn(b).some(s => s.id === old.id));
  assert.deepEqual(w.nearby(old.p, 'airport', { radius: 1 }), []);
  assert.equal(w.nearby(old.p, 'disused airport', { radius: 1 })[0].id, old.id);
  assert.equal(w.nearby(old.p, old.aviation.code, { radius: 1 })[0].id, old.id);
  const closed = extract(w, pad(old.box, 10), { zoom: 16 });
  assert.match(toOSM(closed), /k="disused:aeroway" v="runway"/);
  const military = w.startingFacilities().find(s => s.kind === 'military');
  assert.equal(military.features.length, 1);
  assert.equal(military.roads.length, 0);
  assert.equal(military.aviation, undefined);
});

test('a water lane sits inside the sampled sea and joins a public pier without a road in water', () => {
  const w = new World('Halcyon');
  const [a] = w.airportsIn(centerBox(w.earth.head.p, 20000), { type: 'seaplane' });
  check(w, a);
  assert.equal(a.roads.length, 0);
  assert.ok(a.features.filter(f => f.kind === 'line').every(f => f.tags.surface === 'water'));
  const pierTown = coastalPlaces(w).find(t => a.road.startsWith(t.id + '/'));
  const trip = route(w, pierTown.p, a.aviation.arrival.walk, walk);
  assert.ok(trip.ways.includes(a.road));
  assert.equal(route(w, pierTown.p, a.aviation.arrival.walk, exact), null);
  assert.equal(w.nearby(a.p, 'seaplane base', { radius: 2 })[0].id, a.id);
  const data = extract(w, centerBox(a.p, 34), { zoom: 15 });
  const zone = data.features.find(f => f.id === a.id);
  assert.deepEqual(zone.aviation, a.aviation);
  const lane = data.features.find(f => f.tags.aeroway === 'runway');
  assert.equal(lane.airportId, a.id);
  const geo = toGeoJSON(data).features.find(f => f.id === lane.id);
  assert.equal(geo.properties.surface, 'water');
});

test('crossing and open V strips have different pavement topology, with usable hangars', () => {
  for (const [seed, p, form] of [
    ['Aviation-609525ea34', [247706, -156068], 'intersecting'],
    ['Aviation-2e486893be', [-6964, -22659], 'open_v']
  ]) {
    const w = new World(seed);
    const [field] = w.airportsIn(centerBox(p, 450), { type: 'airstrip' });
    check(w, field);
    assert.equal(field.aviation.configuration, form);
    const [a, b] = field.features.filter(f => f.tags.aeroway === 'runway');
    const crossing = intersection(a.p[0], a.p.at(-1), b.p[0], b.p.at(-1));
    assert.equal(!!crossing, form === 'intersecting');
    if (crossing) for (const f of [a, b]) assert.ok(f.p.some(q => dist(q, crossing.p) < 0.001));
    if (form === 'open_v') assert.ok(field.aviation.roles.includes('training'));
  }
});

test('a remote gravel field remains public and stable across chunks, display zoom and cache order', () => {
  const w = new World('Aviation-dca5968bf5', { cacheScale: 0.04 });
  const p = [1884636, 18203961];
  const [a] = w.airportsIn(centerBox(p, 120), { role: 'remote' });
  check(w, a);
  assert.equal(a.aviation.surface, 'gravel');
  assert.equal(a.aviation.access, 'public');
  assert.equal(a.aviation.control, 'non_towered');
  assert.equal(w.nearby(a.p, 'remote airstrip', { radius: 1 })[0].id, a.id);
  const z = 16,
    side = chunkSize(z),
    [x, y] = p.map(q => Math.floor(q / side));
  const window = [(x - 1) * side, (y - 1) * side, (x + 2) * side, (y + 2) * side];
  const all = w.query(window, z).filter(f => f.airportId === a.id);
  const tiles = new Map();
  w.clear();
  for (let i = x + 1; i >= x - 1; i--)
    for (let j = y + 1; j >= y - 1; j--) {
      const tile = w.chunk(i, j, z);
      for (const f of tile.features.filter(f => f.airportId === a.id)) {
        assert.ok(hits(f.box, tile.bounds));
        if (tiles.has(f.id)) assert.deepEqual(f, tiles.get(f.id));
        tiles.set(f.id, f);
      }
    }
  assert.equal(tiles.size, all.length);
  for (const f of all) assert.deepEqual(tiles.get(f.id), f);
  for (const zoom of [10, 13, 16, 19])
    assert.deepEqual(
      w.query(centerBox(a.p, 1), zoom).find(f => f.id === a.id),
      a.zone
    );
  assert.deepEqual(w.airportsIn(centerBox(p, 120))[0], a);
});

test('sparse tundra and desert settlements use different field surfaces and seasons', () => {
  const w = new World('Halcyon');
  for (const [p, biome, surface, status] of [
    [[10347083, -4259984], 'tundra', 'snow', 'seasonal'],
    [[4467150, 1749893], 'desert', 'compacted', 'active']
  ]) {
    const [a] = w.airportsIn(centerBox(p, 125), { role: 'remote', access: 'public', status });
    check(w, a);
    assert.equal(a.aviation.context.biome, biome);
    assert.equal(a.aviation.surface, surface);
    assert.equal(a.aviation.status, status);
    assert.ok(a.features.some(f => f.tags.aeroway === 'runway' && f.tags.surface === surface));
    assert.equal(a.zone.tags.seasonal, status === 'seasonal' ? 'yes' : undefined);
    assert.equal(w.nearby(p, 'airstrip', { radius: 10 })[0].id, a.id);
    const time = { day: 1, minutes: 780 };
    assert.equal(isOpenAt(a.zone.tags, time), null);
    assert.deepEqual(w.nearby(p, 'airstrip', { radius: 10, openAt: time }), []);
  }
});

test('shallow cuts leave distinct vertices in both open V turf panels', () => {
  for (const [seed, p] of [
    ['Aviation-f7280b91be', [837086, -13890537]],
    ['Aviation-cda08e158a', [-4927, 24243]]
  ]) {
    const w = new World(seed);
    const [field] = w.airportsIn(centerBox(p, 120), { type: 'airstrip' });
    check(w, field);
    assert.equal(field.aviation.configuration, 'open_v');
    const panels = field.features.filter(f => f.surface === 'infield');
    assert.ok(panels.length >= 2);
    for (const f of panels)
      for (const ring of [f.p, ...(f.holes || [])])
        assert.ok(ring.every((q, i) => dist(q, ring.at(i - 1)) > 0.03));
  }
});

test('an apron node cannot collapse on export and a driveway cannot join a flyover', () => {
  const w = new World('Aviation-2b3123d8fa');
  const [field] = w.airportsIn(centerBox([228334, -40588], 300));
  check(w, field);
  const apron = extract(w, pad(field.box, 5), { zoom: 16 }).features.find(f => f.id === field.id + '/taxi/apron');
  assert.ok(apron.p.every((q, i) => !i || dist(q, apron.p[i - 1]) > 0.01));
  const other = new World('Aviation-768e4253ab');
  const sites = other.airportsIn(centerBox([-5939785, 5217], 22000), { status: 'all' });
  assert.ok(sites.length);
  const former = [-5940238.593516069, 5007.344716025699];
  for (const s of sites) {
    check(other, s);
    assert.ok(dist(s.gate, former) > 1);
  }
  assert.ok(
    other
      .query(centerBox(former, 2), 16)
      .some(f => f.tags.bridge && f.p.some((q, i) => i && segDist2(former, q, f.p[i - 1]) < 0.01))
  );
});

test('a neighbouring city retains its occupied wards while the bay keeps both airports', () => {
  const w = new World('Aviation-d97eabb2e4');
  const neighbour = findSites(w, centerBox(w.earth.bay.p, 90000), 0).find(t => t.id === 'p0/-2/5');
  const planning = metroGround(w, neighbour).planning;
  const bay = w.airportsIn(centerBox(w.earth.bay.p, 46000));
  for (const [id, p] of [
    ['bay/aerodrome', [-112390, 291252]],
    ['bay/cargo', [-107488, 291117]]
  ]) {
    const site = bay.find(s => s.id === id);
    assert.ok(site);
    assert.ok(!overlaps(planning, site.zone.p));
    check(w, site);
    const previous = w.query(centerBox(p, 250), 16);
    const wards = previous.filter(f => f.id.startsWith(neighbour.id + '/ward/'));
    assert.ok(wards.some(f => f.tags.building));
    assert.ok(wards.some(f => f.tags.highway));
    assert.ok(!previous.some(f => f.airportId));
  }
});

test('a bay approach beyond its wards survives either order of airport placement', () => {
  const w = new World('Confluence-0605ae91c0', { cacheScale: 0.04 });
  const [bay, inland] = ['bay', 'p0/-2/5'].map(id =>
    findSites(w, centerBox(w.earth.bay.p, 90000), 0).find(t => t.id === id)
  );
  const freight = facilitiesFor(w, inland).find(s => s.id === inland.id + '/cargo');
  const first = facilitiesFor(w, bay);
  assert.ok(freight && first.some(s => s.terminal));
  assert.ok(first.every(s => !overlaps(s.zone.p, freight.zone.p)));
  check(w, freight);
  const approach = w
    .query(centerBox([-84391, 278915], 1350), 16)
    .find(f => f.id.startsWith('bay/metro/approach/p2/-20/66/') && f.tags.highway);
  assert.ok(approach);
  w.clear();
  assert.deepEqual(facilitiesFor(w, bay), first);
  assert.deepEqual(
    facilitiesFor(w, inland).find(s => s.id === freight.id),
    freight
  );
});

test('a seaplane walk includes a landing that was split into a bridge deck', () => {
  const w = new World('Confluence-7c88ccf6a0');
  const [base] = w.airportsIn(centerBox([-202847, 325258], 120), { type: 'seaplane' });
  check(w, base);
  const town = findSites(w, centerBox(base.p, 4500), 1).find(t => base.road.startsWith(t.id + '/'));
  const trip = route(w, town.p, base.gate, walk);
  const landing = base.road.replace('/pier', '/landing');
  assert.ok(trip.ways.some(id => id.startsWith(landing + '/bridge/')));
  assert.ok(trip.ways.includes(base.road));
  assert.equal(route(w, town.p, base.gate, exact), null);
});

test('changing catchment or transport changes the service budget on the same available plot', () => {
  const t = { name: 'Example', p: [0, 0], s: 37, population: 145000 };
  const link = n => ({
    id: String(n),
    p: [
      [0, n],
      [300, n]
    ],
    box: [0, n, 300, n],
    tags: { highway: 'primary' },
    from: 'here',
    to: 'p' + n,
    tier: 1
  });
  const roads = [link(1), link(2), link(3)];
  const rail = { ...link(4), tags: { railway: 'rail' } };
  const small = airportMarket(t, [t], roads);
  const larger = airportMarket(
    t,
    [t, { p: [20000, 0], population: 56000 }, { p: [32000, 0], population: 55000 }],
    [...roads, rail]
  );
  assert.equal(larger.catchment, 201000);
  assert.equal(larger.arterialLinks, 3);
  assert.equal(small.railway, false);
  assert.equal(larger.railway, true);
  const plan = { s: 70, length: 2660, width: 960 };
  assert.ok(
    passengerProgramme(t, { ...plan, context: larger }).stands >
      passengerProgramme(t, { ...plan, context: small }).stands
  );
  const opportunities = c => Array.from({ length: 60 }, (_, s) => localAviation({ ...t, s }, c));
  assert.ok(!opportunities(small).includes('cargo'));
  assert.ok(opportunities(larger).includes('cargo'));
});
