import test from 'node:test';
import assert from 'node:assert/strict';
import { World, formPoint, formationSample, formationModels } from '../src/index.js';
const models = [
  'fold-mountain',
  'ridge-and-valley',
  'anticline',
  'syncline',
  'breached-anticline',
  'monocline',
  'hogback',
  'cuesta',
  'horst',
  'graben',
  'tilted-fault-block',
  'fault-block-mountains',
  'rift-valley',
  'fault-scarp',
  'escarpment',
  'uplifted-plateau',
  'structural-basin',
  'intermontane-basin',
  'jointed-cliff',
  'foreland-basin'
];
const w = new World('Halcyon');
function survey(model) {
  const [s] = w.formationExamples(model, { attempts: 52000 });
  assert.ok(s, model);
  assert.equal(s.model, model);
  assert.ok(s.structure);
  return s;
}
for (const id of models)
  test(id + ' lies in competent crust with measurable relief and persistent horizons', () => {
    const s = survey(id);
    const c = w.geologyAt(...s.p);
    assert.equal(formationModels[id].engine, 'structure');
    assert.equal(c.plate, s.climate.plate);
    assert.ok(Math.abs(Math.cos(c.strike - Math.atan2(s.axis[1], s.axis[0]))) > 0.971);
    if (['horst', 'graben', 'rift-valley', 'tilted-fault-block', 'fault-block-mountains'].includes(id))
      assert.ok(c.extension > 0.04);
    if (['anticline', 'syncline', 'fold-mountain', 'ridge-and-valley', 'breached-anticline'].includes(id))
      assert.ok(c.compression > 0.04);
    if (id === 'foreland-basin') assert.ok(c.foreland > 0.05);
    const section = w.formationSection(s.id, { samples: 141, across: true });
    const heights = section.slice(19, 122).map(r => r.top);
    assert.ok(
      Math.min(...heights) > 0 && Math.max(...heights) - Math.min(...heights) > s.h * 0.18,
      id + ' relief'
    );
    assert.ok(section[70].beds?.length >= 3);
    assert.equal(w.terrainAt(...s.p).material, section[70].material);
    assert.ok(section.every(t => t.top === t.floor && Number.isFinite(t.top)));
    for (const t of section.slice(34, 106)) {
      assert.ok(t.beds?.every((b, i) => Number.isFinite(b.z) && b.rock && (!i || b.z > t.beds[i - 1].z)));
      assert.equal(w.formationAt(...t.p)?.id, s.id);
    }
    const recovered = new World('Halcyon').formation(s.id);
    assert.deepEqual(recovered, s);
    assert.deepEqual(formationSample(recovered, ...s.p, s.level), formationSample(s, ...s.p, s.level));
  });

import { structuralTraces, extract, toGeoJSON } from '../src/index.js';
import { formLocal } from '../src/landform-math.js';

function slice(model) {
  const s = survey(model);
  const at = y => formationSample(s, ...formPoint(s, 0, s.b * y), s.level);
  const top = y => at(y).top,
    bed = y => at(y).marker;
  const countPeaks = () => {
    const heights = Array.from({ length: 65 }, (_, i) => top((i - 32) * 0.018));
    return heights.filter((z, i) => z > s.level + s.h * 0.39 && z > heights[i - 1] && z >= heights[i + 1]).length;
  };
  return { s, at, top, bed, countPeaks };
}

test('erosion can invert a fold without inverting its underlying strata', () => {
  const high = slice('anticline'),
    low = slice('syncline'),
    breach = slice('breached-anticline');
  for (const side of [-1, 1]) {
    const v = side * 0.32;
    for (const q of [high, breach]) assert.ok(q.bed(0) > q.bed(v) + 0.15 * q.s.h);
    assert.ok(high.top(0) > high.top(v));
    assert.ok(low.bed(0) < low.bed(v) && low.top(0) < low.top(v));
    assert.ok(breach.top(0) < breach.top(side * 0.237));
  }
  assert.ok(slice('ridge-and-valley').countPeaks() >= 3);
  assert.ok(slice('fault-block-mountains').countPeaks() >= 2);
});

test('paired normal faults reverse the central block, with additional inward steps in a rift', () => {
  const high = slice('horst'),
    low = slice('graben'),
    valley = slice('rift-valley');
  for (const k of [-1, 1]) {
    assert.ok(high.top(0) > high.top(k * 0.435));
    assert.ok(low.top(0) < low.top(k * 0.435));
    assert.ok(valley.top(0) < valley.top(k * 0.45));
  }
  assert.ok(low.at(0).fill > 0 && valley.at(0).fill > 0);
  for (const [s, n] of [
    [high.s, 2],
    [low.s, 2],
    [valley.s, 4]
  ]) {
    const faults = structuralTraces(s);
    assert.equal(faults.length, n);
    assert.ok(faults.every(t => t.kind === 'fault'));
    for (const p of faults.flatMap(t => t.p)) {
      const [u, v] = formLocal(s, ...p);
      assert.ok((u / s.a) ** 2 + (v / s.b) ** 2 < 1);
    }
  }
});
test('a long dip slope is distinguishable from a narrow rib and a flexural basin from a closed one', () => {
  const a = slice('cuesta'),
    b = slice('hogback'),
    outer = slice('foreland-basin'),
    closed = slice('structural-basin');
  // Convert each count to metres. The two exposures have different survey widths.
  const width = q =>
    q.s.b *
    0.014 *
    Array.from({ length: 81 }, (_, i) => q.top((i - 40) * 0.014) > q.s.level + q.s.h * 0.27).filter(Boolean)
      .length;
  assert.ok(width(a) > 2 * width(b));
  assert.ok(outer.top(-0.42) > outer.top(0.43));
  assert.ok(outer.at(0).fill > outer.at(0.41).fill);
  for (const v of [-0.51, 0.51]) assert.ok(closed.bed(0) < closed.bed(v));
});
test('fault survey and marker horizon survive map crop and export', () => {
  const s = survey('horst');
  const fs = toGeoJSON(extract(w, s.box)).features.filter(f => f.properties['formation:id'] === s.id);
  const section = fs.find(f => f.properties.geological === 'cross-section');
  assert.ok(section);
  assert.equal(section.properties['structure:marker'].split(',').length, section.geometry.coordinates.length);
  assert.equal(fs.filter(f => f.properties.geological === 'fault').length, 2);
  const trace = structuralTraces(s)[0],
    p = trace.p[40];
  const c = w.query([p[0] - 4, p[1] - 4, p[0] + 4, p[1] + 4], 16);
  assert.deepEqual(c.find(f => f.formation?.part === 'fault').p, trace.p);
});

test('a joint displaces hard rock at the scarp, not the entire adjacent valley', () => {
  const s = survey('jointed-cliff');
  const j = s.structure.joint;
  let broken = 0;
  for (const scale of [-0.4, 0, 0.41]) {
    const v = scale * s.b;
    let biggest = 0;
    for (let n = -7; n <= 7; n++) {
      const u = n * j - 5 * Math.sin(v / 51);
      if (Math.abs(u) > s.a * 0.56) continue;
      const point = dx => formationSample(s, ...formPoint(s, u + dx, v), s.level);
      const h = dx => point(dx).floor;
      biggest = Math.max(biggest, Math.abs(h(-0.003) - h(0.003)));
      if (Math.abs(h(-3) - h(3)) > 0.08 * s.h) broken++;
    }
    assert.ok(biggest < 1.7, 'jump at ' + scale + ' = ' + biggest);
  }
  assert.ok(broken >= 1, 'no joint remains');
});
