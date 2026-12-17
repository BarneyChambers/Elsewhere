import test from 'node:test';
import assert from 'node:assert/strict';
import { STAIR_VERSION, stairDesign, stairConcepts, stairCatalog } from '../src/stair-concepts.js';
import { recordDwelling } from '../src/dwellings.js';
import { readArchive, studyParcel } from '../tools/fabric-lab.mjs';

test('stair construction follows the building, even where the facade has no Getty signature', () => {
  const materials = new Set(), rails = new Set(), screens = new Set(), plans = new Set();
  let protectedFloors = 0, runners = 0, old = 0;
  for (let seed = 0; seed < 4096; seed++) {
    const tags = studyParcel(seed).f.tags;
    const context = { levels: seed % 4 + 2, rise: 3.2 };
    const a = stairDesign(tags, seed, context);
    assert.deepEqual(stairDesign(structuredClone(tags), seed, context), a);
    assert.equal(a.version, STAIR_VERSION);
    materials.add(a.frame);
    rails.add(a.rail);
    screens.add(a.side);
    plans.add(a.plan);
    assert(a.wear >= 0 && a.wear <= 1);
    if (a.frame === 'stone') assert(!a.open && !a.runner);
    if (a.frame === 'cane') assert.equal(a.rail, 'cane');
    if (a.runner) {
      assert(!a.open && a.frame === 'timber');
      runners++;
    }
    if (a.year < 1880 && !a.renewed) {
      old++;
      assert(!['steel', 'precast'].includes(a.frame));
    }
    if (context.levels > 3) {
      assert.equal(a.plan, 'return');
      protectedFloors++;
    }
    // An intention does not confer credit for a staircase.
    assert.deepEqual(stairConcepts({ design: a }), []);
  }
  assert(materials.size >= 6 && rails.size >= 4 && screens.size >= 3 && plans.size >= 3);
  assert(protectedFloors > 1500 && old > 50 && runners > 20);
  assert.equal(new Set(Object.values(stairCatalog)).size, Object.keys(stairCatalog).length);
});

test('medical buildings get a legible closed flight and homes can use the space below the treads', () => {
  const tags = { building: 'house', 'building:material': 'wood' };
  const context = { levels: 2, rise: 3.1 };
  let chests = 0;
  for (let seed = 0; seed < 128; seed++) {
    recordDwelling({ heat: .4, wet: .5, wealth: .5, density: .95, lang: 'ja', year: 1770 }, seed, tags);
    const d = stairDesign(tags, seed, context);
    if (d.chest) {
      assert.equal(d.frame, 'timber');
      assert(!d.open);
      chests++;
    }
    const clinic = stairDesign(tags, seed, { ...context, business: 'doctors' });
    assert(!clinic.open && !clinic.chest && !clinic.runner);
    assert.equal(clinic.wayfinding, true);
    assert.equal(clinic.plan, 'return');
    assert.equal(clinic.rail, 'metal');
  }
  assert(chests > 18);
});

test('every fitted stair part is bound to a renderer and a reproducible built example', () => {
  const coverage = readArchive('coverage');
  assert.equal(coverage.stairVersion, STAIR_VERSION);
  for (const [key, id] of Object.entries(stairCatalog)) {
    const row = coverage.rows[id];
    assert.equal(row.status, 'implemented', key);
    const link = row.generators.find(r => r.selector === 'stair.' + key);
    assert.ok(link && link.geometry.includes('#'), key);
    assert.equal(link.example, 'tests/stair-witnesses.json#' + key);
    assert.equal(link.test, 'tests/stair-construction.test.mjs');
    assert.equal(row.notes, 'Stairs.md');
    assert.equal(row.hasDefinition, true, key);
  }
});

test('step chests belong to the appropriate joinery and are not generic cupboards on return stairs', () => {
  const tags = { building: 'house', 'building:material': 'wood' };
  let painted = 0, natural = 0;
  for (let seed = 0; seed < 512; seed++) {
    recordDwelling({ wealth: .86, density: .96, lang: 'en', year: 1735, heat: .06, wet: .96 }, seed, tags);
    const d = stairDesign(tags, seed, { levels: 3, rise: 3.26 });
    assert(!d.chest);
    assert.equal(d.plan, 'return');
    if (d.frame !== 'timber') continue;
    assert(d.section && d.section.going > .23 && d.section.rise <= .19);
    assert(d.section.cap >= .9 && d.section.cap <= 1);
    assert(d.section.spindle > .02 && d.section.spindle < .047);
    if (d.section.paint) painted++;
    else natural++;
  }
  assert(painted && natural);
});

test('stone niches require enough space behind both arms and glass panels are not balusters', () => {
  const d = stairDesign({ building: 'retail' }, 4, { levels: 2, rise: 3.26 });
  const s = { design: { ...d, year: 1840, frame: 'stone', side: 'lined' }, kind: 'fork',
    levels: 2, steps: 10, run: 2.54, half: 2.3, split: .91, bay: 1.41 };
  const has = (k, change = {}) => stairConcepts({ ...s, ...change }).includes(String(stairCatalog[k]));
  for (const key of ['niche', 'impost', 'voussoir', 'spandrelWall', 'pilaster']) {
    assert(has(key), key);
    assert(!has(key, { bay: 0 }));
    assert(!has(key, { kind: 'dogleg' }));
    assert(!has(key, { half: 1.74 }));
    assert(!has(key, { design: { ...d, frame: 'steel' } }));
  }
  assert(!has('baluster', { design: { ...d, frame: 'folded', rail: 'metal' } }));
  assert(has('threeQuarter', { kind: 'wind' }));
  assert(!has('threeQuarter', { kind: 'elbow' }));
});
test('carriages, stone bosses and turning treads depend on the fitted flight', () => {
  const match = (s, k) => stairConcepts(s).includes(String(stairCatalog[k]));
  const timber = stairDesign({building: 'house', 'building:material': 'wood'}, 2, {levels: 2, rise: 3.2});
  const base = {kind: 'straight', levels: 2, steps: 18, run: 4.86, half: .74, rise: 3.2,
    design: {...timber, frame: 'timber', open: true, side: 'open', rail: 'slat'}};
  assert(match(base, 'carriage'));
  assert(!match({...base, half: .51}, 'carriage'));
  assert(!match({...base, design: {...base.design, frame: 'steel'}}, 'carriage'));
  const stone = {...base, kind: 'wind', core: .175, half: 1.36,
    design: {...base.design, frame: 'stone', rail: 'metal', open: false}};
  assert(match(stone, 'turret') && match(stone, 'riser') && match(stone, 'solidNewel'));
  assert(!match(stone, 'carriage') && !match(stone, 'railBolt'));
  assert(!match({...stone, design: base.design}, 'turret'));
  const landing = {...base, kind: 'elbow', turn: 1.38};
  assert(match(landing, 'quarterpace') && !match(landing, 'quarterTurn'));
  const turning = {...landing, winders: 4, design: {...base.design, open: false}};
  assert(match(turning, 'quarterTurn') && match(turning, 'winder'));
  assert(!match(turning, 'quarterpace') && !match(turning, 'halfpace'));
  assert(!match({...turning, kind: 'dogleg'}, 'quarterTurn'));
  const post = {...turning, design: {...turning.design, rail: 'turned'}};
  assert(!match(post, 'drop'));
  assert(match({...post, winders: 0}, 'drop'));
});
