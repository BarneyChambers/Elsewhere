import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  World,
  GENERATOR_ID,
  VERSION,
  saveWorld,
  restoreWorld,
  readWorldSave,
  SAVE_SCHEMA,
  MAX_SAVE_BYTES,
  extract,
  toGeoJSON,
  toOSM
} from '../src/index.js';
import { generatorIdentity } from '../tools/identity.mjs';
import { centerBox } from '../src/math.js';

test('game API, world saves and map exports identify the generating rules', async () => {
  assert.match(GENERATOR_ID, /^[0-9a-f]{64}$/);
  assert.equal(generatorIdentity(), GENERATOR_ID, 'rebuild the generator using node tools/build.mjs');
  const world = new World('Cedar');
  assert.equal(world.generatorId, GENERATOR_ID);
  const district = extract(world, centerBox([0, 0], 185, 120));
  assert.equal(district.generatorId, GENERATOR_ID);
  assert.equal(toGeoJSON(district).generatorId, GENERATOR_ID);
  assert.ok(toOSM(district).includes('build ' + GENERATOR_ID + ' '));
  const save = JSON.parse(await saveWorld(world)).world;
  assert.equal(save.generator, GENERATOR_ID);
  assert.equal(save.schema, SAVE_SCHEMA);
  assert.equal(save.version, VERSION);
});

test('restore 20 offline game worlds with geometry, ids, camera, layer choices and player state', async () => {
  const places = ['Linden', 'درب', '山下', '青', 'मधु', 'North & South', 'La Côte', 'Berg', 'Dār', 'Adım'];
  let total = 0;
  for (let i = 0; i < 20; i++) {
    const seed = places[i % places.length] + '-' + i;
    const original = new World(seed);
    const camera = { x: 33.023 * i - 302.11111, y: 155.21309 - i * 17.51, z: 13 + i * 0.2874 };
    const box = centerBox([camera.x, camera.y], 116, 106);
    const features = w =>
      w
        .query(box, 18)
        .map(f => [f.id, f.kind, f.p, f.tags])
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    const a = features(original);
    assert.ok(a.length > 0);
    total += a.length;
    const player = {
      camera,
      layers: { roads: i % 2 === 0, labels: false, terrain: true },
      progress: { last: a[0][0], level: i * 3, points: [null, { item: '⛵' }, true] }
    };
    const data = await saveWorld(original, player);
    const { world, ...state } = await restoreWorld(data, { cacheScale: 0.5 });
    assert.equal(world.seed, seed);
    assert.deepEqual(state, player);
    const b = features(world);
    assert.deepEqual(b, a);
    assert.ok(b.some(([id]) => id === state.progress.last));
    assert.equal(await saveWorld(world, state), data);
  }
  assert.ok(total > 200);
});
test('damaged, incompatible and malformed saves fail before world creation', async () => {
  const w = new World('Cedar');
  const text = await saveWorld(w);
  const valid = JSON.parse(text).world;
  const wrap = data =>
    JSON.stringify({ checksum: createHash('sha256').update(JSON.stringify(data)).digest('hex'), world: data });
  for (const bad of ['null', '', null, '{', '[1]', text.slice(-64), JSON.stringify({ world: valid })])
    await assert.rejects(restoreWorld(bad), { code: 'INVALID_SAVE' });
  await assert.rejects(restoreWorld(text.replace('Cedar', 'cedar')), { code: 'DAMAGED_SAVE' });
  for (const change of [
    { schema: 'elsewhere.world/2' },
    { seed: '' },
    { seed: 'a\nb' },
    { seed: 'A'.repeat(81) },
    { camera: { ...valid.camera, z: 0 } },
    { camera: { ...valid.camera, x: 2 ** 40 } },
    { layers: { roads: '1' } },
    { layers: { oops: true } },
    { progress: undefined }
  ]) {
    await assert.rejects(restoreWorld(wrap({ ...valid, ...change })), { code: 'INVALID_SAVE' });
  }
  for (const change of [{ generator: '0'.repeat(64) }, { version: '0.1.0' }])
    await assert.rejects(restoreWorld(wrap({ ...valid, ...change })), { code: 'DIFFERENT_GENERATOR' });
  await assert.rejects(saveWorld({ ...w, generatorId: 'stale' }), { code: 'DIFFERENT_GENERATOR' });
  const cycle = {};
  cycle.loop = cycle;
  const deep = Array.from({ length: 75 }).reduce(child => [child], null);
  for (const progress of [1n, NaN, Infinity, cycle, deep, new Date(), { a: undefined }, [() => 2]]) {
    await assert.rejects(saveWorld(w, { progress }), { code: 'INVALID_SAVE' });
  }
  await assert.rejects(readWorldSave('a'.repeat(MAX_SAVE_BYTES + 1)), { code: 'SAVE_TOO_LARGE' });
  await assert.rejects(saveWorld(w, { progress: 'é'.repeat(MAX_SAVE_BYTES / 2) }), { code: 'SAVE_TOO_LARGE' });
});

