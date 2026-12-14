import assert from 'node:assert/strict';
import test from 'node:test';
import { World, roadGraph, pathfind, extract, toOSM } from '../src/index.js';
import { centerBox, hits } from '../src/math.js';
import { site } from '../src/network.js';
import { staysDry } from '../src/alignment.js';

for (const [seed, i, j, lane] of [
  ['Survey-fcff897e', 2249, 2757, true],
  ['r12-village-11', 188, 1182, true],
  ['r12-village-9', 113, 733, false]
]) {
  test(seed + ' has homes reached from its own streets and addresses on occupied lots', () => {
    const w = new World(seed),
      t = site(w, 2, i, j),
      box = centerBox(t.p, t.r + 150);
    const visible = w.query(box, 11);
    assert.ok(visible.some(f => f.tags.landuse === 'residential'));
    const fs = w.query(box, 19),
      by = new Map(fs.map(g => [g.id, g])),
      lots = w.parcelsIn(box).filter(g => g.settlementId === t.id);
    if (lane) {
      const street = by.get(t.id + '/lane');
      assert.ok(street && !street.tags.oneway && staysDry(w, street.p));
      assert.deepEqual(street.p[0], t.p);
    }
    const graph = roadGraph(fs, { mode: 'walk' });
    assert.ok(lots.filter(g => g.landuse === 'residential').length >= 10);
    for (const plot of lots) {
      const b = by.get(plot.buildingId),
        d = by.get(plot.entranceId),
        a = by.get(plot.accessId);
      assert.ok(b.tags['addr:housenumber'] && b.tags['addr:street']);
      assert.equal(b.tags['addr:city'], t.name);
      assert.deepEqual(a.p.at(-1), d.p[0]);
      // Reach the public end without relaxing private access. The owner's
      // approach from there to the wall is a separate edge.
      assert.ok(pathfind(graph, t.p, a.p[0], { maxSnap: 0.05 }), a.id);
    }
    const housing = fs.filter(g => g.tags.building && g.tags['addr:city'] === t.name);
    for (const k of [-1, 1]) {
      w.clear();
      const crop = centerBox([t.p[0] + 105 * k, t.p[1]], 155);
      const current = w.query(crop, k === -1 ? 14 : 18);
      assert.deepEqual(
        current
          .filter(g => g.tags.building && g.tags['addr:city'] === t.name)
          .map(g => g.id)
          .sort(),
        housing
          .filter(g => hits(g.box, crop))
          .map(g => g.id)
          .sort()
      );
    }
    const xml = toOSM(extract(w, box, { zoom: 18 }));
    assert.ok(xml.includes('k="addr:city" v="' + t.name + '"'));
    assert.match(xml, /k="entrance"/);
  });
}
