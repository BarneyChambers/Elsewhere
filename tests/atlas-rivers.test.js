import test from 'node:test';
import assert from 'node:assert/strict';
import { World, renderMap } from '../src/index.js';
import { rivers } from '../src/drainage.js';
import { centerBox, hits, key, length } from '../src/math.js';

const seed = 'Survey-d8bd7b82',
  centre = [-7080895, -19607252];
const metres = 1e5 / 2 ** 5.55;
const frame = centerBox(centre, 640 * metres, 377.5 * metres);
const water = f => f.tags.waterway || f.surface === 'basin';

test('continental rivers are continuous subsets of regional drainage at both overview scales', () => {
  const w = new World(seed);
  const all = new Map(
    rivers(w, frame, 6)
      .filter(water)
      .map(f => [f.id, f])
  );
  const fine = rivers(w, frame, 5);
  const runs = new Map(fine.map(f => [f.id, f]));
  assert.equal(runs.size, fine.length);
  assert.ok(fine.length < all.size / 2);
  for (const f of runs.values()) {
    assert.deepEqual(f, all.get(f.id));
    if (f.drainsTo && all.has(f.drainsTo) && hits(all.get(f.drainsTo).box, frame)) assert.ok(runs.has(f.drainsTo));
  }
  for (const z of [4, 5]) {
    const coarse = rivers(w, frame, z),
      low = new Map(coarse.map(f => [f.id, f]));
    for (const f of coarse) assert.deepEqual(f, runs.get(f.id));
    let n = 0,
      km = 0,
      head = low.get('river/1188/-377');
    while (head) {
      assert.ok(++n <= 26);
      km += length(head.p) / 1000;
      if (!head.drainsTo) break;
      const next = low.get(head.drainsTo);
      assert.ok(next);
      if (next.surface === 'basin') {
        assert.equal(key(next.centre), key(head.p.at(-1)));
        break;
      }
      assert.equal(key(next.p[0]), key(head.p.at(-1)));
      head = next;
    }
    assert.equal(n, 26);
    assert.equal(head.id, 'river/1176/-399');
    assert.ok(km > 550);
  }
});

test('partial atlas windows preserve feature identity after eviction and respect layer visibility', () => {
  const w = new World(seed, { cacheScale: 0.06 });
  const crop = centerBox(centre, 580000, 290000);
  const lines = w.query(crop, 5, { display: true }).filter(f => f.tags.waterway);
  assert.ok(lines.length);
  const full = rivers(new World(seed), frame, 5).filter(f => f.tags.waterway && hits(f.box, crop));
  assert.deepEqual(lines, full);
  w.atlasChannels.clear();
  assert.deepEqual(
    rivers(w, crop, 5).filter(f => f.tags.waterway),
    full
  );
  assert.deepEqual(w.query(crop, 5, { roadsOnly: true }), []);
  for (const z of [4, 5])
    for (const waterways of [false, true]) {
      const widths = [];
      const ctx = new Proxy(
        {
          stroke() {
            if (this.strokeStyle === '#84bed7') widths.push(this.lineWidth);
          }
        },
        { get: (o, k) => o[k] ?? (() => {}) }
      );
      renderMap(
        ctx,
        lines,
        { x: centre[0], y: centre[1], w: 1280, h: 755, z },
        { layers: { waterways, labels: false } }
      );
      assert.equal(widths.length > 0, waterways);
      assert.ok(widths.every(width => width > 0 && width < 1));
    }
});
