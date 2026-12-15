import test from 'node:test';
import assert from 'node:assert/strict';
import { World, extract, toOSM, toGeoJSON, roadGraph, pathfind } from '../src/index.js';
import { naturalProfile } from '../src/drainage.js';
import { floorFinish } from '../src/grade.js';
import { centerBox, pad, add, contains, dist } from '../src/math.js';

const w = new World('Halcyon'),
  s = w.hydroStation();
const close = (a, b) => assert.ok(Math.abs(a - b) < 0.001, a + ' differs from ' + b);

test('a perennial valley fills to the upstream contour and rejoins its own river downstream', () => {
  for (const world of [w, new World('Cork'), new World('Cambridge')]) {
    const site = world.hydroStation();
    const { source, high, low, head, start, k, c, u, v, rows } = site;
    const old = naturalProfile(world, source),
      p = world.riverProfile(source);
    assert.ok(head >= 8);
    close(high - low, head);
    assert.equal(p.drainsTo, old.drainsTo);
    assert.equal(p.metres, old.metres);
    assert.equal(p.fall, old.fall);
    assert.ok(p.points.every((a, i) => !i || a.elevation <= p.points[i - 1].elevation));
    assert.equal(old.points[k].dam, undefined);
    assert.ok(old.points[k].elevation < high);
    assert.deepEqual(p.points.slice(0, start), old.points.slice(0, start));
    assert.deepEqual(p.points.slice(k + 2), old.points.slice(k + 2));
    assert.equal(p.points[k + 1].elevation, low);
    const q = world.traceRiver(source, { spacing: 5000 });
    const section = q.sections.findIndex(a => a.id === source);
    assert.equal(q.sections[section].dam.id, site.id);
    assert.deepEqual(
      q.points.filter(a => a.dam && a.section === section).map(a => a.dam),
      ['crest', 'outlet']
    );
    for (let i = 0; i < rows.length; i++) {
      const { x, y, left, right } = rows[i];
      assert.equal(p.points[k - i].elevation, high);
      for (const across of [(x + left) / 2, x, (x + right) / 2]) {
        const pt = add(add(c, u, across), v, y);
        assert.equal(world.watercourseAt(...pt).id, site.pool.id);
        assert.equal(world.terrainAt(...pt).water, 'reservoir');
        close(world.groundAt(...pt), high);
      }
    }
    const last = site.outlet.p.at(-1);
    assert.ok(p.points.slice(k + 1).some(a => dist(a.p, last) < 0.001));
    for (const f of [site.outlet, site.spillway, site.approach]) {
      const samples = world.elevationProfile(f).samples;
      for (const a of samples) close(a.ground, a.structure);
    }
    assert.ok(site.approach.hydro.grade < 0.11);
  }
});

test('the road clears the lake, descends to the yard and meets a footpath at the entrance', () => {
  const fs = w.query(s.box, 19, { elevations: true });
  for (const f of s.parts) {
    const item = fs.find(g => g.id === f.id);
    assert.ok(item && (item.elevation || f.hydro.kind === 'apron'), f.id);
  }
  for (const f of fs.filter(f => !f.hydro && (f.tags.building || f.tags.highway)))
    assert.ok(!f.p.some(p => contains(p, s.ring)), f.id);
  const road = w.elevationProfile(s.crossing);
  assert.ok(road.samples.every(a => a.structure === s.crest));
  close(road.samples.find(a => dist(a.p, s.c) < 0.01).ground, s.high);
  const door = s.hall.hydro.door;
  close(w.groundAt(...door) + floorFinish, s.hall.structure.start);
  const start = s.crossing.p[0],
    end = s.approach.p.at(-1);
  const graph = roadGraph(fs, { mode: 'walk' });
  assert.ok(pathfind(graph, start, s.catwalk.p.at(-1), { maxSnap: 0.05 }));
  for (const p of [s.walk.p.at(-1), door])
    assert.ok(pathfind(graph, start, p, { maxSnap: 0.05 }).metres > s.left + s.right);
  assert.ok(pathfind(roadGraph(fs), start, end, { maxSnap: 0.05 }));
  assert.equal(pathfind(roadGraph(fs), start, door, { maxSnap: 0.05 }), null);
});

test('the regional list, nearby index and exports all use the same unclipped site', () => {
  assert.equal(w.nearby(s.c, 'dams')[0].id, s.id);
  assert.equal(w.nearby(s.c, 'hydropower')[0].id, s.hall.id);
  assert.equal(w.nearby(s.c, 'reservoirs')[0].id, s.pool.id);
  const links = w.infrastructureDestinations().filter(a => a.feature.hydro?.id === s.id);
  assert.equal(links.length, 7);
  const cold = new World('Halcyon', { cacheScale: 0.03 });
  for (const { p, id } of links.reverse()) {
    const box = centerBox(p, 19);
    const copy = cold.damsIn(box).find(a => a.id === s.id);
    assert.deepEqual(copy.dam, s.dam);
    assert.ok(
      cold.query(box, 19).some(f => f.id === id),
      id
    );
  }
  assert.throws(() => cold.damsIn([0, 0, Infinity, 40]), RangeError);
  cold.clear();
  assert.deepEqual(cold.riverProfile(s.source).dam, w.riverProfile(s.source).dam);
  const data = extract(w, pad(s.box, 5));
  const xml = toOSM(data);
  assert.match(xml, /k="waterway" v="dam"/);
  assert.match(xml, /k="generator:source" v="hydro"/);
  assert.ok(toGeoJSON(data).features.some(f => f.properties.water === 'reservoir'));
});
