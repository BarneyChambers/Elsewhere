import test from 'node:test';
import assert from 'node:assert/strict';
import { World, extract } from '../src/index.js';
import { coastalPlaces } from '../src/coast.js';
import { metroLayout } from '../src/metro.js';
import { centerBox, dist, length } from '../src/math.js';

test('subway sections serve at least two stations and leave short terminal overruns', () => {
  for (const seed of ['Survey-951a746e', 'barney', 'tidal-1', 'tidal-5']) {
    const w = new World(seed);
    for (const t of [w.home, coastalPlaces(w).find(q => q.metro)]) {
      const m = metroLayout(w, t),
        tracks = m.network.filter(f => f.tags.railway === 'subway');
      const served = new Set();
      for (const track of tracks) {
        const stops = m.stops.filter(f => f.id.startsWith(track.id + '/stop'));
        assert.ok(stops.length >= 2);
        const indices = stops.map(f => {
          served.add(f.id);
          return track.p.findIndex(p => dist(p, f.p[0]) < 0.001);
        });
        assert.ok(indices.every(i => i > 0 && i < track.p.length - 1));
        assert.ok(length(track.p.slice(0, indices[0] + 1)) <= 115);
        assert.ok(length(track.p.slice(indices.at(-1))) <= 115);
      }
      assert.equal(served.size, m.stops.filter(f => f.tags.station === 'subway').length);
    }
  }
});

test('T3 keeps its stations, the orphan T2 stop leaves search, and surface trains stay intact', () => {
  const w = new World('Survey-951a746e'),
    m = metroLayout(
      w,
      coastalPlaces(w).find(q => q.metro)
    );
  const station = m.stops.find(f => f.id === 'bay/metro/transit2.0/stop10');
  assert.equal(station.tags.name, 'Липово');
  assert.ok(dist(station.p[0], [-67093.945166, 333633.302284]) < 0.001);
  const t3 = m.network.find(f => f.id === 'bay/metro/transit2.0');
  assert.ok(dist(station.p[0], t3.p[0]) < 100);
  const old = [-26077.489592, 333670.454665],
    orphan = 'bay/metro/transit1.1';
  assert.ok(!m.network.some(f => f.id === orphan));
  assert.ok(!w.nearby(old, 'subway', { radius: 120 }).some(f => f.id.startsWith(orphan)));
  assert.ok(
    !extract(w, centerBox(old, 150)).features.some(f => f.id.startsWith(orphan) || f.stationId?.startsWith(orphan))
  );
  const train = m.network.find(f => f.id === 'bay/metro/transit0.0');
  assert.equal(train.tags.railway, 'rail');
  assert.equal(train.p.length, 104);
  assert.ok(dist(train.p[0], [-76048.780648, 316832.853849]) < 0.001);
});
