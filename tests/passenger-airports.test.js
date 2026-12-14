import assert from 'node:assert/strict';
import test from 'node:test';
import { World, extract, route, roadGraph, pathfind, toOSM } from '../src/index.js';
import { islandMarket, passengerProgramme } from '../src/aviation.js';
import {
  add,
  area,
  centerBox,
  contains,
  dist,
  dot,
  intersection,
  length,
  lerp,
  normal,
  pad,
  sub,
  unit
} from '../src/math.js';
import { inspectAirport } from '../tools/aviation-audit.mjs';

const exact = { maxSnap: 0.05, buffer: 780 };
const walk = { ...exact, mode: 'walk' };
const home = w => w.startingFacilities().find(f => f.terminal);
const check = (w, s) => assert.deepEqual(inspectAirport(w, s, true).errors, []);
const runways = site => site.features.filter(f => f.tags.aeroway === 'runway');

test('both halls have their own physical gates, names, arrival records and public trips', () => {
  const w = new World('Aviation-c1cfcef3ed');
  const site = home(w),
    a = site.aviation;
  check(w, site);
  assert.equal(a.size, 'mega');
  assert.equal(a.terminal, 'multi_terminal');
  assert.ok(a.context.catchment >= 13700000 && a.context.arterialLinks >= 7 && a.context.railway);
  assert.ok(['primary', 'secondary'].includes(a.context.roadClass));
  assert.equal(a.configuration, 'triple_parallel');
  assert.ok(site.roads.some(f => f.id === site.id + '/terminal-link' && f.tags.lanes === '2'));
  assert.equal(runways(site).length, 3);
  assert.ok(Math.abs(area(site.zone.p)) > 9000000);
  assert.ok(a.gates >= 24 && a.gates === a.stands && a.warehouses >= 2);
  assert.equal(site.features.filter(f => f.tags.aeroway === 'apron').length, 4);
  assert.equal(w.nearby(site.p, a.code, { radius: 2 }).length, 1);
  const list = w.nearby(site.p, 'passenger_terminal', { radius: 2200 });
  assert.equal(list.length, 2);
  assert.equal(a.terminals.length, 2);
  const [one, two] = a.terminals;
  assert.notEqual(one.concourse, two.concourse);
  assert.deepEqual(a.arrival.walk, one.arrival.walk);
  assert.deepEqual(site.terminal, one.p);
  assert.equal(a.gates, one.gates + two.gates);
  assert.notEqual(one.name, two.name);
  assert.notEqual(one.arrival.platforms[0].id, two.arrival.platforms[0].id);
  const foot = roadGraph(
    site.roads.filter(f => f.tags.highway === 'footway'),
    { mode: 'walk' }
  );
  for (const [i, h] of a.terminals.entries()) {
    assert.equal(h.id, site.id + (i ? '/terminal2' : '/terminal'));
    assert.ok(h.name.startsWith(site.name));
    assert.match(h.name, /टर्मिनल [12]$/);
    const point = h.arrival.walk;
    const [result] = w.nearby(point, 'passenger terminal', { radius: 1, openAt: { day: 1, minutes: 21 } });
    assert.equal(result.airportId, site.id);
    assert.equal(result.id, h.id);
    assert.equal(result.terminalId, result.feature.id);
    assert.equal(result.feature.tags['name:hi'], h.name);
    assert.deepEqual(result.terminal, h);
    assert.deepEqual(result.p, point);
    assert.deepEqual(result.aviation, a);
    assert.ok(contains(h.p, result.feature.p));
    const own = site.features.filter(f => f.terminalId === h.id);
    assert.equal(own.filter(f => f.tags.aeroway === 'gate').length, h.gates);
    assert.ok(own.some(f => f.tags.amenity === 'parking'));
    assert.ok(own.some(f => f.tags.entrance === 'main'));
    assert.ok(route(w, site.gate, point, walk));
    assert.equal(route(w, site.gate, point, exact), null);
    assert.ok(route(w, site.gate, h.arrival.drive, exact));
    assert.ok(route(w, h.arrival.drive, site.gate, exact));
    const [stop] = h.arrival.platforms;
    assert.ok(pathfind(foot, point, stop.p, exact)?.metres < 130);
    const lot = own.find(f => f.tags.amenity === 'parking');
    const path = site.roads.find(f => f.id === lot.id + '/walk');
    assert.ok(contains(path.p.at(-1), lot.p));
    assert.ok(pathfind(foot, path.p.at(-1), point, exact));
    assert.ok(route(w, site.gate, path.p.at(-1), exact));
    const data = extract(w, centerBox(point, 125), { zoom: 17 });
    assert.equal(data.features.find(f => f.id === h.id).terminalId, h.id);
    assert.ok(data.features.some(f => f.tags.highway === 'footway' && f.terminalId === h.id));
    const xml = toOSM(data).split('\n');
    const ref = xml.find(line => line.includes('k="entrance" v="main"')).match(/<node id="(\d+)"/)[1];
    const shared = xml.filter(line => line.includes('<nd ref="' + ref + '"/>'));
    for (const value of ['v="terminal"', 'v="footway"']) assert.ok(shared.some(line => line.includes(value)));
  }
  const transfer = route(w, one.arrival.walk, two.arrival.walk, walk);
  assert.ok(transfer?.ways.includes(site.id + '/transfer'));
  assert.ok(route(w, one.arrival.drive, two.arrival.drive, exact));
  assert.equal(route(w, one.arrival.walk, two.arrival.walk, exact), null);
  assert.ok(!site.features.some(f => f.tags.route));
});

