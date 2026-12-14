import test from 'node:test';
import assert from 'node:assert/strict';
import { World, extract } from '../src/index.js';
import { centerBox, dist, inside, line, pad, polygon, segDist2 } from '../src/math.js';
import { segments } from '../src/topology.js';
import { land } from '../src/terrain.js';
import { streetDetails } from '../src/detail.js';
import { corridorIndex } from '../src/blocks.js';

test('zebras avoid ramp mouths and water even when the midpoint leaves the crop', () => {
  const main = line(
    'main',
    [
      [-80, 0],
      [80, 0]
    ],
    { highway: 'primary' }
  );
  const ramp = line(
    'ramp',
    [
      [0, 0],
      [15, 90]
    ],
    { highway: 'motorway_link' }
  );
  const water = polygon(
    'lake',
    [
      [-40, 3],
      [-4, 3],
      [-4, 14],
      [-40, 14]
    ],
    { natural: 'water' },
    { surface: 'basin' }
  );
  const box = centerBox([0, 0], 110);
  function crossings(roads, view) {
    const grid = corridorIndex([...roads, water], box);
    return streetDetails({ s: 2 }, roads, [{ p: [0, 0], t: 0, r: 350 }], view, 17, null, grid).filter(
      f => f.tags.highway === 'crossing'
    );
  }
  const full = crossings([main, ramp], box);
  assert.equal(full.length, 1);
  const p = full[0].p[0];
  assert.ok(p[0] > 8 && p[1] === 0);
  assert.deepEqual(crossings([ramp, main], centerBox(p, 0.05)), full);
  const overlap = line('other', main.p.slice().reverse(), { highway: 'residential' });
  assert.deepEqual(crossings([main, overlap], box), []);
});

for (const [seed, at, street, shift] of [
  // The former side junction is gone with the new hillside street plan.
  // Check the cleared midpoint and two genuine conflicts in that city.
  ['Survey-986148f6', [12641415.07, 5494722.47], 'p0/237/103~p2/3023/1315:0', 0],
  ['Survey-986148f6', [12641070.755727, 5494777.87566], 'p0/237/103/b1q2hwhp~b/s', 12],
  ['Survey-986148f6', [12641480.758311, 5495602.43289], 'p0/236/103~p0/237/103:91', 12],
  ['Survey-a87bd493', [-10253848.4, -16991250.59], 'p0/-192/-318/inner']
])
  test(seed + ' retains the street and safe zebra placement on ' + street, () => {
    const w = new World(seed),
      view = centerBox(at, 440),
      fs = w.query(pad(view, 40), 17);
    const roads = fs.filter(
      f =>
        f.kind === 'line' &&
        f.tags.highway &&
        !f.tags.bridge &&
        !f.tags.tunnel &&
        !f.tags.access &&
        !['track', 'cycleway', 'footway', 'path'].includes(f.tags.highway)
    );
    const index = segments(roads, 60, pad(view, 40)).grid;
    const zebras = fs.filter(f => f.tags['crossing:markings'] === 'zebra' && inside(f.p[0], view));
    const signals = fs.filter(f => f.tags.highway === 'traffic_signals');
    for (const f of zebras) {
      const p = f.p[0];
      assert.ok(land(w, ...p) > 0);
      assert.ok(signals.every(g => dist(g.p[0], p) >= 8));
      const matches = index.query(centerBox(p, 8)).filter(g => segDist2(p, g.a, g.b) < 8 ** 2);
      assert.equal(matches.length, 1, f.id);
      const [{ a, b }] = matches;
      assert.ok(segDist2(p, a, b) < 1e-6);
      assert.ok(Math.abs(f.angle - Math.atan2(b[1] - a[1], b[0] - a[0])) < 1e-6);
    }
    const zebra = zebras.find(f => dist(f.p[0], at) < 25);
    assert.ok(zebra);
    const p = zebra.p[0];
    if (shift == null) assert.ok(dist(p, at) > 8);
    else assert.ok(Math.abs(dist(p, at) - shift) < 0.01);
    const crop = [p[0] - 0.01, p[1] - 3, p[0] + 8, p[1] + 2];
    assert.deepEqual(
      new World(seed).query(crop, 18).find(f => f.id === zebra.id),
      zebra
    );
    const bundle = extract(w, centerBox(p, 36), { zoom: 17 });
    assert.deepEqual(
      bundle.features.find(f => f.id === zebra.id),
      zebra
    );
    assert.ok(bundle.features.some(f => f.id.startsWith(street) && f.p.some(q => dist(q, p) < 0.003)));
  });
