import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/index.js';
import { centerBox, dist, lerp } from '../src/math.js';
import { regionalSeas, seaLabelAt } from '../src/politics.js';

test('anchors keep the sea readout stable across islets and stop at substantial dry barriers', () => {
  const seed = 'Survey-f158c0a9';
  for (const [anchor, centre, blocked] of [
    [[-13693309.202, -9495054.668], [-13231511.973, -9289449.295], false],
    [[-13436876.674, -10696426.891], [-13822428.91, -10764410.152], true],
    [[-15264754.665, -10928029.004], [-14683608.899, -10948323.062], true]
  ]) {
    const w = new World(seed),
      reverse = new World(seed);
    const label = regionalSeas(w, centerBox(anchor, 1))[0];
    const p = label.p[0],
      length = dist(p, centre);
    assert.equal(seaLabelAt(w, p), label.tags.name);
    const expected = blocked ? null : label.tags.name;
    // Every fourth sample is the original 200 m survey.
    for (let d = -24000; d <= 24000; d += 50) {
      const x = lerp(p, centre, 1 + d / length);
      assert.ok(w.terrainAt(...x).ocean);
      assert.equal(seaLabelAt(w, x), expected);
      assert.equal(seaLabelAt(reverse, lerp(p, centre, 1 - d / length)), expected);
    }
    for (const z of [4, 7, 10]) {
      w.query(centerBox(centre, 2000), z, { display: true });
      assert.equal(seaLabelAt(w, centre), expected);
    }
  }
});

test('regional sea names stay distinct across independent open channels', () => {
  const w = new World('Survey-518a4411');
  const seas = regionalSeas(w, centerBox([-21909426, -22208387], 3800000));
  assert.ok(new Set(seas.map(f => f.tags.name)).size > 1);
  for (const f of seas) {
    const [x, y] = f.p[0];
    for (let d = -3000; d <= 3000; d += 200) assert.equal(seaLabelAt(w, [x + d, y]), f.tags.name);
  }
});
