import test from 'node:test';
import assert from 'node:assert/strict';
import { World, undergroundDemand, saveWorld, restoreWorld } from '../src/index.js';

import { site } from '../src/network.js';
import { coastalPlaces } from '../src/coast.js';
import { add, centerBox, dist, lerp, normal, rectangle, ringsIntersect, sub, unit } from '../src/math.js';

test('only populous or unusually busy settlements commission an underground system', () => {
  const world = new World('Halcyon');
  assert.equal(world.underworld({ t: 2, population: 35000, r: 490 }), null);
  assert.equal(undergroundDemand({ population: 98000, r: 650 }).target, 0);
  assert.ok(undergroundDemand(world.home).target >= 190);
  assert.ok(undergroundDemand({ population: 15500000, r: 17000 }).target >= 490);
});

function connected(network) {
  const ids = new Set(network.stations.map(s => s.id));
  const reachable = new Set([network.stations[0].id]);
  const neighbours = new Map([...ids].map(id => [id, []]));
  for (const f of network.tunnels) {
    const { from, to } = f.underworld;
    neighbours.get(from).push(to);
    neighbours.get(to).push(from);
  }
  for (const id of reachable) for (const next of neighbours.get(id)) reachable.add(next);
  assert.deepEqual(reachable, ids);
  assert.equal(ids.size, network.stations.length);
}

const capital = new World('Halcyon');

test('through lines, orbital routes and transfers form one physical railway', () => {
  const network = capital.underworld();
  assert.ok(network.stations.length > 200);
  assert.ok(network.lines.some(line => line.loop));
  assert.ok(network.stations.some(s => s.platforms.length > 1));
  assert.ok(network.stations.some(s => s.platforms.some(deck => !deck.open[0])));
  connected(network);
});

test('graded bores meet both portals, cross below older lines and respect 4% ruling gradient', () => {
  const network = capital.underworld();
  const stations = new Map(network.stations.map(s => [s.id, s]));
  for (const s of network.stations) {
    assert.ok(Number.isFinite(s.y));
    for (let i = 1; i < s.platforms.length; i++) assert.ok(s.platforms[i-1].y - s.platforms[i].y >= 11.999);
  }
  for (const f of network.tunnels) {
    const {line, from, to, heights} = f.underworld;
    const deck = id => stations.get(id).platforms.find(d => d.line.id === line.id);
    assert.equal(heights[0], deck(from).y);
    assert.equal(heights.at(-1), deck(to).y);
    for (let i = 1; i < f.p.length; i++) {
      const d = Math.hypot(f.p[i][0] - f.p[i-1][0], f.p[i][1] - f.p[i-1][1]);
      assert.ok(Math.abs(heights[i] - heights[i-1]) <= 0.04 * d + 1e-7);
    }
  }
});

test('a street crop loads the same entrance, station and rail bed as the city survey', () => {
  const w = new World('Survey-5e84131d');
  const station = w.query([5210, 242, 5350, 385], 19).find(f => f.underworld?.kind === 'station');
  assert.ok(station);
  const s = station.underworld;
  const [x, z] = s.entry;
  const crop = new World(w.seed).query([x-0.1, z-0.1, x+0.1, z+0.1], 19);
  assert.deepEqual(crop.find(f => f.id === station.id), station);
  assert.equal(crop.find(f => f.stationId === s.id).tags.name, s.name);
  assert.ok(s.ground - s.y >= 12);
  const whole = new World(w.seed).underworld();
  assert.equal(whole.stations.find(q => q.id === s.id).y, s.y);
});

test('wayfinding reads the same line and stop identities without surveying track elevations', () => {
  const w = new World('Halcyon');
  const diagram = w.undergroundDiagram();
  assert.ok(diagram.stations.length > 200);
  assert.ok(diagram.lines.every(line => line.stops.every(id =>
    diagram.stations.some(s => s.id === id && s.lines.includes(line.id)))));
  assert.ok(diagram.stations.every(s => !('y' in s) && !('platforms' in s)));
});

test('short approach vertices never lead a bore backwards through its own platform', () => {
  const w = new World('passenger-2');
  const fs = w.query([-23275, -9000, -23150, -8900], 19);
  const f = fs.find(q => q.id.endsWith('/transit6.0/bore0'));
  const s = fs.find(q => q.underworld?.id === f.underworld.from).underworld;
  for (const p of f.p.slice(1)) {
    const distance = (p[0] - s.centre[0]) * s.u[0] + (p[1] - s.centre[1]) * s.u[1];
    assert.ok(distance >= 47.999);
  }
});

