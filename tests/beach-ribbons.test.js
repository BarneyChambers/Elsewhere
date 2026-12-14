import test from 'node:test';
import assert from 'node:assert/strict';
import { World, extract, route, toOSM } from '../src/index.js';
import {
  centerBox,
  hits,
  area,
  along,
  intersection,
  contains,
  pad,
  ringsIntersect,
  segDist2
} from '../src/math.js';
import { booleanRings, ringExterior } from '../src/geometry.js';
import { sheets } from '../src/terrain.js';

function verify(w, fs) {
  const sand = fs.filter(g => g.tags.natural === 'beach');
  assert.ok(sand.length);
  for (const f of sand) {
    const wet = sheets(w, pad(f.box, 30), 14, 'sea').map(ringExterior);
    assert.equal(booleanRings(ringExterior(f), wet, 'intersect').length, 0, f.id);
    for (const g of fs.filter(g => hits(g.box, f.box))) {
      if (g.tags.building && ringsIntersect(g.p, f.p))
        assert.equal(booleanRings(ringExterior(f), [ringExterior(g)], 'intersect').length, 0, g.id);
      if (g.kind === 'line' && g.tags.highway)
        for (let i = 1; i < g.p.length; i++) {
          const a = g.p[i - 1],
            b = g.p[i];
          assert.ok(!contains(a, f.p) || f.holes?.some(h => contains(a, h)), g.id);
          assert.ok(!f.p.some((q, k) => intersection(f.p.at(k - 1), q, a, b)), g.id);
        }
    }
  }
  return sand;
}
test('the cove beside pier 1 has a dry beach and keeps its apartments and landing', () => {
  const seed = 'Survey-4c6ed165',
    w = new World(seed),
    c = [13210248, 7304909];
  const fs = w.query(centerBox(c, 760), 18);
  const sand = verify(w, fs);
  const f = sand.find(g => g.id.endsWith('/waterfront/sand3'));
  assert.ok(f && Math.abs(area(f.p)) > 500);
  const home = fs.find(g => g.id.endsWith('/b11d97af~abababba/lot0-6'));
  assert.equal(home.tags['building:levels'], '6');
  const walk = fs.find(g => g.id.endsWith('/waterfront/landing1')),
    pier = fs.find(g => g.id.endsWith('/waterfront/pier1'));
  const trip = route(w, walk.p[0], along(pier.p, 50), { mode: 'walk', maxSnap: 0.1, buffer: 500 });
  assert.ok(Math.abs(trip.metres - 83.14) < 0.1);
  const b = centerBox(f.p[0], 80);
  assert.deepEqual(
    new World(seed).query(b, 11, { display: true }).find(g => g.id === f.id),
    f
  );
  const xml = toOSM(extract(w, b));
  assert.match(xml, /k="natural" v="beach"/);
});
test('headland beaches leave dry space outside developed frontages at both towns', () => {
  const w = new World('Survey-b9ff7355'),
    c = [345637, -3683];
  const fs = w.query(centerBox(c, 3700), 17),
    sand = verify(w, fs);
  for (const id of ['cape/1/', 'cape/2/']) {
    const parts = sand.filter(f => f.id.startsWith(id));
    assert.ok(parts.reduce((n, g) => n + Math.abs(area(g.p)), 0) > 8000);
    // The first beach still encloses development. On the second, the
    // former island in the sand is now joined to the street by its own
    // walk. Test both geometries and the actual destination of that walk.
    if (id === 'cape/1/') assert.ok(parts.some(f => f.holes?.length));
  }
  const lot = 'cape/2/b1ilegzj~abbaab/lot7-3';
  const store = fs.find(f => f.id === lot),
    walk = fs.find(f => f.id === lot + '/access');
  assert.equal(store.tags.building, 'retail');
  assert.equal(walk.tags.highway, 'footway');
  const [gate, wall] = walk.p;
  assert.ok(store.p.some((a, i) => segDist2(wall, store.p.at(i - 1), a) < 0.001 ** 2));
  assert.ok(
    fs.some(
      f =>
        f.tags.highway &&
        !f.tags.access &&
        f.tags.name === store.tags['addr:street'] &&
        f.p.some((a, i) => i && segDist2(gate, f.p[i - 1], a) < 0.001 ** 2)
    )
  );
  assert.ok(fs.some(g => g.id.endsWith('b1ilegzj~abbaab/lot3-0')));
  assert.ok(fs.some(g => g.id.includes('/waterfront/promenade') && g.tags.highway));
});
