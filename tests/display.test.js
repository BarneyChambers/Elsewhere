import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/index.js';
import { centerBox, lerp } from '../src/math.js';
import { displayQuery, displayTransfer, visibleBuildings, buildingAt, streetMatches } from '../src/display.js';

test('transferred houses preserve all IDs, fields and geometry and reuse detached viewport data safely', () => {
  const world = new World('Halcyon'),
    bay = world.destinations()[1].p;
  for (const centre of [[0, 0], bay]) {
    for (const z of [14, 15, 16]) {
      const b = centerBox(centre, 460);
      const packet = displayQuery(world, b, z);
      const copy = structuredClone(packet, { transfer: displayTransfer(packet) });
      const unpacked = Array.from(visibleBuildings(copy.houses));
      const full = new Map(world.query(b, z, { display: true }).map(f => [f.id, f]));
      assert.equal(full.size, copy.fs.length + unpacked.length);
      for (const f of copy.fs.concat(unpacked)) assert.deepEqual(f, full.get(f.id));
      if (z === 16) {
        assert.equal(copy.houses, null);
        continue;
      }
      assert.ok(unpacked.length > 40);
      assert.equal(packet.houses.data.byteLength, 0);
      const repeated = displayQuery(world, b, z);
      assert.deepEqual(Array.from(visibleBuildings(repeated.houses)), unpacked);
      const home = unpacked.find(f => f.tags['addr:street'] && f.p.length === 4);
      const interior = lerp(home.p[0], home.p[2], 0.5);
      assert.equal(buildingAt(repeated.houses, interior).id, home.id);
      const matches = Array.from(streetMatches(copy.houses, name => name.endsWith(home.tags['addr:street'])));
      assert.ok(matches.some(f => f.id === home.id));
    }
  }
});

test('pan results agree with a cold display query and the preview cache stays bounded', () => {
  const w = new World('barney', { cacheScale: 0.045 });
  for (let n = 0; n < 9; n++) displayQuery(w, centerBox([n * 620, -822], 840), 14);
  const b = centerBox([4462, -795], 810);
  const old = displayQuery(w, b, 14);
  assert.ok(w.displayBlocks.bytes <= w.displayBlocks.max);
  w.clear();
  assert.equal(w.displayBlocks.bytes, 0);
  assert.equal(w.displayBlocks.map.size, 0);
  const fresh = displayQuery(w, b, 14);
  assert.deepEqual(old, fresh);
});
