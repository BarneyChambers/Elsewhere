import test from 'node:test';
import assert from 'node:assert/strict';
import { World, roadGraph, pathfind, extract, toOSM, toGeoJSON } from '../src/index.js';
import { centerBox, centroid, contains, dist2, overlaps, segDist2 } from '../src/math.js';
import { footprint, findSites } from '../src/network.js';

const seed = 'Survey-bff20ace';
const origin = [7425586.48, -2741945.56];
const townID = 'p1/473/-175';
const isOuter = f => f.id.startsWith(townID + '/outskirt/');
const reaches = (f, p) => f.p.some((q, i) => i && segDist2(p, f.p[i - 1], q) < 1e-4);

test('Vikslätt thins into garden plots that follow real roads and connect to the centre', () => {
  const w = new World(seed),
    box = centerBox(origin, 2450);
  const t = findSites(w, box).find(t => t.id === townID);
  const rim = footprint(w, t).p;
  const fs = w.query(box, 17),
    plan = w.towns.map.get(t.id);
  const strips = plan.blocks.filter(isOuter);
  const roads = fs.filter(f => f.kind === 'line' && f.tags.highway && !f.tags.access);
  const buildings = fs.filter(f => isOuter(f) && f.tags.building && f.tags.building !== 'shed');
  assert.ok(strips.length > 8 && buildings.length > 24);
  assert.ok(new Set(buildings.map(f => f.tags['addr:street'])).size >= 4);
  for (const [index, b] of strips.entries()) {
    assert.ok(!overlaps(b.ps, rim), b.id);
    for (const c of strips.slice(0, index)) assert.ok(!overlaps(b.ps, c.ps), b.id);
  }
  const distance = p => Math.min(...rim.map((q, i) => segDist2(p, q, rim[(i + 1) % rim.length])));
  assert.ok(buildings.some(f => distance(centroid(f.p)) > 250 ** 2));
  for (const f of buildings) {
    assert.ok(!contains(centroid(f.p), rim));
    assert.ok(f.tags['addr:housenumber'] && f.tags['addr:city'] === t.name);
  }
  const access = fs.filter(f => isOuter(f) && f.id.endsWith('/access'));
  assert.ok(access.length > 10);
  for (const f of access)
    assert.ok(
      roads.some(r => reaches(r, f.p[0])),
      f.id
    );
  const graph = roadGraph(fs);
  const branches = roads.filter(f => isOuter(f) && f.turningHead);
  assert.ok(branches.length > 0);
  for (const f of branches) {
    assert.ok(pathfind(graph, f.turningHead, t.p, { maxSnap: 1 }));
    assert.ok(fs.some(q => q.tags.highway === 'turning_circle' && dist2(q.p[0], f.turningHead) < 0.01));
  }
  const ends = plan.plan.flatMap(f => [f.p[0], f.p.at(-1)]).filter(p => distance(p) < 1);
  assert.ok(ends.length < 18, ends.length + ' streets ending on the planning outline');
  const last = buildings.sort((a, b) => distance(centroid(b.p)) - distance(centroid(a.p)))[0];
  const crop = centerBox(centroid(last.p), 62);
  const narrow = new World(seed).query(crop, 15).find(f => f.id === last.id);
  assert.deepEqual(narrow, last);
  const data = extract(new World(seed), crop);
  assert.equal(
    toGeoJSON(data).features.find(f => f.id === last.id).properties['addr:street'],
    last.tags['addr:street']
  );
  assert.ok(toOSM(data).includes('v="' + last.tags['addr:housenumber'] + '"'));
});

test('a town keeps access through green blocks and along both banks of a medium river', () => {
  for (const [seed, id, p] of [
    ['Voile', 'p1/-27/-61', [-424240, -954367]],
    ['Tango', 'p1/-4/1', [-62077, 13444]],
    ['Test-85', 'p1/3/8', [42886, 122064]]
  ]) {
    const w = new World(seed),
      b = centerBox(p, 3350);
    const t = findSites(w, b).find(q => q.id === id);
    const fs = w.query(centerBox(t.p, 2600), 16, { roadsOnly: true });
    const graph = roadGraph(fs);
    const local = graph.edges.filter(e => e.way.startsWith(id + '/'));
    assert.ok(local.length > 60);
    if (seed === 'Tango') assert.ok(fs.some(f => f.bank));
    const start = graph.edges.find(e => e.way === id + '/inner').a;
    const pending = [start],
      reached = new Set([start]);
    while (pending.length)
      for (const [i] of graph.nodes[pending.pop()].next)
        if (!reached.has(i)) {
          reached.add(i);
          pending.push(i);
        }
    for (const e of local) assert.ok(reached.has(e.a) || reached.has(e.b), e.way);
  }
});
