import test from 'node:test';
import assert from 'node:assert/strict';
import { fromSeedToken } from '../src/world-depth/seed.js';
import {
  World, VERSION, GENERATOR_ID, chunkSize, saveWorld, readWorldSave, restoreWorld
} from '../src/index.js';

// CP15 is eight UTF-16 code units. Never paste a replacement character here.
const cp15 = 'pair-\ud800-A';
const cp15Units = [112, 97, 105, 114, 45, 55296, 45, 65];
const control = 'pair-\ud83c\udf32-A';
const units = text => Array.from({ length: text.length }, (_, i) => text.charCodeAt(i));
const key = seed => JSON.stringify([GENERATOR_ID, seed, 'world', 1]);

// Name the original version explicitly so introducing a fresh namespace can
// never silently reinterpret an existing cached address. Stub only geometry.
function legacy(world) {
  const calls = [];
  world.query = (bounds, zoom) => {
    calls.push({ bounds, zoom });
    return [];
  };
  const chunk = () => World.prototype.chunk.call(world, 0, 0, 16, VERSION);
  return { chunk, calls };
}

test('CP15 survives a real save and reopen even though the old URI encoder rejects its exact seed', async () => {
  assert.deepEqual(units(cp15), cp15Units);
  const world = new World(cp15);
  const progress = { planKey: key(cp15), next: 0 };
  const text = await saveWorld(world, { progress });
  assert.deepEqual(units(JSON.parse(text).world.seed), cp15Units);
  const opened = await readWorldSave(text);
  assert.deepEqual(units(opened.seed), cp15Units);
  const restored = await restoreWorld(text);
  assert.notEqual(restored.world, world);
  assert.deepEqual(restored.progress, progress);
  assert.equal(restored.world.generatorId, GENERATOR_ID);
  for (const source of [world, restored.world]) {
    assert.equal(key(source.seed), progress.planKey);
    const { chunk, calls } = legacy(source);
    assert.throws(chunk, URIError);
    assert.throws(chunk, URIError);
    assert.deepEqual(calls, []);
    assert.deepEqual(units(source.seed), cp15Units);
  }
  // A failed identifier calculation never prevents the next legitimate save.
  const updated = await saveWorld(restored.world, { progress: { ...progress, next: 1 } });
  assert.equal((await readWorldSave(updated)).progress.next, 1);
  assert.equal((await readWorldSave(text)).progress.next, 0);
});

test('legacy IDs keep a well-formed pair and the literal backslash escape distinct', async () => {
  const rows = [
    [control, 'pair-%F0%9F%8C%B2-A'],
    ['pair-\\ud800-A', 'pair-%5Cud800-A']
  ];
  const ids = new Map();
  for (const [seed, token] of [...rows, ...rows.slice().reverse()]) {
    const { world } = await restoreWorld(await saveWorld(new World(seed)));
    assert.deepEqual(units(world.seed), units(seed));
    assert.notEqual(key(world.seed), key(cp15));
    const { chunk, calls } = legacy(world);
    const first = chunk();
    const resumed = chunk();
    assert.deepEqual(resumed, first);
    const n = chunkSize(16);
    assert.deepEqual(first, { id: [VERSION, token, 16, 0, 0].join('/'), bounds: [0, 0, n, n], features: [] });
    assert.deepEqual(calls, Array.from({ length: 2 }, () => ({ bounds: first.bounds, zoom: 16 })));
    if (ids.has(seed)) assert.equal(ids.get(seed), resumed.id);
    ids.set(seed, resumed.id);
  }
  assert.equal(new Set(ids.values()).size, rows.length);
});

test('the save boundary refuses invalid counterparts without rewriting CP15', async () => {
  const source = new World(cp15);
  const original = await saveWorld(source);
  for (const seed of ['', cp15 + '\n', ' ' + cp15, 'x'.repeat(81)]) {
    const invalid = { seed, version: VERSION, generatorId: GENERATOR_ID, lakeStage: 'current' };
    await assert.rejects(saveWorld(invalid), { code: 'INVALID_SAVE' });
  }
  assert.deepEqual(units((await readWorldSave(original)).seed), cp15Units);
});

