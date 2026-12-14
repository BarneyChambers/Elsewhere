import test from 'node:test';
import assert from 'node:assert/strict';
import { World, renderMap, metersPerPixel } from '../src/index.js';
import { displayQuery } from '../src/display.js';
import { centerBox, contains, hits, area } from '../src/math.js';

for (const [seed, x, y] of [
  ['Survey-9790751c', -3427227, 4432281],
  ['Survey-d0d10597', -1360934, 3180816]
]) {
  test('regional park names keep complete selectable labels after towns in ' + seed, () => {
    const w = new World(seed);
    for (const z of [8.57, 8.89]) {
      const scale = metersPerPixel(z),
        b = centerBox([x, y], 640 * scale, 377.5 * scale);
      const fs = displayQuery(w, b, z).fs.filter(
        f => f.surface === 'reserve' || f.tags.place || f.tags.natural === 'peak'
      );
      const render = layers => {
        const placeLabels = [],
          text = [];
        const ctx = new Proxy(
          {
            measureText: t => ({ width: t.length * 6.3 }),
            fillText(t, px, py) {
              text.push({ t, px, py });
            }
          },
          { get: (o, k) => o[k] ?? (() => {}) }
        );
        renderMap(ctx, fs, { x, y, z, w: 1280, h: 755 }, { placeLabels, layers });
        return {
          text,
          parks: placeLabels.filter(f => f.feature.surface === 'reserve'),
          places: placeLabels.filter(f => f.feature.tags.place)
        };
      };
      const { text, parks, places } = render({});
      const eligible = fs.filter(f => f.surface === 'reserve').sort((a, b) => area(b.p) - area(a.p));
      assert.ok(parks.length && parks.length < eligible.length);
      assert.equal(eligible[0], parks[0].feature);
      for (const { feature: f, box } of parks) {
        const [l, t, r, bottom] = box;
        assert.ok(l >= 0 && r <= 1280 && t >= 0 && bottom <= 755);
        assert.ok(contains([x + ((l + r) / 2 - 640) * scale, y + ((t + bottom) / 2 - 377.5) * scale], f.p));
        assert.equal(
          text
            .filter(a => a.px >= l && a.px <= r && a.py >= t && a.py <= bottom)
            .map(a => a.t)
            .join(' '),
          f.tags.name
        );
        assert.ok(!places.some(g => hits(g.box, box)));
      }
      assert.deepEqual(render({ land: false }).places, places);
      for (const controls of [{ land: false }, { boundaries: false }, { labels: false }, { languages: true }])
        assert.equal(render(controls).parks.length, 0);
    }
  });
}