test('ordinary towns, a short tram, a regional system and a 500-stop coastal network use the same contract', () => {
  const w = new World('Halcyon');
  assert.equal(w.underworld(site(w, 0, 0, 1)), null);
  for (const [j, mode] of [[4, 'tram'], [34, 'metro']]) {
    const n = w.underworld(site(w, 0, 0, j));
    assert.equal(n.demand.mode, mode);
    assert.ok(n.stations.length >= 3 && n.stations.length <= 25);
    connected(n);
    const f = w.query(centerBox(n.stations[0].centre, 185), 19).find(f => f.stationId === n.stations[0].id);
    assert.ok(f && f.underworld.station.y === n.stations[0].y);
  }
  const large = new World('tidal-5');
  const bay = coastalPlaces(large).find(t => t.metro);
  const network = large.underworld(bay);
  assert.ok(network.stations.length >= 500);
  assert.ok(network.lines.some(l => l.type === 'arc'));
  connected(network);
});

test('the Lowthorpe stair and its approach stay out of neighbouring houses after save and restore', async () => {
  const w = new World('Halcyon');
  const box = centerBox([-2341.61,3907.8], 200);
  const fs = w.query(box, 19);
  const f = fs.find(f => f.underworld?.kind === 'station' && f.underworld.name === 'Lowthorpe');
  assert.ok(f);
  const { centre, entry } = f.underworld;
  const e = unit(sub(centre, entry));
  const footprint = rectangle(add(add(entry, e, 3), normal(e), 1), e, 10, 4);
  assert.ok(!fs.some(g => g.tags.building && ringsIntersect(footprint, g.p)));
  const { world } = await restoreWorld(await saveWorld(w));
  const crop = world.query(centerBox(entry, 0.1), 19);
  assert.deepEqual(crop.find(g => g.id === f.id), f);
});

test('highland bores hold cover at unsurveyed vertices between gradient constraints', () => {
  const w = new World('Halcyon');
  const p = [11786712.82, 1722826.46];
  const bore = w.query(centerBox(p, 8), 19).find(f => f.id === 'p0/221/32/metro/transit3.0/bore16');
  assert.ok(bore);
  for (const [i, point] of bore.p.entries()) {
    assert.ok(w.groundAt(...point) - bore.underworld.heights[i] > 7);
  }
});

test('the Bradwood approach shaft avoids an older line even outside a tight station crop', () => {
  const centre = [-4160.938, 9150.33];
  const id = 'p0/0/0/underworld/9/stop23';
  const find = fs => fs.find(f => f.underworld?.id === id).underworld;
  const s = find(new World('Halcyon').query(centerBox(centre, 1), 19));
  const wide = capital.query(centerBox(centre, 180), 19);
  assert.deepEqual(s, find(wide));
  const e = unit(sub(s.centre, s.entry));
  const shaft = rectangle(add(add(s.entry, e, 3), normal(e), 1), e, 10, 4);
  const bore = wide.find(f => f.id === 'p0/0/0/metro/transit1.0/bore15');
  assert.ok(bore);
  for (let i = 1; i < bore.p.length; i++) {
    const a = bore.p[i-1], b = bore.p[i], y = bore.underworld.heights;
    if (Math.max(y[i-1], y[i]) < s.y + 6.3 - 5.45) continue;
    const path = rectangle(lerp(a, b, .5), unit(sub(b, a)), dist(a, b), 10.1);
    assert.ok(!ringsIntersect(shaft, path), 'shallower bore intersects the switchback');
  }
  assert.deepEqual(s, find(capital.query(centerBox(s.entry, .1), 19)));
});

test('Monkhead keeps the whole stairwell clear of the Kingsbury Place bridge abutment', () => {
  const fs = capital.query(centerBox([767.013, -1999.132], 110), 19);
  const f = fs.find(f => f.underworld?.id === 'p0/0/0/underworld/12/stop15');
  const bridge = fs.find(g => g.id === 'p0/0/0/ward/3c~abba/s/bridge/8762');
  assert.ok(f && bridge?.tags.bridge);
  const { centre, entry } = f.underworld;
  const e = unit(sub(centre, entry));
  const footprint = rectangle(add(add(entry, e, 3), normal(e), 1), e, 10, 4);
  const [a, b] = bridge.p;
  // Include the flared wing walls outside both edges of the 6.6 m road.
  const deck = rectangle(lerp(a, b, .5), unit(sub(b, a)), dist(a, b) + 1, 9.2);
  assert.ok(!ringsIntersect(footprint, deck));
  const crop = new World('Halcyon').query(centerBox(entry, .1), 19);
  assert.deepEqual(crop.find(g => g.id === f.id), f);
});
