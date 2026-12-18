import test from 'node:test';
import assert from 'node:assert/strict';
import { World, formPoint, formationSample, formationModels, extract, toGeoJSON } from '../src/index.js';
import { dot, contains, segDist2 } from '../src/math.js';
const models = [
  'rotational-slide',
  'translational-slide',
  'rockslide',
  'slump-block',
  'debris-flow',
  'earthflow',
  'rockfall-deposit',
  'talus-cone',
  'scree-slope',
  'colluvial-fan',
  'creep-terrace',
  'terracettes',
  'debris-avalanche',
  'lateral-spread',
  'complex-landslide',
  'block-glide',
  'mudflow',
  'topple'
];
const w = new World('Halcyon');
const reference = new Map();
function survey(model) {
  if (reference.has(model)) return reference.get(model);
  assert.equal(formationModels[model]?.engine, 'mass', model);
  const [s] = w.formationExamples(model, { attempts: 66000 });
  assert.ok(s, model);
  reference.set(model, s);
  return s;
}
const at = (s, x, y = 0) => formationSample(s, ...formPoint(s, x * s.a, y * s.b), s.level);

for (const model of models)
  test(model + ' travels down a measured gradient and balances cut and fill', () => {
    const s = survey(model);
    assert.ok(s.slide);
    assert.ok(s.fall > 0 && dot(s.axis, s.downhill) > 0.982);
    assert.ok(s.slide.volume > 500 && s.slide.bulk >= 1);
    assert.ok(s.slide.head[0] < s.slide.toe[0]);
    assert.ok(at(s, -0.39).previous > at(s, 0.39).previous);
    let total = 0,
      fill = 0,
      excavation = 0,
      loss = 0,
      inside = 0;
    const parts = new Set();
    for (let i = -35; i <= 35; i++)
      for (let j = -25; j <= 25; j++) {
        const q = at(s, i / 50, j / 44);
        if (!q) continue;
        assert.ok(Number.isFinite(q.floor) && q.floor > 0 && q.floor === q.top);
        assert.ok(Number.isFinite(q.change) && Number.isFinite(q.previous));
        assert.ok(q.eroded >= 0 && q.deposited >= 0);
        if (q.weight === 1) assert.ok(Math.abs(q.top - q.previous - q.change) < 1e-6);
        total += q.deposited;
        loss += q.eroded;
        fill = Math.max(fill, q.deposited);
        excavation = Math.max(excavation, q.eroded);
        if (q.eroded + q.deposited > 0.035) inside++;
        parts.add(q.unit);
      }
    assert.ok(inside > 44 && parts.size >= 4, [inside, ...parts].join('/'));
    assert.ok(fill > 0.18 && excavation > 0.19);
    assert.ok(Math.abs(total / loss / s.slide.bulk - 1) < 0.08, [model, total, loss].join('/'));
    const other = new World('Halcyon', { cacheScale: 0.1 }).formation(s.id);
    assert.deepEqual(other, s);
    const section = w.formationSection(s.id, { samples: 85 });
    assert.ok(section.some(t => t.change < -0.25) && section.some(t => t.change > 0.25));
    const p = s.p;
    const box = r => [p[0] - r, p[1] - r, p[0] + r, p[1] + r];
    assert.deepEqual(w.formationsIn(box(0.1)), w.formationsIn(box(s.radius + 23)));
    assert.ok(w.formationAt(...p).id === s.id);
    assert.ok(Math.abs(w.groundAt(...p) - at(s, 0).top) < 0.005);
    assert.equal(w.terrainAt(...p).material, at(s, 0).material);
  });

