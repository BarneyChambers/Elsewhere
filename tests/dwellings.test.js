import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as atlas from '../src/index.js';
import { centerBox } from '../src/math.js';
import { displayQuery, visibleBuildings } from '../src/display.js';
import { studyParcel } from '../tools/fabric-lab.mjs';

test('each inhabited lot retains its household requirements through compact map transport and regeneration', () => {
  const area = centerBox([363, -407], 195), source = new atlas.World('Unbound');
  const lots = source.query(area, 19).filter(f => f.tags['elsewhere:dwelling']);
  assert(lots.length > 12, 'no household records on the real street');
  const packet = displayQuery(new atlas.World('Unbound'), area, 15);
  const map = new Map([...visibleBuildings(packet.houses), ...packet.fs].map(f => [f.id, f]));
  const households = new Set();
  let neighbours = 0;
  for (const f of lots) {
    const base = atlas.householdBrief(f.tags);
    assert.deepEqual(atlas.householdBrief(map.get(f.id).tags), base);
    assert(base.people > 0 && base.year <= 2025);
    households.add(base.seed);
    if (Number(f.tags['building:levels']) > 1) {
      const above = atlas.householdBrief(f.tags, 1);
      assert.equal(above.riser, base.riser);
      assert.equal(above.year, base.year);
      assert.notEqual(above.seed, base.seed);
      neighbours++;
    }
  }
  assert(neighbours && households.size > lots.length * .95);
  const ger = studyParcel(104);
  assert.equal(atlas.householdBrief(ger.f.tags).craft, 'felt');
  assert.throws(() => atlas.householdBrief({'elsewhere:dwelling': '99/0/0'}), /Unsupported/);
});

test('offices and converted properties share the floor service contract with homes', () => {
  for (const use of ['commercial', 'retail', 'apartments']) {
    const { f } = studyParcel(77, { use, levels: 4 });
    const brief = atlas.householdBrief(f.tags);
    assert.equal(brief.use, use);
    for (const level of [1, 2, 3]) {
      const next = atlas.householdBrief(f.tags, level);
      assert.equal(next.riser, brief.riser);
      assert.equal(next.year, brief.year);
      assert.notEqual(next.seed, brief.seed);
    }
  }
});