test('the circular second hall, its gate fan and its kerb share an actual centre', () => {
  const w = new World('Aviation-624b35ab87');
  const site = home(w);
  check(w, site);
  const [first, second] = site.aviation.terminals;
  assert.equal(site.aviation.context.roadClass, 'tertiary');
  const loops = site.roads.filter(f => f.terminalId && f.tags.oneway);
  assert.equal(loops.length, 2);
  assert.ok(loops.every(f => dist(f.p[0], f.p.at(-1)) < 0.001));
  assert.equal(first.concourse, 'radial');
  assert.equal(second.concourse, 'circular');
  const shell = site.features.find(f => f.id === second.id);
  const radius = dist(second.p, second.arrival.walk);
  assert.ok(shell.p.every(p => Math.abs(dist(second.p, p) - radius) < 0.01));
  const gates = site.features.filter(f => f.terminalId === second.id && f.tags.aeroway === 'gate');
  for (const g of gates) {
    assert.ok(shell.p.some(q => dist(q, g.p[0]) < 0.01));
    const end = site.features.find(f => f.id === g.standId).p.at(-1);
    assert.ok(Math.abs(dist(second.p, end) - radius - 48) < 0.01);
  }
  const road = site.roads.find(f => f.terminalId === second.id && f.tags.oneway);
  const outer = dist(second.p, second.arrival.drive);
  assert.ok(road.p.filter(p => Math.abs(dist(p, second.p) - outer) < 0.01).length >= 10);
  const clipped = extract(w, pad(site.box, 8), { zoom: 16 });
  const lines = clipped.features.filter(f => f.terminalId === second.id && f.tags.aeroway === 'parking_position');
  assert.equal(lines.length, second.stands);
  assert.ok(lines.every(f => f.p.every((p, i) => !i || dist(p, f.p[i - 1]) > 0.03)));
});

