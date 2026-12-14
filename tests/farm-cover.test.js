import test from 'node:test';
import assert from 'node:assert/strict';
import { World, extract } from '../src/index.js';
import { centerBox, centroid, contains, hits, inside } from '../src/math.js';

const fields = fs => fs.filter(f => f.surface === 'field');
function assertClear(fs, b) {
  const built = fs.filter(f => f.tags.building && inside(centroid(f.p), b));
  assert.ok(built.length > 100);
  const crops = fields(fs);
  for (const building of built) {
    const p = centroid(building.p);
    assert.ok(
      !crops.some(f => inside(p, f.box) && contains(p, f.p) && !f.holes?.some(h => contains(p, h))),
      building.id
    );
  }
}
test('a built-up bay and its inland counterpart have the same occupied ground in the game and export', () => {
  const w = new World('Survey-e49fe6ab');
  for (const p of [
    [-48076, 273739],
    [8645, 13464],
    [-59377, -77855]
  ]) {
    const b = centerBox(p, p[0] === -48076 ? 810 : 720),
      all = w.query(b, 16);
    assertClear(all, b);
    assert.ok(fields(all).length);
    if (p[0] === -59377) assert.ok(all.some(f => f.tags.landuse === 'farmyard'));
    const focus = centerBox(p, 430);
    assertClear(extract(w, focus, { zoom: 16 }).features, focus);
    w.fieldCuts.clear();
    for (const dx of [350, -350, 0]) {
      const q = centerBox([p[0] + dx, p[1]], 350, 630);
      const cropped = w.query(q, 16);
      assert.deepEqual(
        fields(cropped),
        fields(all).filter(f => hits(f.box, q))
      );
      if (p[0] !== -59377) assertClear(cropped, q);
    }
  }
});
