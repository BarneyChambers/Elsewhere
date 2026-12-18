import test from 'node:test';
import assert from 'node:assert/strict';
import { line } from '../src/math.js';
import * as paths from '../src/path.js';

const district = {
  seed: 'District', version: '1', generatorId: 'a'.repeat(64), bounds: [-120, -50, 120, 50],
  features: [
    line('main', [[-120, 0], [-70, 0], [0, 0], [100, 0]], { highway: 'motorway' }),
    line('exit', [[0, 0], [100, 20]], { highway: 'motorway_link', oneway: 'yes' })
  ]
};
test('the street file retains the directed approach of a prohibited slip turn', () => {
  const raw = paths.roadGraph(district.features, { noded: true });
  const streets = JSON.parse(JSON.stringify(paths.toStreets(district)));
  assert.ok(raw.turns.arrivals.size > 0);
  for (const [at, approaches] of raw.turns.arrivals) {
    assert.deepEqual(streets.turns.arrivals[at], Object.fromEntries(approaches));
  }
  assert.deepEqual(streets.turns.ways, { main: 'motorway', exit: 'motorway_link' });
  assert.equal(streets.units, 'm');
  assert.equal(streets.generatorId, district.generatorId);
  assert.deepEqual(streets.bounds, district.bounds);
  const end = [55, 11], opts = { maxSnap: 0.01 };
  for (const start of [[-20, 0], [40, 0], [0, 0]]) {
    assert.deepEqual(paths.pathfind(streets, start, end, opts), paths.pathfind(raw, start, end, opts));
  }
  assert.equal(paths.pathfind(streets, [40, 0], end, opts), null);
  assert.ok(paths.pathfind(streets, [-20, 0], end, opts));
});