test('a displaced mass loses potential energy even after porosity increases', () => {
  for (const model of models) {
    const s = survey(model),
      g = s.slide;
    assert.ok(g.descent > 0, model);
    let cut = 0,
      fill = 0,
      start = 0,
      end = 0;
    for (let i = -45; i <= 45; i++)
      for (let j = -25; j <= 25; j++) {
        const q = at(s, i / 65, j / 37);
        if (!q) continue;
        const { previous: h, eroded: e, deposited: d } = q;
        cut += e;
        fill += d;
        start += e * (h - e / 2);
        end += d * (h - e + d / 2);
      }
    const dz = start / cut - end / fill;
    assert.ok(dz > 0, [model, dz, g.descent].join('/'));
    assert.ok(Math.abs(dz - g.descent) < Math.max(0.34, dz * 0.105), [model, dz, g.descent].join('/'));
  }
});
test('each representative flow has its source above the deposited toe surface', () => {
  for (const model of [
    'translational-slide',
    'block-glide',
    'earthflow',
    'mudflow',
    'debris-flow',
    'rockslide',
    'debris-avalanche'
  ]) {
    const s = survey(model);
    const p = t => formationSample(s, ...formPoint(s, ...t), s.level);
    assert.ok(p(s.slide.head).previous > p(s.slide.toe).top, model);
  }
});

test('the depletion area, deposit boundary and downslope section survive a map export', () => {
  const s = survey('debris-flow');
  const fs = toGeoJSON(extract(w, s.box)).features.filter(t => t.properties['formation:id'] === s.id);
  const route = fs.find(t => t.properties.geological === 'mass-movement');
  assert.ok(route);
  assert.ok(+route.properties['material:volume'] > 0);
  assert.equal(route.properties['change:profile'].split(',').length, route.geometry.coordinates.length);
  for (const k of ['depletion', 'accumulation'])
    assert.ok(
      fs.some(t => t.properties.geological === k),
      k
    );
});

test('field signatures remain distinguishable at slope and walking scales', () => {
  const parts = model => {
    const s = survey(model);
    const set = new Set();
    for (let i = -43; i <= 43; i++)
      for (let j = -24; j <= 24; j++) {
        const q = at(s, i / 78, j / 59);
        set.add(q.unit);
      }
    return set;
  };
  for (const [model, units] of Object.entries({
    'rotational-slide': ['main-scarp', 'depletion-bowl', 'back-tilted-bench', 'toe-bulge'],
    'debris-flow': ['lateral-levee', 'scoured-chute', 'source-hollow', 'snout'],
    'talus-cone': ['source-face', 'cone-slope', 'coarse-toe'],
    'slump-block': ['minor-scarp', 'counter-slope-bench'],
    'lateral-spread': ['spread-block', 'tension-crack'],
    'block-glide': ['displaced-block', 'slip-surface'],
    'complex-landslide': ['slump-block', 'debris-tongue'],
    'creep-terrace': ['creep-lip', 'riser', 'tread']
  })) {
    const found = parts(model);
    for (const name of units) assert.ok(found.has(name), model + ' ' + name);
  }
  const lips = model => {
    const s = survey(model);
    let n = 0,
      up = false;
    for (let u = -0.41 * s.a; u <= s.a * 0.41; u += 2) {
      const here = at(s, u / s.a).change > 0.18 * s.slide.depth;
      if (here && !up) n++;
      up = here;
    }
    return n;
  };
  assert.ok(lips('terracettes') > lips('creep-terrace') * 1.6);
});
test('movement is reproducible at new seeds, and no primary transport crosses a prior right of way', () => {
  for (const seed of ['Viridian', 'Nacre']) {
    const other = new World(seed);
    const s = other.formationExamples('debris-flow', { attempts: 54000 })[0];
    assert.ok(s);
    const fs = other.query(s.box, 16);
    // A winding river can have a bounding box spanning many kilometres.
    // Test the actual segments, including the closing edge of areas.
    for (const f of fs) {
      if (!(f.tags.highway || f.tags.railway || f.tags.building || f.tags.waterway)) continue;
      if (f.kind === 'area') assert.ok(!contains(s.p, f.p));
      const width = Number.parseFloat(f.tags.width) || 14;
      const r = s.radius + width * 0.5;
      for (let i = 0; i < f.p.length; i++) {
        const prev = i === 0 ? (f.kind === 'area' ? f.p.length - 1 : 0) : i - 1;
        assert.ok(segDist2(s.p, f.p[i], f.p[prev]) > r * r, s.id + ' overlaps ' + f.id);
      }
    }
    const before = other.formationSection(s.id);
    other.clear();
    assert.deepEqual(other.formationSection(s.id), before);
    assert.ok(s.slide.descent > 0 && s.slide.runout > 0);
    assert.notDeepEqual(s.p, survey('debris-flow').p);
  }
});

