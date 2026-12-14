import assert from 'node:assert/strict';
import test from 'node:test';
import { World, extract, toGeoJSON, toOSM } from '../src/index.js';
import { centerBox, hits, contains } from '../src/math.js';
import { land } from '../src/terrain.js';

for (const [seed, p, r, stem, parts] of [
  [
    'Survey-56b607d7',
    [18242376, -18095849],
    320,
    'p0/342/-339/b2iicoj~',
    ['abbaaababa', 'abbaaababb', 'abbaaabba']
  ],
  ['r12-shore-1', [170218, 84460], 490, 'p1/11/5/bw60lab~', ['baaab', 'bbbaa', 'bbbabaa', 'bbbabab', 'bbbb']]
]) {
  test(seed + ' leaves coves without street frontage undeveloped', () => {
    const w = new World(seed),
      b = centerBox(p, r);
    const retired = parts.map(u => stem + u + '/');
    const check = fs => assert.ok(!fs.some(g => retired.some(prefix => String(g.id).startsWith(prefix))));
    const initial = w.query(b, 19);
    check(initial);
    const plan = w.towns.map.get(stem.split('/b')[0]);
    for (const part of parts) assert.equal(plan.blocks.find(g => g.id === stem + part).kind, 'open');
    if (seed === 'r12-shore-1') {
      // One former cut ran along the coast with no buildable frontage.
      // Both old sites must remain open across the merged parcel.
      const merged = plan.blocks.find(g => g.id === stem + 'bbbaa');
      // Use interior points because the old curved park's centroid lies outside its boundary.
      assert.ok(contains([170340, 83875], merged.ps));
      assert.ok(contains([170370, 83915], merged.ps));
      assert.ok(contains([170377, 84007], merged.ps));
      assert.ok(!initial.some(f => f.id.startsWith(stem + 'bbbaab/')));
    }
    const homes = fs => fs.filter(g => g.tags.building && g.id.includes('/lot'));
    assert.ok(homes(initial).length > 130);
    for (const g of initial.filter(f => f.id.endsWith('/access') && f.id.includes('/lot')))
      assert.ok(g.p.every(q => land(w, ...q) > 0));
    for (let z = 14; z <= 19; z++) {
      const crop = centerBox([p[0] + (z % 2 ? 1 : -1) * 50, p[1]], r - 55);
      if (z === 16) w.clear();
      const local = w.query(crop, z);
      check(local);
      assert.deepEqual(
        homes(local)
          .map(g => g.id)
          .sort(),
        homes(initial)
          .filter(g => hits(g.box, crop))
          .map(g => g.id)
          .sort()
      );
    }
    const data = extract(w, b, { zoom: 18 });
    check(data.features);
    check(toGeoJSON(data).features);
    assert.match(toOSM(data), /k="landuse" v="residential"/);
    if (seed === 'Survey-56b607d7') {
      const frame = w.query(centerBox([18242634, -18096231], 1640, 980), 16);
      assert.ok(frame.some(f => f.tags.natural === 'beach'));
      assert.ok(frame.some(f => f.tags.wetland === 'tidalflat'));
      assert.ok(frame.some(f => f.tags.leisure === 'marina'));
      assert.ok(frame.filter(f => f.tags.water === 'sea').flatMap(g => g.holes || []).length >= 2);
    }
  });
}
