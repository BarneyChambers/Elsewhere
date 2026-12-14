import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/index.js';
import { centerBox } from '../src/math.js';
import { climatePoint } from '../src/relief.js';

const sites = [
  ['Survey-d4be2920', 3267100, -3540180, 21, 7, 2],
  ['Fjord', -6679833, -4570342, 7, 3, 0],
  ['Bay', -4765203, -5445610, 10, 3, 0],
  ['Hearth', -16356281, -4993992, 9, 2, 0],
  ['Blizzard', -8399246, -5553893, 11, 3, 1]
];

test('boreal treelines avoid strong grid or diagonal bias without moving towns and roads', () => {
  for (const [seed, cx, cy, roads, places, sea] of sites) {
    const w = new World(seed),
      step = 280,
      climate = (x, y) => climatePoint(w, x, y, {});
    const heat = (x, y) => climate(x, y).heat;
    const row = y => Array.from({ length: 309 }, (_, i) => climate(cx - 43000 + i * step, y).biome);
    let last = row(cy - 31000),
      axis = 0,
      diagonal = 0,
      total = 0;
    for (let y = cy - 31000; y < cy + 31000; y += step) {
      const next = row(y + step);
      for (let i = 0; i < last.length - 1; i++) {
        const wood = last[i] === 'taiga';
        if (!wood && last[i] !== 'tundra') continue;
        if (wood === (next[i] === 'taiga') && wood === (last[i + 1] === 'taiga')) continue;
        const x = cx - 43000 + i * step;
        const degrees =
          (Math.atan2(heat(x, y + 30) - heat(x, y - 30), heat(x + 30, y) - heat(x - 30, y)) * 180) / Math.PI;
        const angle = Math.abs(degrees - 90 * Math.round(degrees / 90));
        total++;
        if (angle < 10) axis++;
        if (angle > 35) diagonal++;
      }
      last = next;
    }
    assert.ok(total > 1000 && axis / total < 0.3 && diagonal / total < 0.3, seed);
    const fs = w.query(centerBox([cx, cy], 43000, 31000), 9);
    assert.deepEqual(
      [
        fs.filter(f => f.tags.highway).length,
        fs.filter(f => f.tags.place).length,
        fs.filter(f => f.surface === 'sea').length
      ],
      [roads, places, sea]
    );
    const p = climate(cx, cy);
    assert.equal(p.height, climatePoint(w, cx, cy, null));
    assert.ok(Number.isFinite(p.range));
    assert.equal(w.terrainAt(cx, cy).temperature, p.heat);
    assert.equal(w.habitatAt(cx, cy).biome, p.biome);
  }
});

test('exposure stays local and repeats on the same sheet boundary', () => {
  const w = new World('Fjord'),
    a = climatePoint(w, 0, 0, {});
  assert.equal(a.heat, a.regionalHeat);
  const p = [-6715200, -4571342];
  const cover = x =>
    w
      .query(centerBox([p[0] + x, p[1]], 950), 14)
      .filter(f => f.tags.natural === 'wood' && f.box[0] <= p[0] && f.box[2] >= p[0]);
  const left = cover(-400),
    right = cover(400);
  assert.ok(left.length);
  assert.deepEqual(left, right);
});