test('large campaigns compact only past the exact UTF-8 file boundary and restore all fields', async () => {
  const w = new World('Café · 西'), layers = { labels: false }, camera = { x: -2.33, y: 1, z: 18 };
  const save = progress => saveWorld(w, { layers, camera, compact: true, progress });
  const empty = await saveWorld(w, { layers, camera, progress: '' });
  const room = MAX_SAVE_BYTES - Buffer.byteLength(empty);
  const progress = '試'.repeat(Math.floor(room / 3)) + 'x'.repeat(room % 3);
  for (const value of [progress.slice(1) + 'ab', progress, progress + 'x']) {
    const text = await save(value);
    const expected = Buffer.byteLength(value) + Buffer.byteLength(empty);
    if (expected <= MAX_SAVE_BYTES) {
      assert.equal(Buffer.byteLength(text), expected);
      assert.equal(text, await saveWorld(w, { layers, camera, progress: value }));
    } else {
      assert.equal(JSON.parse(text).bytes, expected);
      assert.ok(Buffer.byteLength(text) < MAX_SAVE_BYTES);
    }
    const restored = await readWorldSave(text);
    assert.deepEqual({ ...restored, progress: '' }, { seed: w.seed, camera, layers, progress: '' });
    assert.ok(restored.progress === value);
  }
});

test('compact campaigns bound expansion and reject truncation, false lengths and modified native data', async () => {
  const w = new World('Archive'), progress = 'p'.repeat(MAX_SAVE_BYTES + 101);
  const saved = JSON.parse(await saveWorld(w, { progress, compact: true }));
  const load = change => readWorldSave(JSON.stringify({ ...saved, ...change }));
  for (const change of [{ bytes: saved.bytes + 1 }, { bytes: saved.bytes - 1 }, { data: saved.data.slice(4) },
    { data: saved.data.slice(0, -4) }, { data: '!!!!' }, { bytes: 32 * 1024 * 1024 + 1 }, { extra: true }])
    await assert.rejects(load(change), e => ['INVALID_SAVE', 'DAMAGED_SAVE'].includes(e.code));
  const { gzipSync, gunzipSync } = await import('node:zlib');
  const original = gunzipSync(Buffer.from(saved.data, 'base64')).toString();
  const tampered = gzipSync(original.replace('Archive', 'Edited!')).toString('base64');
  await assert.rejects(load({ data: tampered }), { code: 'DAMAGED_SAVE' });
  assert.ok((await load({})).progress === progress);
  const room = 32 * 1024 * 1024 - Buffer.byteLength(await saveWorld(w, { progress: '' }));
  const value = 'x'.repeat(room);
  assert.ok((await readWorldSave(await saveWorld(w, { progress: value, compact: true }))).progress === value);
  await assert.rejects(saveWorld(w, { progress: value + '!', compact: true }), { code: 'SAVE_TOO_LARGE' });
});

test('alternate lake stages survive native saves and cannot be silently overridden', async () => {
  for (const lakeStage of ['high', 'low', 'current']) {
    const original = new World('Halcyon', { lakeStage });
    const text = await saveWorld(original, { compact: true });
    const { world } = await restoreWorld(text, { cacheScale: 0.1 });
    const id = 'formation/417/243/playa', p = original.formation(id).p;
    assert.equal(world.lakeStage, lakeStage);
    assert.equal(world.watercourseAt(...p)?.depth, original.watercourseAt(...p)?.depth);
    assert.equal(world.terrainAt(...p).water, lakeStage === 'high' ? 'lake' : undefined);
    assert.equal(await saveWorld(world), text);
    assert.equal(JSON.parse(text).world.schema === SAVE_SCHEMA, lakeStage === 'current');
    await assert.rejects(restoreWorld(text, { lakeStage: lakeStage === 'high' ? 'low' : 'high' }), /conflicts/);
  }
  await assert.rejects(saveWorld({ ...new World('Halcyon'), lakeStage: 'invalid' }), { code: 'INVALID_SAVE' });
});

test('generator compatibility ignores layout and comments but retains semantic changes', async () => {
  const { generationSyntax: syntax } = await import('../tools/identity.mjs');
  assert.equal(syntax('let a = 1;'), syntax('// cosmetic\nlet a=1;'));
  assert.notEqual(syntax('let a = 1;'), syntax('let a = 2;'));
  assert.notEqual(syntax('function f(){return 1}'), syntax('function f(){return\n1}'));
  assert.notEqual(syntax('let a = `a b`'), syntax('let a = `a  b`'));
  assert.equal(syntax("export const VERSION = '1';", 'src/world.js'),
    syntax("export const VERSION = '2';", 'src/world.js'));
});
