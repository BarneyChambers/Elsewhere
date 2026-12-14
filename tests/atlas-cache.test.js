import test from 'node:test';
import assert from 'node:assert/strict';
import { World, metersPerPixel } from '../src/index.js';
import { centerBox } from '../src/math.js';
import { sheets } from '../src/terrain.js';

test('a short pan at 3434 pixels reuses the visible coast without evicting detailed land', () => {
  const w = new World('barney', { cacheScale: 0.82 });
  const m = metersPerPixel(4);
  const view = dx => centerBox([1005340 + dx * m, -444561], 1946 * m, 837 * m);
  sheets(w, centerBox(w.home.p, 400), 15, 'sea');
  const close = new Map(w.sheets.map);
  assert.ok(close.size);
  sheets(w, view(0), 4, 'sea');
  const first = new Map(w.atlasSheets.map);
  assert.ok(first.size > 600);
  sheets(w, view(140), 4, 'sea');
  let reused = 0;
  for (const [key, tile] of first) if (w.atlasSheets.map.get(key) === tile) reused++;
  assert.ok(reused > first.size * 0.95, 'expected the shared coastline tiles to be cached');
  for (const [key, tile] of close) assert.equal(w.sheets.map.get(key), tile);
  assert.ok(w.atlasSheets.map.size <= w.atlasSheets.cap);
  w.clear();
  assert.equal(w.atlasSheets.map.size, 0);
  assert.equal(w.sheets.map.size, 0);
});
