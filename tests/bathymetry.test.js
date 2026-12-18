import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld } from '../src/index.js';
import { oceanSection } from '../src/geography.js';
import { centerBox } from '../src/math.js';

test('mineral chimneys rise from seeded median valley fissures on the sampled bed', () => {
  for (const seed of ['Halcyon', 'Dacite', 'Talon']) {
    const w = createWorld(seed);
    const mid = w.earth.ocean.at(oceanSection(w, 0).centre, 0);
    const box = centerBox(mid, 180000);
    const vents = w.hydrothermalVentsIn(box);
    assert.ok(vents.length >= 3);
    assert.equal(new Set(vents.map(s => s.id)).size, vents.length);
    for (const site of vents) {
      const [x, y] = site.p;
      const top = w.seafloorAt(x, y);
      assert.equal(top.vent, site.id);
      assert.ok(top.depth > 100);
      assert.ok(top.forms.includes('mid-ocean-ridge'));
      assert.ok(top.forms.includes('median-valley'));
      assert.ok(top.forms.includes('hydrothermal-vent'));
      assert.equal(w.terrainAt(x, y).bedElevation, top.elevation);
      assert.equal(w.terrainAt(x, y).elevation, 0);
      // The broad mound can span a curved scarp. Measure the narrow
      // chimney against its own symmetrical feet, one sixth of the radius out.
      const left = w.seafloorAt(x - site.radius / 6, y);
      const right = w.seafloorAt(x + site.radius / 6, y);
      assert.ok(Math.abs(top.elevation - (left.elevation + right.elevation) / 2 - site.height * (19 / 27)) < 0.12);
      assert.equal(w.seafloorAt(x + site.radius + 1, y).vent, null);
      assert.deepEqual(w.hydrothermalVentsIn(centerBox(site.p, 1)), [site]);
    }
    vents[0].p[0] = NaN;
    assert.deepEqual(w.hydrothermalVentsIn(box), createWorld(seed).hydrothermalVentsIn(box));
    assert.throws(() => w.hydrothermalVentsIn([0, 0, 10, Infinity]), RangeError);
    assert.throws(() => w.hydrothermalVentsIn([-1e11, -1e11, 1e11, 1e11]), RangeError);
  }
});

test('the shelf edge connects a sand shelf to the slope on the same survey as canyons, fans, ridges and trenches', () => {
  const w = createWorld('Halcyon');
  const points = [
    [-2544102, -2735650, 'continental-slope'],
    [-2402763, -2735650, 'submarine-fan'],
    [-2355650, -2735650, 'abyssal-plain'],
    [-1931633, -2735650, 'mid-ocean-ridge'],
    [-1319164, -2735650, 'fracture-zone'],
    [-565356, -2735650, 'submarine-canyon'],
    [-471130, -2735650, 'continental-shelf'],
    [-1978746, -2680937, 'seamount'],
    [-1884520, -2626224, 'guyot'],
    [-235565, -2571511, 'ocean-trench'],
    [-1413390, -2352659, 'median-valley']
  ];
  for (const [x, y, form] of points) {
    const q = w.seafloorAt(x, y);
    assert.ok(q.forms.includes(form), form);
    const t = w.terrainAt(x, y);
    assert.deepEqual(t.seafloor, q.forms);
    assert.equal(t.bedElevation, q.elevation);
    assert.equal(t.elevation, q.waterLevel);
  }
  const samples = Array.from({ length: 93 }, (_, i) => w.seafloorAt(-471130 - i * 1000, -2735650));
  const edge = samples.findIndex(b => b?.forms.includes('shelf-break'));
  assert.ok(edge >= 0);
  assert.ok(
    samples.slice(edge + 1).some(b => b?.forms.includes('continental-slope') && b.depth > samples[edge].depth)
  );
});

test('survey sections retain the exact sounding, mark dry gaps and resolve a chimney in metres', async () => {
  const { sounding, soundingsChart } = await import('../app/soundings.js');
  const w = createWorld('Halcyon');
  assert.equal(sounding(w, [0, 0]), null);
  const mid = w.earth.ocean.at(oceanSection(w, 0).centre, 0);
  const { p, id } = w.hydrothermalVentsIn(centerBox(mid, 180000))[0];
  const vent = sounding(w, p);
  assert.equal(vent.vent, id);
  assert.equal(vent.span, 256);
  assert.equal(vent.profile[64], w.seafloorAt(...p).depth);
  assert.ok(vent.profile[60] > vent.depth && vent.profile[68] > vent.depth);
  const coast = sounding(w, [-233000, -2735650]);
  assert.ok(coast.span >= 100000);
  assert.ok(coast.profile.some(d => d === null));
  for (const s of [coast, vent]) {
    assert.equal(s.profile.length, 129);
    const svg = soundingsChart(s);
    assert.match(svg, /role="img"/);
    assert.match(svg, /west to east/i);
    assert.doesNotMatch(svg, /NaN|Infinity|undefined/);
  }
});
