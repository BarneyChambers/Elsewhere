import test from 'node:test';
import assert from 'node:assert/strict';
import { World, extract, toOSM, route, pathfind, roadGraph } from '../src/index.js';
import { centerBox, add, dist, sub, unit, intersection, segDist2 } from '../src/math.js';
import { transport } from '../src/network.js';
import { staysDry } from '../src/alignment.js';
import { surveyEnds } from './approach-survey.js';

test('Loma Nueva separates twelve movements around one low-speed island', () => {
  const w = new World('Survey-f7d31c3c'),
    c = [-21785568, -17295236],
    b = centerBox(c, 1070);
  const ways = transport(w, b, 0),
    access = ways.find(f => f.id === 'p0/-408/-324/access'),
    hub = access.terminal[access.p.length - 1],
    arms = ways.filter(f => f.tags.highway === 'motorway' && Object.values(f.terminal || {}).includes(hub));
  assert.deepEqual(arms.map(g => g.tags.ref).sort(), ['A-1', 'A-15', 'A-40']);
  const ps = [...arms, access].map(f => {
    const i = +Object.keys(f.terminal).find(i => f.terminal[i] === hub);
    return add(hub, unit(sub(f.p[i], hub)), 170);
  });
  const id = access.id + '/roundabout';
  for (const z of [10, 12, 13, 17]) {
    const fs = w.query(b, z, { roadsOnly: true }),
      ring = fs.find(f => f.id === id);
    assert.equal(ring.tags.junction, 'roundabout');
    assert.equal(ring.tags.oneway, 'yes');
    assert.ok(+ring.tags.maxspeed <= 30);
    assert.ok(staysDry(w, ring.p));
    const graph = roadGraph(fs);
    for (const a of ps)
      for (const d of ps)
        if (a !== d) {
          const trip = pathfind(graph, a, d, { maxSnap: 0.05 });
          assert.ok(trip?.ways.includes(id));
          if (z === 13) assert.ok(route(w, a, d, { maxSnap: 0.05, buffer: 1070 })?.ways.includes(id));
        }
    const across = pathfind(graph, ps[0], ps[2], { maxSnap: 0.05 }),
      back = pathfind(graph, ps[2], ps[0], { maxSnap: 0.05 });
    assert.ok(Math.abs(across.metres - back.metres) > 85);
  }
  const tiny = centerBox(c, 245),
    data = extract(w, tiny, { zoom: 17 }),
    xml = toOSM(data);
  assert.match(xml, /k="junction" v="roundabout"/);
  for (const f of data.features.filter(g => g.tags.highway === 'motorway_link')) {
    assert.ok(staysDry(w, f.p));
    for (const g of data.features) {
      if (
        !g.tags.building &&
        (!g.tags.highway ||
          g.tags.highway === 'motorway_link' ||
          g.tags.highway === 'motorway' ||
          g.tags.highway === 'primary' ||
          g.tags.bridge ||
          g.tags.tunnel)
      )
        continue;
      for (let j = 1; j < g.p.length; j++)
        for (let i = 1; i < f.p.length; i++) {
          if (g.tags.building) assert.ok(segDist2(g.p[j], f.p[i - 1], f.p[i]) > 12, g.id);
          else assert.ok(!intersection(g.p[j - 1], g.p[j], f.p[i - 1], f.p[i]), g.id);
        }
    }
  }
});

test('secondary motorway terminals end the fast lanes before the turn even on narrow banks', () => {
  const w = new World('r12-coast-2'),
    box = centerBox([0, 0], 181000);
  const roads = transport(w, box, 0);
  let count = 0;
  for (const f of roads.filter(g => g.tags.highway === 'motorway' && g.terminal)) {
    const ends = surveyEnds(w, f);
    for (const [i, a] of ends.entries()) {
      if (!dist(a, f.p[i ? f.p.length - 1 : 0])) continue;
      const links = transport(w, centerBox(a, 300), 0).filter(g => g.parent === f.id);
      assert.ok(links.some(g => g.tags.highway === 'motorway_link' && +g.tags.maxspeed <= 40));
      count++;
    }
  }
  assert.ok(count > 15);
});
