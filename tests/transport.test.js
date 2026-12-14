import test from 'node:test';
import assert from 'node:assert/strict';
import { World, route } from '../src/index.js';
import { transport } from '../src/network.js';
import { centerBox, dist, hits, lerp, pad } from '../src/math.js';
import { continentalField } from '../src/geography.js';

test('dispersed settlements have usable routes beyond the last local street', () => {
  const w = new World('Halcyon'),
    b = centerBox([89179, -1762437], 11000);
  const sites = w.placesIn(b),
    wilhead = sites.find(t => t.id === 'p2/22/-422');
  for (const id of ['p2/20/-422', 'p2/22/-421', 'p2/23/-423', 'p2/24/-421']) {
    const town = sites.find(t => t.id === id),
      distance = dist(wilhead.p, town.p);
    const trip = route(w, wilhead.p, town.p);
    assert.ok(trip && trip.metres > distance * 0.95 && trip.metres < distance * 1.8, id);
    assert.ok(Math.max(...trip.snap) < 50);
  }
});
test('the same road passes through a window regardless of the wider search area', () => {
  for (const seed of ['Halcyon', 'barney', 'Oak']) {
    const w = new World(seed);
    for (const a of w
      .biomeDestinations()
      .filter(a => ['taiga', 'alpine', 'grass', 'rainforest'].includes(a.biome))) {
      const b = centerBox(a.p, 8200),
        small = transport(w, b);
      w.clear();
      const large = transport(w, pad(b, 33000)).filter(f => hits(f.box, b));
      assert.deepEqual(
        small.map(f => f.id),
        large.map(f => f.id),
        seed + ' ' + a.biome
      );
      for (let i = 0; i < small.length; i++) assert.deepEqual(small[i].p, large[i].p, small[i].id);
    }
  }
});
test('rural connections avoid the sea even between sampled vertices', () => {
  let checked = 0;
  for (const seed of ['Halcyon', 'barney', 'Oak']) {
    const w = new World(seed);
    for (const p of [
      w.earth.head.p,
      w.earth.bay.p,
      ...w
        .biomeDestinations()
        .filter(d => d.biome === 'rainforest')
        .map(d => d.p)
    ]) {
      const roads = transport(w, centerBox(p, 34000));
      for (const f of roads)
        if (f.ruralLink || f.detour) {
          checked++;
          for (let i = 1; i < f.p.length; i++) {
            const a = f.p[i - 1],
              b = f.p[i],
              n = Math.ceil(dist(a, b) / 60);
            for (let j = 0; j <= n; j++) assert.ok(continentalField(w, ...lerp(a, b, j / n)) > 0, f.id);
          }
        }
    }
  }
  assert.ok(checked > 50);
});

test('streets inside a pedestrian district remain connected to regional roads', () => {
  const w = new World('barney');
  const sites = w.placesIn(centerBox([-979028, -1159518], 9000));
  const city = sites.find(t => t.id === 'p0/-18/-22');
  for (const id of ['p2/-233/-276', 'p2/-235/-276', 'p2/-235/-279']) {
    const target = sites.find(t => t.id === id);
    const trip = route(w, city.p, target.p);
    assert.ok(trip && trip.metres < dist(city.p, target.p) * 1.6, id);
    assert.ok(Math.max(...trip.snap) < 165, id);
  }
});