test('angular blocks leave a stable, size-sorted, queryable record in the deposit', async () => {
  const { runoutClasts } = await import('../src/mass-movement.js');
  const s = survey('rockfall-deposit');
  const all = runoutClasts(s, s.box);
  assert.ok(all.length > 12 && all.length < 580);
  const x = s.p[0],
    left = runoutClasts(s, [s.box[0], s.box[1], x, s.box[3]]);
  assert.deepEqual(
    left,
    all.filter(q => q.p[0] <= x)
  );
  const ids = new Set();
  for (const q of all) {
    assert.ok(q.radius > 0.2 && q.height > 0 && q.rock === s.rock);
    assert.ok(!ids.has(q.id));
    ids.add(q.id);
    const m = formationSample(s, ...q.p, s.level);
    assert.ok(m.deposited > 0 && m.change > 0 && Math.abs(m.top - q.floor) < 0.0001);
  }
  assert.deepEqual(runoutClasts(survey('mudflow'), s.box), []);
  const fs = w.query(s.box, 19).filter(t => t.formation?.part === 'clast');
  assert.deepEqual(new Set(fs.map(t => t.id)), ids);
});

test('source margins narrow near the crown and lose the shape of a rectangular excavation', () => {
  for (const model of ['block-glide', 'rockslide', 'translational-slide']) {
    const s = survey(model),
      depth = s.slide.depth;
    const lengths = [];
    for (let i = 0; i <= 14; i++) {
      const x = -0.392 + i * 0.022;
      let width = 0;
      for (let j = -60; j <= 60; j++) if (at(s, x, j / 123).eroded > 0.26 * depth) width++;
      lengths.push(width);
    }
    assert.ok(Math.max(...lengths) > 49, model);
    assert.ok(Math.max(...lengths) - Math.min(...lengths) > 12, model + ' widths ' + lengths);
    assert.ok(new Set(lengths).size >= 6, model + ' widths ' + lengths);
  }
});
test('broken faces stay continuous at feathered margins and expose a mix of scree, soil and fresh rock', () => {
  for (const model of [
    'debris-flow',
    'rotational-slide',
    'debris-avalanche',
    'rockslide',
    'slump-block',
    'block-glide'
  ]) {
    const s = survey(model);
    const exposed = [];
    let peak = 0;
    for (let i = 0; i <= 24; i++) {
      const y = (i - 12) / 32;
      let previous;
      for (let j = 0; j <= 260; j++) {
        const x = ((j - 130) * 1.25) / s.a;
        const q = at(s, x, y);
        if (previous) peak = Math.max(peak, Math.abs(q.floor - previous.floor) / 1.25);
        if (q.eroded > s.slide.depth * 0.06) exposed.push(q.coverage * q.exposure);
        previous = q;
      }
    }
    assert.ok(exposed.length > 80, model);
    assert.ok(Math.max(...exposed) - Math.min(...exposed) > 0.27, model);
    assert.ok(peak < 3.85, model + ' local gradient ' + peak);
  }
});

