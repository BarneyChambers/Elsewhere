import assert from 'node:assert/strict';
import test from 'node:test';
import { World, roadGraph, pathfind, route, extract, toOSM } from '../src/index.js';
import { centerBox, contains, dist, lerp, line, polygon, rectangle } from '../src/math.js';
import { parkCrossing } from '../src/topology.js';

const seed = 'Survey-9c587f30',
  base = 'bay/ward/3h~abaabbaaa/walk';
const box = centerBox([-72957, 289060], 120);
const opts = { mode: 'walk', maxSnap: 0.1, buffer: 300 };
test('Molina Alta keeps both dry park paths and crosses the stream on two short decks', () => {
  const w = new World(seed),
    fs = w.query(box, 18),
    paths = fs.filter(f => f.id.startsWith(base));
  const bank = fs.find(f => f.id === 'river/1/17/banks');
  assert.equal(paths.length, 8);
  assert.ok([1, 3].every(n => paths.some(f => f.id === base + n)));
  assert.ok(fs.some(f => f.id === 'bay/ward/3h~abaabbaaa/use' && f.tags.leisure === 'park'));
  assert.ok(w.query(centerBox([-72981, 289283], 350), 18).some(f => f.id === 'bay/landmark/monument'));
  for (const f of paths) {
    const [a, b] = f.p,
      length = dist(a, b);
    assert.ok(!contains(a, bank.p) && !contains(b, bank.p));
    const wet = [];
    for (let s = 0; s < length; s += 0.1) if (contains(lerp(a, b, s / length), bank.p)) wet.push(s);
    if (f.tags.bridge) {
      assert.deepEqual([f.tags.bridge, f.tags.layer], ['yes', '1']);
      assert.ok(Math.abs(length - (f.source === base + '0' ? 10.48 : 22.31)) < 0.01);
      assert.ok(wet.length && wet[0] >= 1.49 && length - wet.at(-1) >= 1.49);
      for (const p of [a, b]) {
        const tiny = centerBox(p, 1);
        const detail = new World(seed).query(tiny, 14, { display: true, compact: [] });
        assert.deepEqual(
          detail.find(g => g.id === f.id),
          f
        );
        const xml = toOSM(extract(w, tiny, { zoom: 18 }))
          .split('\n')
          .filter(t => t.includes('k="highway" v="footway"'));
        assert.equal(xml.length, 2);
        assert.equal(xml.filter(t => t.includes('k="layer" v="1"') && t.includes('k="bridge" v="yes"')).length, 1);
        const refs = xml.map(t => Array.from(t.matchAll(/<nd ref="(\d+)"/g), a => a[1]));
        assert.equal(refs[0].filter(n => refs[1].includes(n)).length, 1);
      }
    } else assert.equal(wet.length, 0);
  }
  const a = paths.find(f => f.id === base + '0/part/0').p[0],
    b = paths.find(f => f.id === base + '2/part/0').p[0];
  const trips = [route(w, a, b, opts)];
  for (const ways of [
    fs,
    w.query(box, 13, { roadsOnly: true, walkAccess: true }),
    extract(w, box, { zoom: 18 }).features
  ]) {
    trips.push(pathfind(roadGraph(ways, opts), a, b, opts));
    assert.ok(!roadGraph(ways).edges.some(e => e.way.startsWith(base)));
  }
  for (const trip of trips) {
    assert.ok(Math.abs(trip.metres - 106.345) < 0.01);
    assert.equal(trip.ways.filter(id => id.startsWith(base) && id.includes('/bridge/')).length, 2);
  }
});

test('a path cannot span a broad river or end in water', () => {
  const water = polygon('wide', rectangle([0, 0], [1, 0], 40, 50), { natural: 'water' });
  for (const q of [
    [42, 0],
    [20.5, 0],
    [0, 3]
  ]) {
    const walk = line('walk', [[-42, 0], q], { highway: 'footway' });
    assert.deepEqual(parkCrossing(walk, [water]), []);
  }
  const dry = line(
    'dry',
    [
      [-42, 0],
      [-22, 0]
    ],
    { highway: 'footway' }
  );
  assert.deepEqual(parkCrossing(dry, [water]), [dry]);
});
test('a dry Pasir Permai park still has unsplit public paths', () => {
  const fs = new World('Survey-b236d04a').query(centerBox([12275599, 18197785], 175), 18);
  assert.ok([0, 1].every(n => fs.some(f => f.id === 'p1/782/1159/b102e8xo~baba/walk' + n && !f.tags.bridge)));
});
