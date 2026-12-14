import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { World, metersPerPixel, roadGraph, pathfind } from '../src/index.js';
import { inside, centerBox, length, along, unit, sub, dot } from '../src/math.js';
import { transport } from '../src/network.js';
import { staysDry } from '../src/alignment.js';
import { surveyEnds } from './approach-survey.js';

test('mountain passes reduce severe terrain changes without losing the original exits', () => {
  const w = new World('Survey-b44b0f74'),
    m = metersPerPixel(8.07);
  const b = centerBox([1339889, 7457016], 640 * m, 377.5 * m);
  const roads = transport(w, b, 0, false).filter(f => f.tags.highway === 'motorway');
  const digest = createHash('sha256');
  let severe = 0,
    rough = 0,
    steps = 0;
  for (const f of roads) {
    const ps = f.p;
    digest.update(JSON.stringify([f.id, ...surveyEnds(w, f)]));
    assert.ok(staysDry(w, ps), f.id);
    if (f.detour)
      for (let i = 1; i < ps.length - 1; i++) {
        const a = unit(sub(ps[i], ps[i - 1])),
          c = unit(sub(ps[i + 1], ps[i]));
        assert.ok(dot(a, c) > 0.89, f.id);
      }
    const d = length(ps),
      g = roadGraph([f], { noded: true });
    const trip = pathfind(g, ps[0], ps.at(-1), { maxSnap: 0.05 });
    assert.ok(trip && Math.abs(trip.metres - d) < 0.1, f.id);
    for (let at = 0; at + 500 < d; at += 500) {
      const p = along(ps, at);
      if (!inside(p, b)) continue;
      const change = Math.abs(w.terrainAt(...p).elevation - w.terrainAt(...along(ps, at + 500)).elevation);
      if (change > 60) rough++;
      if (change > 125) severe++;
      steps++;
    }
  }
  // Reference map had 851 rough and 136 severe intervals. This digest covers
  // the same 40 route IDs and endpoints, while allowing the interiors to move.
  assert.equal(roads.length, 40);
  assert.equal(digest.digest('hex').slice(0, 16), '9477d7d6d7b71e9e');
  assert.ok(steps >= 4100 && severe < 65 && rough < 550);
});

test('fast roads in flat lowlands skip the detailed mountain planner', () => {
  const w = new World('Halcyon');
  const roads = transport(w, centerBox([0, -165], 40000), 0, false).filter(f => f.tags.highway === 'motorway');
  assert.ok(roads.length > 2 && roads.every(f => !f.detour));
});
