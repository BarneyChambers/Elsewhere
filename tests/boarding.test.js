import assert from 'node:assert/strict';
import test from 'node:test';
import { World, extract, pathfind, roadGraph, toOSM } from '../src/index.js';
import { boardingConnections } from '../src/boarding.js';
import { clipFeatures } from '../src/export.js';
import { centerBox, dist, dot, line, normal, pad, point, polygon, segDist2, sub, unit } from '../src/math.js';

function checkConnections(site) {
  const all = [...site.features, ...site.roads];
  const index = new Map(all.map(f => [f.id, f]));
  const routes = all.filter(f => f.boardingPath);
  const foot = roadGraph(all, { mode: 'walk' });
  assert.equal(routes.length, site.aviation.terminals.reduce((n, h) => n + h.bridges + h.transfers, 0));
  for (const f of routes) {
    const gate = index.get(f.gateId), head = index.get(f.headId), stand = index.get(f.standId);
    assert.equal(gate.tags.entrance, 'exit');
    assert.equal(gate.entranceFor, f.terminalId);
    assert.equal(f.tags.access, 'private');
    for (const v of [gate, head, stand]) {
      assert.equal(v.terminalId, f.terminalId);
      assert.equal(v.airportId, site.id);
      assert.equal(v.boardingId, f.id);
    }
    assert.deepEqual(f.p[0], gate.p[0]);
    assert.deepEqual(f.p.at(-1), head.p[0]);
    const u = unit(sub(stand.p.at(-2), stand.p.at(-1)));
    assert.ok(Math.abs(dot(sub(head.p[0], gate.p[0]), normal(u))) > 4);
    for (const s of all.filter(v => v.tags.aeroway === 'parking_position' || v.tags.highway === 'service'))
      for (let i = 1; i < s.p.length; i++)
        for (const p of f.p) assert.ok(segDist2(p, s.p[i - 1], s.p[i]) > 5 ** 2, f.id + ' near ' + s.id);
    assert.ok(!pathfind(foot, gate.p[0], head.p[0], { maxSnap: 0.05 }));
    const [piece] = clipFeatures([f], centerBox(head.p[0], 1));
    for (const key of ['airportId', 'gateId', 'standId', 'terminalId', 'headId', 'boardingId', 'boardingPath'])
      assert.equal(piece[key], f[key]);
    assert.ok(dist(piece.p[0], gate.p[0]) > 5);
  }
  return routes;
}

test('both Survey halls export separate passenger heads, private ways and exits attached to the right wall', () => {
  const w = new World('Survey-401e579a');
  const site = w.startingFacilities().find(s => s.terminal);
  const routes = checkConnections(site);
  assert.equal(routes.length, 16);
  const data = extract(w, pad(site.box, 5), { zoom: 19 });
  const xml = toOSM(data).split('\n');
  const tagged = (line, k, v) => line.includes('k="' + k + '" v="' + v + '"');
  const refs = row => Array.from(row.matchAll(/<nd ref="(\d+)"/g), m => m[1]);
  const stands = new Set(xml.filter(l => tagged(l, 'aeroway', 'parking_position')).flatMap(refs));
  assert.ok(stands.size >= 16);
  for (const f of routes) {
    const ref = f.tags.ref;
    const path = xml.find(l => tagged(l, 'aeroway', 'jet_bridge') && tagged(l, 'ref', ref));
    assert.ok(path && tagged(path, 'access', 'private'));
    const ids = refs(path);
    assert.equal(ids.length, 3);
    assert.ok(ids.every(id => !stands.has(id)));
    const terminal = site.aviation.terminals.find(h => h.id === f.terminalId);
    const wall = xml.find(l => tagged(l, 'aeroway', 'terminal') && tagged(l, 'ref', terminal.ref));
    assert.ok(refs(wall).includes(ids[0]));
    const node = id => xml.find(l => l.includes('<node id="' + id + '"'));
    assert.ok(tagged(node(ids[0]), 'entrance', 'exit'));
    assert.ok(tagged(node(ids.at(-1)), 'boarding:point', 'yes'));
  }
  w.clear();
  const head = routes.at(-1);
  assert.deepEqual(w.query(centerBox(head.p.at(-1), 1), 19).find(f => f.id === head.id), head);
});

test('recessed gates clear the terminal projection and small islands only use ground transfers', () => {
  const w = new World('Aviation-c1cfcef3ed');
  const site = w.startingFacilities().find(s => s.terminal);
  const paths = checkConnections(site);
  assert.equal(paths.filter(f => f.boardingPath === 'bridge').length, 26);
  for (const ref of ['B3', 'B10']) assert.ok(!paths.some(f => f.tags.ref === ref && f.boardingPath === 'bridge'));
  const island = new World('Halcyon').airportsIn(centerBox([330001, 38288], 20), { role: 'island' })[0];
  const ground = checkConnections(island);
  assert.equal(ground.length, 4);
  assert.ok(ground.every(f => !f.tags.bridge && f.boardingPath === 'apron'));
});

test('remote and cargo fixtures cannot gain a bridge or cross a service road', () => {
  function fixture(concourse, roads, pax = true) {
    const id = 'hall';
    const hall = polygon(id, [[-9, 0], [9, 0], [9, 8], [-9, 8]], { building: 'yes', 'building:levels': '3' });
    const stand = line('bay', [[0, -80], [0, -30]], { aeroway: 'parking_position' }, { terminalId: id });
    const gate = point('door', [0, 0], { aeroway: 'gate', ref: '1' }, { terminalId: id, standId: stand.id });
    const site = { features: [gate, hall, stand], roads };
    boardingConnections(site, { terminals: pax ? [{ id, concourse }] : [], size: 'large', status: 'active' });
    return site.features.filter(f => f.boardingPath).map(f => f.boardingPath);
  }
  assert.deepEqual(fixture('linear', []), ['bridge']);
  assert.deepEqual(fixture('remote_stand', []), ['apron']);
  assert.deepEqual(fixture('linear', [], false), []);
  const lane = line('service', [[-20, -8], [20, -8]], { highway: 'service' });
  assert.deepEqual(fixture('linear', [lane]), []);
});
