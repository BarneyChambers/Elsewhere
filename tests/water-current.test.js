import test from 'node:test';
import assert from 'node:assert/strict';
import { World, surveyCurrent, waterCycle } from '../src/index.js';
import { currentSpeed, currentGauge, stageDepth, waterCurrentAxis } from '../src/water-current.js';
import { primaryFloodplain } from '../src/floodplain.js';
import { tidelands } from '../src/tidelands.js';
import { dot, add } from '../src/math.js';

test('a rising tide runs inland, an ebb returns through the same reach and both turns are slack', () => {
  for (const t of [0, 372, 744, 744 * 201]) assert.equal(currentSpeed('sea', 5, t), 0);
  for (const t of [1, 95, 186, 315, 371]) {
    const flood = currentSpeed('sea', 3, t);
    assert(flood < 0);
    assert(Math.abs(flood + currentSpeed('sea', 3, 744 - t)) < 1e-8);
    assert.equal(flood, currentSpeed('sea', 3, t + 744 * 10));
  }
  assert(Math.abs(currentSpeed('sea', 4, 186)) > Math.abs(currentSpeed('sea', 4, 100)));
  assert.equal(currentSpeed('sea', 0, 186), 0);
  assert.equal(currentSpeed('lake', 4, 186), 0);
});

test('water above a surveyed bank follows stage without turning a wet meadow into a fairway', () => {
  for (const contour of [.22, .43, .78]) {
    const low = stageDepth(contour, contour);
    assert.equal(stageDepth(contour - .001, contour), 0);
    assert(low > 0 && low < .05);
    assert(stageDepth(.5 + contour * .5, contour) > low);
    assert.equal(stageDepth(1, contour), .31 * .89);
  }
  const stream = m => currentSpeed('river', 2, m);
  assert(stream(4320) > stream(0) && stream(0) > 0);
  assert.equal(stream(0), stream(8640));
  assert(currentSpeed('river', .06, 4320) < stream(0));
  assert(currentSpeed('river', 200, 4320) < 1.4);
});

test('a chart enquiry follows the real estuary, floodplain and closed lake without changing the world clock', () => {
  const w = new World('Halcyon'), coast = tidelands(w), plain = primaryFloodplain(w);
  const p = add(coast.p, coast.u, 1080 * coast.scale);
  for (const site of [plain, coast]) {
    const gauge = currentGauge(site);
    const speed = currentSpeed(gauge.kind, gauge.depth, 186);
    const drift = surveyCurrent(w, gauge.p, 186);
    assert(Math.hypot(drift[0] - gauge.axis[0] * speed, drift[1] - gauge.axis[1] * speed) < 1e-8);
    gauge.p[0] += 100;
    assert.notDeepEqual(currentGauge(site).p, gauge.p);
  }
  const incoming = surveyCurrent(w, p, 186), outgoing = surveyCurrent(w, p, 558);
  assert(dot(incoming, coast.u) < -.25 && dot(outgoing, coast.u) > .25);
  assert.deepEqual(surveyCurrent(w, p, 372), [0, 0]);
  const row = plain.rows[Math.floor(plain.rows.length / 2)];
  assert(dot(waterCurrentAxis(plain, row.p), plain.u) > .5);
  const dry = surveyCurrent(w, row.p, 0), wet = surveyCurrent(w, row.p, 4320);
  assert(dot(dry, plain.u) > 0 && dot(wet, plain.u) > dot(dry, plain.u));
  assert.deepEqual(surveyCurrent(w, w.formation('formation/-24/-13/maar').p, 4320), [0, 0]);
  assert.equal(surveyCurrent(w, [0, 0], 4320), null);
  assert.deepEqual(surveyCurrent(w, p, 186), incoming);
  assert.throws(() => surveyCurrent(w, p, NaN), RangeError);
  assert.throws(() => surveyCurrent(w, [0, 0, 0], 0), RangeError);
  assert.equal(waterCycle(0).tide, 0);
});
