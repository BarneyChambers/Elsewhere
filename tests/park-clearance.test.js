import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/index.js';
import { centerBox, contains, inside, pad, ringsIntersect, segDist2 } from '../src/math.js';
import { segments } from '../src/topology.js';

for (const [seed, x, y, mpp, minBenches, minPlay] of [
  ['Survey-986148f6', 12642405, 5494638, 4.4991126, 22, 16],
  ['Survey-6b2d9feb', -21445557, 4040572, 6.0613556, 42, 23],
  ['Survey-10e39129', -620, -381, 0.8406869, 1, 1],
  ['Survey-a87bd493', -10254022, -16991204, 0.543232, 1, 0]
])
  test(seed + ' keeps benches beside the walks and playgrounds between them', () => {
    const w = new World(seed),
      box = centerBox([x, y], 640 * mpp, 377.5 * mpp);
    const fs = w.query(pad(box, 25), 17),
      byId = new Map(fs.map(f => [f.id, f]));
    const benches = fs.filter(f => f.tags.amenity === 'bench' && inside(f.p[0], box));
    const plays = fs.filter(f => f.id.endsWith('/play') && f.tags.leisure === 'playground');
    assert.ok(benches.length >= minBenches);
    assert.ok(plays.length >= minPlay);
    const walks = segments(
      fs.filter(f => f.kind === 'line' && f.tags.highway === 'footway'),
      40,
      pad(box, 25)
    ).grid;
    for (const f of benches) {
      const q = f.p[0],
        id = f.id.slice(0, -6);
      assert.ok(contains(q, byId.get(id + '/use').p));
      const play = byId.get(id + '/play');
      if (play) assert.ok(!contains(q, play.p));
      const distance = Math.min(...walks.query(centerBox(q, 4)).map(g => segDist2(q, g.a, g.b)));
      assert.ok(distance >= 1.2 ** 2 && distance <= 4 ** 2, f.id);
    }
    for (const f of plays) {
      const park = byId.get(f.id.slice(0, -5) + '/use');
      assert.ok(f.p.every(q => contains(q, park.p)));
      for (const { a, b } of walks.query(pad(f.box, 1.5))) {
        assert.ok(!ringsIntersect(f.p, [a, b]), f.id);
        f.p.forEach((q, j) => {
          const r = f.p[(j + 1) % f.p.length];
          assert.ok(Math.min(segDist2(q, a, b), segDist2(a, q, r), segDist2(b, q, r)) >= 1.5 ** 2);
        });
      }
    }
    for (const f of [benches[0], plays[0]].filter(Boolean)) {
      const narrow = new World(seed).query(centerBox(f.p[0], 1), 17);
      assert.deepEqual(
        narrow.find(g => g.id === f.id),
        f
      );
      if (f.tags.leisure === 'playground') {
        const compact = new World(seed).query(centerBox(f.p[0], 1), 15, { display: true, compact: [] });
        assert.deepEqual(
          compact.find(g => g.id === f.id),
          f
        );
      }
    }
  });
