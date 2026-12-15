import test from 'node:test';
import assert from 'node:assert/strict';
import { World, roadGraph, pathfind, route, extract, toOSM, toGeoJSON, campusWalk } from '../src/index.js';
import { coastalPlaces } from '../src/coast.js';
import { floorFinish } from '../src/grade.js';
import {
  pad,
  dist,
  area,
  centerBox,
  hits,
  ringsIntersect,
  contains,
  segDist2,
  length,
  add,
  normal
} from '../src/math.js';

const w = new World('Halcyon'),
  s = w.university();
test('inland and coastal campuses reserve real urban blocks with dry, four-sided access', () => {
  const other = new World('barney');
  for (const world of [w, other])
    for (const town of [world.home, coastalPlaces(world).find(t => t.metro)]) {
      const site = world.university(town),
        fs = world.query(pad(site.box, 22), 19);
      assert.equal(world.universityAt(site.c)?.id, site.id);
      assert.ok(area(site.ring) > 54000 && area(site.ring) < 195000);
      assert.equal(site.courts.length, 2);
      assert.equal(site.buildings.filter(f => f.tags.building === 'dormitory').length, 2);
      assert.ok(site.buildings.some(f => f.tags.amenity === 'library'));
      assert.ok(site.grounds.some(f => f.tags.sport === 'soccer'));
      assert.equal(site.grounds.filter(f => f.tags.sport === 'tennis').length, 2);
      assert.equal(site.gates.length, 4);
      const senate = site.buildings.find(f => f.campus.role === 'senate');
      assert.equal(senate.campus.clock.base, senate.structure.start + Number(senate.tags.height));
      assert.ok(senate.campus.clock.top > senate.campus.clock.base + 14);
      const arcades = site.paths.filter(f => f.campus.canopy);
      assert.equal(arcades.length, 2);
      for (const arcade of arcades) {
        for (const { p, eaves } of arcade.campus.canopy.piers) {
          assert.equal(eaves, world.groundAt(...p) + 4.55);
          assert.ok(arcade.p.every(junction => dist(junction, p) > 2));
        }
      }
      assert.ok(site.gardens.length >= 2);
      assert.ok(length(site.track.p) > 900);
      assert.deepEqual(site.track.p.at(-1), site.track.p[0]);
      const seen = new Set(fs.map(f => f.id));
      for (const f of site.parts) assert.ok(seen.has(f.id), f.id);
      const surrounding = fs.filter(f => !f.campus && f.tags.building && hits(f.box, site.box));
      assert.ok(!surrounding.some(f => ringsIntersect(f.p, site.ring)));
      const plots = [...site.buildings, ...site.grounds];
      for (const f of plots) {
        assert.ok(f.p.every(p => contains(p, site.ring) && !world.terrainAt(...p).ocean));
        for (const g of plots) if (f.id < g.id && hits(f.box, g.box)) assert.ok(!ringsIntersect(f.p, g.p));
      }
      const graph = roadGraph(fs, { mode: 'walk' });
      for (const g of site.gates) {
        assert.ok(site.track.p.some(p => dist(g.crossing, p) < 0.01));
        const { span, u } = g.feature.campus;
        assert.ok(span > 0);
        for (const sign of [-1, 1]) {
          const column = add(g.feature.p[0], normal(u), (sign * span) / 2);
          assert.ok(contains(column, site.ring));
          assert.ok(
            site.track.p.every(
              (p, i, ps) => !i || segDist2(column, ps[i - 1], p) > (Number(site.track.tags.width) / 2 + 1.19) ** 2
            )
          );
        }
        assert.ok(
          fs.some(
            f =>
              !f.campus &&
              f.kind === 'line' &&
              f.tags.highway &&
              !f.tags.bridge &&
              !f.tags.tunnel &&
              f.p.some((p, i) => i && segDist2(g.p, f.p[i - 1], p) < 1e-6)
          ),
          g.street
        );
        for (const f of site.buildings) {
          assert.ok(pathfind(graph, g.p, f.campus.door, { maxSnap: 0.05 }), f.id);
          const steps = campusWalk(site, f, g);
          assert.ok(steps.metres > 10 && steps.ways.every(id => id.startsWith(site.id)));
          assert.ok(dist(steps.p[0], g.feature.p[0]) < 0.05);
          assert.ok(dist(steps.p.at(-1), f.campus.door) < 0.05);
        }
      }
    }
});

test('Northwick routes to the library door and the vehicular drop-off suit the requested mode', () => {
  const library = s.buildings.find(f => f.campus.role === 'library');
  const door = library.campus.door,
    drop = s.paths[0].p.at(-1);
  const go = route(w, w.home.p, door, { mode: 'walk', buffer: 1150 });
  assert.ok(go.metres > 2600 && go.metres < 4000);
  assert.ok(go.ways.some(id => id.includes('/arcade')));
  assert.ok(dist(go.p.at(-1), door) < 0.05);
  const car = route(w, w.home.p, drop, { mode: 'drive', buffer: 1150 });
  assert.ok(car.metres > 2500 && dist(car.p.at(-1), drop) < 0.05);
  assert.equal(pathfind(roadGraph(s.paths), drop, door, { maxSnap: 0.1 }), null);
  const p = campusWalk(s, library),
    q = campusWalk(
      s,
      library,
      s.gates.find(a => a.kind === 'sports')
    );
  assert.equal(Math.round(p.metres), 188);
  assert.equal(Math.round(q.metres), 441);
  assert.equal(w.nearby(s.c, 'campus', { radius: 600 })[0].id, s.id);
  const arcades = w
    .infrastructureDestinations(s.c)
    .filter(a => a.feature.site === s.id && a.feature.campus.canopy);
  assert.deepEqual(
    arcades.map(a => a.name),
    ['Library Arcade', 'Science Arcade']
  );
  for (const a of arcades) assert.equal(w.universityAt(a.p).id, s.id);
  assert.equal(w.nearby(s.c, 'student housing', { radius: 600 }).length, 2);
  assert.deepEqual(w.nearby(s.c, 'University Library', { radius: 600 })[0].p, door);
});

test('the cropped and exported campus matches its seed, entrance nodes and survey heights', () => {
  const cold = new World('Halcyon', { cacheScale: 0.04 });
  const data = extract(w, pad(s.box, 2));
  for (const f of s.buildings) {
    const door = f.campus.door;
    const local = cold.query(centerBox(door, 2), 19, { elevations: true });
    const building = local.find(g => g.id === f.id),
      entry = local.find(g => g.id === f.id + '/door');
    assert.deepEqual(building.p, f.p);
    assert.equal(entry.entranceFor, f.id);
    assert.equal(entry.elevation.structure, building.elevation.structure);
    assert.equal(building.elevation.structure, cold.groundAt(...door) + floorFinish);
    assert.ok(data.features.find(g => g.id === f.id).p.some(p => dist(p, door) < 0.002));
  }
  assert.ok(toGeoJSON(data).features.some(g => g.properties.amenity === 'university'));
  assert.match(toOSM(data), /k="covered" v="arcade"/);
  assert.match(toOSM(data), /k="building" v="dormitory"/);
});
