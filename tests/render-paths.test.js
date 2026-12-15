import test from 'node:test';
import assert from 'node:assert/strict';
import { line, polygon } from '../src/math.js';
import { metersPerPixel } from '../src/world.js';
import { renderMap } from '../src/render.js';

// Record the paths seen by fill/stroke, independently of how they were built.
class Path {
  rings = [];
  moveTo(x, y) {
    this.rings.push([[x, y]]);
  }
  lineTo(x, y) {
    this.rings.at(-1).push([x, y]);
  }
  closePath() {
    this.rings.at(-1).push('closed');
  }
  addPath(part) {
    this.rings.push(...part.rings);
  }
}
function paint(z, features, options = {}) {
  const draws = [],
    arrows = [];
  const ctx = Object.assign(new Path(), {
    beginPath() {
      this.rings = [];
    },
    fill(path, rule) {
      if (typeof path === 'string') {
        rule = path;
        path = this;
      }
      draws.push(['fill', rule, (path || this).rings]);
    },
    stroke(path) {
      draws.push(['stroke', null, (path || this).rings]);
    },
    translate(x, y) {
      arrows.push([x, y]);
    },
    save() {},
    restore() {},
    fillRect() {},
    rotate() {},
    setLineDash() {}
  });
  renderMap(ctx, features, { x: 0, y: 0, z, w: 360, h: 220 }, { layers: { labels: false }, ...options });
  return { draws, arrows };
}
function paired(z, features, options) {
  const original = globalThis.Path2D;
  try {
    globalThis.Path2D = undefined;
    const plain = paint(z, features, options);
    globalThis.Path2D = Path;
    const split = paint(z, features, options);
    assert.deepEqual(split, plain);
    return split.draws;
  } finally {
    if (original) globalThis.Path2D = original;
    else delete globalThis.Path2D;
  }
}

test('packed footprints keep the same 1200-ring fills and closed outline joins', () => {
  const data = new Float64Array(1201 * 13);
  for (let i = 0; i < 1201; i++) {
    const x = (i % 40) * 5 - 100,
      y = Math.floor(i / 40) * 5 - 75;
    data.set([13, x, y, x + 4, y + 4, x, y, x + 4, y, x + 4, y + 4, x, y + 4], i * 13);
  }
  const options = { houses: { data, count: 1201 } };
  const widths = draws => draws.map(([op, , rings]) => [op, rings.length]);
  assert.deepEqual(widths(paired(14.25, [], options)), [['fill', 1200], ['fill', 1]]);
  const detailed = paired(15.5, [], options);
  assert.deepEqual(widths(detailed), [['fill', 1200], ['stroke', 1200], ['fill', 1], ['stroke', 1]]);
  assert.ok(detailed.every(([, , paths]) => paths.every(ring => ring.at(-1) === 'closed')));
});

test('a courtyard interrupts the batch and keeps both even-odd rings', () => {
  const buildings = Array.from({ length: 95 }, (_, i) => {
    const x = i * 3 - 140,
      y = 15;
    return polygon('block/' + i, [[x, y], [x + 2, y], [x + 2, y + 9], [x, y + 9]], { building: 'yes' });
  });
  buildings[33].holes = [[[-40.5, 16], [-40.5, 21], [-39.5, 21], [-39.5, 16]]];
  const fills = paired(16, buildings).filter(([op, , rings]) => op === 'fill' && rings.length);
  assert.deepEqual(fills.map(([, rule, rings]) => [rule, rings.length]), [
    ['nonzero', 33], ['evenodd', 2], ['nonzero', 61]
  ]);
});

test('an indexed one-way arrow avoids a surface crossing and ignores the bridge above', () => {
  const z = 17,
    m = metersPerPixel(z);
  const road = line('main', [[-45 * m, 0], [45 * m, 0]], { highway: 'residential', oneway: 'yes' });
  const extras = Array.from({ length: 135 }, (_, i) =>
    line('parallel/' + i, [[-50, 40 + i], [50, 40 + i]], { highway: 'residential' })
  );
  for (const bridge of [undefined, 'yes']) {
    const cross = line('cross', [[0, -70], [0, 70]], { highway: 'residential', bridge });
    const small = paint(z, [road, cross]).arrows;
    assert.equal(small.length, 1);
    assert.equal(small[0][0] === 180, !!bridge);
    assert.deepEqual(paint(z, [road, ...extras, cross]).arrows, small);
  }
});
