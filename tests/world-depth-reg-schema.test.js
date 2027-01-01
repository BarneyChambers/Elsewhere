import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, GENERATOR_ID, planRoute, restoreWorld, saveWorld, usableRoute } from '../src/index.js';
import { coastalCeiling } from '../src/geography.js';
import { resolveRole as lookup } from '../src/world-depth/resolve.js';
import { readResolveRole } from '../src/world-depth/id/owner/read.js';
import { schemaCompileRegions } from '../src/world-depth/reg/owner/schema.js';
import archived from '../src/world-depth/reg/examples.json' with { type: 'json' };
import { currentWorld } from './current-world.js';

const examples = currentWorld(archived);

const options = { cacheScale: 0.25 };
const seeds = ['0', '00'];

function reserve(world, request, stale) {
  const before = structuredClone(request);
  const { state, input } = request;
  const prior = state.lastReceipt;
  const markers = [];
  const answer = schemaCompileRegions(state, input, {
    world, seed: world.seed, pair: examples.pair, coastalCeiling,
    resolveRole(saved, query, { pair, plan }) {
      const result = readResolveRole(saved, query, { world, pair, plan, lookup });
      assert.equal(result.ok, true, result.reason);
      markers.push(result.receipt);
      // Simulate a stale coordinate cache indexed by county and role only.
      // Keep the current world, entity and site IDs intact.
      if (stale && query.role === stale.role) {
        return { ...result, receipt: { ...result.receipt, at: stale.at } };
      }
      return result;
    }
  });
  assert.equal(answer.next, state);
  assert.equal(state.lastReceipt, prior);
  assert.deepEqual(answer.events, []);
  assert.deepEqual(request, before);
  return { answer, markers };
}

function destination(world, request) {
  const { answer, markers } = reserve(world, request);
  assert.equal(answer.ok, true, answer.reason);
  const { addresses, cells, origin } = answer.receipt;
  assert.equal(markers.length, 28);
  assert.equal(new Set(addresses.map(row => row[1])).size, 5);
  const marker = markers.find(item => item.role === 'DS01');
  const [, , cell, town] = addresses.find(row => row[0] === marker.role);
  const [x, z] = cells[cell];
  assert.equal(town, world.home.id);
  assert.equal(marker.siteId, request.input.county + '/' + x + '/' + z);
  assert.deepEqual(marker.at, [x, world.groundAt(x, z), z]);
  // Field routing follows existing streets. A reserved plot can still be
  // offset from its nearest public path and is not a finished building.
  const route = planRoute(world, [x, z], origin, { mode: 'walk' }, 'field');
  assert.ok(usableRoute(route));
  assert.ok(route.metres > 0 && route.snap.every(distance => distance <= 160));
  return { marker, points: route.p, metres: route.metres, snap: route.snap };
}

test('A-REG.A01 keeps a county return walk on the correct world after reload', async () => {
  assert.equal(examples.pair.generator, GENERATOR_ID);
  assert.equal(Object.keys(schemaCompileRegions.fields)[0], 'county');
  const saves = new Map(), routes = new Map();
  for (const seed of seeds) {
    const world = createWorld(seed, options);
    const row = examples.cases.find(item => String.fromCharCode(...item.seedUnits) === seed);
    const request = structuredClone(row.request);
    const route = destination(world, request);
    assert.deepEqual(route.marker, row.identity);
    routes.set(seed, route);
    saves.set(seed, await saveWorld(world, { progress: request }));

    const broken = structuredClone(request);
    delete broken.input.county;
    const { answer, markers } = reserve(world, broken);
    assert.deepEqual(answer, { ok: false, reason: 'missing_field', receipt: { field: 'input.county' },
      next: broken.state, events: [] });
    assert.deepEqual(markers, []);
  }
  assert.notDeepEqual(routes.get('0').points, routes.get('00').points);
  for (const seed of [...seeds].reverse()) {
    const { world, progress } = await restoreWorld(saves.get(seed), options);
    const other = routes.get(seeds.find(value => value !== seed)).marker;
    const expected = routes.get(seed);
    assert.equal(other.role, expected.marker.role);
    assert.notDeepEqual(other.at, expected.marker.at);
    const { answer } = reserve(world, progress, other);
    assert.deepEqual(answer, { ok: false, reason: 'binding_conflict', receipt: { field: 'input.coverage' },
      next: progress.state, events: [] });
    assert.deepEqual(destination(world, progress), expected);
    assert.equal(await saveWorld(world, { progress }), saves.get(seed));
  }
});
