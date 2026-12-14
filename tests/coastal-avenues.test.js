import test from 'node:test';
import assert from 'node:assert/strict';
import { World, extract, route } from '../src/index.js';
import { site, anchors } from '../src/network.js';
import { land } from '../src/terrain.js';
import { centerBox, contains, dist, inside, length, lerp } from '../src/math.js';

test('coastal avenue alignments and offsets keep clear of the cove at every scale', () => {
  for (const [seed, x, y] of [
    ['Survey-6b2d9feb', -402, 76],
    ['coast-check-0', 352, -344]
  ]) {
    const w = new World(seed),
      town = site(w, 0, x, y);
    const prefix = town.id + '/inner',
      bounds = centerBox(town.p, 1050);
    const network = w.query(bounds, 13, { roadsOnly: true }).filter(f => f.id.startsWith(prefix));
    const detail = w.query(bounds, 17);
    const coast = detail.filter(f => f.surface === 'sea');
    const roads = detail.filter(f => f.id.startsWith(prefix) && f.kind === 'line');
    assert.ok(network.length > 0 && coast.length > 0);
    assert.ok(roads.some(f => f.tags.footway === 'sidewalk'));
    for (const f of network) assert.deepEqual(roads.find(g => g.id === f.id)?.p, f.p);
    for (const f of roads) {
      for (let i = 1; i < f.p.length; i++) {
        const a = f.p[i - 1],
          b = f.p[i],
          n = Math.ceil(dist(a, b) / 2);
        for (let j = 0; j <= n; j++) {
          const p = lerp(a, b, j / n);
          assert.ok(land(w, ...p) > 0, f.id);
          assert.ok(
            !coast.some(g => inside(p, g.box) && contains(p, g.p) && !g.holes?.some(h => contains(p, h))),
            f.id
          );
        }
      }
    }
    if (seed === 'Survey-6b2d9feb') {
      assert.ok(length(network[0].p) > 1100);
      const wet = centerBox([-21445959.87, 4039685.75], 45);
      assert.ok(!extract(w, wet).features.some(f => f.id.startsWith(prefix)));
      const ferry = detail.find(f => f.tags.amenity === 'ferry_terminal');
      assert.ok(route(w, town.p, ferry.p[0], { mode: 'walk', buffer: 950, maxSnap: 5 }));
    } else assert.ok(network.length >= 2);
  }
  const inland = new World('barney');
  const avenue = anchors(inland, inland.home).find(f => f.tags.highway);
  assert.deepEqual(avenue.p, inland.home.rim);
});
