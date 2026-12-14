import assert from 'node:assert/strict';
import test from 'node:test';
import { World, extract, toOSM, route } from '../src/index.js';
import { centerBox, dist, intersection, segDist2, key, hits } from '../src/math.js';
import { coastalPlaces, coastBelt } from '../src/coast.js';
import { segments } from '../src/topology.js';

function separation(p, rails) {
  let nearest = Infinity;
  for (let i = 1; i < p.length; i++) {
    const a = p[i - 1],
      b = p[i];
    for (const g of rails) {
      if (intersection(a, b, g.a, g.b)) return 0;
      nearest = Math.min(
        nearest,
        segDist2(g.a, a, b),
        segDist2(g.b, a, b),
        segDist2(a, g.a, g.b),
        segDist2(b, g.a, g.b)
      );
    }
  }
  return Math.sqrt(nearest);
}
const seed = 'Survey-e45cae7c';

test('Woodfield keeps a single public crossing between the two Brierwick Line approaches', () => {
  const w = new World(seed),
    site = coastalPlaces(w).find(t => t.id === 'cape/2');
  const b = centerBox(site.stop, 680),
    fs = w.query(b, 18),
    track = coastBelt(w).filter(f => f.tags.railway === 'rail' && hits(f.box, b));
  const rails = segments(track, 160, b).all;
  assert.equal(track.length, 2);
  assert.ok(track.every(f => f.p.some(p => key(p) === key(site.stop))));
  const grove = fs.find(f => f.id === 'cape/2/spine/2');
  assert.equal(grove.tags.name, 'Grove Road');
  assert.ok(separation(grove.p, rails) > 16);
  const homes = fs.filter(f => f.tags.building && f.tags['addr:street'] === grove.tags.name);
  assert.ok(homes.length > 100);
  assert.equal(new Set(homes.map(f => f.tags['addr:housenumber'])).size, homes.length);
  for (const home of homes) assert.ok(separation([...home.p, home.p[0]], rails) >= 8, home.id);
  const crop = centerBox(site.stop, 10),
    ex = extract(w, crop, { zoom: 18 });
  const cross = ex.features.filter(f => f.tags.railway === 'level_crossing');
  assert.equal(cross.length, 1);
  assert.equal(key(cross[0].p[0]), key(site.stop));
  const xml = toOSM(ex).split('\n');
  const node = tag => xml.find(t => t.includes('k="railway" v="' + tag + '"')).match(/<node id="(\d+)"/)[1];
  const id = node('level_crossing');
  assert.notEqual(id, node('station'));
  const ways = xml.filter(t => t.includes('<nd ref="' + id + '"/>'));
  assert.equal(ways.filter(t => t.includes('k="railway" v="rail"')).length, 2);
  assert.ok(ways.some(t => t.includes('v="Bridge Road"')));
  const landing =
    fs.find(f => f.id === 'cape/2/waterfront/landing0') ||
    w.townPlan(site).shore.find(f => f.id === 'cape/2/waterfront/landing0');
  const trip = route(new World(seed), site.stop, landing.p[0], { mode: 'walk', maxSnap: 0.5, buffer: 250 });
  assert.ok(
    trip?.metres < 900 &&
      trip.ways.includes('cape/2/spine/6') &&
      trip.ways.includes('cape/2/waterfront/promenade0')
  );
  const support = grove.p.find(p => dist(p, site.stop) < 50);
  for (const z of [13, 17]) {
    const tiny = new World(seed).query(centerBox(support, 1), z, { roadsOnly: true });
    assert.deepEqual(tiny.find(f => f.id === grove.id).p, grove.p);
  }
});

for (const s of [seed, 'barney'])
  test('parallel local streets and footways leave space for coastal trains in ' + s, () => {
    const w = new World(s),
      belt = coastBelt(w).filter(f => f.tags.railway === 'rail');
    let count = 0;
    for (const town of coastalPlaces(w).filter(t => t.head)) {
      const b = centerBox(town.stop, 680);
      w.query(b, 13, { roadsOnly: true });
      const rails = segments(belt, 160, b).all;
      for (const road of w.townPlan(town).plan) {
        if (!road.id.startsWith(town.id + '/b') || !road.tags.highway || !hits(b, road.box)) continue;
        count++;
        assert.ok(separation(road.p, rails) >= 12, road.id);
      }
    }
    assert.ok(count > 250);
  });
