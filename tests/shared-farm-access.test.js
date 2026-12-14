import test from 'node:test';
import assert from 'node:assert/strict';
import { World, roadGraph, pathfind, metersPerPixel } from '../src/index.js';
import {
  centerBox,
  pad,
  centroid,
  inside,
  segDist2,
  hits,
  length,
  dist,
  intersection,
  lerp
} from '../src/math.js';
import { land } from '../src/terrain.js';

for (const [seed, x, y, minGain] of [
  ['Survey-6b656c76', 2964010, -10185318, 38],
  ['Survey-dbc56a4d', 8707255, 17918576, 10]
]) {
  test('sparse approaches connect remote fields to rural roads in ' + seed, () => {
    const w = new World(seed),
      m = metersPerPixel(13.55),
      b = centerBox([x, y], 640 * m, 377.5 * m);
    const fs = w.query(pad(b, 3500), 14);
    const fields = fs
      .filter(f => f.tags.landuse === 'farmland')
      .map(f => centroid(f.p))
      .filter(p => inside(p, b));
    const roads = fs.filter(f => f.tags.highway && f.kind === 'line');
    const gate = f => f.tags.highway === 'track' && f.id.includes('/gate');
    const lanes = roads.filter(f => gate(f) && hits(f.box, b));
    const nearby = (p, ways, r) =>
      ways.some(f => inside(p, pad(f.box, r)) && f.p.some((q, i) => i && segDist2(p, q, f.p[i - 1]) <= r * r));
    const old = roads.filter(f => !gate(f));
    for (const r of [500, 1000]) {
      const gained = fields.filter(p => !nearby(p, old, r) && nearby(p, roads, r));
      assert.ok(gained.length >= minGain, gained.length);
    }
    if (seed === 'Survey-6b656c76') assert.ok(nearby([2968358, -10183081], roads, 2000));
    assert.ok(lanes.length > 0 && lanes.length < fields.length / 20);
    const longest = lanes.sort((a, b) => length(b.p) - length(a.p))[0];
    const start = longest.p[0],
      end = longest.p.at(-1);
    const street = old.find(
      f =>
        ['unclassified', 'secondary', 'tertiary', 'primary'].includes(f.tags.highway) && nearby(start, [f], 0.001)
    );
    assert.ok(street);
    assert.ok(
      pathfind(roadGraph([street, longest], { mode: 'walk' }), street.p[0], end, { maxSnap: 0.1 }).ways.includes(
        longest.id
      )
    );
    assert.ok(!roadGraph([street, longest]).edges.some(e => e.way === longest.id));
    const obstacles = fs.filter(
      f =>
        f.tags.waterway ||
        f.tags.natural === 'water' ||
        f.tags.building ||
        f.tags.railway ||
        f.tags.barrier ||
        f.tags.landuse === 'forest'
    );
    for (const lane of lanes) {
      assert.equal(lane.tags.access, 'agricultural');
      assert.deepEqual(
        w.query(centerBox(lane.p.at(-1), 3), 13).find(f => f.id === lane.id),
        lane
      );
      for (let i = 1; i < lane.p.length; i++) {
        const a = lane.p[i - 1],
          q = lane.p[i],
          n = Math.ceil(dist(a, q) / 10);
        for (let j = 0; j <= n; j++) assert.ok(land(w, ...lerp(a, q, j / n)) > 0);
        for (const f of obstacles)
          if (hits(lane.box, f.box))
            assert.ok(!f.p.some((p, k) => (k || f.kind === 'area') && intersection(a, q, p, f.p.at(k - 1))), f.id);
      }
    }
  });
}
