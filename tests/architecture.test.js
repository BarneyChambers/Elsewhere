import test from 'node:test';
import assert from 'node:assert/strict';
import { architectureAt, World, extract, toOSM } from '../src/index.js';
import { regionalHouse, regionalPlans } from '../src/architecture.js';
import { displayQuery, visibleBuildings } from '../src/display.js';
import { area, centerBox, contains, segDist2, intersection } from '../src/math.js';

const samples = [
  ['Audit-138bdcf2', [104, 3916], 'rows', 'brick'],
  ['Unbound', [363, -407], 'timber', 'wood'],
  ['Audit-20f2b1f8', [-116080.44, 285968.96], 'stone', 'stone'],
  ['Audit-ce088572', [3180, -3744], 'courts', 'plaster'],
  ['Survey-a4d32b22', [242, -407], 'villas', 'plaster'],
  ['Audit-b746f504', [-135891.56, 331090.53], 'verandas', 'wood']
];
const wall = (p, ring) => Math.min(...ring.map((a, i) => segDist2(p, a, ring[(i + 1) % ring.length]))) < 1e-8;
test('regional construction follows climate and local development independently of language', () => {
  for (const [seed, p, type] of samples) {
    const w = new World(seed);
    assert.equal(architectureAt(w, ...p), type);
    for (const l of [0, 4, 9, 15])
      assert.equal(regionalPlans(w, { s: w.s, l, p }, { c: p, layout: 'historic' }).type, type);
  }
  const w = new World('barney');
  let same = 0;
  const kinds = new Set();
  for (let i = 0; i < 300; i++) {
    const x = Math.sin(i * 173.89) * 3600000,
      y = Math.cos(i * 91.74) * 5700000;
    const type = architectureAt(w, x, y);
    kinds.add(type);
    if (architectureAt(w, x + 500, y - 700) === type) same++;
  }
  assert.equal(kinds.size, 6);
  assert.ok(same > 265);
});

test('each tradition changes the plan inside the original lot without moving doors or occupants', () => {
  const original = [
    [-6, 0],
    [6, 0],
    [6, 16],
    [-6, 16]
  ];
  const families = new Set();
  for (const [, , type] of samples) {
    let changed = 0;
    const forms = [];
    for (let s = 0; s < 128; s++) {
      const ring = regionalHouse({ type }, s, [0, 0], [1, 0], [0, 1], 12, 16, false, original);
      assert.ok(wall([0, 0], ring) && contains([0, 5.76], ring));
      assert.ok(area(ring) > 80 && area(ring) <= 192);
      assert.ok(ring.every(([x, y]) => Math.abs(x) <= 6 && y >= 0 && y <= 16));
      for (let i = 0; i < ring.length; i++)
        for (let j = i + 2; j < ring.length; j++) {
          if (!i && j === ring.length - 1) continue;
          assert.ok(!intersection(ring[i], ring[(i + 1) % ring.length], ring[j], ring[(j + 1) % ring.length]));
        }
      if (original !== ring) changed++;
      forms.push(area(ring).toFixed(1));
    }
    assert.ok(changed > 90);
    families.add(forms.join(','));
  }
  assert.equal(families.size, 6);
});

test('close crops, compact maps and exports agree on regional outlines and roof materials', () => {
  let doors = 0,
    shops = 0,
    checked = 0;
  for (const [seed, p, type, common] of samples) {
    const w = new World(seed),
      b = centerBox(p, 200, 152);
    const scene = w.query(b, 18),
      all = new Map(scene.map(f => [f.id, f]));
    const batch = displayQuery(w, b, 15);
    const packed = new Map([...visibleBuildings(batch.houses), ...batch.fs].map(f => [f.id, f]));
    let n = 0,
      local = 0;
    for (const f of scene) {
      if (!f.tags['roof:material'] || !f.id.includes('/lot')) continue;
      assert.deepEqual(packed.get(f.id)?.p, f.p);
      assert.deepEqual(packed.get(f.id)?.tags, f.tags);
      if (f.tags['building:material'] === common) local++;
      n++;
      const door = all.get(f.id + '/door'),
        business = all.get(f.id + '/business');
      if (door) {
        doors++;
        assert.ok(wall(door.p[0], f.p));
      }
      if (business) {
        shops++;
        assert.ok(contains(business.p[0], f.p) && !f.holes?.some(r => contains(business.p[0], r)));
      }
    }
    assert.ok(n >= 20 && local / n > 0.4, type + ' ' + local + '/' + n);
    checked += n;
    const xml = toOSM(extract(w, b, { zoom: 18 }));
    assert.ok(xml.includes('k="building:material" v="' + common + '"'));
    assert.match(xml, /k="roof:material" v="(roof_tiles|slate|metal|concrete)"/);
  }
  assert.ok(checked > 500 && doors > 230 && shops > 20);
});
