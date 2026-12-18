import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { World, metersPerPixel, route, extract, toOSM } from '../src/index.js';
import { area, centerBox, contains, centroid, dist, inside, length, line, pad, rectangle, segDist2 } from '../src/math.js';
import { corridorIndex, develop } from '../src/blocks.js';

for (const [seed, focus, building, count, schools, snapshot] of [
  [
    'Survey-7059788e',
    [-28707, 289360],
    'temple',
    5,
    4,
    '745c4846de96356a52919a616778c915d163c92440a9163c447c96b271cd88f5'
  ],
  [
    'Survey-7c776457',
    [-1675, -23],
    'church',
    1,
    2,
    'b6f191d06231bc9c68a32758c6f94a950c6b1ba0aabca616eccba0ce47b552d7'
  ]
]) {
  test(seed + ' public worship entrances share the path and wall in full and clipped maps', () => {
    const w = new World(seed),
      m = metersPerPixel(15.94),
      box = centerBox(focus, 640 * m, 377.5 * m),
      fs = w.query(pad(box, 180), 18),
      buildings = fs.filter(
        f =>
          f.tags.building &&
          (f.tags.amenity === 'place_of_worship' || f.tags.building === 'school') &&
          inside(centroid(f.p), box)
      ),
      controls = [];
    assert.equal(buildings.filter(f => f.tags.building === building).length, count);
    assert.equal(buildings.filter(f => f.tags.building === 'school').length, schools);
    for (const f of buildings) {
      const base = f.id.slice(0, -5),
        walk = fs.find(g => g.id === base + '/walk0'),
        door = fs.find(g => g.id === f.id + '/door'),
        at = door.p[0],
        gate = walk.p[0];
      assert.equal(door.tags.entrance, 'main');
      assert.deepEqual(at, walk.p.at(-1));
      assert.equal(f.p.filter(p => dist(p, at) < 0.001).length, 1);
      const corners = f.p.filter(p => dist(p, at) >= 0.001);
      assert.ok(Math.abs(area(corners) - area(f.p)) < 0.001);
      controls.push([base, corners, walk.p, fs.filter(g => g.id.startsWith(base + '/yard')).map(g => g.p)]);
      if (f.tags.building === 'school') continue;
      assert.ok(
        fs.some(
          g =>
            g !== walk &&
            g.kind === 'line' &&
            g.tags.highway &&
            !g.tags.access &&
            g.p.some((p, i) => i && segDist2(gate, g.p[i - 1], p) < 1e-6)
        )
      );
      const trip = route(w, gate, at, { mode: 'walk', maxSnap: 0.05, buffer: 240 });
      assert.ok(trip?.ways.includes(walk.id), f.id);
      assert.ok(Math.abs(trip.metres - length(walk.p)) < 0.01);
      for (const radius of [65, 0.5]) {
        const bundle = extract(w, centerBox(at, radius)),
          xml = toOSM(bundle).split('\n');
        const wall = xml.find(row => row.includes('k="building" v="' + building + '"'));
        const nodes = xml
          .filter(row => row.includes('k="entrance" v="main"'))
          .map(row => row.match(/<node id="(\d+)"/)[1])
          .filter(n => wall.includes('<nd ref="' + n + '"/>'));
        assert.equal(nodes.length, 1);
        assert.ok(
          xml.some(row => row.includes('k="highway" v="footway"') && row.includes('<nd ref="' + nodes[0] + '"/>'))
        );
      }
    }
    // Pre-change corners, approaches and rear parking / play spaces in millimetres.
    const before = JSON.stringify(controls.sort(), (k, v) => (typeof v === 'number' ? Math.round(v * 1000) : v));
    assert.equal(createHash('sha256').update(before).digest('hex'), snapshot);
  });
}

test('a place of worship without a public frontage has no invented approach', () => {
  const c = [0, 0],
    axis = [1, 0],
    ps = rectangle(c, axis, 60, 60);
  for (const access of [undefined, 'private', 'no', 'customers', 'missing']) {
    const roads = ps.map((p, i) => line('edge' + i, [p, ps[(i + 1) % 4]], { highway: 'residential', access }));
    const b = { id: 'site', c, axis, kind: 'church', s: 781, A: 3600, ps, roads };
    const fs = develop(
      b,
      { l: 9, name: 'Old City' },
      corridorIndex(access === 'missing' ? [] : roads, centerBox(c, 60))
    );
    assert.ok(fs.some(f => f.tags.amenity === 'place_of_worship'));
    assert.equal(
      fs.some(f => f.tags.entrance === 'main'),
      !access
    );
    assert.equal(
      fs.some(f => f.tags.highway === 'footway'),
      !access
    );
  }
});

test('a customer can walk around the church from the aisle to the door without crossing the nave', () => {
  const w = new World('Survey-92ebb5fd'),
    id = 'bay/ward/c2~aabbbaaba',
    box = centerBox([7392.003, 349957.284], 120),
    fs = w.query(box, 19);
  const find = suffix => fs.find(f => f.id === id + suffix);
  const walk = find('/parking-walk'), hall = find('/main');
  assert.equal(hall.tags.building, 'church');
  assert.ok(walk.p.length >= 4);
  const start = find('/yard/aisle').p.at(-1), door = find('/main/door').p[0];
  assert.equal(walk.tags.access, 'customers');
  assert.equal(walk.tags.vehicle, 'no');
  assert.deepEqual(walk.p[0], start);
  assert.deepEqual(walk.p.at(-1), door);
  for (let i = 1; i < walk.p.length; i++) {
    const a = walk.p[i - 1], b = walk.p[i];
    for (let j = 0; j < 24; j++) {
      const q = a.map((x, k) => x + (b[k] - x) * j / 24);
      assert.ok(!contains(q, hall.p));
      assert.ok(!hall.p.some((p, i) => segDist2(q, p, hall.p.at(i - 1)) < 1e-6));
    }
  }
  for (const [a, b] of [[start, door], [door, start]]) {
    const trip = route(w, a, b, { mode: 'walk', maxSnap: 0.05, buffer: 1700 });
    assert.ok(trip && trip.metres < 100);
    assert.ok(trip.ways.includes(walk.id));
  }
  assert.equal(route(w, start, door, { mode: 'drive', maxSnap: 0.05 }), null);
  assert.deepEqual(w.query(centerBox(door, 0.5), 19).find(f => f.id === walk.id).p, walk.p);
  assert.ok(toOSM(extract(w, box)).includes('k="access" v="customers"'));
});
