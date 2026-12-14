import test from 'node:test';
import assert from 'node:assert/strict';
import { World, extract, route } from '../src/index.js';
import { area, centerBox, contains, dist, intersection, segDist2 } from '../src/math.js';

function enclosed(child, campus) {
  for (const [i, a] of child.p.entries()) {
    assert.ok(contains(a, campus.p), child.id);
    const b = child.p[(i + 1) % child.p.length];
    assert.ok(!campus.p.some((q, j) => intersection(a, b, q, campus.p[(j + 1) % campus.p.length])), child.id);
  }
}
for (const [seed, id, x, y, minArea] of [
  ['Survey-6b2d9feb', 'p0/-402/76/b1njhfx3~baab', -21448140.19, 4041500.17, 3450],
  ['coast-check-12', 'p0/-328/410/bqsgf9a~bbaabbbababba', -17507201.6, 21879966.7, 180],
  ['coast-check-15', 'p0/37/-397/b1df7emq~abbabaaba', 1957403.25, -21205836.17, 2400],
  ['coast-check-26', 'p0/240/-213/b145zuaj~abaabab', 12824488.92, -11363322.97, 2600],
  ['coast-check-27', 'p0/-292/-354/bqfvcqj~bbbaabb', -15581690.06, -18890158.77, 2550]
])
  test(seed + ' keeps the school inside its mapped grounds with a walk to the street', () => {
    const w = new World(seed),
      box = centerBox([x, y], 260);
    const data = w.query(box, 18);
    const main = data.find(f => f.id === id + '/main'),
      walk = data.find(f => f.id === id + '/walk0');
    assert.ok(Math.abs(area(main.p)) >= minArea);
    assert.ok(main.p.some((p, i) => segDist2(walk.p.at(-1), p, main.p[(i + 1) % main.p.length]) < 1e-6));
    assert.ok(
      data.some(
        f =>
          f !== walk &&
          f.kind === 'line' &&
          f.tags.highway &&
          f.p.some((p, i) => i && segDist2(walk.p[0], f.p[i - 1], p) < 1e-6)
      )
    );
    const trip = route(w, ...walk.p, { mode: 'walk', buffer: 230, maxSnap: 0.3 });
    assert.ok(Math.abs(trip.metres - dist(...walk.p)) < 0.02);
    const compact = w.query(box, 18, { display: true, compact: [] });
    for (const fs of [data, compact, extract(w, box).features]) {
      const campus = fs.find(f => f.id === id + '/use');
      enclosed(
        fs.find(f => f.id === id + '/main'),
        campus
      );
      const yard = fs.find(f => f.id === id + '/yard');
      if (seed === 'Survey-6b2d9feb') assert.ok(Math.abs(area(yard.p)) > 955);
      if (yard) enclosed(yard, campus);
    }
    const narrow = new World(seed).query(centerBox(main.p[0], 1), 18);
    assert.deepEqual(narrow.find(f => f.id === main.id)?.p, main.p);
  });
