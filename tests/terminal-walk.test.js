import test from 'node:test';
import assert from 'node:assert/strict';
import { World, extract, route, toOSM } from '../src/index.js';
import { facilitiesIn } from '../src/facilities.js';
import { centerBox, contains, dist, lerp, pad, segDist2 } from '../src/math.js';

for (const type of ['regional', 'international'])
  test(type + ' airport connects its terminal, platform and forecourt on foot', () => {
    const regional = type === 'regional',
      w = new World(regional ? 'Survey-fc3c2768' : 'Survey-60582809');
    const sites = regional ? facilitiesIn(w, [246000, -5500, 264000, 6000]) : w.startingFacilities();
    const site = sites.find(s => s.terminal);
    assert.equal(site.zone.tags['aerodrome:type'], type);
    const door = site.features.find(f => f.tags.entrance === 'main').p[0],
      bus = site.features.find(f => f.tags.bus === 'yes').p[0],
      paths = site.roads.filter(f => f.tags.highway === 'footway'),
      walks = paths.filter(f => !f.id.includes('/parking')),
      drop = walks.find(f => f.id.endsWith('/walk')).p.at(-1),
      loop = site.roads.find(f => f.id.endsWith('/forecourt'));
    assert.equal(loop.tags.oneway, 'yes');
    assert.ok(loop.p.some(p => dist(p, drop) < 0.001));
    assert.equal(walks.length, 2);
    assert.equal(paths.length, 4);
    assert.ok(walks.some(f => f.id.endsWith('/platform-walk')));
    assert.ok(
      Math.abs(Math.sqrt(Math.min(...loop.p.slice(1).map((p, i) => segDist2(bus, loop.p[i], p)))) - 4.6) < 0.001
    );
    const obstacles = site.features.filter(
      f => f.tags.building || f.tags.amenity === 'parking' || f.tags.aeroway === 'apron'
    );
    for (const walk of paths) {
      for (let i = 1; i < walk.p.length; i++) {
        const a = walk.p[i - 1],
          b = walk.p[i];
        for (let k = 1; k <= 100; k++)
          assert.ok(
            !obstacles.some(f => walk.id !== f.id + '/walk' && contains(lerp(a, b, k / 100), f.p)),
            walk.id
          );
      }
    }
    const opts = { maxSnap: 0.1, buffer: 160 };
    for (const q of [bus, drop]) {
      assert.ok(route(w, door, q, { ...opts, mode: 'walk' })?.metres > 0);
      assert.equal(route(w, door, q, opts), null);
    }
    assert.ok(route(w, bus, drop, { ...opts, mode: 'walk' })?.metres > 0);
    const full = w.query(pad(site.box, 10), 17).filter(f => f.id.startsWith(site.id + '/'));
    assert.equal(full.filter(f => f.tags.aeroway === 'gate').length, 9);
    for (const p of [door, bus]) {
      const crop = w.query(centerBox(p, 1), 17).filter(f => f.id.startsWith(site.id + '/'));
      assert.ok(crop.some(f => f.tags.highway === 'footway'));
      for (const f of crop)
        assert.deepEqual(
          f,
          full.find(g => g.id === f.id)
        );
    }
    const osm = toOSM(extract(w, centerBox(door, 120), { zoom: 17 })).split('\n');
    const ref = osm.find(s => s.includes('k="entrance" v="main"')).match(/<node id="(\d+)"/)[1];
    const shared = osm.filter(s => s.includes('<nd ref="' + ref + '"/>'));
    assert.ok(shared.some(s => s.includes('k="aeroway" v="terminal"')));
    assert.ok(shared.some(s => s.includes('k="highway" v="footway"')));
  });
