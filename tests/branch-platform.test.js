import test from 'node:test';
import assert from 'node:assert/strict';
import { World, route, roadGraph, pathfind, extract, toOSM } from '../src/index.js';
import { coastalPlaces, coastBelt } from '../src/coast.js';
import { centerBox, dist, contains, overlaps, segDist2, intersection } from '../src/math.js';
import { sheets } from '../src/terrain.js';

for (const [seed, cape] of [
  ['Survey-2e9b09eb', 2],
  ['barney', 2],
  ['barney', 5]
]) {
  test('public approach to ' + seed + ' cape ' + cape + ' ends at a separate boarding point', () => {
    const w = new World(seed),
      town = coastalPlaces(w).find(t => t.id === 'cape/' + cape),
      id = town.id + '/halt';
    const b = centerBox(town.stop, 130),
      fs = w.query(b, 17);
    const station = fs.find(f => f.id === id),
      platform = fs.find(f => f.id === id + '/platform'),
      walk = fs.find(f => f.id === id + '/access');
    assert.deepEqual(station.p[0], town.stop);
    assert.equal(platform.tags.public_transport, 'platform');
    assert.equal(walk.tags.highway, 'footway');
    assert.deepEqual(walk.p.at(-1), platform.p[0]);
    assert.ok(Math.abs(dist(town.stop, platform.p[0]) - 5) < 0.001);
    for (const f of fs) {
      if (f.tags.building) assert.ok(!overlaps(walk.p, f.p), f.id);
      if (f.tags.railway === 'rail')
        for (let i = 1; i < f.p.length; i++) {
          assert.ok(!intersection(...walk.p, f.p[i - 1], f.p[i]));
          for (const p of walk.p) assert.ok(segDist2(p, f.p[i - 1], f.p[i]) >= 9);
        }
    }
    for (const f of sheets(w, b, 14, 'sea'))
      assert.ok(!overlaps(walk.p, f.p) || f.holes?.some(h => walk.p.every(p => contains(p, h))));
    const fresh = new World(seed);
    const result = fresh.nearby(town.stop, 'stations', { radius: 100 }).find(x => x.id === id);
    assert.deepEqual(result.p, platform.p[0]);
    assert.deepEqual(result.feature.p, station.p);
    const origin = seed === 'barney' ? town.p : [233527.99169, -218987.06707];
    const options = { mode: 'walk', buffer: 250, maxSnap: 0.5 };
    const leg = route(fresh, origin, result.p, options);
    assert.ok(leg && leg.ways.includes(walk.id) && leg.metres < 1000);
    if (seed !== 'barney') assert.ok(Math.abs(leg.metres - 356.16) < 0.1);
    assert.ok(!route(fresh, origin, result.p, { ...options, mode: 'drive' }));
    const crop = centerBox(result.p, 0.2);
    assert.deepEqual(new World(seed).query(crop, 13, { roadsOnly: true }).find(f => f.id === walk.id).p, walk.p);
    const ex = extract(w, b, { zoom: 18 });
    const g = roadGraph(ex.features, { mode: 'walk' });
    const last = pathfind(g, walk.p[0], result.p, { maxSnap: 0.1 });
    assert.deepEqual(last.ways, [walk.id]);
    assert.ok(!roadGraph(ex.features).edges.some(e => e.way === walk.id));
    const xml = toOSM(ex).split('\n'),
      node = xml.find(s => s.includes('k="railway" v="platform"')).match(/<node id="(\d+)"/)[1];
    const joined = xml.filter(s => s.includes('<nd ref="' + node + '"/>'));
    assert.ok(joined.some(s => s.includes('v="footway"')));
    assert.ok(!joined.some(s => s.includes('v="rail"')));
  });
}
test('a public crossing keeps its original walk and a private halt gets no passenger approach', () => {
  const w = new World('Survey-2e9b09eb'),
    sites = coastalPlaces(w);
  const served = sites.find(t => t.id === 'cape/1'),
    privateTown = sites.find(t => t.id === 'cape/2');
  w._belt = coastBelt(w).map(f => (f.id === 'cape/2/halt' ? { ...f, tags: { ...f.tags, access: 'private' } } : f));
  for (const t of [served, privateTown]) {
    const fs = w.query(centerBox(t.stop, 100), 17);
    if (t === privateTown) assert.ok(!fs.some(f => f.id.startsWith(t.id + '/halt/')));
    else {
      assert.ok(route(w, t.p, t.stop, { mode: 'walk', maxSnap: 0.5, buffer: 250 }));
      assert.equal(fs.filter(f => f.id === t.id + '/halt/platform').length, 1);
      assert.equal(fs.filter(f => f.id === t.id + '/halt/access').length, 1);
    }
  }
});

for (const [seed, i, count] of [
  ['Survey-68271ec3', 2, 2],
  ['Survey-2e9b09eb', 1, 2],
  ['Jolier', 0, 1]
]) {
  test('boarding stays off the carriageway and rails at ' + seed + ' cape ' + i, () => {
    const w = new World(seed),
      t = coastalPlaces(w).find(t => t.id === 'cape/' + i),
      id = t.id + '/halt';
    const box = centerBox(t.stop, 70),
      fs = w.query(box, 18),
      at = fs.find(f => f.id === id + '/platform').p[0],
      walk = fs.find(f => f.id === id + '/access');
    const gap = f => Math.sqrt(Math.min(...f.p.slice(1).map((q, j) => segDist2(at, f.p[j], q))));
    const rails = fs.filter(f => f.tags.railway === 'rail');
    assert.equal(rails.length, count);
    assert.ok(Math.abs(Math.min(...rails.map(gap)) - 5) < 0.01);
    for (const f of fs) {
      if (
        f.tags.highway &&
        f.kind === 'line' &&
        !['footway', 'path', 'steps', 'cycleway'].includes(f.tags.highway)
      )
        assert.ok(gap(f) > 5.49);
      if (f.tags.building) assert.ok(!overlaps(walk.p, f.p), f.id);
    }
    const options = { mode: 'walk', buffer: 300, maxSnap: 0.1 };
    for (const [a, b] of [
      [t.p, at],
      [at, t.p]
    ]) {
      const leg = route(w, a, b, options);
      assert.ok(leg?.ways.includes(walk.id));
      assert.ok(leg.metres < 1.2 * dist(a, b));
      assert.equal(route(w, a, b, { ...options, mode: 'drive' }), null);
    }
    for (const mode of ['drive', 'walk']) assert.ok(route(w, t.p, t.stop, { ...options, mode }));
    const fresh = new World(seed),
      r = fresh.nearby(at, 'stations', { radius: 0.1 }).find(f => f.id === id);
    assert.deepEqual(r.p, at);
    assert.deepEqual(r.feature.p[0], t.stop);
    assert.deepEqual(fresh.query(centerBox(at, 1), 17).find(f => f.id === id + '/platform').p[0], at);
    const xml = toOSM(extract(w, box)).split('\n');
    for (const tag of ['station', 'level_crossing', 'platform'])
      assert.ok(xml.some(s => s.includes('k="railway" v="' + tag + '"')));
    const node = xml.find(s => s.includes('k="railway" v="platform"')).match(/<node id="(\d+)"/)[1];
    assert.ok(xml.some(s => s.includes('k="highway" v="footway"') && s.includes('<nd ref="' + node + '"/>')));
  });
}
