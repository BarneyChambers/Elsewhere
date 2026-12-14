import test from 'node:test';
import assert from 'node:assert/strict';
import { World, route, pathfind, roadGraph } from '../src/index.js';
import { bounds, centerBox, pad, hits } from '../src/math.js';

const cases = [
  ['Survey-b88cdd26', [-15556339.80365, -15295426.41275], [-15557933.52143, -15295075.65559], 1695.776],
  ['Survey-b88cdd26', [-15556339.80365, -15295426.41275], [-15557448.86958, -15294601.07038], 1691.016],
  ['Survey-8d8afa50', [-4761.00245, -25783.7306], [-4568.60345, -25559.91679], 312.907],
  ['barney', [18208.68369, 19440.42021], [18134.47736, 19656.27188], 231.771]
];
test('game walks use the same field tracks as the detailed map and never route vehicles onto them', () => {
  for (const [i, [seed, start, end, metres]] of cases.entries()) {
    const w = new World(seed),
      b = pad(bounds([start, end]), 500);
    const opts = { mode: 'walk', buffer: 500, maxSnap: 0.1 };
    const features = new World(seed).query(b, 17);
    const detailed = pathfind(roadGraph(features, opts), start, end, opts);
    assert.ok(Math.abs(detailed.metres - metres) < 0.01);
    for (const [a, z] of [
      [start, end],
      [end, start]
    ]) {
      const trip = route(w, a, z, opts);
      assert.ok(Math.abs(trip.metres - metres) < 0.01);
      assert.deepEqual(trip.ways, a === start ? detailed.ways : [...detailed.ways].reverse());
      assert.equal(route(w, a, z, { ...opts, mode: 'drive' }), null);
    }
    const request = { roadsOnly: true, accessPoints: [start, end, end], walkAccess: true };
    const ways = w.query(b, 13, request);
    assert.ok(ways.every(f => f.tags.highway));
    const lanes = ways.filter(f => f.tags.highway === 'track');
    assert.ok(lanes.length);
    assert.equal(lanes.length, new Set(lanes.map(f => f.id)).size);
    for (const f of lanes) {
      assert.deepEqual(
        f,
        features.find(g => g.id === f.id)
      );
      assert.equal(f.tags.access, 'agricultural');
    }
    assert.ok(!w.query(b, 13, { ...request, walkAccess: false }).some(f => f.tags.highway === 'track'));
    if (i === 1) {
      const parent = lanes.find(f => f.id.endsWith('/track') && detailed.ways.includes(f.id));
      assert.ok(!hits(parent.box, centerBox(end, 35)));
      const atTip = w.query(b, 13, { ...request, accessPoints: [end] });
      assert.ok(atTip.some(f => f.id === parent.id));
      assert.ok(atTip.some(f => f.id === parent.id + '/spur'));
    }
  }
});

test('inner-city walking requests omit agricultural field generation', () => {
  const w = new World('Halcyon');
  const b = centerBox([0, 0], 530);
  const result = w.query(b, 13, {
    roadsOnly: true,
    walkAccess: true,
    accessPoints: [
      [0, 0],
      [120, -165]
    ]
  });
  assert.ok(result.length);
  assert.ok(!result.some(f => f.tags.highway === 'track'));
  assert.equal(w.fields.map.size, 0);
});
