import test from 'node:test';
import assert from 'node:assert/strict';
import { World, renderMap } from '../src/index.js';
import { centerBox, line, point, key } from '../src/math.js';
import { displayQuery } from '../src/display.js';

function render(features, p, z, layers = {}) {
  const placeLabels = [],
    names = [];
  const ctx = new Proxy(
    {
      measureText: t => ({ width: t.length * 6 }),
      fillText(name) {
        names.push(name);
      }
    },
    { get: (o, k) => o[k] ?? (() => {}) }
  );
  renderMap(ctx, features, { x: p[0], y: p[1], w: 512, h: 320, z }, { placeLabels, layers });
  return { names, placeLabels };
}
test('D15 and N73 retain a selectable destination before unclassified roads appear', () => {
  for (const [seed, p, ref] of [
    ['Survey-5b6d82f1', [25548.3, -9175.38], 'D15'],
    ['barney', [-23819.98649, 25278.4038], 'N73']
  ]) {
    const w = new World(seed);
    for (const radius of [40, 4300])
      for (const z of [11, 11.33, 12]) {
        const b = centerBox(p, radius);
        const features = displayQuery(w, b, z).fs;
        const stop = features.find(
          f => f.tags.place === 'hamlet' && Math.hypot(f.p[0][0] - p[0], f.p[0][1] - p[1]) < 0.1
        );
        assert.ok(stop);
        const road = features.find(
          f => f.tags.ref === ref && [f.p[0], f.p.at(-1)].some(q => key(q) === key(stop.p[0]))
        );
        assert.ok(road);
        const before = JSON.stringify([road, stop]);
        const { names, placeLabels } = render(features, p, z);
        assert.ok(names.includes(stop.tags.name));
        assert.equal(placeLabels.filter(l => l.feature.id === stop.id).length, z < 12 ? 2 : 1);
        assert.equal(JSON.stringify([road, stop]), before);
        if (z < 12) assert.ok(!render(features, p, z, { roads: false }).names.includes(stop.tags.name));
      }
  }
});
test('unsigned roads, through junctions and unrelated hamlets stay below the label threshold', () => {
  const p = [0, 0],
    hamlet = point('h', p, { place: 'hamlet', name: 'Au Bois' });
  const make = (highway, ref, to = [2500, 0]) => line(highway, [p, to], { highway, ref });
  const highway = make('primary', 'N54');
  assert.ok(render([hamlet, highway], p, 11.3).names.includes('Au Bois'));
  for (const roads of [
    [],
    [make('tertiary', 'D7')],
    [make('primary')],
    [highway, make('tertiary', 'D3', [-750, 0])],
    [line('main', [[-600, 0], p, [600, 0]], highway.tags)]
  ])
    assert.ok(!render([hamlet, ...roads], p, 11.3).names.includes('Au Bois'));
});
