import test from 'node:test';
import assert from 'node:assert/strict';
import { World, roadGraph, renderMap, extract, toOSM, route } from '../src/index.js';
import { centerBox, length, lerp, dist, along, intersection, inside } from '../src/math.js';
import { land } from '../src/terrain.js';
import { findSites } from '../src/network.js';
import { waterfront, passengerFerries } from '../src/coast.js';

const islands = [
  ['Port-7', [225540, -2933], 'cape/5', 'p0/4/0'],
  ['Survey-0b50e64b', [-671299, 18771861], 'p0/-12/350', 'p0/-12/351'],
  ['islands-2', [1690356, 1196060], 'p0/31/23', 'p0/32/22']
];
for (const [seed, c, a, b] of islands)
  test(seed + ' ferry sails from deck to deck without crossing an island or breakwater', () => {
    const w = new World(seed),
      box = centerBox(c, 63000);
    const id = 'ferry/' + a + '~' + b;
    const ferries = w.query(box, 8, { display: true }).filter(f => f.id === id);
    assert.equal(ferries.length, 1);
    const f = ferries[0];
    assert.equal(f.tags.route, 'ferry');
    assert.equal(f.tags.foot, 'yes');
    assert.equal(f.tags.motor_vehicle, 'no');
    const ports = findSites(w, box, a.startsWith('cape/') ? 1 : 0).filter(t => t.id === a || t.id === b);
    const equipment = ports.flatMap(t => waterfront(w, t));
    for (const [p, name] of [
      [f.p[0], a],
      [f.p.at(-1), b]
    ]) {
      const terminal = equipment.find(g => g.id === name + '/waterfront/ferry');
      assert.deepEqual(terminal.p[0], p);
      const detail = w.query(centerBox(p, 70), 16);
      assert.ok(detail.some(g => g.id === terminal.id && g.tags.ferry === 'yes'));
      const near = w.nearby(p, 'passenger ferry', { radius: 80 });
      assert.ok(near.some(g => g.id === terminal.id && g.type === 'ferry_terminal'));
      assert.match(toOSM(extract(w, centerBox(p, 70), { zoom: 16 })), /k="ferry" v="yes"/);
      assert.ok(detail.some(g => g.tags.man_made === 'pier' && g.p.some(q => dist(p, q) < 0.01)));
    }
    const walls = equipment.filter(g => g.tags.man_made === 'breakwater');
    for (let i = 1; i < f.p.length; i++) {
      const p = f.p[i - 1],
        q = f.p[i],
        n = Math.ceil(dist(p, q));
      for (let j = 0; j <= n; j++) assert.ok(land(w, ...lerp(p, q, j / n)) < 0);
      for (const g of walls)
        for (let j = 1; j < g.p.length; j++) assert.ok(!intersection(p, q, g.p[j - 1], g.p[j]));
    }
    assert.equal(roadGraph([f]).edges.length, 0);
    assert.equal(roadGraph([f], { mode: 'walk' }).edges.length, 0);
    const middle = along(f.p, length(f.p) / 2),
      tiny = centerBox(middle, 76);
    const fresh = new World(seed, { cacheScale: 0.04 });
    assert.deepEqual(
      fresh.query(tiny, 13).find(g => g.id === id),
      f
    );
    assert.deepEqual(passengerFerries(w, ports.reverse(), tiny), [f]);
    const data = extract(w, tiny, { zoom: 13 });
    const clip = data.features.find(g => g.tags.route === 'ferry');
    assert.ok(clip && clip.p.every(p => inside(p, tiny)));
    assert.match(toOSM(data), /k="route" v="ferry"/);
  });
test('a blocked headland retains its landing and walk but offers no onward sailing', () => {
  const w = new World('Survey-7d38b4d2'),
    p = [242498.73, -111747.61],
    b = centerBox(p, 12),
    id = 'cape/2/waterfront/ferry';
  for (const z of [13, 16]) {
    const fs = w.query(b, z);
    assert.equal(fs.find(f => f.id === id)?.tags.ferry, 'no');
    assert.ok(!fs.some(f => f.tags.route === 'ferry'));
  }
  assert.deepEqual(w.nearby(p, 'ferry', { radius: 80 }), []);
  const [landing] = w.nearby(p, 'landing stage', { radius: 80 });
  assert.equal(landing.id, id);
  assert.match(toOSM(extract(w, b, { zoom: 16 })), /k="ferry" v="no"/);
  const leg = route(w, [242639.875, -110883.135], landing.p, { mode: 'walk' });
  assert.ok(Math.abs(leg.metres - 881) < 2 && dist(leg.p.at(-1), landing.p) < 0.01);
});
test('a blocked harbour exit remains isolated and a regional ferry is visible from z8', () => {
  const w = new World('Halcyon'),
    b = centerBox([723077, 1340570], 42000);
  const ports = findSites(w, b, 0).filter(t => t.port && ['Woodhurst', 'Hillport'].includes(t.name));
  assert.equal(ports.length, 2);
  assert.deepEqual(passengerFerries(w, ports, b), []);
  const [seed, c] = islands[0];
  const scene = new World(seed)
    .query(centerBox(c, 67000), 8)
    .filter(g => g.tags.route === 'ferry' || g.surface === 'sea');
  assert.ok(scene.some(f => f.surface === 'sea'));
  function strokes(z, roads = true) {
    const paint = [];
    const ctx = new Proxy(
      {
        fill() {
          paint.push('water');
        },
        stroke() {
          paint.push(this.strokeStyle);
        }
      },
      { get: (o, k) => o[k] ?? (() => {}) }
    );
    renderMap(ctx, scene, { x: c[0], y: c[1], w: 1280, h: 755, z }, { layers: { roads, labels: false } });
    assert.ok(paint.includes('water'));
    return paint.lastIndexOf('#397bab') > paint.lastIndexOf('water');
  }
  assert.ok(strokes(8));
  assert.ok(!strokes(8, false));
  assert.ok(!strokes(7));
});
