import test from 'node:test';
import assert from 'node:assert/strict';
import { World, extract, toOSM } from '../src/index.js';
import { centerBox, contains, hits, inside, overlaps } from '../src/math.js';

const industry = fs => fs.filter(f => f.tags.landuse === 'industrial');
const ids = fs => new Map(industry(fs).map(f => [f.id, f.p]));
function cover(fs, b) {
  const areas = industry(fs);
  let count = 0;
  for (let x = b[0] + 12.5; x < b[2]; x += 25)
    for (let y = b[1] + 12.5; y < b[3]; y += 25)
      if (areas.some(f => inside([x, y], f.box) && contains([x, y], f.p))) count++;
  return count;
}
for (const [seed, centres, control] of [
  [
    'Survey-89a5bda2',
    [
      [15843.8, 287621.53],
      [9466.19, 290467.45]
    ],
    [14098, 287063]
  ],
  ['Survey-00af9e7b', [[11242, -6974]], [5902, -6974]]
]) {
  test('major industrial clusters survive the city overview in ' + seed, () => {
    const w = new World(seed),
      home = centerBox(control, 575);
    assert.equal(industry(w.query(home, 11)).length, 0);
    const previews = centres.map(c => {
      const b = centerBox(c, 575),
        fs = w.query(b, 11, { display: true });
      const short = ids(fs);
      assert.ok(short.size >= 30);
      assert.deepEqual(short, ids(w.query(b, 12)));
      const barriers = fs.filter(f => f.tags.natural === 'water' || f.tags.leisure === 'park');
      for (const f of industry(fs)) {
        assert.ok(
          !barriers.some(
            g => hits(f.box, g.box) && overlaps(f.p, g.p) && !g.holes?.some(h => f.p.every(p => contains(p, h)))
          ),
          f.id
        );
      }
      const cross = centerBox([c[0] + 200, c[1]], 320);
      for (const f of industry(w.query(cross, 11))) assert.deepEqual(f.p, short.get(f.id));
      assert.match(toOSM(extract(w, cross, { zoom: 12 })), /k="landuse" v="industrial"/);
      return { b, fs };
    });
    assert.equal(w.wards.map.size, 0);
    assert.equal(w.blocks.map.size, 0);
    for (const { b, fs } of previews) {
      const full = w.query(b, 13),
        visible = ids(fs),
        actual = ids(full);
      for (const [id, ps] of visible) assert.deepEqual(ps, actual.get(id), id);
      const n = cover(fs, b),
        detail = cover(full, b);
      assert.ok(n > 0.8 * detail && detail > 650);
      assert.equal(cover(w.query(b, 15), b), detail);
    }
  });
}
