import test from 'node:test';
import assert from 'node:assert/strict';
import { World, extract } from '../src/index.js';
import { displayQuery, visibleBuildings } from '../src/display.js';
import { centerBox, contains, hits, lerp, segDist2 } from '../src/math.js';
import { land } from '../src/terrain.js';

test('coastal properties meet a surviving street and the entire access stays on land', () => {
  const seed = 'Survey-6b2d9feb',
    w = new World(seed);
  for (const p of [
    [-21448752.93, 4039858.89],
    [-21444109.67, 4041164.05],
    [-21445959.87, 4039685.75]
  ]) {
    const b = centerBox(p, 220),
      fs = w.query(b, 18);
    const buildings = fs.filter(f => f.tags.building && f.id.includes('/lot'));
    const packed = displayQuery(new World(seed), b, 15);
    const visible = new Map([...visibleBuildings(packed.houses), ...packed.fs].map(f => [f.id, f]));
    assert.ok(buildings.length > 18);
    for (const f of buildings) {
      assert.ok(
        f.p.every(q => land(w, ...q) > 0),
        f.id
      );
      assert.deepEqual(visible.get(f.id)?.p, f.p);
    }
    const waters = fs.filter(f => f.surface === 'sea');
    const approaches = fs.filter(f => f.id.includes('/lot') && f.id.endsWith('/access'));
    const roads = w
      .query(centerBox(p, 280), 18, { roadsOnly: true })
      .filter(
        f =>
          f.kind === 'line' &&
          f.tags.highway &&
          f.tags.access !== 'private' &&
          !['footway', 'path', 'cycleway'].includes(f.tags.highway)
      );
    assert.ok(approaches.length >= 5);
    for (const f of approaches) {
      const [gate, front] = f.p;
      for (let i = 0; i <= 20; i++) {
        const q = lerp(gate, front, i / 20);
        assert.ok(land(w, ...q) > 0, f.id);
        assert.ok(
          !waters.some(g => hits(g.box, f.box) && contains(q, g.p) && !g.holes?.some(h => contains(q, h))),
          f.id
        );
      }
      assert.ok(
        roads.some(g => g.p.slice(1).some((q, i) => segDist2(gate, g.p[i], q) < 0.01)),
        f.id
      );
    }
    const f = approaches[Math.floor(approaches.length / 2)];
    const small = centerBox(f.p[0], 1);
    assert.deepEqual(new World(seed).query(small, 18).find(g => g.id === f.id)?.p, f.p);
    assert.ok(extract(w, centerBox(f.p[0], 36)).features.some(g => g.id === f.id));
  }
});
