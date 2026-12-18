import test from 'node:test';
import assert from 'node:assert/strict';
import { planJourney, World } from '../src/index.js';
import { centerBox, dist } from '../src/math.js';

test('a step-free enquirer uses two checked approaches and the correct boarding faces', () => {
  const w = new World('Halcyon');
  const a = [2839.0825959585495, -1482.9396019627652];
  const b = [2769.1331864921563, 182.55739266357423];
  const trip = planJourney(w, a, b, { access: 'wheelchair', maxSnap: 0.02 });
  assert.equal(trip.changes, 0);
  assert.equal(trip.access, 'wheelchair');
  const [start, train, end] = trip.legs;
  assert.equal(train.ref, 'M1');
  assert.equal(train.from.platform, '2');
  assert.equal(train.to.platform, '2');
  assert.equal(start.ways.at(-1), train.from.access);
  assert.equal(end.ways[0], train.to.access);
  for (const pad of [train.from, train.to]) {
    const station = w.query(centerBox(pad.p, 55), 17);
    assert.equal(station.find(f => f.id === pad.fixture).tags.wheelchair, 'yes');
    assert.equal(station.find(f => f.id === pad.access).tags.wheelchair, 'yes');
  }
  assert.ok(start.metres > 50 && end.metres > 50);
  assert.ok(dist(start.p[0], a) < 0.02 && dist(end.p.at(-1), b) < 0.02);
});

test('a walk-on ferry enquiry follows the actual sailing rather than drawing across the headland', () => {
  const w = new World('Port-7');
  const a = [225540.44762026344, -2932.525789232508];
  const b = [211242.28301229738, 18740.83814427059];
  const trip = planJourney(w, a, b);
  const [walk, ferry, exit] = trip.legs;
  assert.equal(ferry.line, 'ferry/cape/5~p0/4/0');
  assert.equal(ferry.mode, 'ferry');
  assert.equal(ferry.from.fixture, 'cape/5/waterfront/ferry');
  assert.equal(ferry.to.fixture, 'p0/4/0/waterfront/ferry');
  assert.equal(ferry.interval, 1800);
  assert.equal(ferry.seconds - ferry.wait, 62 * 60);
  assert.equal(walk.metres + exit.metres, 0);
  const service = w.query(centerBox(a, 50), 13).find(f => f.id === ferry.line);
  assert.ok(service.p.length > 3);
  assert.deepEqual(ferry.p, service.p);
  const back = planJourney(w, b, a);
  assert.deepEqual(back.legs[1].p, service.p.slice().reverse());
  assert.equal(back.seconds, trip.seconds);
});

test('bad enquiries are rejected before querying any land or transport network', () => {
  const a = [0, 0];
  assert.throws(() => planJourney(null, a, [66000, 0]), /64 km/);
  assert.throws(() => planJourney(null, a, [NaN, 0]), /finite/);
  assert.throws(() => planJourney(null, [1e32, 0], [1e32, 0]), /finite regional window/);
  assert.throws(() => planJourney(null, a, a, { maxSnap: -5 }), /non-negative/);
  assert.throws(() => planJourney(null, a, a, { maxTransfer: Infinity }), /non-negative/);
  assert.throws(() => planJourney(null, a, a, { access: 'car' }), /access mode/);
});
