import test from 'node:test';
import assert from 'node:assert/strict';
import { World, roadGraph, pathfind, extract, toOSM } from '../src/index.js';
import { townSpeeds } from '../src/network.js';
import { centerBox, length, segDist2, line } from '../src/math.js';

test('market town speed changes survive crop, route and export without moving crossings', () => {
  const w = new World('Survey-68203dcd'),
    b = centerBox([-7500540, -21899421], 1600),
    fs = w.query(b, 17);
  const xml = toOSM(extract(w, b, { zoom: 13 })).split('\n');
  for (const [ref, signals, stops] of [
    ['Р-206', 3, 2],
    ['Р-311', 2, 0]
  ]) {
    const parts = fs.filter(f => f.tags.ref === ref && f.id.includes('/limit/'));
    assert.equal(parts.length, 2);
    const town = parts.find(f => f.tags.maxspeed === '50'),
      rural = parts.find(f => f.tags.maxspeed === '80');
    assert.ok(town && rural && town.source === rural.source);
    const beside = (f, key) =>
      fs.filter(g => g.tags.highway === key && f.p.slice(1).some((p, i) => segDist2(g.p[0], p, f.p[i]) < 13 ** 2))
        .length;
    assert.equal(beside(town, 'traffic_signals'), signals);
    assert.equal(beside(town, 'bus_stop'), stops);
    assert.equal(beside(rural, 'traffic_signals'), 0);
    assert.deepEqual(parts[0].p.at(-1), parts[1].p[0]);
    const small = w.query(centerBox(parts[1].p[0], 6), 13, { roadsOnly: true });
    for (const f of parts) {
      assert.deepEqual(
        small.find(g => g.id === f.id),
        f
      );
      assert.ok(
        xml.some(
          row =>
            row.includes('k="ref" v="' + ref + '"') && row.includes('k="maxspeed" v="' + f.tags.maxspeed + '"')
        )
      );
    }
    const expected = 3.6 * (length(town.p) / 50 + length(rural.p) / 80);
    const a = parts[0].p[0],
      c = parts[1].p.at(-1);
    for (const [from, to] of [
      [a, c],
      [c, a]
    ]) {
      const trip = pathfind(roadGraph(parts), from, to, { maxSnap: 0.05 });
      assert.ok(Math.abs(trip.seconds - expected) < 1e-5);
    }
  }
});
test('controlled bypasses and grade-separated structures retain their limits and direction', () => {
  const w = new World('Halcyon');
  const bypass = w
    .query(centerBox([284, -10861], 640), 14, { roadsOnly: true })
    .filter(f => f.tags.highway === 'motorway');
  assert.ok(bypass.length && bypass.every(f => !f.id.includes('/limit/') && +f.tags.maxspeed >= 100));
  const spans = ['tunnel', 'bridge'].map(key =>
    line(
      key,
      [
        [0, 0],
        [0, 35000]
      ],
      { highway: 'primary', [key]: 'yes', maxspeed: '80', oneway: 'yes' },
      { from: w.home.id, to: w.home.id }
    )
  );
  assert.deepEqual(townSpeeds(w, spans, spans, [w.home]), spans);
  const graph = roadGraph([spans[0]]);
  assert.equal(pathfind(graph, [0, 500], [0, 1500]).seconds, 45);
  assert.equal(pathfind(graph, [0, 1500], [0, 500]), null);
  const walk = roadGraph([spans[0]], { mode: 'walk' });
  assert.equal(pathfind(walk, [0, 1500], [0, 500]).seconds, 750);
});
