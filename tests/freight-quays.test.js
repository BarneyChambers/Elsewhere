import test from 'node:test';
import assert from 'node:assert/strict';
import { World, extract, roadGraph, pathfind, toOSM } from '../src/index.js';
import { coastalPlaces, waterfront } from '../src/coast.js';
import {
  area,
  centerBox,
  contains,
  dist,
  hits,
  intersection,
  lerp,
  ringsIntersect,
  segDist2
} from '../src/math.js';
import { sheets } from '../src/terrain.js';

function crosses(f, ring) {
  return f.p.some(
    (p, i) => contains(p, ring) || (i && ring.some((v, j) => intersection(f.p[i - 1], p, ring.at(j - 1), v)))
  );
}
for (const seed of ['Survey-df32731b', 'Halcyon', 'deck-79']) {
  test('freight decks follow the coast and leave streets and parcels clear in ' + seed, () => {
    const w = new World(seed),
      t = coastalPlaces(w).find(t => t.metro);
    const box = centerBox(t.coast.shore, 1900),
      detail = w.query(box, 17);
    const docks = waterfront(w, t).filter(f => f.kind === 'area' && f.tags.man_made === 'pier');
    const sea = sheets(w, box, 14, 'sea').filter(f => f.surface === 'sea');
    const wet = p => sea.some(f => contains(p, f.p) && !f.holes?.some(h => contains(p, h)));
    // The short public walk to customs belongs to the deck. It must not
    // count as the mainland street to which the private gate connects.
    const roads = detail.filter(
      f => f.kind === 'line' && f.tags.highway && f.tags.access !== 'private' && f.port?.kind !== 'walk'
    );
    const buildings = detail.filter(f => f.tags.building);
    assert.equal(docks.length, 6);
    if (seed === 'Survey-df32731b') {
      // The subdivision path changes when neighbouring blocks merge. Check
      // the occupied site beside the quay at its original world position.
      const site = buildings.filter(f => contains([-130083.48, 266778.11], f.p));
      assert.equal(site.length, 1);
      assert.ok(site[0].tags['addr:housenumber'] && site[0].tags['addr:street']);
    }
    for (const deck of docks) {
      const link = detail.find(f => f.id === deck.id.replace('/quay', '/quay-access'));
      assert.equal(link.tags.access, 'private');
      const [start, joint] = link.p,
        tip = link.p.at(-1);
      assert.ok(deck.p.some(p => dist(joint, p) < 0.001));
      assert.ok(dist(joint, tip) > 75 && dist(start, joint) < 185);
      assert.ok(Math.abs(area(deck.p)) > 10000);
      assert.ok(roads.some(f => f.p.some((p, k) => k && segDist2(start, p, f.p[k - 1]) < 1e-6)));
      // Only the berth's own customs and transit buildings may be here.
      const occupants = buildings.filter(f => hits(deck.box, f.box) && ringsIntersect(deck.p, f.p));
      assert.deepEqual(occupants.map(f => f.port?.kind).sort(), ['office', 'warehouse']);
      assert.ok(occupants.every(f => f.port.deck === deck.id && f.p.every(p => contains(p, deck.p))));
      assert.ok(!buildings.some(f => hits(link.box, f.box) && crosses(link, f.p)));
      assert.ok(!roads.some(f => hits(deck.box, f.box) && crosses(f, deck.p)));
      assert.ok(!docks.some(f => f !== deck && hits(f.box, deck.box) && ringsIntersect(f.p, deck.p)));
      for (let j = 1; j < 60; j++) {
        assert.ok(!wet(lerp(start, joint, j / 60)));
        const p = lerp(joint, tip, j / 60);
        assert.ok(wet(p) && contains(p, deck.p));
      }
      for (const zoom of [12, 16]) {
        const crop = w.query(centerBox(joint, 0.5), zoom);
        for (const f of [deck, link]) assert.deepEqual(crop.find(g => g.id === f.id)?.p, f.p);
      }
    }
  });
}
test('the private gate meets the promenade in the exported network', () => {
  const w = new World('Survey-df32731b'),
    t = coastalPlaces(w).find(t => t.metro);
  const link = waterfront(w, t).find(f => f.id.endsWith('/quay-access1/0'));
  const [p, q] = link.p;
  const data = extract(w, centerBox(p, 90), { zoom: 17 }),
    streets = data.features.filter(f => f.kind === 'line' && f.tags.highway);
  const xml = toOSM(data),
    road = xml
      .split('\n')
      .find(
        s => s.startsWith('<way') && s.includes('k="access" v="private"') && s.includes('k="highway" v="service"')
      );
  const ref = road.match(/<nd ref="\d+"\/>/)[0];
  assert.ok(xml.split('\n').some(s => s.includes(ref) && s.includes('k="highway" v="secondary"')));
  const opts = { maxSnap: 0.1 };
  assert.equal(pathfind(roadGraph(streets), p, q, opts), null);
  const staff = roadGraph(streets.map(f => (f.id === link.id ? { ...f, tags: { ...f.tags, access: 'yes' } } : f)));
  assert.ok(pathfind(staff, p, q, opts)?.ways.includes(link.id));
});
