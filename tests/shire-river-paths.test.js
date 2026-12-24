import test from 'node:test';
import assert from 'node:assert/strict';
import { World, pathfind, roadGraph } from '../src/index.js';
import { add, centerBox, intersection, line } from '../src/math.js';
import { site } from '../src/network.js';
import { shirePassages } from '../src/shire-paths.js';

test('Hartheath keeps Pound Lane and its four cottage doors reachable on the near bank', () => {
  const w = new World('Weald'), town = site(w, 2, -2712, -2402);
  const fs = w.query(centerBox(town.p, 540), 19);
  const local = fs.filter(f => f.id.startsWith(town.id + '/'));
  const lane = local.find(f => f.tags.name === 'Pound Lane' && f.turningHead);
  assert.ok(lane, 'Pound Lane is still present');
  const link = local.find(f => f.id === lane.id + '/bank-link');
  assert.equal(link?.tags.highway, 'residential');
  assert.ok(!link.tags.bridge && !link.tags.layer);
  const drive = roadGraph(fs, { mode: 'drive' }), walk = roadGraph(fs, { mode: 'walk' });
  const route = pathfind(drive, town.p, lane.turningHead, { maxSnap: 0.25 });
  assert.ok(route && route.metres < 450 && route.ways.includes(link.id));
  const doors = local.filter(f => f.tags.highway && f.id.endsWith('/access') && !f.tags.bridge);
  assert.ok(doors.length >= 50);
  let restored = 0;
  for (const door of doors) {
    const trip = pathfind(walk, town.p, door.p[0], { maxSnap: 0.25 });
    assert.ok(trip, door.id);
    if (trip.ways.includes(link.id)) restored++;
  }
  assert.equal(restored, 4);
  for (const f of fs) if (f.tags.waterway || f.tags.building || f.shire?.kind === 'boundary') {
    for (let i = 1; i < link.p.length; i++) {
      for (let j = f.kind === 'area' ? 0 : 1; j < f.p.length; j++)
        assert.ok(!intersection(link.p[i - 1], link.p[i], f.p.at(j - 1), f.p[j]), f.id);
    }
  }
  const crop = new World('Weald').query(centerBox(link.p[1], 21), 17);
  assert.deepEqual(crop.find(f => f.id === link.id)?.p, link.p);
});

test('a bank connection needs clearance for both verges and a reachable public road', () => {
  const w = new World('Weald'), town = site(w, 2, -2712, -2402);
  const at = (x, y) => add(town.p, [x, y]);
  const old = line(town.id + '/b1/s', [at(-30, 260), at(-30, 80)], {}, { tier: 3 });
  const head = at(70, 165), lane = line('lane', [at(-30, 165), head],
    { highway: 'residential' }, { tier: 3, turningHead: head });
  const main = line('main', [town.p, at(0, 80), at(-90, 80)], { highway: 'unclassified' });
  const existing = line('existing', [town.p, lane.p[0]], { highway: 'residential' });
  const far = line('far', [town.p, at(-80, 260), old.p[0]], { highway: 'unclassified' });
  const river = line('river', [at(-90, 220), at(90, 220)], { waterway: 'river' }, { width: 24 });
  const inlet = line('inlet', [at(-24, 120), at(30, 120)], { waterway: 'stream' }, { width: 4 });
  function links(approaches, waters) {
    const plan = [lane];
    shirePassages(w, town, [{ roads: [old] }], plan, approaches, waters);
    return plan.slice(1).map(f => f.p);
  }
  assert.deepEqual(links([main], [river]), [[lane.p[0], old.p[1]]]);
  assert.deepEqual(links([main, existing], [river]), []);
  assert.deepEqual(links([far], [river]), []);
  assert.deepEqual(links([main], [river, inlet]), []);
  assert.deepEqual(links([{ ...main, tags: { ...main.tags, access: 'private' } }], [river]), []);
  assert.deepEqual(links([main], []), []);
});
