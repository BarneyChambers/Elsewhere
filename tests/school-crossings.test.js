import test from 'node:test';
import assert from 'node:assert/strict';
import { World, extract, route, toOSM } from '../src/index.js';
import { centerBox, dist, lerp, line, polygon, rectangle, segDist2 } from '../src/math.js';
import { streetDetails } from '../src/detail.js';
import { corridorIndex } from '../src/blocks.js';

for (const [seed, id, gate, name] of [
  ['Survey-42b6922a', 'p0/-297/400/br0yqz7~bbaaaaa', [-15859856.842, 21367154.796], '福川路'],
  ['Halcyon', 'p0/0/0/ward/2k~baabbbaaa', [-764.026, 224.741], 'Brenthorpe Way']
]) {
  test(name + ' shares its zebra with the school approach and the street', () => {
    const w = new World(seed),
      roadBox = centerBox(gate, 110),
      fs = w.query(roadBox, 18),
      walk = fs.find(f => f.id === id + '/walk0'),
      p = walk.p[0],
      road = fs.find(
        f =>
          f.tags.name === name &&
          f.tags.highway === 'residential' &&
          f.p.some((q, i) => i && segDist2(p, f.p[i - 1], q) < 1e-6)
      ),
      mark = fs.find(f => f.tags.highway === 'crossing' && dist(f.p[0], p) < 0.001);
    assert.ok(dist(p, gate) < 0.001);
    assert.equal(road.tags.maxspeed, '30');
    assert.deepEqual(p, mark.p[0]);
    assert.equal(mark.tags['crossing:markings'], 'zebra');
    assert.equal(mark.roadClass, 'residential');
    assert.ok(road.p.every(q => dist(q, p) >= 18));
    assert.ok(
      fs.every(
        g => g === mark || !['crossing', 'traffic_signals'].includes(g.tags.highway) || dist(g.p[0], p) >= 18
      )
    );
    const i = road.p.findIndex((v, i) => i && segDist2(p, road.p[i - 1], v) < 1e-6),
      from = lerp(p, road.p[i], 0.25);
    const trip = route(w, from, walk.p.at(-1), { mode: 'walk', maxSnap: 0.05 });
    assert.ok(trip?.ways.includes(walk.id));
    assert.ok(trip.p.some(q => dist(p, q) < 0.001));
    const other = new World(seed);
    for (const z of [17, 18, 19]) {
      const slice = other.query(centerBox(p, 0.05), z, { display: true });
      assert.deepEqual(
        slice.find(g => g.id === mark.id),
        mark
      );
    }
    for (const r of [65, 0.5]) {
      const xml = toOSM(extract(w, centerBox(p, r), { zoom: 17 })).split('\n');
      const marks = xml.filter(row => row.includes('k="highway" v="crossing"'));
      assert.equal(marks.length, 1);
      const ref = '<nd ref="' + marks[0].match(/<node id="(\d+)"/)[1] + '"/>';
      for (const h of ['residential', 'footway'])
        assert.ok(xml.some(row => row.includes(ref) && row.includes('k="highway" v="' + h + '"')));
    }
  });
}

test('a parking aisle or railway opposite a school prevents a marking even beyond the crop', () => {
  for (const [seed, p, id] of [
    ['Survey-42b6922a', [-15858795.975, 21367916.692], 'p0/-297/400/b16ajtcc~abaaa'],
    ['Halcyon', [1017.173, 144.308], 'p0/0/0/ward/mk~babaaa']
  ]) {
    const w = new World(seed);
    for (const [z, r] of [
      [17, 0.1],
      [18, 30]
    ]) {
      const fs = w.query(centerBox(p, r), z);
      assert.ok(fs.some(f => f.id === id + '/walk0'));
      assert.ok(!fs.some(f => f.tags.highway === 'crossing' && dist(f.p[0], p) < 18));
      if (r === 30)
        assert.ok(
          fs.some(
            f =>
              (f.tags.service === 'parking_aisle' || f.tags.railway === 'rail') &&
              f.p.some((v, i) => i && segDist2(p, f.p[i - 1], v) < 18 ** 2)
          )
        );
    }
  }
});

test('a quiet block without a school and obstructed or winding approaches keep the original street', () => {
  const box = centerBox([0, 0], 90),
    p = [0, 0],
    walk = line('school/walk0', [p, [0, 30]], { highway: 'footway' });
  function marks({ schools = [walk], speed = 30, side = [], buildings = [], bend = [] } = {}) {
    const road = line('r', [[-60, 0], ...bend, [60, 0]], { highway: 'residential', maxspeed: String(speed) });
    const roads = [road, ...side],
      fixtures = { paths: [walk], schools, buildings, corridors: corridorIndex(roads, box) };
    return streetDetails({ s: 1 }, roads, [{ p, t: 0, r: 250 }], box, 17, fixtures).filter(
      f => f.tags.highway === 'crossing'
    );
  }
  assert.equal(marks().length, 1);
  assert.equal(marks({ schools: [] }).length, 0);
  assert.equal(marks({ speed: 50 }).length, 0);
  assert.equal(
    marks({
      bend: [
        [-8, -10],
        [-4, 0]
      ]
    }).length,
    0
  );
  const junction = line(
    'j',
    [
      [15, 0],
      [15, 60]
    ],
    { highway: 'residential' }
  );
  assert.equal(marks({ side: [junction] }).length, 0);
  const kiosk = polygon('kiosk', rectangle([0, -4], [1, 0], 4, 3), { building: 'kiosk' });
  assert.equal(marks({ buildings: [kiosk] }).length, 0);
});