test('lose a calculated chunk before publishing and retry from the same private save', async () => {
  for (const seed of [control, 'pair-\\ud800-A']) {
    const previous = Object.freeze({ planKey: key(seed), next: 0 });
    const backup = await saveWorld(new World(seed), { progress: previous });
    const published = new Map();
    const stop = new Error('interrupted before cache publication');
    let calculated;
    let effects = 0;
    async function attempt(interrupt) {
      const { world, progress } = await restoreWorld(backup);
      assert.deepEqual(progress, previous);
      assert.deepEqual(units(world.seed), units(seed));
      const { chunk, calls } = legacy(world);
      const result = chunk();
      assert.equal(calls.length, 1);
      if (interrupt) {
        calculated = structuredClone(result);
        throw stop;
      }
      assert.deepEqual(result, calculated);
      if (!published.has(result.id)) {
        published.set(result.id, result);
        effects++;
      }
      return published.get(result.id);
    }
    await assert.rejects(attempt(true), error => error === stop);
    assert.equal(published.size, 0);
    assert.equal(effects, 0);
    assert.deepEqual((await readWorldSave(backup)).progress, previous);
    const retried = await attempt(false);
    assert.deepEqual(retried, calculated);
    assert.strictEqual(await attempt(false), retried);
    assert.equal(published.size, 1);
    assert.equal(effects, 1);
    assert.deepEqual((await readWorldSave(backup)).progress, previous);
  }
});

test('new chunks preserve isolated units, stage and indices across a fresh cache', async () => {
  const addresses = new Set();
  for (const seed of [cp15, 'pair-\udc00-A', control, 'pair-\\ud800-A']) {
    for (const lakeStage of ['low', 'current', 'high']) {
      const source = new World(seed, { lakeStage, cacheScale: 0.08 });
      const saved = await saveWorld(source, { progress: { planKey: key(seed) } });
      const { world, progress } = await restoreWorld(saved, { cacheScale: 0.08 });
      assert.equal(progress.planKey, key(seed));
      // Observe address construction before doing expensive geometry work.
      const calls = [];
      world.query = (bounds, zoom) => { calls.push({ bounds, zoom }); return []; };
      assert.throws(() => world.chunk(-2, 3, 16, 'other'), TypeError);
      assert.throws(() => world.chunk(-2, 3, NaN), TypeError);
      assert.deepEqual(calls, []);
      const current = world.chunk(-2, 3, 16);
      const parts = current.id.split('/');
      assert.deepEqual(parts, ['ew1', GENERATOR_ID, parts[2], '16', '-2', '3', lakeStage]);
      assert.deepEqual(units(fromSeedToken(parts[2])), units(seed));
      assert.equal(addresses.has(current.id), false);
      addresses.add(current.id);
      assert.notEqual(world.chunk(-2, 3, 15).id, current.id);
      assert.notEqual(world.chunk(-2, 4, 16).id, current.id);
      assert.notEqual(world.chunk(-3, 3, 16).id, current.id);
      if (seed === cp15 || seed === 'pair-\udc00-A') {
        assert.throws(() => world.chunk(-2, 3, 16, VERSION), URIError);
        assert.equal(calls.length, 4);
      } else {
        const old = world.chunk(-2, 3, 16, VERSION);
        const suffix = lakeStage === 'current' ? '' : '/' + lakeStage;
        assert.equal(old.id, [VERSION, encodeURIComponent(seed), 16, -2, 3].join('/') + suffix);
        assert.notEqual(old.id, current.id);
        assert.deepEqual(old.bounds, current.bounds);
      }
    }
  }
  assert.equal(addresses.size, 12);
});

test('a real CP15 chunk can be recreated alongside an unchanged legacy cache entry', async () => {
  const prior = new World(control, { cacheScale: 0.08 }).chunk(0, 0, 16, VERSION);
  const before = JSON.stringify(prior);
  const cache = new Map([[prior.id, prior]]);
  const world = new World(cp15, { cacheScale: 0.08 });
  const save = await saveWorld(world);
  const first = world.chunk(0, 0, 16);
  assert.ok(first.features.length);
  assert.equal(cache.has(first.id), false);
  const reopened = await restoreWorld(save, { cacheScale: 0.08 });
  const retry = reopened.world.chunk(0, 0, 16);
  assert.deepEqual(retry, first);
  cache.set(retry.id, retry);
  assert.equal(cache.size, 2);
  assert.equal(JSON.stringify(cache.get(prior.id)), before);
});
