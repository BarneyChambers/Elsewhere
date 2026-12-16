import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registry, auditRegistry, coverage } from '../tools/geomorphology.mjs';

const read = file => JSON.parse(readFileSync(new URL('../docs/geomorphology/' + file, import.meta.url)));
test('GDS senses, scales, exceptions and overlapping environments retain one-based PDF evidence', () => {
  const gds = read('gds.json');
  const map = new Map(gds.terms.map(t => [t.id, t]));
  assert.equal(gds.document.pages, 208);
  assert.equal(gds.document.sha256, '598169e83d02aea9876dbe2531cbb00e4b181802c3a7cef4fc6672a8fcaf9c8a');
  assert.deepEqual(
    gds.pages.flatMap(([a, b]) => Array.from({ length: b - a + 1 }, (_, i) => a + i)),
    Array.from({ length: 208 }, (_, i) => i + 1)
  );
  assert.equal(map.size, gds.terms.length);
  const beach = map.get('beach');
  assert.ok(beach.glossary.includes(94));
  assert.ok(beach.lists.some(([p, role, code]) => p === 27 && role === 'landform' && code === 'BE'));
  for (const group of ['coastal', 'lacustrine']) assert.ok(beach.lists.some(e => e[3] === group));
  assert.deepEqual(new Set(map.get('river-valley').lists.map(r => r[1])), new Set(['landform', 'landscape']));
  assert.deepEqual(map.get('doline').see, ['sinkhole']);
  assert.ok(map.get('doline').excluded.some(e => e[0] === 69));
  assert.ok(map.has('bay-coast') && map.has('bay-geom'));
  assert.ok(map.has('pothole-glacial-geology') && map.has('pothole-geomorphology'));
  assert.ok(map.has('meteorite-crater') && map.has('impact-crater'));
  assert.ok(map.get('impact-crater').lists.some(e => e[1] === 'anthropogenic-microfeature'));
  assert.ok(map.get('subglacial-till').exhibits.some(r => r[0] === 206));
  assert.ok(map.get('coarse-ash').exhibits.some(r => r[0] === 207));
  assert.ok(map.get('trellis-drainage-pattern').morphometry.some(r => r[0] === 59));
  assert.ok(gds.physiography.some(t => t.name === 'Wisconsin driftless section' && t.page === 16));
});

test('coverage is derived from evidence and cannot promote a name to a playable world', () => {
  const all = registry();
  assert.deepEqual(auditRegistry(all), []);
  const report = coverage(all);
  assert.equal(report.total, all.length);
  assert.equal(
    Object.values(report.byFidelity).reduce((a, b) => a + b),
    all.length
  );
  assert.ok(report.unimplemented.length);
  assert.ok(report.missing3d.length && report.missingTests.length);
  const broken = structuredClone(all.find(t => t.fidelity === 'catalogued'));
  broken.fidelity = 'validated';
  broken.parents = ['absent'];
  const faults = auditRegistry([broken, broken]);
  assert.ok(faults.some(f => f.includes('evidence')));
  assert.ok(faults.some(f => f.includes('parent')));
  assert.ok(faults.some(f => f.includes('duplicate')));
});

import { World } from '../src/world.js';

test('verified addresses replay their named model in the production generator', () => {
  const all = registry(),
    worlds = new Map();
  const records = all.filter(t => t.fidelity === 'validated');
  assert.ok(records.length >= 8);
  for (const t of records) {
    for (const { seed, id, p } of t.implementation.examples) {
      if (!worlds.has(seed)) worlds.set(seed, new World(seed));
      const w = worlds.get(seed);
      assert.equal(w.formationAt(...p)?.id, id);
      assert.equal(w.formation(id)?.model, t.id);
      assert.deepEqual(w.formation(id).p, p);
    }
  }
  const malformed = structuredClone(records[0]);
  malformed.implementation.tests = null;
  malformed.parents = {};
  assert.ok(auditRegistry([malformed]).some(e => e.includes('malformed')));
  assert.ok(auditRegistry([null]).length);
});

test('natural cut and fill remains distinct from construction, and linked volcanic materials inherit their family', () => {
  const t = new Map(registry().map(m => [m.id, m]));
  assert.ok(t.get('aa-lava').families.includes('volcanic'));
  assert.ok(t.get('road-cut').parents.includes('cut'));
  assert.ok(t.get('road-cut').source.pages.includes(145));
  assert.equal(t.get('road-cut').implementation.generator, 'src/road-verge.js');
  assert.ok(t.get('cut-and-fill').families.includes('fluvial'));
  assert.notEqual(t.get('cut-and-fill').implementation.generator, 'src/road-verge.js');
  assert.equal(t.get('footslope').implementation.generator, 'src/countryside.js');
});
