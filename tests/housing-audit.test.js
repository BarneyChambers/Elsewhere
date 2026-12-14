import test from 'node:test';
import assert from 'node:assert/strict';
import { defects } from '../tools/housing-audit.mjs';
import { World } from '../src/index.js';
import { area, centerBox } from '../src/math.js';

test('the housing check respects courtyard orientation and catches an occupant in the open court', () => {
  const plot = new World('Audit-16c1f4e7')
    .query(centerBox([-1971, 2954], 480), 18)
    .find(f => f.id === 'p0/0/0/ward/3k~bbbaabba/lot4-0');
  assert.ok(area(plot.p) > 0 && area(plot.holes[0]) < 0);
  assert.deepEqual(defects(plot), []);
  assert.deepEqual(defects({ ...plot, holes: [plot.holes[0].slice().reverse()] }), ['geometry']);
  const inside = plot.holes[0].reduce(([x, y], p) => [x + p[0] / 4, y + p[1] / 4], [0, 0]);
  assert.deepEqual(defects(plot, null, { p: [inside] }), ['tenant']);
});
test('the housing check rejects malformed walls, impossible coverings and detached doors', () => {
  const f = {
    p: [
      [0, 0],
      [10, 0],
      [10, 12],
      [0, 12]
    ],
    tags: { building: 'house', 'roof:shape': 'hipped', 'building:material': 'stone', 'roof:material': 'slate' }
  };
  assert.deepEqual(defects(f, { p: [[3, 0]] }, { p: [[4, 5]] }), []);
  assert.deepEqual(defects(f, { p: [[3, -1]] }, { p: [[5, 13]] }), ['door', 'tenant']);
  const invalid = {
    p: [
      [0, 0],
      [9, 4],
      [5, 0],
      [0, 9]
    ],
    tags: { ...f.tags, 'roof:shape': 'flat', 'building:material': 'sand' }
  };
  assert.deepEqual(defects(invalid), ['walls', 'cover', 'geometry']);
});