test('loose rockslide aprons settle across and along the surveyed slope without trimming a scarp', () => {
  for (const [seed, id] of [
    ['Halcyon', 'formation/224/-175/rockslide'],
    ['Viridian', 'formation/-19/-60/rockslide'],
    ['Nacre', 'formation/179/-132/rockslide'],
    ['Drift-Frost', 'formation/155/332/rockslide'],
    ['Ember-Field', 'formation/-441/408/rockslide']
  ]) {
    const world = new World(seed);
    const s = world.formation(id);
    const sample = (u, v) => formationSample(s, ...formPoint(s, u, v), s.level);
    const h = (u, v) => sample(u, v).top;
    let loose = 0, steep = 0, peak = 0, far = 0, erosion = 0, deposit = 0;
    for (let i = 0; i < 125; i++)
      for (let j = 0; j < 110; j++) {
        const u = (i / 124 - 0.5) * 1.2 * s.a, v = (j / 109 - 0.5) * 1.08 * s.b;
        const q = sample(u, v);
        erosion += q.eroded;
        deposit += q.deposited;
        if (q.deposited < 0.18 || q.change <= 0) continue;
        const slope = Math.hypot(h(u + 1, v) - h(u - 1, v), h(u, v + 1) - h(u, v - 1)) / 2;
        loose++;
        far = Math.max(far, u);
        if (slope > 0.83) steep++;
        peak = Math.max(peak, slope);
      }
    assert.ok(loose > 1800 && far > 0.45 * s.a, seed + ' toe ' + far);
    assert.ok(steep / loose < 0.01, seed + ' steep ' + steep + '/' + loose);
    assert.ok(peak < 1.25, seed + ' peak ' + peak);
    assert.ok(Math.abs(deposit / erosion / s.slide.bulk - 1) < 0.025, seed);
    const { settlement } = s.slide;
    assert.ok(settlement.moved > 0 && settlement.loss > 0);
    assert.ok(Math.abs(settlement.volume - s.slide.volume * s.slide.bulk) < 1e-6);
    assert.ok(settlement.residual < 0.01 && settlement.sweeps <= 96);
    const other = structuredClone(s);
    for (const [u, v] of [[176, 15], s.slide.toe, s.slide.head]) {
      const p = formPoint(s, u, v);
      assert.deepEqual(formationSample(other, ...p, s.level), sample(u, v));
      const y = world.groundAt(...p);
      world.clear();
      assert.equal(world.groundAt(...p), y);
      assert.ok(Math.abs(y - h(u, v)) < 0.006);
    }
  }
});

test('a compound slide protects its coherent slab while the mobile front settles on a fixed bed', () => {
  const s = survey('complex-landslide');
  const q = w.formationSection(s.id, { samples: 257 });
  assert.ok(q.some(t => t.mobile > 0.18 && t.deposited - t.mobile < 0.01));
  assert.ok(q.some(t => t.deposited - t.mobile > 1));
  for (const t of q.filter(t => t.mobile !== undefined)) {
    assert.ok(t.mobile >= 0 && t.mobile <= t.deposited + 1e-9);
    assert.ok(Math.abs(t.top - t.previous + t.eroded - t.deposited) < 1e-7);
  }
  assert.equal(survey('block-glide').slide.settlement, undefined);
  assert.equal(survey('rotational-slide').slide.settlement, undefined);
  assert.ok(survey('mudflow').slide.settlement.grade < survey('talus-cone').slide.settlement.grade);
});

test('the settling grid tapers to the inherited slope without a tile-sized step at its boundary', () => {
  for (const model of models) {
    const s = survey(model);
    const a = s.slide.settlement;
    if (!a) continue;
    assert.ok(a.loss >= -1e-8 && a.moved >= 0 && a.sweeps <= 96);
    assert.ok(Math.abs(a.volume - s.slide.volume * s.slide.bulk) < 2e-6);
    for (let i = 0; i < 120; i++) {
      const theta = i * Math.PI / 60;
      const sample = r => at(s, Math.cos(theta) * r, Math.sin(theta) * r);
      assert.equal(sample(0.704).mobile, 0);
      assert.ok(Math.abs(sample(0.69999).top - sample(0.70001).top) < 0.05);
    }
  }
});
