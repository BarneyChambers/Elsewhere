import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/index.js';
import { area, centerBox, contains, dist2, segDist2, key, line, rectangle } from '../src/math.js';
import { parcelate } from '../src/city.js';
import { roadGraph } from '../src/path.js';

test('the city tour points at real streets, including after cache eviction', () => {
  const w = new World('Halcyon', { cacheScale: 0.09 });
  const examples = w.neighbourhoods();
  assert.deepEqual(
    examples.map(e => e.layout),
    ['historic', 'grid', 'terraces', 'lanes', 'garden']
  );
  for (const a of examples) {
    const roads = w
      .query(centerBox(a.p, 480), 14, { roadsOnly: true })
      .filter(f => f.kind === 'line' && f.layout === a.layout);
    assert.ok(roads.length >= 4, a.layout);
    assert.ok(
      roads.some(f => f.p.slice(1).some((q, i) => segDist2(a.p, q, f.p[i]) < 0.001)),
      a.layout
    );
    assert.ok(!w.terrainAt(...a.p).ocean);
    if (a.layout === 'garden') assert.ok(roads.some(f => f.turningHead));
    if (a.layout === 'historic') assert.ok(roads.some(f => f.p.length > 2));
  }
  w.clear();
  assert.deepEqual(w.neighbourhoods(), examples);
  assert.ok(w.neighbourhoods(...w.earth.bay.p).every(a => a.city !== w.home.name));
  assert.throws(() => w.neighbourhoods(NaN, 0));
});

function divided(style) {
  const ps = rectangle([-800, 1350], [1, 0], 1800, 1450);
  const roads = ps.map((p, i) => line('main' + i, [p, ps[(i + 1) % 4]], { highway: 'primary' }));
  const town = {
    ...new World('Halcyon').home,
    rotation: 0,
    intensity: () => 0.58,
    layout: style,
    pattern: style === 'grid' ? 1 : 0.08
  };
  if (style === 'grid') town.lattice = { seed: 37, anchor: [0, 0], dx: 152, dy: 77 };
  const plan = [],
    blocks = [];
  parcelate(town, { ps, roads }, plan, blocks, 'district');
  return { ps, plan, blocks };
}
test('each block edge stays on its actual street and plots conserve the parent area', () => {
  for (const layout of ['garden', 'grid', 'historic']) {
    const { ps, plan, blocks } = divided(layout);
    assert.ok(plan.length > 40);
    let total = 0;
    for (const b of blocks) {
      total += area(b.ps);
      assert.equal(b.roads.length, b.ps.length);
      for (let j = 0; j < b.ps.length; j++) {
        const road = b.roads[j];
        for (const p of [b.ps[j], b.ps[(j + 1) % b.ps.length]]) {
          assert.ok(
            road.p.slice(1).some((q, k) => segDist2(p, road.p[k], q) < 1e-8),
            b.id
          );
        }
      }
    }
    assert.ok(Math.abs(area(ps) - total) < 0.01, layout);
    for (const f of plan) for (const p of f.p.slice(1, -1)) assert.ok(contains(p, ps));
  }
});
test('cul-de-sacs end at turning heads and continue on foot', () => {
  const { plan } = divided('garden');
  const heads = plan.filter(f => f.turningHead);
  assert.ok(heads.length > 10);
  const drive = roadGraph(plan),
    walk = roadGraph(plan, { mode: 'walk' });
  const count = (g, p) => g.nodes.find(n => key(n.p) === key(p))?.next.length;
  for (const f of heads) {
    assert.equal(f.tags.highway, 'residential');
    assert.equal(f.tags.oneway, undefined);
    assert.ok(dist2(f.p.at(-1), f.turningHead) < 1e-8);
    assert.equal(count(drive, f.turningHead), 1);
    assert.equal(count(walk, f.turningHead), 2);
  }
});
test('a planned grid carries streets through four-way junctions', () => {
  const { plan } = divided('grid');
  const graph = roadGraph(plan);
  assert.ok(graph.nodes.filter(n => n.next.length >= 4).length > 24);
});
