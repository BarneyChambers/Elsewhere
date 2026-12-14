import test from 'node:test';
import assert from 'node:assert/strict';
import { World, metersPerPixel } from '../src/index.js';
import { centerBox, area } from '../src/math.js';
import { displayRelief, displayQuery } from '../src/display.js';
import { seaMask } from '../src/terrain.js';
import { climatePoint } from '../src/relief.js';

test('ocean shading can be omitted only in the viewer, away from atlas refinements', () => {
  const w = new World('Halcyon'),
    c = w.earth.ocean.p;
  const b = centerBox(c, 75000, 39000);
  const ocean = displayRelief(w, b, 9.1);
  assert.ok(ocean.data.every(v => !v));
  assert.equal(w.relief.map.size, 0);
  const full = w.terrainRaster(b, 9.1);
  assert.ok(full.data.every((v, i) => i % 4 !== 3 || v === 255));
  assert.deepEqual(displayRelief(w, b, 9.1), ocean);
  assert.deepEqual(displayRelief(w, b, 7.75), w.terrainRaster(b, 7.75));
  assert.deepEqual(displayRelief(w, centerBox([0, 0], 1600), 15), w.terrainRaster(centerBox([0, 0], 1600), 15));
});

test('an island view skips only patches covered by uninterrupted sea, on either worker', () => {
  const seed = 'Survey-0b50e64b',
    w = new World(seed),
    z = 10.58,
    m = metersPerPixel(z);
  const b = centerBox([-668255, 18727701], 640 * m, 377.5 * m);
  const water = displayQuery(w, b, z).fs.filter(
    f => f.surface === 'sea' && !f.holes?.length && f.p.length === 4 && area(f.p) === (32 * 400) ** 2
  );
  const raster = displayRelief(w, b, z),
    entire = w.terrainRaster(b, z);
  assert.deepEqual(displayRelief(new World(seed), b, z), raster);
  let blank = 0;
  for (let i = 0; i < raster.data.length; i += 4) {
    if (raster.data[i + 3]) {
      for (let j = i; j < i + 4; j++) assert.equal(raster.data[j], entire.data[j]);
      continue;
    }
    const x = raster.x + (((i / 4) % raster.width) + 0.5) * raster.step;
    const y = raster.y + (Math.floor(i / 4 / raster.width) + 0.5) * raster.step;
    if (x < b[0] || x > b[2] || y < b[1] || y > b[3]) continue;
    assert.ok(water.some(f => x >= f.box[0] && x <= f.box[2] && y >= f.box[1] && y <= f.box[3]));
    blank++;
  }
  assert.ok(blank > 2000 && blank < raster.data.length / 8);
});

test('a small island or water hole rules out skipping even at the edge of a block', () => {
  const w = new World('barney');
  const cover = seaMask(w, 13);
  const rect = [
    [0, 0],
    [3200, 0],
    [3200, 3200],
    [0, 3200]
  ];
  const f = { surface: 'sea', p: rect };
  w.sheets.get('sea0/0/100', () => [f]);
  w.sheets.get('sea1/0/100', () => [
    {
      surface: 'sea',
      p: rect,
      holes: [
        [
          [10, 10],
          [20, 10],
          [10, 20]
        ]
      ]
    }
  ]);
  assert.ok(cover(1000, 1000, 2100, 75));
  assert.ok(!cover(1000, 1000, 2100, 125));
  f.surface = 'basin';
  assert.ok(!cover(1000, 1000, 2100, 75));
});

test('protected plains and their foothills use the same altitude in both climate paths', () => {
  const w = new World('barney');
  for (const [center, r] of [
    [[0, 0], 46000],
    [w.earth.bay.p, 28000]
  ]) {
    for (const side of [-1, 1]) {
      let last;
      for (const d of [r - 0.001, r, r + 0.001]) {
        const x = center[0] + side * d,
          y = center[1],
          sample = climatePoint(w, x, y, {});
        assert.equal(climatePoint(w, x, y, null), sample.height);
        if (last)
          for (const k of ['height', 'heat', 'wet', 'forest']) assert.ok(Math.abs(sample[k] - last[k]) < 0.01);
        last = sample;
      }
    }
  }
});
