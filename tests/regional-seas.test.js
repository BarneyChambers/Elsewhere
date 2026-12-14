import test from 'node:test';
import assert from 'node:assert/strict';
import { World, metersPerPixel, renderMap } from '../src/index.js';
import { centerBox, dist, inside } from '../src/math.js';
import { seaLabelAt } from '../src/politics.js';

const seas = features => features.filter(f => f.tags.place === 'sea');
for (const [seed, centre, z] of [
  ['Survey-518a4411', [-21909426, -22208387], 4.22],
  ['Survey-c42759af', [-22169348, -15971330], 4.72]
]) {
  test('broad channels have stable local labels across crops in ' + seed, () => {
    const w = new World(seed);
    const m = metersPerPixel(z),
      box = centerBox(centre, 640 * m, 377.5 * m);
    const names = seas(w.query(box, z, { display: true }));
    assert.ok(names.length > 0 && names.length < 10);
    for (const f of names) {
      const p = f.p[0];
      assert.ok(inside(p, box) && w.terrainAt(...p).ocean);
      assert.equal(seaLabelAt(w, p), f.tags.name);
      assert.ok(Object.keys(f.tags).some(k => k.startsWith('name:') && f.tags[k] === f.tags.name));
      assert.ok(names.every(g => g === f || dist(p, g.p[0]) > 620000));
      assert.deepEqual(seas(new World(seed).query(centerBox(p, 4500), 8)), [f]);
    }
    const label = names[0],
      [x, y] = label.p[0];
    function paint(labels) {
      const seen = [];
      const ctx = new Proxy(
        { measureText: s => ({ width: s.length * 8 }), fillText: s => seen.push(s) },
        { get: (o, k) => o[k] ?? (() => {}) }
      );
      renderMap(ctx, [label], { x, y, z: 5.75, w: 1280, h: 755 }, { layers: { labels } });
      return seen;
    }
    assert.ok(paint(true).includes(label.tags.name));
    assert.ok(!paint(false).includes(label.tags.name));
  });
}

test('the status name follows the open channel but excludes enclosed lakes', () => {
  const w = new World('Survey-518a4411');
  const p = [-19763012, -21583244],
    m = metersPerPixel(5.36);
  const name = seaLabelAt(w, p);
  assert.ok(name);
  assert.ok(seas(w.query(centerBox(p, 640 * m, 377.5 * m), 5)).some(f => f.tags.name === name));
  for (const [seed, q] of [
    ['Survey-5dc759cf', [3584652, -12483109]],
    ['Survey-54a97865', [7363678.5, 6692714.63]]
  ]) {
    const lake = new World(seed);
    assert.equal(lake.terrainAt(...q).water, 'lake');
    assert.equal(seaLabelAt(lake, q), null);
    assert.deepEqual(seas(lake.query(centerBox(q, 1000), 7)), []);
  }
  const cape = w.earth.cape;
  assert.equal(seaLabelAt(w, w.earth.ocean.p), w.oceanName);
  assert.equal(seaLabelAt(w, cape.at(-447000, cape.len * 0.6)), w.straitName);
  assert.equal(seaLabelAt(w, w.home.p), null);
});
