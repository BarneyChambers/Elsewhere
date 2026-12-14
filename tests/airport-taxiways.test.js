import test from 'node:test';
import assert from 'node:assert/strict';
import { World, extract } from '../src/index.js';
import { facilitiesIn } from '../src/facilities.js';
import { key, pad, segDist2 } from '../src/math.js';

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
    const ways = f => f.kind === 'line' && f.tags.aeroway && f.id.startsWith(airport.id + '/');
    assertDistinct(airport.features.filter(ways));
    const exported = extract(w, pad(airport.box, 10), { zoom: 16 }).features.filter(ways);
    assertDistinct(exported);
    assertReachable(exported, runways);
  }
});
