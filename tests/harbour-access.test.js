import test from 'node:test';
import assert from 'node:assert/strict';
import { World, extract, roadGraph, pathfind, route } from '../src/index.js';
import {
  centerBox,
  line,
  length,
  lerp,
  sub,
  unit,
  normal,
  add,
  dist,
  rectangle,
  bounds,
  overlaps
} from '../src/math.js';
import { land, sheets } from '../src/terrain.js';
import { booleanRings, ringExterior } from '../src/geometry.js';
import { clearOfCorridors, corridorIndex, rightOfWay } from '../src/blocks.js';
import { dryCorridors, dryParts } from '../src/coast.js';

test('a short dry setback preserves both halves and the original town junction of Dunley’s approach', () => {
  const w = new World('Survey-063b2abc'),
    town = [12384452.708314463, -2095374.484073298];
  const b = centerBox(town, 510),
    all = w.query(b, 17);
  const f = all.find(r => r.id === 'p0/232/-39/waterfront/access');
  assert.deepEqual(f.p[0], town);
  assert.ok(Math.abs(length(f.p) - 316) < 0.01);
  const parts = dryParts(w, f.p, 0.00065, 38);
  assert.equal(parts.length, 2);
  const [a, c] = f.p,
    dir = unit(sub(c, a)),
    v = normal(dir),
    width = rightOfWay(f);
  const strip = rectangle(lerp(a, c, 0.5), dir, dist(a, c), width * 2);
  const sea = sheets(w, bounds(strip), 14, 'sea');
  assert.equal(booleanRings([strip], sea.map(ringExterior), 'intersect').length, 0);
  assert.ok(!all.some(r => r.tags.building && overlaps(r.p, strip)));
  for (let i = 0; i <= 500; i++)
    for (const k of [-width, 0, width]) assert.ok(land(w, ...add(lerp(a, c, i / 500), v, k)) > 0);
  for (const [start, end] of [
    [town, parts[0][0]],
    [parts[0].at(-1), parts[1][0]]
  ]) {
    for (const mode of ['drive', 'walk']) {
      const trip = route(w, start, end, { mode, maxSnap: 0.1, buffer: 900 });
      assert.ok(trip && Math.abs(trip.metres - dist(start, end)) < 0.01);
    }
    const mid = lerp(start, end, 0.5),
      box = centerBox(mid, 62);
    for (const fs of [
      w.query(box, 13, { display: true }),
      w.query(box, 13, { roadsOnly: true }),
      extract(w, box, { zoom: 17 }).features
    ]) {
      const path = pathfind(roadGraph(fs), start, end, { maxSnap: 0.1 });
      assert.ok(path && Math.abs(path.metres - dist(start, end)) < 0.05);
    }
    // The corrected edge is a barrier during lot placement, including at the former gap.
    const obstructingLot = rectangle(mid, dir, 12, 9);
    assert.ok(!clearOfCorridors(obstructingLot, bounds(obstructingLot), corridorIndex([f], box)));
  }
  const ferry = all.find(r => r.tags.amenity === 'ferry_terminal');
  assert.ok(route(w, town, ferry.p[0], { mode: 'walk', maxSnap: 0.1, buffer: 900 })?.metres < 650);
});

test('a second dry harbour crossing survives while the adjoining inlet stays open', () => {
  const w = new World('tidal-20'),
    a = [-63252, 272514],
    b = [-63355.92304845413, 272574];
  const f = line('test/waterfront/access', [a, b], { highway: 'tertiary' });
  assert.equal(dryParts(w, f.p, 0.00065, 12).length, 2);
  assert.deepEqual(dryCorridors(w, [f], 12), [f]);
  const water = [a[0], a[1] + 200];
  assert.ok(land(w, ...water) < 0);
  const [clip] = dryCorridors(w, [line(f.id, [a, water], f.tags)], 12);
  assert.ok(dist(clip.p.at(-1), water) > 30 && clip.p.every(p => land(w, ...p) > 0));
});
