import test from 'node:test';
import assert from 'node:assert/strict';
import { World, extract, route, roadGraph } from '../src/index.js';
import { coastalPlaces } from '../src/coast.js';
import { land } from '../src/terrain.js';
import { centerBox, contains, intersection, hits, key, segDist2 } from '../src/math.js';

function cuts(f, g, area = false) {
  if (!hits(f.box, g.box)) return false;
  return f.p.some(
    (p, i) =>
      (area && contains(p, g.p)) ||
      (i && g.p.some((q, j) => (j || area) && intersection(p, f.p[i - 1], q, g.p.at(j - 1))))
  );
}

test('harbour piers join the promenade and stay clear of buildings on three different shores', () => {
  for (const [seed, id] of [
    ['Survey-db9ebe01', 'cape/2'],
    ['Halcyon', 'cape/5'],
    ['barney', 'bay']
  ]) {
    const w = new World(seed),
      t = coastalPlaces(w).find(f => f.id === id);
    const box = centerBox(t.coast.shore, t.metro ? 1000 : 490);
    const fs = w.query(box, 18);
    const own = fs.filter(f => f.id.startsWith(id + '/waterfront/'));
    const buildings = fs.filter(f => f.tags.building);
    const roads = fs.filter(
      f => f.kind === 'line' && f.tags.highway && !['footway', 'cycleway', 'path'].includes(f.tags.highway)
    );
    const piers = own.filter(f => f.kind === 'line' && f.tags.man_made === 'pier');
    const walls = own.filter(f => f.tags.man_made === 'breakwater');
    const landings = own.filter(f => f.id.includes('/landing'));
    assert.equal(piers.length, 5);
    assert.equal(walls.length, 2);
    assert.equal(landings.length, 5);
    assert.ok(buildings.length > 10);
    const early = new Map(new World(seed).query(box, 15).map(f => [f.id, f]));
    for (const f of [...piers, ...walls, ...landings]) {
      assert.ok(!buildings.some(g => cuts(f, g, true)), f.id);
      assert.deepEqual(early.get(f.id)?.p, f.p);
      if (f.tags.man_made) {
        assert.ok(!roads.some(g => cuts(f, g)), f.id);
        assert.ok(land(w, ...f.p[0]) > 0 && land(w, ...f.p.at(-1)) < 0);
      }
    }
    for (const pier of piers) {
      const landing = landings.find(f => f.id === pier.id.replace('/pier', '/landing'));
      assert.deepEqual(landing.p.at(-1), pier.p[0]);
      assert.ok(roads.some(g => g.p.slice(1).some((q, i) => segDist2(landing.p[0], g.p[i], q) < 0.001)));
    }
    const ferry = own.find(f => f.tags.amenity === 'ferry_terminal');
    const start = landings.find(f => f.id.endsWith('landing0')).p[0];
    const result = route(w, start, ferry.p[0], { mode: 'walk', buffer: 100, maxSnap: 0.1 });
    assert.ok(result.ways.some(name => name.endsWith('/pier0')));
    assert.deepEqual(result.snap, [0, 0]);
    assert.equal(route(w, start, ferry.p[0], { mode: 'drive', buffer: 100, maxSnap: 0.1 }), null);
    if (!t.metro) assert.ok(route(w, t.p, ferry.p[0], { mode: 'walk', buffer: 950, maxSnap: 5 }));
    const data = extract(w, centerBox(ferry.p[0], 145));
    const pier = data.features.find(f => f.id.endsWith('/pier0'));
    assert.ok(pier.p.some(p => key(p) === key(ferry.p[0])));
    assert.equal(pier.tags.highway, 'footway');
  }
});

test('clipping roads at an indented coast retains a connected public street network', () => {
  const w = new World('Halcyon');
  const town = coastalPlaces(w).find(f => f.id === 'cape/2');
  const fs = w.query(centerBox(town.p, 2300), 15, { roadsOnly: true });
  const local = fs.filter(f => f.id.startsWith(town.id + '/') && f.kind === 'line' && !f.tags.man_made);
  assert.ok(local.length > 180);
  for (const f of local)
    assert.ok(
      f.p.every(p => land(w, ...p) >= 0),
      f.id
    );
  const g = roadGraph(fs, { mode: 'walk' }),
    seen = new Set([0]),
    queue = [0];
  while (queue.length)
    for (const [j] of g.nodes[queue.pop()].next) {
      if (seen.has(j)) continue;
      seen.add(j);
      queue.push(j);
    }
  assert.equal(seen.size, g.nodes.length);
});
