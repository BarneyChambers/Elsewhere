import test from 'node:test';
import assert from 'node:assert/strict';
import { World, metersPerPixel, route } from '../src/index.js';
import { structureAt } from '../src/grade.js';
import { site } from '../src/network.js';
import { hillside } from '../src/climbs.js';
import { centerBox, pad, inside, dist, along, length, area, centroid } from '../src/math.js';

for (const [seed, i, j, minimum, limit] of [
  ['Survey-69b9c19b', 198, -168, 2700, 0.055],
  ['barney', 6, 19, 1950, 0.085]
]) {
  test('roads follow local terraces across a mountain city in ' + seed, () => {
    const w = new World(seed),
      t = site(w, 0, i, j);
    assert.ok(hillside(w, t)?.gradient);
    const p = i === 198 ? [10564960, -8984602] : t.p;
    const m = metersPerPixel(13.97),
      b = centerBox(p, 640 * m, 377.5 * m);
    const fs = w.query(pad(b, 100), 14);
    const roads = fs.filter(
      f =>
        f.kind === 'line' &&
        /^(residential|living_street|unclassified|tertiary|secondary|primary|trunk)$/.test(f.tags.highway) &&
        (f.pass || (!f.tags.tunnel && !f.tags.bridge))
    );
    let intervals = 0,
      structures = 0,
      extreme = 0,
      high = 0;
    for (const f of roads) {
      const metres = length(f.p);
      for (let j = 100; j <= metres; j += 100) {
        const a = along(f.p, j - 100),
          q = along(f.p, j);
        if (!inside(a, b) || !inside(q, b)) continue;
        // Retain the same 100 m coverage minimum now that parts of an
        // approach can be explicitly surveyed above or below the hillside.
        // Keep the terrain checks exclusive to the original surface roads.
        if (f.tags.bridge || f.tags.tunnel) {
          const rise = Math.abs(structureAt(f.structure, a) - structureAt(f.structure, q));
          assert.ok(rise <= 100 * f.pass.limit + 1e-5, f.id);
          structures++;
          continue;
        }
        const slope = Math.abs(w.terrainAt(...a).elevation - w.terrainAt(...q).elevation);
        intervals++;
        if (slope > 30) extreme++;
        if (slope > 15) high++;
      }
    }
    // Keep substantial developed neighbourhoods and a connected centre.
    assert.ok(intervals + structures > minimum);
    assert.ok(intervals > minimum * 0.97);
    assert.ok(fs.filter(f => f.tags.building).length > 12000);
    assert.ok(extreme / intervals < limit);
    assert.ok(high / intervals < 0.34);
    if (i === 198) {
      const floor = fs
        .filter(
          f =>
            ['house', 'detached', 'semidetached_house', 'apartments'].includes(f.tags.building) &&
            inside(centroid(f.p), b)
        )
        .reduce((sum, f) => sum + area(f.p) * Number(f.tags['building:levels']), 0);
      assert.ok(floor > 3600000);
      const a = [10567009.51, -8986070.345],
        end = [10566910.404, -8986057.001];
      assert.ok(w.terrainAt(...a).elevation - w.terrainAt(...end).elevation >= 98);
      assert.ok(!roads.some(f => f.id === t.id + '/bckruam/s'));
    }
    const station = fs.find(f => f.id === t.id + '/station');
    assert.deepEqual(station.p[0], t.stop);
    const platform = fs.find(f => f.id === station.id + '/platform');
    const walk = route(w, t.p, platform.p[0], { mode: 'walk', maxSnap: 0.1, buffer: 300 });
    assert.ok(walk && walk.metres < dist(t.p, t.stop) * 2.25);
    const crossing = route(w, t.rim[0], t.rim.at(-1), { maxSnap: 0.1, buffer: 200 });
    assert.ok(crossing && crossing.metres < 2.25 * dist(t.rim[0], t.rim.at(-1)));
    const terrace = roads.find(f => f.id.startsWith(t.id + '/spine/') && length(f.p) > 700 && f.p.length > 12);
    const crop = centerBox(along(terrace.p, length(terrace.p) / 2), 50);
    assert.deepEqual(new World(seed).query(crop, 14).find(f => f.id === terrace.id)?.p, terrace.p);
  });
}
test('a flat city keeps its ordinary streets', () => {
  const w = new World('barney'),
    t = site(w, 0, -20, -20);
  assert.ok(!t.coast && !t.metro);
  assert.equal(hillside(w, t), undefined);
  const list = w.query(centerBox(t.p, 880), 13);
  assert.ok(list.some(f => f.id.startsWith(t.id + '/spine/') && f.tags.highway === 'tertiary'));
});
