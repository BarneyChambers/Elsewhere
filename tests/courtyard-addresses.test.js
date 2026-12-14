import test from 'node:test';
import assert from 'node:assert/strict';
import { World, route, extract, toGeoJSON, toOSM, metersPerPixel } from '../src/index.js';
import { centroid, centerBox, pad, inside, segDist2, length } from '../src/math.js';

const address = f => [f.tags['addr:city'], f.tags['addr:street'], f.tags['addr:housenumber']];
for (const [seed, p, span] of [
  ['Survey-318abb3a', [7398, 1356], 640 * metersPerPixel(16.97)],
  ['Halcyon', [800, 550], 175]
]) {
  test('rear apartments take the walk’s public address in ' + seed, () => {
    const w = new World(seed),
      frame = centerBox(p, span, (span * 377.5) / 640);
    const fs = w.query(pad(frame, 350), 18),
      by = new Map(fs.map(f => [f.id, f]));
    const apartments = fs.filter(f => f.tags.building === 'apartments' && inside(centroid(f.p), frame));
    const wings = apartments.filter(f => f.id.endsWith('/court/wing'));
    assert.ok(wings.length);
    if (seed === 'Survey-318abb3a') {
      assert.equal(wings.length, 3);
      assert.equal(apartments.length, 218);
      const unchanged = apartments.filter(f => !wings.includes(f));
      assert.ok(unchanged.every(f => address(f).every(Boolean) && !/[BC]$/.test(address(f)[2])));
      const yard = by.get('p0/0/0/ward/3m~baaaabaaa/court');
      assert.ok(yard && !by.has(yard.id + '/wing') && !yard.tags['addr:housenumber']);
    }
    for (const wing of wings) {
      const [city, street, number] = address(wing),
        court = wing.id.slice(0, -5),
        walk = by.get(court + '/walk'),
        gate = walk.p[0],
        door = by.get(court + '/door').p[0];
      assert.ok(city && street && /^[0-9]+[BC]$/.test(number));
      assert.ok(
        fs.some(
          f =>
            f.tags.highway &&
            f.tags.name === street &&
            f.p.slice(1).some((p, i) => segDist2(gate, p, f.p[i]) < 0.01)
        )
      );
      assert.equal(fs.filter(f => f.tags.building && address(f).join('|') === address(wing).join('|')).length, 1);
      const trip = route(w, gate, door, { mode: 'walk', buffer: 300, maxSnap: 0.15 });
      assert.ok(trip?.ways.includes(walk.id) && Math.abs(trip.metres - length(walk.p)) < 0.1);
      const b = pad(wing.box, 1),
        fresh = w.query(centerBox(door, 5), 18).find(f => f.id === wing.id);
      assert.deepEqual(fresh, wing);
      const data = extract(w, b, { zoom: 18 }),
        feature = data.features.find(f => f.id === wing.id);
      assert.deepEqual(feature.p, wing.p);
      assert.deepEqual(toGeoJSON(data).features.find(f => f.id === wing.id).properties, wing.tags);
      assert.ok(
        toOSM(data)
          .split('\n')
          .some(row =>
            ['city', 'street', 'housenumber'].every(key =>
              row.includes('k="addr:' + key + '" v="' + wing.tags['addr:' + key] + '"')
            )
          )
      );
    }
  });
}
