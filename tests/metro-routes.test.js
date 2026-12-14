import test from 'node:test';
import assert from 'node:assert/strict';
import { World, metersPerPixel } from '../src/index.js';
import { centerBox, length } from '../src/math.js';

test('short metro links retain names and only through corridors carry national numbers', () => {
  const seed = 'Survey-00af9e7b',
    w = new World(seed),
    m = metersPerPixel(11.76);
  const box = centerBox([7372, -4104], 640 * m, 377.5 * m);
  const roads = w.query(box, 11.76).filter(f => f.kind === 'line' && f.tags.highway);
  const links = roads.filter(f => f.id.includes('/connector/'));
  assert.ok(links.length > 180);
  assert.ok(links.some(f => f.tags.highway === 'secondary'));
  for (const f of links) {
    assert.ok(f.tags.name);
    assert.equal(f.tags.ref, undefined);
  }
  const corridors = roads.filter(f => ['primary', 'trunk'].includes(f.tags.highway));
  assert.ok(corridors.length >= 10);
  for (const f of corridors) {
    assert.ok(length(f.p) > 20000);
    assert.match(f.tags.ref, /^NH [0-9]+$/);
  }
  assert.ok(roads.some(f => f.tags.highway === 'secondary' && f.tags.ref && length(f.p) > 20000));
  const byId = new Map(w.cityNetwork().map(f => [f.id, f]));
  for (const f of links) assert.deepEqual(f.p, byId.get(f.id).p);
  const detail = new World(seed).query(centerBox([7372, -4104], 2050), 16, { roadsOnly: true });
  const branch = detail.filter(
    f => f.id.includes('/connector/') && ['secondary', 'tertiary'].includes(f.tags.highway)
  );
  assert.ok(branch.length);
  assert.ok(branch.every(f => !f.tags.ref && f.tags.name));
});
