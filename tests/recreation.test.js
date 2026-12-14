import test from 'node:test';
import assert from 'node:assert/strict';
import { World, route, extract, toOSM } from '../src/index.js';
import {
  centerBox,
  contains,
  dist,
  lerp,
  rectangle,
  unit,
  sub,
  centroid,
  key,
  segDist2,
  line
} from '../src/math.js';
import { corridorIndex, develop, zone } from '../src/blocks.js';

for (const [seed, site, base, sport, dx, dy, mx, my] of [
  ['Survey-ee2dc550', [16544348, 12397619], 'p2/3958/2966/b3n0xrn~ab', 'soccer', 100, 60, 3, 3],
  ['Survey-b236d04a', [12275953, 18197922], 'p1/782/1159/b1hpxmgc~abbab', 'basketball', 28, 15, 2, 2],
  ['Survey-e45cae7c', [214154, -169153], 'cape/2/bek80j2~abab', 'tennis', 23.77, 10.97, 5.5, 3.05],
  ['Survey-e45cae7c', [213784, -168467], 'cape/2/b1lxyd9n~bbbab', 'basketball', 28, 15, 2, 2]
])
  test(sport + ' fits its grounds and has a walk to the near touchline in ' + base, () => {
    const w = new World(seed),
      b = centerBox(site, 140),
      feature = part => fs.find(f => f.id === base + '/' + part);
    const fs = w.query(b, 18),
      ground = feature('use'),
      pitch = feature('main'),
      walk = feature('walk0');
    assert.equal(ground.tags.landuse, 'recreation_ground');
    assert.equal(pitch.tags.sport, sport);
    const [a, p, c] = pitch.p;
    assert.ok(Math.abs(dist(a, p) - dx) < 1e-5 && Math.abs(dist(p, c) - dy) < 1e-5);
    const clear = rectangle(centroid(pitch.p), unit(sub(p, a)), dx + 2 * mx, dy + 2 * my);
    for (const [i, pt] of clear.entries())
      for (let k = 0; k <= 10; k++) assert.ok(contains(lerp(pt, clear[(i + 1) % 4], k / 10), ground.p));
    for (let k = 0; k < 20; k++) assert.ok(!contains(lerp(...walk.p, k / 20), pitch.p));
    assert.ok(segDist2(walk.p.at(-1), a, p) < 1e-8);
    const opts = { buffer: 220, maxSnap: 0.15 };
    const trip = route(w, ...walk.p, { ...opts, mode: 'walk' });
    assert.ok(trip?.ways.includes(walk.id));
    assert.equal(route(w, ...walk.p, opts), null);
    const crop = new World(seed).query(centerBox(site, 2), 14);
    assert.deepEqual(crop.find(f => f.id === pitch.id)?.p, pitch.p);
    const ex = extract(w, b, { zoom: 18 });
    assert.ok(toOSM(ex).includes('k="sport" v="' + sport + '"'));
    const xmlWalk = ex.features.find(f => f.id === walk.id);
    assert.ok(xmlWalk.p.some(q => key(q) === key(walk.p.at(-1))));
  });
test('a long narrow recreation ground stays open without a compressed pitch', () => {
  const c = [0, 0],
    u = [1, 0],
    ps = rectangle(c, u, 250, 16);
  const site = {
    kind: 'pitch',
    id: 'narrow',
    s: 43,
    A: 4000,
    c,
    ps,
    axis: u,
    roads: ps.map((p, i) => line('side' + i, [p, ps[(i + 1) % 4]], { highway: 'residential' }))
  };
  assert.equal(zone(site, {}).tags.landuse, 'recreation_ground');
  const fs = develop(site, {}, corridorIndex(site.roads, centerBox(c, 150)));
  assert.ok(!fs.some(f => f.tags.leisure === 'pitch'));
  assert.ok(fs.some(f => f.tags.highway === 'footway'));
});
