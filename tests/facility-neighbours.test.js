import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/index.js';
import { centerBox, dist } from '../src/math.js';

test('regional limits stop distant construction and keep exact centre, door and code matches', () => {
  const world = new World('Halcyon'),
    origin = [0, 0],
    radius = 250000;
  const [first] = world.nearby(origin, 'airport', { limit: 1, radius });
  const visits = world.campuses.map.size;
  const sites = world.facilitiesIn(centerBox(origin, radius));
  assert.ok(visits < world.campuses.map.size);
  const expected = sites
    .filter(s => s.aviation?.status === 'active' && dist(s.p, origin) <= radius)
    .sort((a, b) => dist(a.p, origin) - dist(b.p, origin) || a.id.localeCompare(b.id, 'en'));
  assert.ok(expected.length >= 4);
  assert.equal(first.id, expected[0].id);
  for (const limit of [1, 3, 12, 250]) {
    const actual = world.nearby(origin, 'airport', { limit, radius });
    assert.deepEqual(
      actual.map(r => r.id),
      expected.slice(0, limit).map(t => t.id)
    );
  }
  // A hit on the circular boundary is included, even for a rare code.
  const last = expected.at(-1);
  const r = dist(origin, last.p);
  assert.equal(world.nearby(origin, last.aviation.code, { radius: r, limit: 1 })[0].id, last.id);
  assert.deepEqual(world.nearby(origin, last.aviation.code, { radius: r - 0.01 }), []);
  const airport = expected.find(
    a => a.aviation.arrival.walk && a.aviation.arrival.drive && a.aviation.roles.includes('passenger')
  );
  const door = airport.aviation.arrival.walk;
  const [terminal] = world.nearby(door, 'passenger terminal', { limit: 1, radius });
  assert.equal(terminal.airportId, airport.id);
  assert.equal(terminal.distance, 0);
});
