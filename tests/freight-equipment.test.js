import test from 'node:test';
import assert from 'node:assert/strict';
import { World, extract, renderMap, roadGraph, pathfind, toOSM } from '../src/index.js';
import { coastalPlaces, waterfront } from '../src/coast.js';
import { centerBox, contains, dist, intersection, lerp, segDist2 } from '../src/math.js';
const seed = 'Survey-df32731b';
const distance = (p, f) => Math.sqrt(Math.min(...f.p.slice(1).map((q, i) => segDist2(p, f.p[i], q))));

test('loading lanes stay inside freight decks and have private shared approaches', () => {
  const w = new World(seed),
    t = coastalPlaces(w).find(t => t.metro);
  const box = centerBox(t.coast.shore, 1900);
  const fs = w.query(box, 16),
    cranes = fs.filter(f => f.tags.man_made === 'crane');
  const lanes = fs.filter(f => f.quay && f.id.endsWith('/loading'));
  assert.ok(new Set(cranes.map(f => f.tags['crane:type'])).size >= 2);
  assert.ok(lanes.length > 2 && lanes.length < 6);
  assert.equal(w.query(box, 13).filter(f => f.tags.man_made === 'crane' || f.id.endsWith('/loading')).length, 0);
  const publicRoads = fs.filter(f => f.tags.highway && f.kind === 'line' && !f.quay);
  const buildings = fs.filter(f => f.tags.building);
  for (const lane of lanes) {
    const deck = fs.find(f => f.id === lane.quay),
      main = fs.find(f => f.id === lane.id.slice(0, -8));
    assert.equal(lane.tags.access, 'private');
    assert.ok(main.p.some(p => dist(p, lane.p[0]) < 0.001));
    if (lane.p.length > 2) assert.ok(main.p.some(p => dist(p, lane.p.at(-1)) < 0.001));
    for (let i = 1; i < lane.p.length; i++) {
      const a = lane.p[i - 1],
        b = lane.p[i];
      assert.ok(contains(a, deck.p) && contains(b, deck.p));
      assert.ok(!deck.p.some((v, j) => intersection(a, b, deck.p.at(j - 1), v)));
    }
    const staff = roadGraph([main, lane].map(f => ({ ...f, tags: { ...f.tags, access: 'yes' } })));
    const q = lerp(lane.p[0], lane.p[1], 0.7);
    assert.ok(pathfind(staff, main.p[0], q, { maxSnap: 0.1 })?.ways.includes(lane.id));
    for (const mode of ['walk', 'drive'])
      assert.equal(pathfind(roadGraph([main, lane], { mode }), main.p[0], q, { maxSnap: 0.1 }), null);
    assert.ok(cranes.some(f => f.quay === deck.id));
  }
  for (const crane of cranes) {
    const p = crane.p[0],
      deck = fs.find(f => f.id === crane.quay),
      lane = lanes.find(f => f.quay === deck.id);
    assert.ok(contains(p, deck.p) && distance(p, lane) > 12 && distance(p, lane) < 20);
    assert.ok(!buildings.some(f => contains(p, f.p)));
    assert.ok(publicRoads.every(f => distance(p, f) > 7));
    assert.deepEqual(
      w.query(centerBox(p, 0.1), 14).find(f => f.id === crane.id),
      crane
    );
  }
  const data = extract(w, centerBox(cranes[0].p[0], 65), { zoom: 17 }),
    xml = toOSM(data);
  assert.match(xml, /k="man_made" v="crane"/);
  assert.match(xml, /k="access" v="private"/);
  for (const town of coastalPlaces(w).filter(s => !s.metro))
    assert.ok(!waterfront(w, town).some(f => f.quay || f.tags.man_made === 'crane'));
});
test('freight symbols and service lanes paint above concrete and obey independent layers', () => {
  const w = new World(seed),
    t = coastalPlaces(w).find(t => t.metro),
    fs = waterfront(w, t);
  const crane = fs.find(f => f.tags.man_made === 'crane');
  const group = fs.filter(f => f.quay === crane.quay || f.id === crane.quay);
  const [x, y] = crane.p[0];
  function paint(z, layers = {}) {
    const steps = [];
    const ctx = new Proxy(
      {
        fill() {
          if (this.fillStyle === '#e2dfd7') steps.push('deck');
        },
        stroke() {
          if (this.strokeStyle === '#515d68') steps.push('crane');
          if (this.strokeStyle === '#b9b9b9') steps.push('road');
        }
      },
      { get: (o, k) => o[k] ?? (() => {}) }
    );
    renderMap(ctx, group, { x, y, z, w: 500, h: 400 }, { layers: { labels: false, ...layers } });
    return steps;
  }
  const sample = paint(17);
  assert.ok(
    sample.indexOf('deck') >= 0 &&
      sample.indexOf('deck') < sample.indexOf('road') &&
      sample.indexOf('road') < sample.indexOf('crane')
  );
  assert.ok(!paint(13).includes('crane'));
  assert.ok(!paint(17, { pois: false }).includes('crane'));
  assert.ok(!paint(17, { roads: false }).includes('road'));
});
