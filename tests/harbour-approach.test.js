import test from 'node:test';
import assert from 'node:assert/strict';
import { World, extract, route } from '../src/index.js';
import { site } from '../src/network.js';
import { waterfront } from '../src/coast.js';
import { centerBox, dist, length, lerp, segDist2 } from '../src/math.js';

function checkAccess(seed, x, y, remaining) {
  const w = new World(seed),
    t = site(w, 0, x, y);
  const original = waterfront(w, t).find(f => f.id.endsWith('/access'));
  const [a, b] = original.p,
    box = centerBox(lerp(a, b, 0.5), 370);
  const overview = w.query(box, 11, { roadsOnly: true });
  const roads = w.query(box, 17);
  const fragments = roads.filter(f => f.id === original.id);
  assert.ok(Math.abs(fragments.reduce((s, f) => s + length(f.p), 0) - remaining) < 0.02);
  const owners = fs =>
    fs.filter(
      f =>
        f.kind === 'line' &&
        ['secondary', 'tertiary', 'residential'].includes(f.tags.highway) &&
        (f.id.includes('/spine/') || f.id.startsWith(original.id))
    );
  for (const fs of [overview, roads, extract(w, box, { zoom: 19 }).features]) {
    const ownersHere = owners(fs);
    for (let i = 0; i < 100; i++) {
      const p = lerp(a, b, (i + 0.5) / 100);
      const onLine = ownersHere.filter(f => f.p.some((q, k) => k && segDist2(p, f.p[k - 1], q) < 1e-6));
      assert.equal(onLine.length, 1, seed + ' @ ' + i);
    }
  }
  for (const mode of ['car', 'walk']) {
    const trip = route(w, a, b, { mode, buffer: 850, maxSnap: 0.3 });
    assert.ok(trip && Math.abs(trip.metres - dist(a, b)) < 0.05);
  }
  return roads;
}

test('the seafront uses the existing avenue in both directions with one pair of pavements', () => {
  const roads = checkAccess('Survey-6b2d9feb', -402, 76, 0);
  const corridor = roads.filter(f => f.id.includes('/spine/16/pavement'));
  const walks = corridor.filter(f => f.kind === 'line');
  const kerbs = corridor.filter(f => f.kind !== 'line');
  assert.ok(kerbs.length > 0);
  for (const k of kerbs) {
    assert.equal(k.kind, 'point');
    assert.equal(k.tags.kerb, 'lowered');
    assert.equal(k.tags.tactile_paving, 'yes');
    assert.ok(walks.some(walk => k.id.startsWith(walk.id + '/side/')));
  }
  assert.equal(walks.length, 2);
  assert.ok(!roads.some(f => f.id.includes('/waterfront/access')));
});
test('a partly shared approach retains its uncovered tail and joins the avenue', () => {
  checkAccess('coast-check-0', 352, -344, 86.37);
  checkAccess('coast-check-28', -270, -287, 224.22);
});
