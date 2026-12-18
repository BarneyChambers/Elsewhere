import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, surveyWater } from '../src/index.js';
import { bankDepth } from '../src/boat-water.js';

test('the boating chart shares the shelf, canyon, closed lake and seasonal dry pan elevations', () => {
  const w = createWorld('Halcyon');
  for (const p of [[-471130, -2735650], [-565356, -2735650], [333802, 33300]]) {
    const bed = w.seafloorAt(...p);
    assert.deepEqual(surveyWater(w, p), { kind: 'sea', level: 0, depth: bed.depth });
  }
  const lake = w.formation('formation/-24/-13/maar');
  const chart = surveyWater(w, lake.p);
  assert.equal(chart.kind, 'lake');
  assert.equal(chart.level, lake.basin.level);
  assert.ok(Math.abs(chart.depth - (lake.basin.level - lake.basin.bottom)) < 1e-6);
  assert.equal(surveyWater(w, lake.basin.spill.p), null);
  assert.equal(surveyWater(w, w.formation('formation/417/243/playa').p), null);
  assert.equal(surveyWater(w, [0, 0]), null);
  for (const p of [null, [NaN, 0], [2, Infinity], [0, 0, 1], [2 ** 41, 0]])
    assert.throws(() => surveyWater(w, p), RangeError);
});

test('an estimated bank profile is labelled, bounded and superseded by a measured reach', () => {
  const elevation = 17.325;
  const reach = { water: 'river', elevation, bankDistance: -2.68 };
  const w = { terrainAt: () => ({ water: 'river', elevation: 17 }), watercourseAt: () => reach };
  const chart = surveyWater(w, [3, 4]);
  assert.equal(chart.estimated, true);
  assert.equal(chart.level, elevation);
  assert.ok(Math.abs(chart.depth - 0.89) < 1e-6);
  assert.equal(bankDepth(-1), 0);
  assert.equal(bankDepth(100), 3.2);
  reach.depth = 4.8;
  assert.deepEqual(surveyWater(w, [3, 4]), { kind: 'river', level: elevation, depth: 4.8 });
});

test('permanent floodplain and island surveys take precedence over the broad regional relief', () => {
  const w = createWorld('Halcyon');
  const p = [-1979628.5, -815309.5];
  const island = surveyWater(w, p);
  assert.equal(island.kind, 'sea');
  assert.equal(island.level, 0);
  assert.equal(island.depth, w.terrainAt(...p).depth);
  assert.notEqual(island.depth, w.seafloorAt(...p).depth);
  const flat = surveyWater(w, [-2016295.5, -854567.5]);
  assert.deepEqual(flat, { kind: 'sea', level: 0, depth: 95, estimated: true });
  const delta = createWorld('Delta-2'), q = [-115949.5, 135346.5];
  const thread = surveyWater(delta, q);
  assert.equal(thread.kind, 'river');
  assert.equal(thread.depth, delta.terrainAt(...q).depth);
  assert.equal(thread.level, delta.watercourseAt(...q).elevation);
});
