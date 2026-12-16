import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, extract, toGeoJSON, formationSample, formPoint } from '../src/index.js';

function transect(s, across, offset = 0, n = 141) {
  return Array.from({ length: n }, (_, i) => {
    const t = (2 * i) / (n - 1) - 1;
    const u = across ? offset : t * s.a,
      v = across ? t * s.b : offset;
    const f = formationSample(s, ...formPoint(s, u, v), s.level);
    return { u, v, z: f?.floor ?? s.level, unit: f?.unit };
  });
}
function peaks(rows, limit) {
  return rows.filter(({ z }, k) => k && z > limit && z > rows[k - 1].z && z >= rows[k + 1]?.z);
}
function ridges(rows, threshold) {
  return rows.filter((r, i) => r.z > threshold && (!i || rows[i - 1].z <= threshold)).length;
}
function crest(rows) {
  return rows.reduce((p, t) => (p.z > t.z ? p : t));
}
test('wind regimes change crest topology, arm orientation and sediment balance', () => {
  const w = createWorld('Halcyon');
  const get = id => {
    const [s] = w.formationExamples(id);
    assert.ok(s, id);
    return s;
  };
  const fixed = get('parabolic-dune');
  assert.ok(crest(transect(fixed, false)).u > crest(transect(fixed, false, 0.39 * fixed.b)).u + 0.1 * fixed.a);
  assert.ok(fixed.climate.wind.anchors > 0.17);
  for (const [id, across] of [
    ['transverse-dune', false],
    ['longitudinal-dune', true],
    ['reversing-dune', false]
  ]) {
    const s = get(id);
    assert.ok(ridges(transect(s, across), s.level + s.h * 0.28) >= 3, id);
    assert.ok(ridges(transect(s, !across), s.level + s.h * 0.28) < 3, id);
    const rows = transect(s, across, 0, 2065);
    for (let i = 1; i < rows.length; i++)
      assert.ok(Math.abs(rows[i].z - rows[i - 1].z) < (0.92 * (across ? s.b : s.a)) / 1032, id);
  }
  const star = get('star-dune');
  assert.ok(star.climate.wind.variability > 0.5);
  const ring = Array.from({ length: 181 }, (_, i) => {
    const a = (i * Math.PI) / 90,
      p = formPoint(star, Math.cos(a) * 0.38 * star.a, Math.sin(a) * 0.38 * star.b);
    return { z: formationSample(star, ...p, star.level).floor };
  });
  assert.ok(peaks(ring, star.level + 0.18 * star.h).length >= 3);
  // The star arms respond individually. Their crests should not be
  // exact rotations of a single triangular ridge.
  const tips = peaks(ring, star.level + 0.42 * star.h).map(d => d.z);
  assert.ok(Math.max(...tips) - Math.min(...tips) > 0.028 * star.h);
  const hollow = get('deflation-basin');
  assert.ok(crest(transect(hollow, true)).z < hollow.level + 0.24 * hollow.h);
  assert.ok(transect(hollow, true)[70].z < hollow.level - 0.68 * hollow.h);
  const yard = get('yardang');
  assert.ok(peaks(transect(yard, true), yard.level + yard.h * 0.13).length >= 3);
});
import { add, centerBox, dot } from '../src/math.js';

test('the survey footprint, physical contours and field observation survive crops and exports', () => {
  const w = createWorld('Halcyon');
  const s = w.formationExamples('star-dune')[0];
  const b = centerBox(s.p, s.radius + 40);
  const features = w.query(b, 16).filter(f => f.formation?.id === s.id);
  const primary = features.find(f => f.id === s.id);
  assert.ok(primary && primary.tags.landform === 'star-dune');
  const contours = features.filter(f => f.formation.part === 'contour');
  assert.ok(contours.length > 1);
  const f = contours[0],
    p = f.p[f.p.length >> 1];
  assert.ok(Math.abs(w.groundAt(...p) - Number(f.tags.ele)) < 2);
  for (const z of [14, 17]) {
    const mini = w.query(centerBox(p, 3), z, { display: true });
    assert.deepEqual(
      mini.find(row => row.id === f.id),
      f
    );
  }
  const map = toGeoJSON(extract(w, b));
  assert.ok(map.features.some(f => f.properties.landform === s.model && f.properties['formation:id'] === s.id));
  assert.ok(map.features.some(f => f.properties.contour === 'elevation' && f.geometry.type === 'LineString'));
  assert.ok(!w.query(b, 16, { roadsOnly: true }).some(f => f.formation));
});

test('a lee dune is actual terrain, with downwind horns on a mobile bed', () => {
  const w = createWorld('Halcyon', { cacheScale: 0.12 });
  const [s] = w.formationExamples('barchan-dune');
  assert.ok(s);
  assert.ok(s.climate.moisture < 0.32 && s.climate.wind.transport > 0);
  assert.ok(dot(s.axis, s.climate.wind.axis) > 0.98);
  const profile = v => w.formationSection(s.id, { offset: v, samples: 161 });
  const peak = rows => rows.reduce((p, t) => (p.floor > t.floor ? p : t));
  const centre = profile(0),
    snout = peak(centre),
    horn = peak(profile(0.4 * s.b));
  assert.ok(horn.u > snout.u + s.a * 0.06);
  assert.ok(snout.floor - horn.floor > 1.2);
  assert.equal(snout.material, 'sand');
  assert.equal(w.groundAt(...snout.p), snout.floor);
  assert.equal(w.terrainAt(...snout.p).formation, s.id);
  assert.equal(w.contextAt(...snout.p).landform, 'barchan dune');
  assert.ok(Math.abs(w.terrainAt(...snout.p).elevation - snout.floor) <= 0.51);
  assert.equal(w.habitatAt(...snout.p).cultivation, 0);
  assert.deepEqual(w.formationAt(...snout.p), s);
  assert.deepEqual(w.formationsIn(centerBox(s.p, 4)), [s]);
  assert.ok(w.formationsIn(centerBox(s.p, 17500)).some(q => q.id === s.id));
  assert.equal(w.formationAt(...add(s.p, s.axis, 1.01 * s.a)), null);
  w.clear();
  assert.deepEqual(profile(0), centre);
  assert.deepEqual(w.formationAt(...snout.p), s);
  assert.equal(w.formationSection('formation/0/0/no-such-model'), null);
  assert.throws(() => w.formationsIn([-1e9, 0, 1, 1]), RangeError);
  assert.throws(() => w.formationExamples('no-such-model'), RangeError);
});
