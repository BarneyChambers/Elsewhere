import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/index.js';
import { site } from '../src/network.js';
import { waterfront } from '../src/coast.js';
import { checkHarbour } from '../tools/harbour-audit.mjs';

test('a wall which grazed the chart coastline at 136 m now reaches clear water', () => {
  const w = new World('Harbour-126b7bef5b'),
    t = site(w, 0, 129, 310);
  const r = checkHarbour(w, t);
  assert.equal(r.piers, 5);
  assert.equal(r.passed, true);
  const fs = waterfront(w, t);
  const deck = fs.find(f => f.id.endsWith('/pier1'));
  const walk = fs.find(f => f.id.endsWith('/landing1'));
  const original = walk.p[1];
  try {
    walk.p[1] = deck.p.at(-1);
    const changed = checkHarbour(w, t);
    assert.equal(changed.passed, false);
    assert.equal(changed.errors.orphan, 1);
  } finally {
    walk.p[1] = original;
  }
});
