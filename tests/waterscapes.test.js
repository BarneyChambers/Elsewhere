import test from 'node:test';
import assert from 'node:assert/strict';
import { World, terrainAt, sampleWaterscape, waterCycle, waterStage } from '../src/index.js';
import { centerBox } from '../src/math.js';

test('each new Landforms entry opens the same dry start in the atlas and the playable survey', () => {
  const w = new World('Halcyon');
  const sites = w.waterscapeDestinations();
  assert.deepEqual(
    sites.map(a => a.feature.waterscape.code),
    ['braids', 'oxbow', 'plain', 'estuary', 'fjord', 'lagoon', 'spit', 'flats']
  );
  const all = w.landformDestinations();
  for (const a of sites) {
    const { id, centre } = a.feature.waterscape;
    assert.ok(all.includes(a));
    const site = w.waterscapesIn(centerBox(a.p, 1)).find(s => s.id === id);
    const sample = sampleWaterscape(site, ...a.p);
    assert.ok(sample && !sample.water && sample.inundation == null, a.name);
    assert.equal(w.habitatAt(...a.p).natural, sample.cover, a.name);
    assert.equal(terrainAt(w, ...a.p).waterscape, sample.code);
    assert.ok(Math.abs(w.groundAt(...a.p) - sample.height) < 0.01, a.name);
    const box = centerBox(a.feature.kind === 'point' ? a.feature.p[0] : centre, 30);
    const features = w.query(box, 16, { display: true });
    assert.ok(
      features.some(f => f.id === a.feature.id),
      a.name
    );
    assert.ok(!w.query(box, 16, { roadsOnly: true }).some(f => f.waterscape));
    assert.equal(new Set(features.map(f => f.id)).size, features.length);
  }
});

test('the tide repeats in 12h24 and the longer flood pulse recedes after its crest', () => {
  const level = (code, m) => waterStage(code, waterCycle(m));
  for (const code of ['flats', 'plain']) {
    const period = code === 'plain' ? 8640 : 744;
    assert.equal(level(code, 0), 0);
    assert.equal(level(code, period / 2), 1);
    assert.equal(level(code, period), 0);
    assert.ok(Math.abs(level(code, period / 4) - level(code, (3 * period) / 4)) < 1e-8);
  }
  assert.ok(level('plain', 372) < 0.01);
});