test('staggered, converging and crossing commercial strips have distinct connected pavement', () => {
  for (const [seed, form] of [
    ['Aviation-1a16fb626f', 'staggered_parallel'],
    ['Aviation-7102d3ebe1', 'open_v'],
    ['Aviation-53f991bcd3', 'intersecting']
  ]) {
    const w = new World(seed),
      site = home(w);
    check(w, site);
    assert.equal(site.aviation.configuration, form);
    const [a, b] = runways(site);
    assert.notEqual(a.tags.ref, b.tags.ref);
    const cross = intersection(a.p[0], a.p.at(-1), b.p[0], b.p.at(-1));
    assert.equal(!!cross, form === 'intersecting');
    if (cross) for (const f of [a, b]) assert.ok(f.p.some(p => dist(p, cross.p) < 0.001));
    if (form === 'staggered_parallel') assert.ok(Math.abs(length(a.p) - length(b.p)) > 400);
    const ids = site.aviation.terminals.map(h => h.id);
    const first = w.query(centerBox(site.p, 1200), 16).filter(f => ids.includes(f.id));
    w.clear();
    for (const f of first)
      assert.deepEqual(
        w.query(centerBox(f.p[0], 2), 16).find(g => g.id === f.id),
        f
      );
  }
});

test('bounded island recognition distinguishes a peninsula and a separate dry island', () => {
  const t = { p: [0, 0] };
  const nearby = (x, y) => Math.hypot(x, y) < 10000 || Math.hypot(x - 19000, y) < 2000;
  const island = islandMarket(t, (x, y) => (nearby(x, y) ? 1 : -1));
  assert.ok(island([6000, 4000]));
  assert.ok(!island([19000, 0]));
  const neck = islandMarket(t, (x, y) =>
    nearby(x, y) || (x >= 0 && Math.abs(y - 3500 * Math.sin(x / 19000)) < 1700) ? 1 : -1
  );
  assert.ok(!neck([0, 0]));
  const w = new World('Halcyon');
  const [field] = w.airportsIn(centerBox([330001, 38288], 20), { role: 'island' });
  check(w, field);
  const { aviation: a } = field;
  assert.equal(a.context.island, true);
  assert.equal(a.type, 'regional');
  assert.equal(a.size, 'small');
  assert.equal(a.status, 'active');
  assert.ok(a.roles.includes('community') && a.roles.includes('cargo'));
  assert.equal(a.warehouses, 1);
  assert.equal(a.gates, 4);
  assert.equal(a.terminals.length, 1);
  const [strip] = runways(field),
    spine = field.features.find(f => f.id === field.id + '/taxi/A');
  assert.ok(length(spine.p) < length(strip.p) * 0.65);
});

test('a large plot alone cannot create a third strip or a second passenger building', () => {
  const t = { metro: true };
  const c = { catchment: 14100000, railway: true, railNearby: true, arterialLinks: 7, roadClass: 'secondary' };
  const size = (length, width, options) =>
    passengerProgramme(t, {
      s: 40,
      length,
      width,
      context: { ...c, ...options }
    });
  assert.equal(size(4760, 2370).size, 'mega');
  assert.notEqual(size(4090, 1710).size, 'mega');
  assert.notEqual(size(4760, 2370, { railway: false }).size, 'mega');
  assert.notEqual(size(4760, 2370, { roadClass: 'unclassified' }).size, 'mega');
  assert.notEqual(size(4760, 2370, { arterialLinks: 4 }).terminal, 'multi_terminal');
  assert.notEqual(size(4760, 2370, { catchment: 9500000 }).terminal, 'multi_terminal');
});

