import test from 'node:test';
import assert from 'node:assert/strict';
import { World, metersPerPixel, route, extract, toOSM } from '../src/index.js';
import { centerBox, centroid, inside, along, length } from '../src/math.js';
import { site } from '../src/network.js';
import { closeRuns } from '../tools/frontage-audit.mjs';

const streets = fs =>
  fs.filter(f => f.kind === 'line' && ['residential', 'living_street'].includes(f.tags.highway));

test('frontage audit separates long unbuildable strips from junctions, bridges and wider blocks', () => {
  const line = (id, p, extra = {}) => ({ id, p, tags: { highway: 'residential', ...extra } });
  const first = line('a', [
    [0, 0],
    [150, 0],
    [300, 0]
  ]);
  const beside = line('b', [
    [300, 8],
    [140, 9],
    [0, 10]
  ]);
  assert.equal(closeRuns([first, beside])[0].metres, 300);
  assert.equal(closeRuns([beside, first]).length, 1);
  for (const road of [
    line('c', [
      [0, 22],
      [300, 22]
    ]),
    line('d', [
      [0, 0],
      [75, 9],
      [300, 90]
    ]),
    line('e', [
      [150, -150],
      [150, 150]
    ]),
    line('f', beside.p, { bridge: 'yes' }),
    line('g', beside.p, { tunnel: 'yes' })
  ])
    assert.deepEqual(closeRuns([first, road]), []);
});

test('Longdale keeps buildable blocks, consistent streets and a driving route into town', () => {
  const w = new World('Halcyon');
  const city = site(w, 0, 72, -76);
  const m = metersPerPixel(18.2);
  const view = centerBox([3836479.45, -4072553.07], 1718 * m, 609 * m);
  const features = w.query(view, 18);
  const roads = streets(features);
  const homes = features.filter(
    f =>
      ['house', 'detached', 'semidetached_house', 'apartments'].includes(f.tags.building) &&
      inside(centroid(f.p), view)
  );
  assert.ok(homes.length > 850, 'housing in reported view: ' + homes.length);
  assert.deepEqual(closeRuns(roads), []);
  assert.deepEqual(closeRuns(streets(w.query(centerBox(city.p, 3600), 14))), []);
  for (const name of ['Pine Street', 'Washington Street', 'Central Road']) {
    const road = roads.find(r => r.tags.name === name);
    assert.ok(road, name);
    const q = along(road.p, length(road.p) / 2);
    const drive = route(w, q, city.p, { mode: 'drive', buffer: 1600, maxSnap: 1 });
    assert.ok(drive && drive.metres > 0 && drive.metres < 2000, name);
    if (name !== 'Central Road') continue;
    const crop = centerBox(q, 120);
    const cold = new World('Halcyon').query(crop, 16);
    assert.deepEqual(cold.find(r => r.id === road.id)?.p, road.p);
    const data = extract(w, crop, { zoom: 18 });
    assert.ok(streets(data.features).some(r => r.tags.name === name));
    assert.deepEqual(closeRuns(streets(data.features)), []);
    assert.match(toOSM(data), /Central Road/);
  }
});

test('another hillside plan leaves room between neighbouring streets', () => {
  const w = new World('Survey-986148f6');
  const city = site(w, 0, 237, 103);
  w.query(centerBox(city.p, 420), 16);
  const plan = w.towns.map.get(city.id).plan;
  assert.ok(streets(plan).length > 20);
  assert.deepEqual(closeRuns(plan), []);
});
