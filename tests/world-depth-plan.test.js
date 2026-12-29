import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld } from '../src/world.js';
import { compileWorld, planReceipt, roleRequirements, worldRequirements, validateTransport } from '../src/world-depth/index.js';

// Use measured home and bay coordinates. The role assignments below are a
// deterministic structural fixture, with no hand-authored production placements.
function stations(world) {
  const home = world.home;
  return [{ id: home.id, label: home.name, at: [home.p[0], 0, home.p[1]], level: 0 },
    { id: 'test/bay', label: 'Test bay', at: [world.earth.bay.p[0], 0, world.earth.bay.p[1]], level: 0 }];
}

function provider(register) {
  const aliases = Object.create(null);
  for (const [name, role] of Object.entries(register.aliasOf)) {
    if (!aliases[role]) aliases[role] = [];
    aliases[role].push(name);
  }
  const roles = register.roles.filter(name => !Object.hasOwn(register.aliasOf, name));
  return function supply(world, sites, reverse = false) {
    const key = JSON.stringify([world.generatorId, world.seed, 'world', 1]);
    const id = role => JSON.stringify([key, 'entity', role, 0]);
    const rows = roles.map((name, i) => {
      const site = sites[i % 2], other = sites[1 - i % 2];
      const row = { role: name, entity: id(name), slot: 0, level: site.level, source: 'test/' + site.id,
        position: site.at, aliases: (aliases[name] ?? []).slice(), siteId: site.id,
        districtId: 'test/district', countyId: 'test/county', label: site.label,
        returnId: other.id, tags: ['control'], access: ['fixture'],
        placement: { instance: 'test/' + name, occupancy: 'control', pose: site.at },
        proof: { source: 'typed-test-provider', considered: [site.id, other.id], rejected: [other.id],
          arrival: 'test/in', use: 'test/only', departure: 'test/out' } };
      if (register.belongsTo[name]) row.parentId = id(register.belongsTo[name]);
      if (reverse) {
        row.aliases.reverse();
        row.proof.considered.reverse();
      }
      return row;
    });
    const [a, b] = sites;
    const metres = Math.hypot(...a.at.map((v, i) => v - b.at[i]));
    const link = { id: 'test/one', from: a.id, to: b.id, mode: 'structural-test', metres,
      seconds: metres / 1.4, bidirectional: true };
    return { seed: world.seed, generatorId: world.generatorId, manifest: reverse ? rows.reverse() : rows, links: [link] };
  };
}

test('the compact world register expands to the complete immutable role catalogue', () => {
  const full = roleRequirements(), compact = worldRequirements();
  const units = new Set(Object.entries(compact.targets).flatMap(([name, count]) =>
    Array.from({ length: count }, (_, index) => name + '-' + String(index + 1).padStart(4, '0'))));
  assert.equal(units.size, 9864);
  assert.equal(compact.roles.length, 762);
  assert.equal(Object.keys(compact.targets).length, 140);
  assert.equal(new Set(compact.manual).size, 4741);
  assert.ok(compact.manual.every(role => units.has(role)));
  const expanded = new Set([...units, ...compact.roles, ...Object.keys(compact.aliasOf)]);
  assert.deepEqual([...expanded].sort(), full.roles);
  assert.equal(expanded.size, 11597);
  assert.deepEqual(compact.belongsTo, full.belongsTo);
  assert.deepEqual(compact.aliasOf, full.aliasOf);
  assert.ok(Object.isFrozen(compact) && Object.values(compact).every(Object.isFrozen));
  assert.throws(() => compact.manual.splice(0, 1), TypeError);
});

test('generated positions retain separate alias progress and reject one-way returns after reload', () => {
  const supply = provider(roleRequirements());
  const receipts = [], bays = [];
  for (const seed of ['0', '00']) {
    const fresh = () => createWorld(seed, { cacheScale: 0.04 });
    const world = fresh(), sites = stations(world);
    const input = supply(world, sites);
    const original = structuredClone(input.links);
    const needs = sites.map(({ id }, index) => ({ siteId: id, returnId: sites[1 - index].id }));
    const oneWay = [{ ...original[0], bidirectional: false }];
    assert.throws(() => validateTransport(oneWay, needs), { code: 'missing_link', field: 'returnId' });
    assert.deepEqual(input.links, original);
    assert.throws(() => compileWorld(world), { code: 'missing_required_role', field: 'manifest' });
    const plan = compileWorld(input);
    const alias = planReceipt(plan, 'T010-0001');
    const canonical = planReceipt(plan, 'T011-0001');
    assert.equal(alias.entry.canonicalRole, 'T011-0001');
    assert.equal(alias.entry.id, canonical.entry.id);
    assert.notEqual(alias.progressKey, canonical.progressKey);
    assert.equal(alias.placements, 9580);
    assert.equal(alias.aliases, 2017);
    assert.equal(alias.parents, 912);
    assert.equal(alias.required, 11597);
    const reopened = fresh();
    const reversed = supply(reopened, stations(reopened), true);
    const restored = compileWorld(JSON.parse(JSON.stringify(reversed)));
    assert.deepEqual(planReceipt(restored, 'T010-0001'), alias);
    assert.deepEqual(planReceipt(restored, 'T011-0001'), canonical);
    assert.equal(alias.seed, seed);
    const bay = planReceipt(restored, input.manifest[1].role);
    assert.deepEqual(bay.entry.at, sites[1].at);
    bays.push(bay);
    receipts.push(alias);
  }
  assert.notEqual(receipts[0].entry.id, receipts[1].entry.id);
  assert.notEqual(receipts[0].progressKey, receipts[1].progressKey);
  // Both homes can share the local origin. The bay is a separate measured anchor.
  assert.notEqual(bays[0].entry.id, bays[1].entry.id);
  assert.notDeepEqual(bays[0].entry.at, bays[1].entry.at);
});
