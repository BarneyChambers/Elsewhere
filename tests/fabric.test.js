import test from 'node:test';
import assert from 'node:assert/strict';
import { World, fabricFor, fabricConcepts, fabricCatalog } from '../src/index.js';
import { fabricDefects } from '../src/fabric.js';
import { area, contains, segDist2, centerBox } from '../src/math.js';
import { displayQuery, visibleBuildings } from '../src/display.js';
import { readArchive, studyParcel, studyMatches, taxonomyIndex } from '../tools/fabric-lab.mjs';
import { coverage } from '../tools/fabric-coverage.mjs';
import { diversity } from '../tools/fabric-diversity.mjs';

test('the recursive graph and manifest preserve secondary edges and every executable rule', () => {
  const graph = readArchive('ontology'), index = taxonomyIndex(graph);
  const selected = new Set(graph.roots.flatMap(id => [...index.descendants(id)]));
  const manifest = readArchive('coverage');
  assert.equal(Object.keys(manifest.rows).length, graph.concepts.length);
  assert.equal(JSON.stringify(coverage()) === JSON.stringify(manifest), true, 'Regenerate coverage after rule or source changes');
  for (const c of graph.concepts) {
    assert.equal(c.selected, selected.has(c.id), c.id);
    const row = manifest.rows[c.id];
    assert.equal(row.hasDefinition, Boolean(c.definition));
    assert.equal(row.status === 'implemented', row.generators.length > 0);
    if (row.parcelSeed !== undefined) assert(fabricConcepts(studyParcel(row.parcelSeed).design).includes(c.id), c.id);
  }
  const roofs = index.descendants('300002098');
  assert(roofs.has('300002126') && roofs.has('300002167'));
  const sample = studyMatches(['300005694', '300014107'], { trials: 500 }).next().value;
  assert.equal(sample.design.type, 'ger');
  assert.throws(() => index.descendants('0'), /Unknown/);
});

test('12,000 lots keep the approach, tenant, parcel and support constraints under rotation', () => {
  const seen = new Set(), variants = new Set();
  for (let seed = 0; seed < 12000; seed++) {
    const angle = seed * 0.1337, u = [Math.cos(angle), Math.sin(angle)];
    const options = { origin: [-1021.15, 3211.82], u };
    const { f, design, w, h, origin } = studyParcel(seed, options);
    const issues = fabricDefects(f.tags, f.holes);
    assert.deepEqual(issues, [], 'seed ' + seed);
    if (seed % 31 === 0) assert.deepEqual(f, studyParcel(seed, options).f);
    const center = [origin[0] - h * 0.36 * u[1], origin[1] + h * 0.36 * u[0]];
    assert(contains(center, f.p), seed + ' lost tenant');
    assert(segDist2(origin, f.p[0], f.p[1]) < 1e-10, seed + ' lost door');
    assert(area(f.p) > 8 && area(f.p) < w * h + 0.001, seed + ' invalid area');
    for (const [x, z] of f.p) {
      const dx = x - origin[0], dz = z - origin[1], back = dz * u[0] - dx * u[1];
      assert(Math.abs(dx * u[0] + dz * u[1]) < w / 2 + 0.001 && back >= -0.001 && back < h + 0.001);
    }
    for (const key in fabricCatalog) seen.add(key + '.' + design[key]);
    variants.add(f.tags['elsewhere:fabric']);
  }
  for (const [facet, values] of Object.entries(fabricCatalog))
    for (const v of Object.keys(values)) assert(seen.has(facet + '.' + v), facet + '.' + v);
  assert(variants.size > 11600);
  assert(diversity(5000).distinct > 4900);
});

test('enclosed houses reserve both side wings and the service entrance ahead of the court', () => {
  const types = new Set();
  for (let i = 0; i < 4096; i++) {
    const { design, f, w, h } = studyParcel(i);
    if (design.plan !== 'ring' || f.tags.building !== 'house') continue;
    types.add(design.type);
    assert.equal(f.holes.length, 1);
    const court = f.holes[0];
    assert(area(court) * area(f.p) < 0);
    assert(!contains([0, h * 0.36], court));
    for (const [x, y] of court) {
      assert(w / 2 - Math.abs(x) >= 3.59);
      assert(y >= 4.6 && h - y >= 2.95);
    }
  }
  assert.deepEqual(types, new Set(['riad', 'haveli', 'courtyard']));
});

test('record decoding rejects incompatible versions, tampered surfaces and impossible assemblies', () => {
  const { f } = studyParcel(104);
  assert.equal(fabricFor({}), null);
  const k = 'elsewhere:fabric', t = f.tags;
  assert.throws(() => fabricFor({ ...t, [k]: '2' + t[k].slice(1) }), /Unsupported/);
  assert.throws(() => fabricFor({ ...t, [k]: t[k].replace('300005701', '300000000') }), /Unknown/);
  assert.throws(() => fabricFor({ ...t, 'roof:shape': 'flat' }), /disagree/);
  assert(fabricDefects({ ...t, 'building:levels': '5' }).includes('round plan'));
  assert(fabricDefects({ ...t, 'roof:height': 'NaN' }).includes('rise'));
  assert(fabricDefects(t, [[]]).includes('courtyard'));
});

test('map, worker query and full survey keep the same architectural record on real streets', () => {
  const w = new World('Unbound'), b = centerBox([363, -407], 195);
  const scene = w.query(b, 19), packet = displayQuery(w, b, 15);
  const index = new Map([...visibleBuildings(packet.houses), ...packet.fs].map(f => [f.id, f]));
  let n = 0;
  for (const f of scene) {
    const d = fabricFor(f.tags);
    if (!d) continue;
    n++;
    assert.deepEqual(fabricFor(index.get(f.id).tags), d, f.id);
    assert.deepEqual(f.p, index.get(f.id).p, f.id);
    assert.deepEqual(fabricDefects(f.tags, f.holes), []);
  }
  assert(n > 15);
});

test('fitted AAT selectors carry their own version, mesh route and replayable floor witness', async () => {
  const { installationCatalog, INSTALLATION_VERSION } = await import('../src/installation.js');
  const manifest = readArchive('coverage');
  assert.equal(manifest.installationVersion, INSTALLATION_VERSION);
  const ids = new Set();
  for (const [key, id] of Object.entries(installationCatalog)) {
    const row = manifest.rows[id];
    assert.equal(row.status, 'implemented', key);
    assert(row.tests.includes('Elsewhere-3D/tests/installed-geometry.test.mjs'));
    const route = row.generators.find(r => r.selector === 'installed.' + key);
    assert(route, key);
    assert.equal(route.example, 'tests/installation-witnesses.json#' + key);
    assert.match(route.geometry, /^src\/[a-z-]+\.js#[a-zA-Z]+$/);
    assert(!ids.has(id), key);
    ids.add(id);
  }
  assert.equal(manifest.counts.implemented, Object.values(manifest.rows).filter(r => r.generators.length).length);
});
