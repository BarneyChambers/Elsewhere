import test from 'node:test';
import assert from 'node:assert/strict';
import { World, extract, route } from '../src/index.js';
import { anchors, findSites } from '../src/network.js';
import { centerBox, dist, length, along, lerp, contains } from '../src/math.js';
import { land, sheets } from '../src/terrain.js';
const seed = 'Survey-11ebd6b4',
  tip = [15134050.76, 18017037.54],
  id = 'p0/283/337/inner';
test('a barren island keeps its shore without detached traffic, pavements or lamps', () => {
  const w = new World(seed),
    box = centerBox(tip, 165);
  const islands = sheets(w, box, 14, 'sea').flatMap(f => f.holes || []);
  assert.ok(islands.some(h => contains(tip, h)));
  const keep = id + '_shore1';
  const wide = w.query(centerBox(tip, 1350), 18),
    inner = wide.find(f => f.id === keep);
  assert.ok(Math.abs(length(inner.p) - 591.876) < 0.01);
  for (const fs of [
    wide,
    w.query(box, 15, { display: true }),
    w.query(centerBox(tip, 460), 13, { roadsOnly: true }),
    extract(w, box, { zoom: 18 }).features
  ]) {
    assert.ok(!fs.some(f => f.id === id || f.id.startsWith(id + '/')));
  }
  const town = [15133635.29965923, 18017341.03444046],
    p = along(inner.p, 290);
  const r = route(w, town, p, { mode: 'drive', maxSnap: 0.1, buffer: 650 });
  assert.ok(r && r.metres < dist(town, p) * 2);
  assert.ok(!route(w, town, tip, { mode: 'walk', maxSnap: 0.1, buffer: 650 }));
  w.clear();
  assert.deepEqual(w.query(centerBox(p, 85), 15, { display: true }).find(f => f.id === keep).p, inner.p);
});

test('a local destination or an original connection can keep a short island street', () => {
  const w = new World(seed),
    town = findSites(w, centerBox(tip, 1000), 0).find(t => t.id === 'p0/283/337');
  const island = anchors(w, { ...town, stop: tip }).find(f => f.id === id);
  assert.ok(Math.abs(length(island.p) - 48.115) < 0.01);
  const centre = lerp(...island.p, 0.5);
  assert.ok(land(w, ...centre) > 0);
  assert.ok(anchors(w, { ...town, p: centre }).some(f => f.id === id));
  const oneEnd = anchors(w, { ...town, rim: [centre, ...town.rim.slice(1)] }).find(f => f.id === id);
  assert.deepEqual(oneEnd.p[0], centre);
  assert.ok(length(oneEnd.p) > 22);
});
