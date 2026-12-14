import test from 'node:test';
import assert from 'node:assert/strict';
import { World, pathfind, roadGraph } from '../src/index.js';
import { contains, dot, intersection, lerp, overlaps, pad, segDist2, sub } from '../src/math.js';

test('six mirrored flowerbeds fit beside the private residence paths at multiple scales', () => {
  const scales = new Set();
  for (const seed of ['Survey-10e39129', 'barney', 'Halcyon', 'estate.150']) {
    const w = new World(seed),
      site = w.landmarks().find(s => s.type === 'residence');
    const { axis, centre, scale } = site.feature.design;
    scales.add(scale);
    const fs = w.query(pad(site.box, 10), 17).filter(f => f.site === site.id);
    const beds = fs.filter(f => f.tags.landuse === 'flowerbed'),
      walks = fs.filter(f => f.tags.highway),
      grounds = fs.find(f => f.tags.leisure === 'garden'),
      door = fs.find(f => f.tags.entrance === 'main');
    assert.equal(beds.length, 6);
    const positions = beds.map(({ p }) => dot(sub(lerp(p[0], p[p.length / 2], 0.5), centre), axis) / scale);
    assert.equal(positions.filter(d => d > 0).length, 3);
    assert.ok(positions.every(d => positions.some(q => Math.abs(q + d) < 0.001)));
    for (const bed of beds) {
      assert.ok(bed.p.every(p => contains(p, grounds.p)));
      assert.ok(!overlaps(site.feature.p, bed.p));
      assert.ok(!fs.some(f => f.tags.landuse === 'grass' && overlaps(f.p, bed.p)));
      for (const walk of walks) {
        const gap = (Number(walk.tags.width) / 2) ** 2;
        for (let i = 1; i < walk.p.length; i++) {
          const a = walk.p[i - 1],
            b = walk.p[i];
          bed.p.forEach((p, j) => {
            const q = bed.p[(j + 1) % bed.p.length];
            assert.ok(!intersection(a, b, p, q), bed.id + ' crosses ' + walk.id);
            assert.ok(Math.min(segDist2(p, a, b), segDist2(a, p, q), segDist2(b, p, q)) >= gap, bed.id);
          });
        }
      }
    }
    assert.equal(door.tags.access, 'private');
    assert.ok(walks.every(f => f.tags.access === 'private'));
    // Check physical connection separately from the public access restriction.
    const authorized = walks.map(f => ({ ...f, tags: { ...f.tags, access: 'yes' } }));
    assert.ok(pathfind(roadGraph(authorized, { mode: 'walk' }), site.front, door.p[0], { maxSnap: 0.01 }));
  }
  assert.ok(scales.size >= 2);
});
