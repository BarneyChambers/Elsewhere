import test from 'node:test';
import assert from 'node:assert/strict';
import { World, extract, pathfind, roadGraph, toGeoJSON, toOSM } from '../src/index.js';
import { facilitiesIn } from '../src/facilities.js';
import { centerBox, contains, dist, intersection, lerp, pad, segDist2 } from '../src/math.js';

function checkClear(site, way) {
  const obstacles = site.features.filter(
    f => f.tags.building || f.tags.amenity === 'parking' || f.tags.aeroway === 'apron'
  );
  const flights = site.features.filter(f => f.kind === 'line' && f.tags.aeroway);
  for (let i = 1; i < way.p.length; i++) {
    const a = way.p[i - 1],
      b = way.p[i],
      n = Math.ceil(dist(a, b) / 3);
    for (const f of flights)
      for (let j = 1; j < f.p.length; j++) assert.ok(!intersection(a, b, f.p[j - 1], f.p[j]), f.id);
    for (let j = 0; j <= n; j++) {
      const p = lerp(a, b, j / n);
      assert.ok(contains(p, site.zone.p));
      for (const f of obstacles) {
        const own = way.id === f.id + '/drive';
        if (own && j === n) continue;
        assert.ok(!contains(p, f.p), f.id);
        if (!own)
          assert.ok(
            f.p.every((q, k) => segDist2(p, q, f.p[(k + 1) % f.p.length]) > 5 ** 2),
            f.id
          );
      }
    }
  }
}

for (const [seed, type] of [
  ['Survey-60582809', 'international'],
  ['Survey-fc3c2768', 'regional']
]) {
  test(type + ' hangars connect to private service roads behind the apron', () => {
    const w = new World(seed);
    const sites = type === 'regional' ? facilitiesIn(w, [246000, -5500, 264000, 6000]) : w.startingFacilities();
    const site = sites.find(f => f.terminal);
    assert.equal(site.zone.tags['aerodrome:type'], type);
    const hangars = site.features.filter(f => f.tags.building === 'hangar');
    const roads = site.roads.filter(f => f.tags.access === 'private');
    const loop = site.roads.find(f => f.id.endsWith('/forecourt'));
    const lanes = roads.filter(f => !f.tags.service);
    assert.equal(hangars.length, 6);
    assert.equal(roads.length, 8);
    assert.equal(lanes.length, 2);
    for (const lane of lanes) assert.ok(loop.p.some(p => dist(p, lane.p[0]) < 0.001));
    for (const f of roads) {
      assert.equal(f.tags.highway, 'service');
      checkClear(site, f);
    }
    const box = pad(site.box, 10);
    const serviceWays = z => w.query(box, z).filter(f => f.tags.highway && f.id.startsWith(site.id + '/hangar'));
    assert.equal(serviceWays(12).length, 0);
    assert.equal(serviceWays(13).length, roads.length);
    const data = extract(w, box, { zoom: 16 });
    const access = data.features.filter(
      f => f.kind === 'line' && f.tags.highway && f.id.startsWith(site.id + '/')
    );
    const geo = new Map(toGeoJSON(data).features.map(f => [f.id, f.properties]));
    for (const f of roads) assert.equal(geo.get(f.id)?.access, 'private');
    const xml = toOSM(data).split('\n');
    const doors = xml.filter(s => s.includes('k="entrance" v="service"'));
    assert.equal(doors.length, 6);
    for (const d of doors) {
      const id = d.match(/<node id="(\d+)"/)[1];
      const shared = xml.filter(s => s.includes('<nd ref="' + id + '"/>'));
      assert.ok(shared.some(s => s.includes('k="building" v="hangar"')));
      assert.ok(shared.some(s => s.includes('k="service" v="driveway"') && s.includes('k="access" v="private"')));
    }
    // Exercise the physical junctions separately from public access rules.
    const staff = roadGraph(access.map(f => ({ ...f, tags: { ...f.tags, access: 'yes' } })));
    const drive = roadGraph(access),
      walk = roadGraph(access, { mode: 'walk' });
    const start = loop.p[0],
      opts = { maxSnap: 0.1 };
    for (const h of hangars) {
      const door = site.features.find(f => f.id === h.id + '/door');
      const q = door.p[0];
      const spur = roads.find(f => f.id === h.id + '/drive');
      assert.deepEqual(spur.p.at(-1), q);
      assert.ok(h.p.some(p => dist(p, q) < 0.001) && door.tags.access === 'private');
      const crop = w.query(centerBox(q, 0.1), 16);
      for (const f of [spur, h, door]) assert.deepEqual(crop.find(g => g.id === f.id)?.p, f.p);
      for (const [a, b] of [
        [start, q],
        [q, start]
      ]) {
        const trip = pathfind(staff, a, b, opts);
        assert.ok(trip?.ways.includes(loop.id) && trip.ways.includes(spur.id));
        assert.ok(trip.ways.some(id => lanes.some(f => f.id === id)));
        for (const publicGraph of [drive, walk]) assert.equal(pathfind(publicGraph, a, b, opts), null);
      }
    }
    for (const aisle of site.roads.filter(f => f.tags.service === 'parking_aisle'))
      assert.ok(pathfind(drive, start, aisle.p.at(-1), opts));
  });
}
