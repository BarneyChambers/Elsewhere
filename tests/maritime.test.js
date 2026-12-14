import test from 'node:test';
import assert from 'node:assert/strict';
import { World, renderMap, metersPerPixel } from '../src/index.js';
import { centerBox, contains, dist, hits, inside, key, lerp } from '../src/math.js';
import { shoreMarginAt } from '../src/geography.js';

const seed = 'Survey-c42759af';
const limits = fs => fs.filter(f => f.tags.maritime);
for (const [s, p, z] of [
  [seed, [-22169348, -15971330], 4.72],
  [seed, [-23757738, -15723701], 6.08],
  ['Survey-cae8c268', [21079066, 2045189], 6.94]
]) {
  test('maritime boundaries stay offshore across regional crops at z' + z, () => {
    const w = new World(s),
      scale = metersPerPixel(z),
      box = centerBox(p, 640 * scale, 377.5 * scale);
    const all = w.query(box, z, { display: true }),
      sea = all.filter(f => f.surface === 'sea'),
      lines = limits(all);
    assert.ok(lines.length > 3);
    const ends = new Map();
    for (const f of lines) {
      assert.equal(f.tags.boundary, 'administrative');
      assert.equal(f.tags.admin_level, '2');
      assert.equal(f.tags.maritime, 'yes');
      for (const a of [f.p[0], f.p.at(-1)]) {
        if (!ends.has(key(a))) ends.set(key(a), new Set());
        ends.get(key(a)).add(f.id);
      }
      for (let i = 1; i < f.p.length; i++) {
        const a = f.p[i - 1],
          b = f.p[i],
          n = Math.ceil(dist(a, b) / 1000);
        for (let j = 0; j <= n; j++) {
          const q = lerp(a, b, j / n);
          if (!inside(q, box)) continue;
          assert.ok(shoreMarginAt(w, q) < 0, f.id);
          assert.ok(
            sea.some(g => inside(q, g.box) && contains(q, g.p) && !g.holes?.some(h => contains(q, h))),
            f.id
          );
        }
      }
    }
    assert.ok([...ends.values()].some(e => e.size === 2));
    const crop = centerBox(p, 320 * scale, 170 * scale);
    const inner = limits(new World(s).query(crop, z, { display: true }));
    assert.ok(inner.length);
    assert.deepEqual(
      inner,
      lines.filter(f => hits(f.box, crop))
    );
  });
}
test('maritime strokes sit above sea fill and obey the boundary and language toggles', () => {
  const w = new World(seed),
    [x, y] = [-23757738, -15723701],
    z = 6.08;
  const fs = w.query(centerBox([x, y], 450000), z, { display: true });
  const sea = fs.filter(f => f.surface === 'sea' || f.tags.maritime);
  const paint = layers => {
    const events = [];
    const ctx = new Proxy(
      {
        fill() {
          events.push('water');
        },
        stroke() {
          events.push('line');
        }
      },
      { get: (o, k) => o[k] ?? (() => {}) }
    );
    renderMap(ctx, sea, { x, y, z, w: 1280, h: 755 }, { layers });
    return events;
  };
  const p = paint({});
  assert.ok(p.includes('water') && p.lastIndexOf('line') > p.lastIndexOf('water'));
  for (const opts of [{ boundaries: false }, { languages: true }]) assert.ok(!paint(opts).includes('line'));
  assert.equal(limits(w.query(centerBox(w.earth.ocean.p, 200000), z, { display: true })).length, 0);
  const inland = new World('Survey-5dc759cf');
  assert.equal(limits(inland.query(centerBox([3584652, -12483109], 2000), 7, { display: true })).length, 0);
});