test('the angled wing uses the gentler half of the host parcel in both orientations', () => {
  for (const seed of ['Aviation-8b2ae97d0f', 'Aviation-52c295cba6']) {
    const w = new World(seed),
      site = home(w);
    assert.equal(site.aviation.configuration, 'intersecting');
    const v = unit(sub(site.gate, site.p)),
      u = [v[1], -v[0]];
    // Both towns have the 4090 by 1710 m trial parcel. Reconstruct its
    // terrain from the feeder and centre, independently of the final ring.
    const columns = [-2045, 0, 2045].map(x =>
      [-855, 0, 855].map(y => w.terrainAt(...add(add(site.p, u, x), v, y)).elevation)
    );
    const range = points => Math.max(...points) - Math.min(...points);
    assert.equal(range(columns.flat()), site.aviation.context.elevationRange);
    const left = range([...columns[0], ...columns[1]]),
      right = range([...columns[1], ...columns[2]]);
    assert.ok(Math.abs(left - right) > 9);
    const wing = runways(site).find(f => f.id.endsWith('/runway/1'));
    assert.equal(Math.sign(dot(sub(wing.p[0], site.p), u)), left < right ? -1 : 1);
  }
});

test('rough regional ground still offers a public commuter hall on a smaller dry plot', () => {
  for (const [seed, id, previous] of [
    ['Aviation-f0dfd5e69c', 'p0/-358/11/aerodrome', [-19114411, 569077]],
    ['Aviation-2e486893be', 'p0/-296/-4/aerodrome', [-15811847, -206130]]
  ]) {
    const w = new World(seed);
    const site = w
      .airportsIn(centerBox(previous, 3500), { type: 'regional', access: 'public' })
      .find(f => f.id === id);
    assert.ok(site && dist(site.p, previous) > 50);
    check(w, site);
    assert.equal(site.aviation.gates, 4);
    const [f] = runways(site);
    const start = f.p[0],
      end = f.p.at(-1),
      d = dist(start, end),
      v = normal(unit(sub(end, start)));
    assert.ok(d < 1200);
    const intervals = Math.ceil(d / 44);
    for (const off of [-0.5, 0, 0.5]) {
      const elevations = Array.from({ length: intervals + 1 }, (_, i) => {
        const q = add(lerp(start, end, i / intervals), v, off * Number(f.tags.width));
        const g = w.terrainAt(...q);
        assert.ok(!g.ocean && !g.water && g.biome !== 'pond');
        return g.elevation;
      });
      assert.ok(Math.max(...elevations) - Math.min(...elevations) <= 0.025 * d);
      assert.ok(elevations.every((z, i) => i < 2 || Math.abs(z - elevations[i - 2]) <= 6));
    }
    assert.ok(route(w, site.gate, site.aviation.arrival.walk, walk));
    assert.ok(route(w, site.gate, site.aviation.arrival.drive, exact));
  }
});

test('short coastal fields restore passenger service where the full-width terrain check ruled out a larger plot', () => {
  for (const [seed, previous] of [
    ['Aviation-8b2ae97d0f', [243444, -135792]],
    ['Aviation-3283731c5d', [233303, -130817]],
    ['Aviation-eea59265c2', [299533, 18282]]
  ]) {
    const w = new World(seed);
    const [site] = w.airportsIn(centerBox(previous, 1500), { role: 'passenger', access: 'public' });
    assert.ok(site);
    check(w, site);
    assert.equal(site.id, 'cape/2/aerodrome');
    assert.equal(site.aviation.gates, 4);
    assert.ok(length(runways(site)[0].p) < 1100);
    assert.ok(route(w, site.gate, site.aviation.arrival.walk, walk));
    assert.ok(route(w, site.gate, site.aviation.arrival.drive, exact));
  }
  // An unrelated site keeps its existing emergency landing area.
  const w = new World('Survey-4a26e6c3');
  const sites = w.airportsIn(centerBox(w.earth.head.p, 20000));
  assert.ok(sites.some(s => s.id === 'cape/2/heliport' && s.aviation.roles.includes('emergency')));
  assert.ok(!sites.some(s => s.id === 'cape/2/aerodrome'));
  const shared = new World('Aviation-042646d113');
  const coast = shared.airportsIn(centerBox(shared.earth.head.p, 20000));
  for (const id of ['cape/2/aerodrome', 'cape/2/heliport']) {
    const field = coast.find(s => s.id === id);
    assert.ok(field);
    check(shared, field);
  }
});
