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
