import test from 'node:test';
import assert from 'node:assert/strict';
import { World, extract, roadGraph, pathfind, route, toOSM } from '../src/index.js';
import { corridorIndex, develop } from '../src/blocks.js';
import { displayQuery } from '../src/display.js';
import {
  centerBox,
  contains,
  bounds,
  area,
  centroid,
  hits,
  dist,
  intersection,
  length,
  line,
  polygon,
  rectangle,
  ringsIntersect,
  segDist2
} from '../src/math.js';

const seed = 'Survey-79d76cfd',
  id = 'p0/0/0/ward/46~abbbaab',
  court = id + '/court';
const at = [379.82, 795.2],
  box = centerBox(at, 150);
test('the deep block in view eight retains its 35 frontages and opens a walk to a shared garden and rear wing', () => {
  const w = new World(seed),
    fs = w.query(box, 18);
  const lots = fs.filter(f => f.id.startsWith(id + '/lot') && f.tags.building);
  assert.equal(lots.length, 35);
  const get = s => fs.find(f => f.id === court + s);
  const path = get('/walk'),
    wing = get('/wing'),
    garden = get(''),
    door = get('/door');
  const block = fs.find(f => f.id === id + '/use');
  assert.equal(wing.tags.building, 'apartments');
  assert.equal(garden.tags.leisure, 'garden');
  assert.ok(Math.abs(area(garden.p)) > 500);
  assert.ok(path.p.some(p => contains(p, garden.p)));
  assert.ok(wing.p.every(p => contains(p, block.p)));
  assert.ok(block.p.every((p, i) => segDist2(centroid(wing.p), p, block.p.at(i - 1)) > 25 ** 2));
  assert.ok(fs.some(f => f.tags.natural === 'tree' && contains(f.p[0], garden.p)));
  assert.ok(!ringsIntersect(wing.p, garden.p));
  const start = path.p[0],
    end = path.p.at(-1);
  assert.ok(wing.p.some(p => dist(p, end) < 0.001));
  assert.deepEqual(end, door.p[0]);
  assert.ok(
    fs.some(
      f => f.tags.highway === 'residential' && f.p.some((q, i) => i && segDist2(start, f.p[i - 1], q) < 1e-6)
    )
  );
  const options = { maxSnap: 0.1, mode: 'walk', buffer: 140 },
    trip = route(new World(seed), start, end, options);
  assert.ok(trip?.ways.includes(path.id) && Math.abs(trip.metres - length(path.p)) < 0.01);
  assert.equal(route(w, start, end, { maxSnap: 0.1, buffer: 140 }), null);
  const data = extract(w, box, { zoom: 18 });
  const walk = pathfind(roadGraph(data.features, options), start, end, options);
  assert.ok(walk?.ways.includes(path.id));
  const xml = toOSM(extract(w, centerBox(end, 4), { zoom: 18 })).split('\n');
  const ref = xml.find(s => s.includes('k="entrance" v="main"')).match(/<node id="(\d+)"/)[1];
  const connected = xml.filter(s => s.includes('<nd ref="' + ref + '"/>'));
  for (const v of ['footway', 'apartments']) assert.ok(connected.some(s => s.includes('v="' + v + '"')));
  const compact = displayQuery(new World(seed), box, 15);
  for (const f of [path, wing, garden]) {
    assert.deepEqual(
      compact.fs.find(g => g.id === f.id),
      f
    );
    assert.deepEqual(
      w.query(centerBox(f.p[0], 0.5), 17).find(g => g.id === f.id),
      f
    );
  }
});
test('courts leave existing entrances, businesses and addresses intact and require public access', () => {
  const ps = rectangle([0, 0], [1, 0], 160, 140),
    town = new World(seed).home;
  const roads = ps.map((p, i) =>
    line('road' + i, [p, ps[(i + 1) % ps.length]], { highway: 'residential', name: 'Street ' + i })
  );
  const b = {
    id: 'block',
    s: 1,
    c: [0, 0],
    ps,
    roads,
    box: bounds(ps),
    axis: [1, 0],
    kind: 'residential',
    A: 22400,
    density: 0.12,
    layout: 'grid'
  };
  const run = (changes = {}, streets = roads, extra = []) =>
    develop(
      { ...b, roads: streets, ...changes },
      town,
      corridorIndex([...streets, ...extra], centerBox([0, 0], 200))
    );
  const lots = fs => fs.filter(f => f.id.startsWith('block/lot'));
  const normal = run(),
    control = run({ A: 11000 });
  assert.ok(normal.some(f => f.court));
  assert.deepEqual(lots(normal), lots(control));
  const privateRoads = roads.map(f => ({ ...f, tags: { ...f.tags, access: 'private' } }));
  const water = polygon('water', rectangle([0, 0], [1, 0], 75, 75), { natural: 'water' }, { surface: 'basin' });
  for (const fs of [
    control,
    run({ density: 0.8 }),
    run({ fringe: 0.75 }),
    run({ layout: 'garden' }),
    run({}, privateRoads),
    run({}, roads, [water])
  ]) {
    assert.ok(!fs.some(f => f.id.startsWith('block/court')));
  }
});
test('historic and grid courtyards avoid all other buildings and private approaches', () => {
  for (const [seed, center] of [
    ['Survey-297319e3', [-801, -960]],
    ['Survey-4f069efc', [174, 351]]
  ]) {
    const fs = new World(seed).query(centerBox(center, 600), 18);
    const courts = fs.filter(f => f.court),
      buildings = fs.filter(f => f.tags.building),
      entrances = fs.filter(f => f.id.endsWith('/access'));
    assert.ok(courts.length >= 2);
    for (const path of courts) {
      const stem = path.id.slice(0, -5),
        wing = buildings.find(f => f.id === stem + '/wing');
      if (wing)
        assert.ok(!buildings.some(f => f !== wing && hits(wing.box, f.box) && ringsIntersect(f.p, wing.p)));
      for (let j = 1; j < path.p.length; j++) {
        const a = path.p[j - 1],
          b = path.p[j];
        assert.ok(
          !buildings.some(
            f => f !== wing && hits(path.box, f.box) && f.p.some((p, i) => intersection(p, f.p.at(i - 1), a, b))
          )
        );
        assert.ok(!entrances.some(f => hits(path.box, f.box) && intersection(a, b, f.p[0], f.p.at(-1))));
      }
    }
  }
});
