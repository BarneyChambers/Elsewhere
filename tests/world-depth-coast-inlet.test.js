import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/world.js';
import { bankDepth, surveyWater } from '../src/boat-water.js';
import { tidelands, tidalSample } from '../src/tidelands.js';
import { inletColumn } from '../src/world-depth/coast/inlet.js';
import { lerp, dist } from '../src/math.js';

function inspect(seed) {
  const world = new World(seed, { cacheScale: 0.05 });
  const site = tidelands(world);
  const mouth = world.riverProfile(site.source).points.at(-1);
  assert.deepEqual(mouth.p, site.p);
  assert.equal(tidalSample(site, ...site.p, 0), null);
  const original = surveyWater(world, site.p);
  const sample = point => inletColumn(world, site, ...point);
  const joined = sample(site.p);
  assert.equal(joined.estimated, true);
  assert.equal(joined.water, 'river');
  assert.ok(Math.abs(joined.height - mouth.elevation) < 1e-7);
  assert.ok(joined.depth > 1.5 && joined.depth <= 3.2);
  assert.deepEqual(surveyWater(world, site.p), original);
  const course = world.watercourseAt(...site.p);
  assert.equal(course.id, site.source);
  assert.equal(joined.height, course.elevation);
  assert.equal(joined.depth, bankDepth(-course.bankDistance - Math.SQRT1_2));
  assert.equal(sample(site.main.p[1]), null);
  assert.equal(sample(site.estuary.focus), null);
  assert.equal(sample(site.marshes[0].focus), null);
  const band = site.features.find(f => f.waterscape.inundation);
  assert.equal(sample(lerp(band.p[2], band.p.at(-2), 0.5)), null);
  assert.equal(inletColumn(world, null, ...site.p), null);
  assert.equal(inletColumn(world, site, NaN, 0), null);
  let wet = 0, dry = 0, surveyed = 0;
  for (let x = -24; x <= 24; x += 2) for (let z = -24; z <= 24; z += 2) {
    const point = [Math.floor(site.p[0]) + x + 0.5, Math.floor(site.p[1]) + z + 0.5];
    const before = world.terrainAt(...point), cell = sample(point);
    if (before.waterscape) {
      surveyed++;
      assert.equal(cell, null);
    } else if (!before.water && !before.ocean) {
      dry++;
      assert.equal(cell, null);
    } else if (cell) {
      wet++;
      const bank = world.watercourseAt(...point);
      assert.equal(bank.id, site.source);
      assert.ok(bank.bankDistance < -Math.SQRT1_2);
      assert.ok(cell.depth <= bankDepth(-bank.bankDistance));
      assert.ok(dist(point, site.p) <= Math.hypot(site.main.width / 2 + 1, 11));
    }
  }
  assert.ok(wet && surveyed);
  return { seed, source: site.source, mouth: site.p, depth: joined.depth, wet, dry, surveyed };
}

test('a tidal join retains real banks, measured depths and the native river in either generation order', t => {
  const results = ['0', '00'].map(inspect);
  assert.notEqual(results[0].source, results[1].source);
  assert.ok(results.some(s => s.dry > 0));
  for (const row of results.reverse()) {
    assert.deepEqual(inspect(row.seed), row);
    t.diagnostic('INLET_COLUMNS ' + JSON.stringify(row));
  }
});
