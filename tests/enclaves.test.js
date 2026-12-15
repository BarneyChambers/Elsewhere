import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/world.js';
import {
  area,
  bounds,
  centerBox,
  contains,
  dir,
  Grid,
  hits,
  line,
  rectangle,
  ringsIntersect
} from '../src/math.js';
import { booleanRings } from '../src/geometry.js';
import { faces } from '../src/topology.js';

function ring(id, x, y, w, h, angle = 0) {
  const ps = rectangle([x, y], dir(angle), w, h);
  return line(id, [...ps, ps[0]], { highway: 'residential' });
}

test('interrupted grids, nested belts and independent towns partition the plane once', () => {
  const ways = [
    ring('edge', 0, 0, 2300, 1600),
    ring('west', -660, 0, 650, 500, 0.34),
    ring('centre', 45, 0, 470, 415),
    ring('inner', 45, 0, 180, 196, -0.1),
    ring('east', 696, -120, 386, 510),
    line(
      'east cross',
      [
        [503, -120],
        [889, -120]
      ],
      { highway: 'secondary' }
    ),
    ring('outside', 1700, -200, 410, 415)
  ];
  const copy = structuredClone(ways);
  const expected = 2300 * 1600 + 410 * 415;
  for (const lines of [ways, ways.slice().reverse()]) {
    const blocks = faces(lines);
    assert.ok(Math.abs(blocks.reduce((n, f) => n + area(f.ps), 0) - expected) < 0.001);
    for (const f of blocks) {
      assert.equal(new Set(f.ps).size, f.ps.length);
      assert.equal(f.ps.length, f.roads.length);
      for (const r of f.roads) if (r.id.includes('/partition/')) assert.deepEqual(r.tags, {});
    }
    for (let i = -1141; i < 1150; i += 35.1)
      for (let j = -781; j < 800; j += 47.3) assert.equal(blocks.filter(f => contains([i, j], f.ps)).length, 1);
  }
  assert.deepEqual(ways, copy);
  assert.equal(faces([ways[1], ways[4]]).length, 2);
});

function checkFootprints(fs) {
  const grid = new Grid(74);
  for (const f of fs) {
    for (const g of grid.query(f.box)) {
      if (!hits(g.box, f.box) || !ringsIntersect(g.p, f.p)) continue;
      // A shared wall has zero area. Measure the actual interior overlap.
      const shared = booleanRings([f.p], [[g.p]], 'intersect').reduce((a, [ps]) => a + Math.abs(area(ps)), 0);
      assert.ok(shared < 0.1, f.id + ' overlaps ' + g.id + ' by ' + shared + ' m²');
    }
    grid.add(f.box, f);
  }
}

test('a coastal enclave in Salt has one subdivision across all ten blocks and no invented roads', () => {
  const p = [2284546.699, -5348825.503];
  const box = [p[0] - 1186, p[1] - 1084, p[0] + 1336, p[1] + 1144];
  const w = new World('Salt-1XQQGTC');
  const fs = w.query(box, 19);
  const buildings = fs.filter(f => f.kind === 'area' && f.tags.building);
  assert.ok(buildings.length > 3300);
  assert.ok(buildings.filter(f => contains(p, f.p)).length <= 1);
  assert.ok(!fs.some(f => f.id.includes('/partition/')));
  checkFootprints(buildings);
  const here = centerBox(p, 76);
  const small = new World(w.seed).query(here, 19);
  const byId = new Map(buildings.map(f => [f.id, f]));
  for (const f of small.filter(f => f.kind === 'area' && f.tags.building))
    assert.deepEqual(f.p, byId.get(f.id)?.p);
  const t = w.placesIn(centerBox(p, 9500))[0];
  const town = w.townPlan(t);
  const parcels = town.blocks.filter(b => hits(b.box, box) && !b.id.includes('/strip/'));
  assert.ok(parcels.length > 300);
  checkFootprints(parcels.map(b => ({ id: b.id, p: b.ps, box: bounds(b.ps) })));
});
