import test from 'node:test';
import assert from 'node:assert/strict';
import { surveyUtilities } from '../src/utilities.js';
import { dir, dist, normal } from '../src/math.js';

const u = dir(0.81);
const site = surveyUtilities({
  id: 'district',
  c: [-23233, 94112],
  u,
  v: normal(u),
  h: 103,
  seed: 133,
  junction: [-23712, 93901],
  lane: 102
});
const plots = site.plots.slice(0, 4);
const parts = plots.flatMap(p => p.parts);
const ofType = type => parts.filter(f => f.yard.type === type);

test('overhead circuits and the local feeder remain connected across rotated plot boundaries', () => {
  for (const [line, support] of [
    ['line', 'tower'],
    ['distribution', 'pole']
  ]) {
    const points = ofType(support).map(f => f.yard.centre);
    assert.ok(points.length >= 6);
    assert.equal(ofType(line).length, points.length - 1);
    for (const f of ofType(line)) {
      for (const end of f.p) assert.ok(points.some(p => dist(p, end) < 1e-6));
    }
  }
  assert.equal(ofType('switch').length, 4);
  assert.equal(ofType('busbar').length, 4);
  assert.equal(plots[2].lot.tags.power, 'substation');
  assert.equal(new Set(parts.map(f => f.id)).size, parts.length);
  for (const plot of plots) {
    const access = plot.parts.find(f => f.yard.key === 'access' || f.yard.key === 'spine');
    assert.equal(access.tags.access, 'permissive');
    assert.ok(site.street.p.some(p => dist(p, access.p[0]) < 1e-6));
  }
});

test('wind rotor clearances and solar array totals agree with the plant surveys', () => {
  const turbines = ofType('turbine');
  assert.equal(turbines.length, 4);
  for (const a of turbines) {
    assert.equal(a.yard.hub + a.yard.blade, +a.tags.height);
    for (const b of turbines) {
      if (a !== b) assert.ok(dist(a.yard.centre, b.yard.centre) > 2 * a.yard.blade);
    }
  }
  const rows = ofType('panels');
  assert.equal(
    rows.reduce((n, f) => n + f.yard.columns * f.yard.rows, 0),
    1280
  );
  assert.equal(plots[3].lot.tags['plant:output:electricity'], '512 kW');
  assert.ok(ofType('cable').every(f => f.tags.location === 'underground'));
});
