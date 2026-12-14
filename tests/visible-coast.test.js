import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/index.js';
import { centerBox } from '../src/math.js';
import { coastalBody } from '../src/geography.js';
import { sheets, contour, contourAreas, land } from '../src/terrain.js';

test('open ocean skips land cover in the viewer and still returns complete game data', () => {
  const w = new World('Survey-6b2d9feb');
  const b = centerBox(w.earth.ocean.p, 28500);
  const drawn = sheets(w, b, 9, 'display');
  assert.ok(drawn.length > 4);
  assert.ok(drawn.every(f => f.surface === 'sea'));
  assert.ok([...w.sheets.map.keys()].every(id => id.startsWith('sea')));
  const all = sheets(w, b, 9);
  assert.ok(all.some(f => f.surface === 'cover'));
  assert.deepEqual(
    all.filter(f => f.surface === 'sea'),
    drawn
  );
  assert.deepEqual(sheets(w, b, 9, 'display'), drawn);
  assert.deepEqual(sheets(new World(w.seed), b, 9), all);
});

test('a rectangle of sea with a small island still draws its vegetation', () => {
  const w = new World('barney');
  const b = [179201, 128001, 204799, 153599];
  const all = sheets(w, b, 9);
  assert.ok(all.some(f => f.surface === 'sea' && f.holes?.length === 1));
  assert.ok(all.some(f => f.surface === 'cover'));
  w.clear();
  assert.deepEqual(sheets(w, b, 9, 'display'), all);
});

test('fast shoreline sampling matches full interpolation on mixed and uniform sheets', () => {
  let mixed = 0,
    water = 0,
    dry = 0;
  for (const seed of ['Survey-6b2d9feb', 'barney', 'Survey-d0d10597']) {
    const w = new World(seed);
    for (const [z, step] of [
      [4, 20000],
      [5, 10300],
      [6, 5800],
      [7, 3200],
      [8, 1600],
      [9, 800],
      [10, 400],
      [12, 100]
    ]) {
      const size = 32 * step;
      for (const p of [w.earth.head.p, w.earth.bay.p, w.earth.ocean.p, [0, 0], [-21445557, 4040572]]) {
        const [i, j] = p.map(a => Math.floor(a / size));
        const b = [size * i + 0.001, size * j + 0.001, size * (i + 1) - 0.001, size * (j + 1) - 0.001];
        const rings = contour(i, j, 32, step, (x, y) => -land(w, x, y));
        const expected = contourAreas(
          rings,
          'sea/' + step + '/' + i + '/' + j,
          step * 0.015,
          { natural: 'water', water: 'sea' },
          'sea'
        );
        // Water at town scale can carry the finer enclosed component's
        // identity. Validate it on the original 50 m lattice, then check
        // every coordinate, hole and sheet suffix against full interpolation.
        const actual = sheets(w, b, z, 'sea').map(f => {
          if (!f.coastalLake) return f;
          assert.equal(step, 100);
          const { coastalLake, ...piece } = f;
          const [kind, x, y] = coastalLake.split('/');
          assert.equal(kind, 'lake');
          assert.equal(coastalBody(w, Number(x), Number(y)), coastalLake);
          assert.equal(f.surface, 'basin');
          assert.deepEqual(f.tags, { natural: 'water', water: 'lake' });
          assert.ok(f.id.startsWith(coastalLake + '/'));
          return {
            ...piece,
            id: 'sea' + f.id.slice(coastalLake.length),
            surface: 'sea',
            tags: { natural: 'water', water: 'sea' }
          };
        });
        assert.deepEqual(actual, expected, seed + ' z' + z + ' ' + p);
        if (!rings.length) dry++;
        else if (rings.length === 1 && rings[0].length === 4) water++;
        else mixed++;
      }
    }
  }
  assert.ok(mixed >= 25 && water >= 5 && dry >= 5);
});
