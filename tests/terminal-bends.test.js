import test from 'node:test';
import assert from 'node:assert/strict';
import { World, route, roadGraph, pathfind, extract, toOSM } from '../src/index.js';
import { centerBox, along, dist, unit, sub, dot, intersection, segDist2 } from '../src/math.js';
import { transport, site } from '../src/network.js';
import { staysDry } from '../src/alignment.js';

test('the A2 turns on a lower-speed curve across zooms and keeps two-way town access', () => {
  const w = new World('Survey-6d03dc1b'),
    box = centerBox([-13101, 290869], 370);
  const parent = 'bay~p0/1/5';
  const bend = transport(w, box, 0).find(f => f.id === 'bay/access/bend');
  assert.equal(bend.parent, parent);
  assert.equal(bend.tags.maxspeed, '30');
  assert.ok(staysDry(w, bend.p));
  for (let i = 1; i + 1 < bend.p.length; i++) {
    const a = unit(sub(bend.p[i], bend.p[i - 1])),
      b = unit(sub(bend.p[i + 1], bend.p[i]));
    assert.ok(dot(a, b) > Math.cos((10 * Math.PI) / 180));
  }
  for (const z of [10, 13, 17]) {
    const fs = w.query(box, z),
      turn = fs.find(f => f.id === bend.id),
      taper = fs.find(f => f.id === 'bay/access/taper'),
      r = fs.find(f => f.id === 'bay/access'),
      m = fs.find(f => f.tags.highway === 'motorway' && f.id.startsWith(parent));
    assert.deepEqual(turn.p, bend.p);
    assert.equal(taper.tags.maxspeed, '80');
    assert.equal(m.tags.ref, 'A2');
    assert.deepEqual(turn.p[0], r.p.at(-1));
    assert.deepEqual(turn.p.at(-1), taper.p[0]);
    assert.deepEqual(taper.p.at(-1), m.p[0]);
    if (z !== 17) continue;
    assert.ok(fs.filter(g => g.tags.building).length > 1500);
    for (const f of [turn, taper])
      for (const g of fs) {
        if (g === f || g === r || g === m || g === turn || g === taper) continue;
        if (!g.tags.building && !g.tags.highway && !g.tags.railway) continue;
        for (let i = 1; i < f.p.length; i++)
          for (let j = 0; j < g.p.length; j++) {
            if (g.tags.building) assert.ok(segDist2(g.p[j], f.p[i - 1], f.p[i]) > 25, g.id);
            if (j && g.kind === 'line' && !g.tags.bridge && !g.tags.tunnel)
              assert.ok(!intersection(g.p[j - 1], g.p[j], f.p[i - 1], f.p[i]), g.id);
          }
      }
    const survey = r.terminal[r.p.length - 1];
    for (const d of [30, 80, 170, 270]) {
      const a = along([survey, ...r.p.slice(0, -1).reverse()], d),
        b = along([survey, ...m.p], d);
      for (const [from, to] of [
        [a, b],
        [b, a]
      ]) {
        const trip = route(w, from, to, { buffer: 1070, maxSnap: 0.05 });
        assert.ok(trip && trip.ways.includes(bend.id) && trip.metres <= 2 * d);
      }
    }
  }
  const xml = toOSM(extract(w, box, { zoom: 17 }));
  assert.match(xml, /k="highway" v="motorway_link"/);
  assert.match(xml, /k="ref" v="A2"/);
});
test('ordinary inland and coastal terminals retain their through connection', () => {
  for (const [seed, j] of [
    ['r12-coast-0', -2],
    ['r12-coast-1', 3]
  ]) {
    const w = new World(seed),
      t = site(w, 0, -1, j);
    const roads = transport(w, centerBox(t.interchange, 540), 0),
      a = roads.find(f => f.id === t.id + '/access'),
      b = roads.find(f => f.id === a.id + '/bend'),
      m = roads.find(f => f.id === b.parent);
    const g = roadGraph(roads),
      p = a.p.at(-1),
      q = dist(m.p[0], p) < dist(m.p.at(-1), p) ? m.p[0] : m.p.at(-1);
    for (const [s, e] of [
      [p, q],
      [q, p]
    ])
      assert.ok(pathfind(g, s, e, { maxSnap: 0.05 })?.ways.includes(b.id));
  }
});
