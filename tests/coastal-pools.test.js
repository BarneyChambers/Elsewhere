import test from 'node:test';
import assert from 'node:assert/strict';
import { World, extract, toOSM, terrainAt } from '../src/index.js';
import { area, centerBox, contains, ringsIntersect } from '../src/math.js';
import { sheets, contour, land } from '../src/terrain.js';
const seed = 'Survey-6b2d9feb';
function pond(fs) {
  const found = fs.filter(f => f.tags.water === 'pond');
  assert.equal(found.length, 1);
  return found[0];
}
test('a tiny enclosed pool follows the analytical shoreline and reserves the ground', () => {
  const w = new World(seed),
    p = [-21448750, 4039850],
    box = centerBox(p, 120);
  const fs = w.query(box, 18),
    pool = pond(fs);
  const rings = contour((p[0] - 50) / 100, (p[1] - 50) / 100, 100, 1, (a, b) => -land(w, a, b));
  assert.ok(pool.p.length > 32);
  assert.ok(Math.abs(area(pool.p) - area(rings.find(q => contains(p, q)))) < 12);
  assert.equal(pool.surface, 'basin');
  assert.equal(pool.tags.natural, 'water');
  assert.equal(w.terrainAt(...p).ocean, false);
  assert.equal(terrainAt(w, ...p).biome, 'pond');
  assert.deepEqual(w.habitatAt(...p), { natural: 'water', biome: 'pond', fertile: 0 });
  const outer = [p[0] + 26, p[1]];
  assert.ok(contains(outer, pool.p) && w.terrainAt(...outer).biome === 'pond');
  for (const f of fs) {
    if (f.tags.water === 'sea') assert.ok(!contains(p, f.p));
    if (f.kind === 'point' || f.tags.building || f.tags.highway) {
      assert.ok(!contains(f.p[0], pool.p), f.id);
      if (f.kind !== 'point') assert.ok(!ringsIntersect(f.p, pool.p), f.id);
    }
  }
  const data = extract(w, box);
  assert.ok(Math.abs(area(pond(data.features).p) - area(pool.p)) < 0.5);
  assert.match(toOSM(data), /k="water" v="pond"/);
  assert.deepEqual(pond(w.query(centerBox(outer, 1), 19, { display: true, compact: [] })).p, pool.p);
});

test('a pond straddling a sheet edge has one stable identity and a continuous ring', () => {
  const w = new World(seed),
    p = [-21556800, 4034550];
  const whole = pond(sheets(w, centerBox(p, 70), 14, 'sea'));
  for (const dx of [-1, 1]) {
    const half = sheets(new World(seed), centerBox([p[0] + dx, p[1]], 0.3), 19, 'sea');
    assert.deepEqual(pond(half), whole);
  }
});

test('a narrow channel between coarse dry samples stays marine', () => {
  const w = new World(seed),
    p = [-21483200, 4043350];
  for (const dx of [-50, 0, 50])
    for (const dy of [-50, 0, 50]) if (dx || dy) assert.ok(land(w, p[0] + dx, p[1] + dy) > 0);
  const channel = contour((p[0] - 50) / 100, (p[1] - 50) / 100, 100, 1, (a, b) => -land(w, a, b)).find(q =>
    contains(p, q)
  );
  assert.ok(channel.some(q => q[0] === p[0] + 50));
  assert.ok(w.terrainAt(...p).ocean);
  assert.ok(!sheets(w, centerBox(p, 2), 18, 'sea').some(f => f.tags.water === 'pond'));
});
