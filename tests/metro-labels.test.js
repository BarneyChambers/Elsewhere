import test from 'node:test';
import assert from 'node:assert/strict';
import { World, renderMap, metersPerPixel } from '../src/index.js';
import { displayQuery } from '../src/display.js';
import { centerBox, dist, hits, inside } from '../src/math.js';

globalThis.Image ??= class {};
globalThis.Path2D ??= class {};
for (const [seed, x, y] of [
  ['Survey-304be2ab', -108051, 276396],
  ['Survey-e49fe6ab', -48076, 273739]
]) {
  test('metro overview labels selectable station centres in ' + seed, () => {
    const w = new World(seed);
    function districts(z, dx = 0, dy = 0, layers = {}) {
      const scale = metersPerPixel(z),
        b = centerBox([x + dx, y + dy], 640 * scale, 377.5 * scale);
      const fs = displayQuery(w, b, z).fs,
        placeLabels = [],
        drawn = [];
      const ctx = new Proxy(
        {
          measureText: t => ({ width: t.length * 7 }),
          fillText(t, x, y) {
            drawn.push({ t, x, y });
          }
        },
        { get: (o, k) => o[k] ?? (() => {}) }
      );
      renderMap(ctx, fs, { x: x + dx, y: y + dy, z, w: 1280, h: 755 }, { placeLabels, layers });
      const all = fs.filter(f => f.tags.place === 'suburb');
      const shown = placeLabels.filter(l => l.feature.tags.place === 'suburb');
      if (z < 10 || layers.labels === false) return shown;
      assert.ok(placeLabels.some(l => l.feature.tags.place === 'city'));
      assert.ok(shown.length >= 2);
      for (const { feature: f, box } of shown) {
        assert.ok(drawn.some(d => d.t === f.tags.name && inside([d.x, d.y], box)));
        assert.ok(!placeLabels.some(l => l.feature !== f && hits(l.box, box)));
        if (z < 11) {
          assert.ok(f.principal);
          assert.ok(shown.every(l => l.feature === f || dist(f.p[0], l.feature.p[0]) >= 6500));
        }
      }
      if (z < 11) assert.ok(shown.length < all.length / 2);
      return shown.map(l => l.feature.id);
    }
    const overview = districts(10.81);
    const panned = districts(10.93, -11300, -6500);
    assert.ok(overview.some(id => panned.includes(id)));
    assert.ok(districts(11).length > overview.length);
    assert.deepEqual(districts(9.98), []);
    assert.deepEqual(districts(10.81, 0, 0, { labels: false }), []);
  });
}
