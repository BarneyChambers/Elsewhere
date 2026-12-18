import test from 'node:test';
import assert from 'node:assert/strict';
import { World, extract, toOSM } from '../src/index.js';
import { facilitiesIn } from '../src/facilities.js';
import { key, pad, segDist2, centerBox, contains, dist, lerp, intersection } from '../src/math.js';

function assertDistinct(ways) {
  // One shared strip can have different intermediate vertices on its two names.
  const segments = [];
  for (const { id, p, tags } of ways) {
    if (tags.aeroway !== 'taxiway') continue;
    assert.ok(tags.ref);
    for (let i = 1; i < p.length; i++) {
      const a = p[i - 1],
        b = p[i];
      for (const { a: c, b: d, id: other } of segments) {
        const shared = [a, b, c, d].filter(q => segDist2(q, a, b) < 1e-6 && segDist2(q, c, d) < 1e-6);
        assert.ok(new Set(shared.map(q => key(q))).size <= 1, id + ' overlaps ' + other);
      }
      segments.push({ a, b, id });
    }
  }
}

function assertReachable(ways, runways) {
  assert.equal(ways.filter(f => f.tags.aeroway === 'parking_position').length, 9);
  assert.equal(ways.filter(f => f.tags.aeroway === 'runway').length, runways);
  const apron = ways.find(f => f.tags.ref === 'P');
  const reached = new Set(apron.p.map(p => key(p)));
  const pending = new Set(ways);
  for (let last = -1; last !== pending.size; ) {
    last = pending.size;
    for (const f of pending)
      if (f.p.some(p => reached.has(key(p)))) {
        for (const p of f.p) reached.add(key(p));
        pending.delete(f);
      }
  }
  assert.deepEqual(
    [...pending].map(f => f.id),
    []
  );
}

test('each taxiway occupies its own strip and every stand and runway connects to the apron', () => {
  for (const runways of [1, 2]) {
    const w = new World(runways === 2 ? 'Survey-60582809' : 'Survey-fc3c2768');
    const bank = runways === 2 ? w.startingFacilities() : facilitiesIn(w, [246000, -5500, 264000, 6000]);
    const airport = bank.find(f => f.terminal);
    const ways = f => f.kind === 'line' && !f.boardingPath && f.tags.aeroway && f.id.startsWith(airport.id + '/');
    assertDistinct(airport.features.filter(ways));
    const exported = extract(w, pad(airport.box, 10), { zoom: 16 }).features.filter(ways);
    assertDistinct(exported);
    assertReachable(exported, runways);
  }
});

for (const [seed, runways] of [
  ['Survey-537bb8c4', 2],
  ['Survey-60582809', 2],
  ['Survey-fc3c2768', 1]
]) {
  test('taxiway P reaches six hangar thresholds on a paved apron in ' + seed, () => {
    const w = new World(seed);
    const bank = runways === 2 ? w.startingFacilities() : facilitiesIn(w, [246000, -5500, 264000, 6000]);
    const site = bank.find(f => f.terminal);
    const data = extract(w, pad(site.box, 10), { zoom: 19 });
    const xml = toOSM(data).split('\n');
    const raw = site.features;
    const apron = raw.find(f => f.tags.aeroway === 'apron');
    assert.ok(apron.p.every(q => contains(q, site.zone.p)));
    const buildings = raw.filter(f => f.tags.building);
    const ways = f => f.kind === 'line' && !f.boardingPath && f.tags.aeroway && f.id.startsWith(site.id + '/');
    for (const fs of [raw, data.features]) {
      assertDistinct(fs.filter(ways));
      assertReachable(fs.filter(ways), runways);
    }
    for (let i = 0; i < 6; i++) {
      const id = site.id + '/hangar' + i;
      const approach = raw.find(f => f.id === site.id + '/taxi/hangar' + i);
      assert.equal(approach.tags.aeroway, 'taxiway');
      assert.equal(approach.tags.access, 'private');
      const [start, q] = approach.p;
      assert.ok(raw.find(f => f.tags.ref === 'P').p.some(p => dist(p, start) < 1e-5));
      const n = Math.ceil(dist(start, q));
      for (let k = 0; k < n; k++) {
        const p = lerp(start, q, k / n);
        assert.ok(contains(p, apron.p));
        assert.ok(buildings.every(f => !contains(p, f.p)));
      }
      assert.ok(site.roads.every(f => f.p.every((p, j) => !j || !intersection(start, q, f.p[j - 1], p))));
      const crop = centerBox(q, 3);
      for (const fs of [raw, data.features, w.query(crop, 13), extract(w, crop, { zoom: 13 }).features]) {
        const door = fs.find(f => f.id === id + '/airside');
        assert.equal(door.tags.door, 'sliding');
        assert.deepEqual(door.p[0], q);
        assert.deepEqual(fs.find(f => f.id === approach.id).p.at(-1), q);
        assert.ok(fs.find(f => f.id === id).p.some(p => dist(p, q) < 1e-5));
      }
      const line = xml.find(
        s => s.includes('k="ref" v="' + approach.tags.ref + '"') && s.includes('k="aeroway" v="taxiway"')
      );
      const ref = Array.from(line.matchAll(/<nd ref="(\d+)"/g)).at(-1)[1];
      assert.ok(xml.some(s => s.includes('<nd ref="' + ref + '"/>') && s.includes('k="building" v="hangar"')));
    }
  });
}
