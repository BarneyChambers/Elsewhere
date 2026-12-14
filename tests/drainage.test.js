import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/index.js';
import { centerBox, contains, hits, intersection, overlaps, line, polygon } from '../src/math.js';
import { lakesideStreets } from '../src/topology.js';
import { auditDrainage } from '../tools/drainage-audit.mjs';

test('reaches join without cycles, crossed banks or detached river mouths', () => {
  for (const seed of ['Halcyon', 'barney', 'Orion', 'Delta-1']) {
    const r = auditDrainage(new World(seed), centerBox([0, 0], 117000));
    assert.ok(r.reaches > 41);
    assert.equal(r.reaches, r.joins + r.lakes + r.mouths);
    for (const key of ['missing', 'loops', 'inSea', 'crossings', 'invalidBanks', 'uphill', 'levelMismatch'])
      assert.equal(r[key], 0, seed + ' ' + key);
  }
});
test('downstream IDs and endpoints survive zoom and eviction', () => {
  const w = new World('Halcyon'),
    b = centerBox([0, 0], 131000);
  const detailed = new Map(w.riversIn(b, 12).map(f => [f.id, f]));
  for (const z of [6, 8, 10, 15]) {
    w.clear();
    const overview = w.riversIn(b, z).filter(f => f.tags.waterway);
    assert.ok(overview.length > 5);
    for (const f of overview) {
      const d = detailed.get(f.id);
      assert.ok(d, f.id);
      assert.equal(d.drainsTo, f.drainsTo);
      assert.deepEqual(d.p[0], f.p[0]);
      assert.deepEqual(d.p.at(-1), f.p.at(-1));
      assert.deepEqual(d.tags, f.tags);
    }
  }
  assert.throws(() => w.riversIn([-Infinity, 0, 0, 1]));
});
test('a through-road starting several bends inside a lake stops on its bank', () => {
  const lake = polygon(
    'lake',
    [
      [0, 0],
      [200, 0],
      [200, 150],
      [0, 150]
    ],
    { natural: 'water' }
  );
  const bends = [
    [30, 75],
    [60, 68],
    [110, 80],
    [169, 83],
    [300, 83]
  ];
  for (const p of [bends, bends.slice().reverse()]) {
    const [out] = lakesideStreets([line('street', p, { highway: 'tertiary' })], [lake]);
    assert.ok(Math.abs(out.box[0] - 208) < 1e-6);
    assert.equal(out.box[2], 300);
    assert.ok(out.p.every(q => !contains(q, lake.p)));
  }
});

test('roads cross lakes on bridges, and buildings and street ends stay ashore', () => {
  const w = new World('Orion'),
    features = w.query(centerBox([100233, 167263], 1380), 19);
  const lake = features.find(f => f.id === 'basin/5/-10');
  assert.ok(lake);
  let bridges = 0;
  for (const f of features) {
    if (!hits(f.box, lake.box)) continue;
    if (f.tags.building) assert.ok(!overlaps(f.p, lake.p), f.id);
    if (!f.tags.highway || f.kind !== 'line') continue;
    assert.ok(!contains(f.p[0], lake.p) && !contains(f.p.at(-1), lake.p), f.id);
    if (f.tags.bridge) {
      bridges++;
      continue;
    }
    for (let i = 1; i < f.p.length; i++)
      for (let j = 0; j < lake.p.length; j++)
        assert.ok(!intersection(f.p[i - 1], f.p[i], lake.p[j], lake.p[(j + 1) % lake.p.length]), f.id);
  }
  assert.ok(bridges > 0);
});
