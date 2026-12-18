import test from 'node:test';
import assert from 'node:assert/strict';
import { World, extract, toOSM, route, roadGraph, pathfind, roadWidth } from '../src/index.js';
import { site, transport } from '../src/network.js';
import { planTown } from '../src/city.js';
import { dist, centerBox, overlaps, segDist2, intersection, polygon, rectangle } from '../src/math.js';

for (const [seed, i, j] of [
  ['Survey-278a9113', -283, 172],
  ['Survey-e2aaec5f', 117, 67],
  ['Audit-e769f05f', -2, 4]
]) {
  test(seed + ' passengers can walk to a boarding point beside the mainline', () => {
    const w = new World(seed),
      town = site(w, 0, i, j),
      id = town.id + '/station',
      s = town.stop;
    const b = centerBox(s, 150),
      fs = w.query(b, 19),
      station = fs.find(f => f.id === id),
      platform = fs.find(f => f.id === id + '/platform'),
      walk = fs.find(f => f.id === id + '/access');
    assert.deepEqual(station.p[0], s);
    assert.equal(platform.tags.railway, 'platform');
    assert.equal(platform.tags.train, 'yes');
    assert.equal(platform.tags.bus, undefined);
    assert.equal(platform.tags.public_transport, 'platform');
    const p = platform.p[0];
    if (seed === 'Audit-e769f05f') {
      // A five-metre lateral offset at this crossing used to put the
      // boarding point 67 cm inside the trunk road. Walk sixteen metres
      // along the track first and retain the same five-metre setback.
      const trunk = fs.find(f => f.id === 'p0/-2/3~p0/-2/4:209');
      const gap = (f,q) => Math.sqrt(Math.min(...f.p.slice(1).map((b,i) => segDist2(q,f.p[i],b))));
      const old = [-111172.45856553265,201529.1481941433];
      assert.ok(gap(trunk,old) < roadWidth(trunk.tags)/2);
      assert.ok(gap(trunk,p) > roadWidth(trunk.tags)/2 + 1.75);
      assert.ok(Math.abs(dist(s,p) - Math.hypot(16,5)) < 0.001);
      assert.ok(fs.some(f => f.tags.railway === 'rail' && Math.abs(gap(f,p)-5) < 0.001));
    } else assert.ok(Math.abs(dist(s, p) - 5) < 0.001);
    assert.equal(walk.tags.highway, 'footway');
    assert.deepEqual(walk.p.at(-1), p);
    for (const f of fs) {
      if (f.tags.building) assert.ok(!overlaps(walk.p, f.p), f.id);
      if (f.tags.railway !== 'rail') continue;
      for (let k = 1; k < f.p.length; k++) {
        const a = f.p[k - 1],
          c = f.p[k];
        assert.ok(!intersection(...walk.p, a, c));
        for (const q of walk.p) assert.ok(segDist2(q, a, c) >= 9);
      }
    }
    const origin = town.form === 'radial' ? town.rim[0] : town.p;
    const trip = route(w, origin, station.p[0], { mode: 'walk', buffer: 550, maxSnap: 10 });
    assert.ok(trip);
    // At a crossing the nearest sidewalk can be even closer to the
    // station marker. The search result leads to the exact boarding point.
    if (seed === 'Survey-278a9113') assert.ok(trip.ways.includes(walk.id));
    const fresh = new World(seed),
      result = fresh.nearby(p, 'station', { radius: 0.1 });
    assert.equal(result[0]?.id, id);
    assert.deepEqual(result[0].p, p);
    assert.deepEqual(result[0].feature.p, station.p);
    const boarding = route(w, origin, result[0].p, { mode: 'walk', buffer: 550, maxSnap: 0.1 });
    assert.ok(boarding?.ways.includes(walk.id));
    assert.deepEqual(
      fresh.query(centerBox(p, 0.2), 13, { roadsOnly: true }).find(f => f.id === walk.id),
      walk
    );
    const ex = extract(w, b),
      graph = roadGraph(ex.features, { mode: 'walk' });
    const leg = pathfind(graph, walk.p[0], p, { maxSnap: 0.01 });
    assert.ok(leg?.ways.includes(walk.id));
    assert.ok(!roadGraph(ex.features).edges.some(e => e.way === walk.id));
    const xml = toOSM(ex).split('\n');
    const node = xml.find(row => row.includes('k="railway" v="platform"')).match(/<node id="(\d+)"/)[1];
    const joined = xml.filter(row => row.includes('<nd ref="' + node + '"/>'));
    assert.ok(joined.some(row => row.includes('k="highway" v="footway"')));
    assert.ok(!joined.some(row => row.includes('k="railway" v="rail"')));
  });
}
test('a platform minimises the complete walk when the nearer street reconnects far outside the station district', () => {
  const w = new World('Audit-e0328f93'),
    town = site(w, 0, 2, -3);
  // The 35.6 m western link needed 2,241 m from town. Five more metres
  // of paving on the eastern side avoid a long walk to a distant crossing.
  const mouth = [89834.40679024803, -163240.9329584393];
  const walk = w.query(centerBox(mouth, 0.3), 17).find(f => f.id === town.id + '/station/access');
  assert.ok(dist(walk.p[0], [89864.60874832507, -163267.82454387465]) < 0.001);
  assert.ok(dist(walk.p.at(-1), mouth) < 0.001);
  const trip = route(w, town.p, mouth, { mode: 'walk', buffer: 600, maxSnap: 0.1 });
  assert.ok(trip?.ways.includes(walk.id));
  assert.ok(trip.metres < 1.5 * dist(town.p, town.stop));
  assert.ok(dist(...walk.p) < 45);
  const wider = new World(w.seed).query(centerBox(town.p, 1350), 15);
  assert.deepEqual(wider.find(f => f.id === walk.id)?.p, walk.p);
});

test('an obstructed mainline stop gets no route through a pond', () => {
  const w = new World('Survey-278a9113'),
    town = site(w, 0, -283, 172),
    roads = transport(w, centerBox(town.p, 6000)),
    water = polygon('pond', rectangle(town.stop, [1, 0], 36, 36), { natural: 'water' }, { surface: 'basin' });
  const result = planTown(w, town, roads, [water]);
  const stop = result.extra.find(f => f.id === town.id + '/station');
  assert.equal(stop.railStop.blocked,'blocked station walk');
  assert.equal(stop.railStop.platforms.length,0);
  assert.ok(!result.platform);
  assert.ok(!result.plan.some(f => f.id === town.id + '/station/access'));
});
