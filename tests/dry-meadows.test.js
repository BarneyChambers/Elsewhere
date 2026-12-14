import test from 'node:test';
import assert from 'node:assert/strict';
import { World, extract } from '../src/index.js';
import { centerBox } from '../src/math.js';
import { supportsMeadow } from '../src/landscape.js';
import { displayQuery } from '../src/display.js';

test('unwatered desert parcels retain their natural cover and occupied parcels still develop', () => {
  const w = new World('Survey-5be1e0a0');
  for (const p of [
    [-261269, 684849],
    [-3135480, 3061070]
  ]) {
    const b = centerBox(p, 475);
    assert.equal(w.habitatAt(...p).biome, 'desert');
    const fs = w.query(b, 16);
    assert.ok(fs.some(f => f.tags.leisure === 'park'));
    assert.ok(fs.some(f => f.tags.highway) && fs.some(f => f.tags.building));
    for (const view of [fs, displayQuery(w, b, 16).fs, extract(w, b, { zoom: 16 }).features]) {
      assert.equal(
        view.some(f => f.tags.landuse === 'meadow'),
        false
      );
    }
  }
});

test('moist lowlands and irrigable riverbanks can sustain meadows', () => {
  const w = new World('Survey-5be1e0a0');
  const field = [10342, 10486];
  assert.ok(w.habitatAt(...field).fertile > 0.2 && supportsMeadow(w, ...field));
  const p = [-264276, 685280],
    b = centerBox(p, 170);
  assert.ok(w.habitatAt(...p).fertile < 0.01 && w.contextAt(...p).irrigable > 0.5);
  for (const view of [w.query(b, 13), displayQuery(w, b, 16).fs, extract(w, b, { zoom: 16 }).features]) {
    assert.ok(view.some(f => f.id === 'p0/-5/13/b17o7gcv~ab/use' && f.tags.landuse === 'meadow'));
  }
});
