import test from 'node:test';
import assert from 'node:assert/strict';
import { World, extract, toOSM, roadGraph, pathfind } from '../src/index.js';
import { metroLayout } from '../src/metro.js';
import { coastalPlaces } from '../src/coast.js';
import { dist, centerBox, contains, segDist2, bounds, pad } from '../src/math.js';
import { transport } from '../src/network.js';

function layout(seed, roadsFirst = false) {
  const w = new World(seed),
    bay = coastalPlaces(w).find(t => t.metro);
  if (roadsFirst) assert.ok(w.cityNetwork(bay, { roadsOnly: true }).every(f => f.tags.highway));
  return { w, bay, model: metroLayout(w, bay) };
}

test('unserved tails leave the street grid clear and keep surface stations', () => {
  for (const [seed, at, service] of [
    ['tidal-11', [142011.56, 298496.73], 'transit8.0'],
    ['barney', [54198, 289833], 'transit0.0'],
    ['Survey-951a746e', [-24343.07, 313786.3], 'transit0.0']
  ]) {
    const { w, bay, model } = layout(seed, true);
    const id = bay.id + '/metro/' + service;
    const rail = model.network.find(f => f.id === id);
    const stop = model.buffers.find(f => f.id === id + '/buffer1');
    assert.deepEqual(stop.p[0], rail.p.at(-1));
    assert.ok(dist(at, stop.p[0]) > 60, seed);
    const original = extract(w, centerBox(at, 28), { zoom: 18 }).features;
    assert.ok(!original.some(f => f.id.startsWith(id) || f.tags.railway === 'level_crossing'));
    const roads = w
      .query(centerBox(at, 850), 13, { roadsOnly: true })
      .filter(f => f.tags.highway === 'residential');
    const graph = roadGraph(roads);
    const candidates = roads.filter(f => f.p.some(p => dist(p, at) < 155));
    assert.ok(candidates.length >= 2, seed);
    const origin = candidates[0].p[0];
    assert.ok(
      roads.some(f => {
        const q = f.p.at(-1);
        return dist(q, origin) > 120 && pathfind(graph, origin, q, { maxSnap: 0.1 });
      }),
      seed
    );
    for (const f of model.stops.filter(f => f.tags.train)) {
      const track = model.network.find(g => f.id.startsWith(g.id + '/stop'));
      assert.ok(
        track.p.some(p => dist(p, f.p[0]) < 0.001),
        f.id
      );
    }
    // The control covers the reverse query order and the retained through
    // junctions in the original harbour approach.
    const again = layout(seed).model;
    assert.deepEqual(again.buffers, model.buffers);
    if (seed === 'Survey-951a746e')
      assert.ok(
        extract(w, centerBox([-59215, 329022], 25), { zoom: 14 }).features.some(
          f => f.tags.railway === 'level_crossing'
        )
      );
  }
});

test('rail terminals load only nearby routes and still clear the wider network', () => {
  for (const seed of ['tidal-11', 'Survey-951a746e', 'barney']) {
    const { w, model } = layout(seed);
    const nearby = w.routes.map.size;
    const all = transport(w, pad(bounds(model.ground.planning), 320));
    assert.ok(nearby * 2 < w.routes.map.size, seed);
    assert.ok(model.buffers.length);
    for (const end of model.buffers)
      for (const f of all) {
        if (f.tags.tunnel) continue;
        for (let i = 1; i < f.p.length; i++)
          assert.ok(segDist2(end.p[0], f.p[i - 1], f.p[i]) >= 12 ** 2, end.id + ' / ' + f.id);
      }
  }
});

test('a buffer stop is the terminal rail node, clear of buildings, park paths and traffic', () => {
  for (const [seed, suffix] of [
    ['tidal-11', 'transit8.0/buffer1'],
    ['tidal-8', 'transit4.2/buffer0'],
    ['Halcyon', 'transit4.0/buffer0']
  ]) {
    const { w, model } = layout(seed);
    // Where an acute crossing leaves no safe setback, retain the original track.
    if (seed === 'Halcyon') assert.ok(!model.buffers.some(f => f.id.endsWith('transit0.0/buffer0')));
    const end = model.buffers.find(f => f.id.endsWith(suffix));
    const p = end.p[0];
    const local = w.query(centerBox(p, 35), 17);
    assert.ok(!local.some(f => f.tags.building && contains(p, f.p)));
    for (const f of local)
      if (f.kind === 'line' && f.tags.highway)
        for (let i = 1; i < f.p.length; i++) assert.ok(segDist2(p, f.p[i - 1], f.p[i]) > 4 ** 2, f.id);
    assert.deepEqual(w.query(centerBox(p, 0.04), 15).find(f => f.id === end.id)?.p, end.p);
    const xml = toOSM(extract(w, centerBox(p, 30), { zoom: 17 })).split('\n');
    const marker = xml.find(s => s.includes('k="railway" v="buffer_stop"'));
    const node = marker.match(/<node id="(\d+)"/)[1];
    assert.equal(
      xml.filter(s => s.includes('<nd ref="' + node + '"/>') && s.includes('k="railway" v="rail"')).length,
      1
    );
  }
});
