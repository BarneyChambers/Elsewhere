import assert from 'node:assert/strict';
import test from 'node:test';
import { centerBox, dist2, line, overlaps, point, rectangle } from '../src/math.js';
import { World } from '../src/world.js';
import { approaches } from '../src/traffic-rules.js';
import { StreetLife } from '../src/street-life.js';
import { streetPatch, streetTiles, StreetNetwork } from '../src/traffic-network.js';

const road = (id, p, tags) => line(id, p, { highway: 'residential', maxspeed: '40', ...tags });
const junction = [
  road(
    'west-east',
    [
      [-125, 0],
      [160, 0]
    ],
    { highway: 'secondary', maxspeed: '50' }
  ),
  road(
    'cross',
    [
      [40, -90],
      [40, 90]
    ],
    { oneway: '-1' }
  ),
  road(
    'bridge',
    [
      [16, -85],
      [16, 85]
    ],
    { bridge: 'yes', layer: '1' }
  ),
  road(
    'driveway',
    [
      [-15, 0],
      [-15, 20]
    ],
    { highway: 'service', access: 'private' }
  ),
  road(
    'plaza',
    [
      [0, 15],
      [14, 15]
    ],
    { vehicle: 'no' }
  ),
  point('light', [40, 0], { highway: 'traffic_signals' })
];
test('a car crosses a worker seam, keeps right and reaches the real signal with no turn onto a bridge or drive', () => {
  const net = new StreetNetwork();
  const west = structuredClone(streetPatch(junction, [-100, -100, 0, 100]));
  const east = structuredClone(streetPatch(junction, [0, -100, 100, 100]));
  net.attach('w', west);
  const approach = [...net.edges.values()].find(e => e.way === 'west-east' && e.u[0] > 0);
  assert.equal(approach.limit, 50 / 3.6);
  assert(approach.offset > 1.5 && approach.offset < 2.5);
  assert.deepEqual(net.turns(approach), []);
  net.attach('e', east);
  const [inbound] = net.turns(approach);
  assert.deepEqual(inbound.to.p, [40, 0]);
  const arm = approaches(junction.at(-1), junction).find(a => a.u[0] < -0.99);
  assert.equal(inbound.signal, arm.timing);
  assert.deepEqual(
    net
      .turns(inbound)
      .map(e => e.way)
      .sort(),
    ['cross', 'west-east']
  );
  assert(net.turns(inbound).find(e => e.way === 'cross').u[1] < 0);
  const count = net.edges.size;
  net.detach('e');
  assert.deepEqual(net.turns(approach), []);
  net.attach('e', east);
  net.attach('w', west);
  assert.equal(net.edges.size, count);
  net.detach('w');
  net.detach('e');
  assert.equal(net.edges.size + net.nodes.size, 0);
});

test('streamed Briar and the full map have identical arms, limits and signal programs', () => {
  const w = new World('Briar-AFCQWT'),
    p = [11945503.376, 6504345.685];
  const box = centerBox(p, 220),
    fs = w.query(centerBox(p, 256), 19);
  const full = new StreetNetwork(),
    net = new StreetNetwork();
  full.attach('all', streetPatch(fs, box));
  for (let x = -2; x < 2; x++)
    for (let y = -2; y < 2; y++) {
      const centre = [p[0] + 110 * x + 55, p[1] + 110 * y + 55];
      net.attach(x + ',' + y, streetPatch(w.query(centerBox(centre, 98), 19), centerBox(centre, 55)));
    }
  const inbound = network =>
    [...network.edges.values()]
      .filter(e => e.signal)
      .map(e => [e.way, e.control, e.signal, Math.round(e.limit * 3.6)])
      .sort();
  assert.equal(inbound(full).length, 17);
  assert.deepEqual(inbound(net), inbound(full));
  assert([...net.edges.values()].some(e => e.walk));
  assert([...net.patches.values()].some(p => p.residents > 0));
});

test('Briar rush hour runs across 25 streamed sectors without overlapping cars', () => {
  const w = new World('Briar-AFCQWT'),
    focus = [11945503.376, 6504345.685];
  const net = new StreetNetwork();
  for (const { id, patch } of streetTiles(w, focus)) net.attach(id, patch);
  assert.equal(net.patches.size, 25);
  const sim = new StreetLife(net, w.s),
    ctx = { mode: 'explore', minute: 480, focus };
  const stopped = new Set(),
    moved = new Set();
  for (let i = 0; i < 800; i++) {
    sim.step(0.05, { ...ctx, time: i * 0.05 });
    const cars = sim.travellers.filter(c => !c.walk);
    assert(cars.length > 25);
    for (let k = 0; k < cars.length; k++) {
      const a = cars[k];
      if (a.waiting === 'red' && a.speed < 0.3) stopped.add(a.id);
      if (a.metres > 50) moved.add(a.id);
      assert(a.speed <= a.edge.limit + 0.001);
      for (let j = 0; j < k; j++) {
        const b = cars[j];
        if (dist2(a.p, b.p) < 25)
          assert(!overlaps(rectangle(a.p, a.u, 4.4, 1.92), rectangle(b.p, b.u, 4.4, 1.92)));
      }
    }
  }
  assert(stopped.size > 0 && moved.size > 15);
  const more = streetTiles(w, [focus[0] + 128, focus[1]], [...net.patches.keys()]);
  assert.equal(more.filter(t => t.patch).length, 5);
});
