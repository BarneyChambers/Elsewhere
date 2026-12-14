import test from 'node:test';
import assert from 'node:assert/strict';
import { line, polygon, dist } from '../src/math.js';
import { renderMap } from '../src/render.js';
import { metersPerPixel } from '../src/world.js';

// A recording context keeps the map tests dependency-free. Include only the
// drawing operations exercised by these small, isolated scenes.
function record(features, layers = {}, zoom = 17) {
  const paths = [],
    rotations = [],
    names = [];
  let rings = 0,
    origin = [0, 0];
  const empty = () => {};
  const context = {
    save: empty,
    restore: empty,
    fillRect: empty,
    beginPath() {
      rings = 0;
    },
    closePath() {
      rings++;
    },
    moveTo: empty,
    lineTo: empty,
    stroke: empty,
    fill(rule) {
      if (rings) paths.push({ rule, rings });
    },
    translate(x, y) {
      origin = [x, y];
    },
    rotate(angle) {
      rotations.push({ angle, p: origin });
    },
    measureText(t) {
      return { width: t.length * 6 };
    },
    strokeText: empty,
    fillText(name) {
      names.push({ name, p: origin });
    }
  };
  renderMap(context, features, { x: 0, y: 0, z: zoom, w: 1024, h: 512 }, { layers });
  return { paths, rotations, names };
}

test('sea sheets share a single fill while preserving interior island rings', () => {
  const water = { natural: 'water', water: 'sea' };
  const west = polygon(
    'w',
    [
      [-400, -200],
      [0, -200],
      [0, 200],
      [-400, 200]
    ],
    water,
    {
      surface: 'sea',
      holes: [
        [
          [-200, -50],
          [-200, 50],
          [-100, 50],
          [-100, -50]
        ]
      ]
    }
  );
  const east = polygon(
    'e',
    [
      [0, -200],
      [400, -200],
      [400, 200],
      [0, 200]
    ],
    water,
    { surface: 'sea' }
  );
  assert.deepEqual(
    record([west, east]).paths.map(p => p.rings),
    [3]
  );
});

test('street labels are spaced across adjacent ways but repeat on a long road', () => {
  const roads = Array.from({ length: 10 }, (_, i) =>
    line(
      'piece-' + i,
      [
        [(i - 5) * 72, 0],
        [(i - 4) * 72, 0]
      ],
      { highway: 'residential', name: 'Oak Road' }
    )
  );
  const names = record(roads).names.filter(k => k.name === 'Oak Road');
  assert.ok(names.length >= 2);
  for (const [i, a] of names.entries()) for (const b of names.slice(i + 1)) assert.ok(dist(a.p, b.p) >= 150);
  assert.equal(record(roads, { roads: false }).names.length, 0);
});

test('one-way cues follow bends, avoid junctions and honour the roads layer', () => {
  const path = [
      [-190, 80],
      [80, 80],
      [80, -120]
    ],
    tags = { highway: 'residential', oneway: 'yes' };
  for (const reverse of [false, true]) {
    const f = line('bend', reverse ? [...path].reverse() : path, tags);
    const { rotations } = record([f]);
    const sign = reverse ? -1 : 1;
    assert.ok(rotations.some(q => Math.cos(q.angle) * sign > 0.95));
    assert.ok(rotations.some(q => -Math.sin(q.angle) * sign > 0.95));
    assert.ok(rotations.every(q => dist(q.p, [512 + 80 / metersPerPixel(17), 256 + 80 / metersPerPixel(17)]) > 6));
    assert.equal(record([f], { roads: false }).rotations.length, 0);
    assert.ok(record([f], { labels: false }).rotations.length);
  }
  const street = line(
    'street',
    [
      [-42, 0],
      [42, 0]
    ],
    tags
  );
  const crossing = line(
    'crossing',
    [
      [0, -20],
      [0, 20]
    ],
    { highway: 'residential' }
  );
  const { rotations } = record([street, crossing]);
  assert.ok(rotations.length && rotations.every(q => Math.abs(q.p[0] - 512) >= 10));
  assert.equal(
    record([
      line(
        'tiny',
        [
          [0, 0],
          [5, 0]
        ],
        tags
      )
    ]).rotations.length,
    0
  );
  assert.equal(record([line('both', path, { ...tags, oneway: 'no' })]).rotations.length, 0);
  assert.equal(record([street], {}, 14).rotations.length, 0);
});
