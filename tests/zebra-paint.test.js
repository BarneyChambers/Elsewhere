import test from 'node:test';
import assert from 'node:assert/strict';
import { World, renderMap } from '../src/index.js';
import { centerBox, line } from '../src/math.js';

function paint(f, z, dpr, roads = true) {
  const bars = [],
    widths = [],
    angles = [];
  const noop = () => {};
  const ctx = {
    save: noop,
    restore: noop,
    translate: noop,
    beginPath: noop,
    fill: noop,
    moveTo: noop,
    lineTo: noop,
    setLineDash: noop,
    rotate(angle) {
      angles.push(angle);
    },
    stroke() {
      widths.push(this.lineWidth * dpr);
    },
    fillRect(x, y, w, h) {
      if (this.fillStyle === '#b5b2ab') bars.push([y * dpr, (y + h) * dpr]);
    }
  };
  const [x, y] = f.p[0],
    u = [Math.cos(f.angle), Math.sin(f.angle)];
  const road = line(
    'host',
    [-1, 1].map(s => [x + s * 80 * u[0], y + s * 80 * u[1]]),
    { highway: f.roadClass }
  );
  renderMap(ctx, [road, f], { x, y, z, w: 360, h: 250 }, { layers: { labels: false, roads } });
  return { bars, widths, angles };
}
test('the painted zebra spans the road fill without touching either casing at any display scale', () => {
  const w = new World('Survey-a87bd493');
  const zebra = w.query(centerBox([-10253848.4, -16991250.59], 36), 19).find(f => f.tags.highway === 'crossing');
  assert.equal(zebra.roadClass, 'tertiary');
  assert.equal(paint(zebra, 19, 1, false).bars.length, 0);
  for (const roadClass of ['primary', 'tertiary', 'secondary', 'trunk'])
    for (const z of [17, 17.3, 18, 18.47, 19])
      for (const dpr of [1, 1.5, 2]) {
        const { bars, widths, angles } = paint({ ...zebra, roadClass }, z, dpr);
        assert.deepEqual(angles, [zebra.angle]);
        assert.ok(bars.length >= 6);
        const span = bars.at(-1)[1] - bars[0][0];
        assert.ok(Math.abs(bars.at(-1)[1] + bars[0][0]) < 1e-6);
        assert.ok(span >= 0.79 * widths[0] && span < widths[1]);
        assert.ok(Math.abs((widths[1] - span) / dpr - 1.5) < 1e-6);
        if (z === 19 && roadClass === 'tertiary') assert.ok(Math.abs(span / dpr - 23.9) < 1e-6);
      }
});

test('the narrower school zebra still leaves 0.75 CSS pixels clear of each casing', () => {
  const w = new World('Survey-42b6922a');
  const mark = w.query(centerBox([-15859856.842, 21367154.796], 3), 17).find(f => f.tags.highway === 'crossing');
  assert.equal(mark.roadClass, 'residential');
  for (const [z, count] of [
    [17, 5],
    [17.3, 5],
    [18, 5],
    [18.47, 6],
    [19, 7]
  ])
    for (const dpr of [1, 1.5, 2]) {
      const { bars, widths, angles } = paint(mark, z, dpr);
      assert.deepEqual(angles, [mark.angle]);
      assert.equal(bars.length, count);
      assert.ok(Math.abs((widths[1] * 0.5 + bars[0][0]) / dpr - 0.75) < 1e-6);
      assert.ok(Math.abs((widths[1] * 0.5 - bars.at(-1)[1]) / dpr - 0.75) < 1e-6);
    }
});
