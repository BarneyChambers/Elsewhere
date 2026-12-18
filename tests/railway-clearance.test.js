import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/world.js';
import { add, centerBox, line, polygon, rectangle } from '../src/math.js';
import { boreConflict, boreSection, stationVolumes } from '../src/railway-survey.js';
import { railwayClearance } from '../tools/railway-clearance.mjs';

const bore = (p, heights, lining = 'box') => line('track', p, {}, {
  underworld: { kind: 'tunnel', lining, id: 'track', heights }
});
const square = (x, size) => rectangle([x, 0], [1, 0], size, size);

test('a rising bore uses the elevation at a crossing, with round end caps in either direction', () => {
  const f = bore([[0, 0], [400, 0]], [-19, -5]);
  const g = bore([[400, 0], [0, 0]], [-5, -19]);
  for (const tunnel of [f, g]) {
    const hit = obstacle => boreConflict(tunnel, 1, { floor: -3, roof: 0, ...obstacle });
    assert.equal(hit({ ring: square(180, 8) }), false);
    assert.equal(hit({ ring: square(350, 8) }), true);
    assert.equal(hit({ a: [350, 7], b: [350, 30], radius: 1 }), true);
    assert.equal(hit({ a: [350, 7.3], b: [350, 30], radius: 1 }), false);
    assert.equal(hit({ a: [406, 1], b: [411, 12] }), true);
    assert.equal(hit({ a: [407, 1], b: [411, 12] }), false);
  }
  const pit = { ring: square(0, 60), holes: [square(0, 40)], floor: -4, roof: 0 };
  assert.equal(boreConflict(bore([[-8, 0], [8, 0]], [-6, -6]), 1, pit), false);
  assert.equal(boreConflict(bore([[-8, 0], [14, 0]], [-6, -6]), 1, pit), true);
});

test('a rock crown above the usual arch clips a shaft, but an overhead line clears the passage', () => {
  const [shaft, passage] = stationVolumes({ id: 'station', entry: [20, 0], centre: [80, 0], ground: 0, y: -20 });
  const crossing = (x, y, lining) => bore([[x, -10], [x, 10]], [y, y], lining);
  const rock = crossing(23, -19.35, 'rock');
  assert.ok(boreSection(rock.underworld).some(([, y]) => y > 5.65));
  assert.equal(boreConflict(rock, 1, shaft), true);
  assert.equal(boreConflict(crossing(23, -19.35, 'box'), 1, shaft), false);
  assert.equal(boreConflict(crossing(23, -7), 1, shaft), true);
  assert.equal(boreConflict(crossing(54, -7), 1, passage), false);
  assert.equal(boreConflict(crossing(54, -13), 1, passage), true);
  assert.equal(boreConflict(crossing(54, -23), 1, passage), false);
});

const w = new World('Halcyon');
function crosses(feature, p, level, kind) {
  const report = y => railwayClearance(w, [
    bore([add(p, [1, 0], -12), add(p, [1, 0], 12)], [y, y]), ...feature
  ], centerBox(p, 18));
  const shallow = report(level);
  assert.equal(shallow.spans, 1);
  assert.ok(shallow.checked[kind], kind);
  assert.ok(shallow.contacts.some(c => c.kind === kind), kind);
  assert.deepEqual(report(level - 100).contacts, []);
}

test('the sweep sees real lift shafts, basement arcades, structural footings and buried utility runs', () => {
  const fs = w.cityLevels();
  const lift = fs.find(f => f.transit.kind === 'lift' && f.transit.concourse != null);
  const arcade = fs.find(f => f.transit.kind === 'arcade');
  crosses([lift], lift.p[0], lift.transit.concourse, 'shaft');
  crosses([arcade], arcade.p[1], arcade.transit.concourse, 'basement');
  const building = polygon('block', square(0, 8), { building: 'yes' });
  crosses([building], [0, 0], w.groundAt(0, 0) - 3, 'footing');
  const site = w.utilityDistrict();
  for (const key of ['pipeline', 'cable']) {
    const run = site.parts.find(f => f.tags.location === 'underground' && (f.tags.man_made === key || f.tags.power === key));
    crosses([run], run.p[0], site.h - 2, 'utility');
  }
});

test('the cave test uses the surveyed chamber footprint and actual floor and roof elevations', () => {
  const [site] = w.formationExamples('cave-chamber');
  const { floor, ceiling } = w.subsurfaceAt(...site.p);
  assert.ok(ceiling > floor + 4);
  crosses([], site.p, floor + 0.5, 'cave');
});
