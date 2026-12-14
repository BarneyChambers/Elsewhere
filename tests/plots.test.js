import { test } from 'node:test';
import assert from 'node:assert/strict';
import { World, route } from '../src/index.js';
import { sharesPartyWall } from '../tools/parcel-contact.mjs';
import { area, centerBox, contains, dist, Grid, hits, lerp, pad, ringsIntersect, segDist2 } from '../src/math.js';

test('a narrow coastal opening retains its shop, entrance and customer car park', () => {
  const seed = 'Audit-adb55f3c',
    p = [273386, -41414],
    w = new World(seed);
  const block = 'cape/2/bs6o1j2~abab',
    lot = block + '/lot7-0';
  const by = new Map(w.query(centerBox(p, 145), 19).map(f => [f.id, f]));
  const aisle = by.get(block + '/carpark/aisle'),
    walk = by.get(lot + '/access');
  assert.ok(walk && aisle && by.get(lot) && by.get(block + '/carpark'));
  assert.deepEqual(walk.p.at(-1), by.get(lot + '/door').p[0]);
  assert.ok(segDist2(walk.p[0], ...aisle.p) > 1.9 ** 2);
  assert.ok(on(walk.p[0], by.get('cape/2/waterfront/promenade0')));
  const tiny = new World(seed).query(centerBox(p, 18), 18);
  assert.deepEqual(
    tiny.find(f => f.id === walk.id),
    walk
  );
  assert.deepEqual(
    tiny.find(f => f.id === aisle.id),
    aisle
  );
});

const on = (q, f) => f.p.some((p, i) => i && segDist2(q, f.p[i - 1], p) < 0.01 ** 2);
const inside = (q, f) => contains(q, f.p) || f.p.some((p, i) => segDist2(q, p, f.p.at(i - 1)) < 0.001 ** 2);

test('a curved raised approach leaves three private doors and the school on accessible ground', () => {
  const w = new World('Audit-65489259'),
    p = [288765, -175937];
  const fs = w.query(centerBox(p, 244), 18),
    by = new Map(fs.map(f => [f.id, f]));
  const deck = fs.find(f => f.id === 'cape/2/bjocn7h~ba/s/bridge/0');
  assert.ok(deck?.tags.bridge);
  for (let i = 0; i < 3; i++) {
    const id = 'cape/2/bjocn7h~baa/lot8-' + i;
    const walk = by.get(id + '/access'),
      gate = walk.p[0];
    assert.equal(walk.tags.access, 'private');
    assert.ok(!on(gate, deck));
    assert.ok(on(gate, by.get('cape/2/bjocn7h~ba/s/part/66635')));
    assert.deepEqual(walk.p.at(-1), by.get(id + '/door').p[0]);
  }
  for (const [world, q, block] of [
    [w, p, 'cape/2/b16tbh6i~aaabb'],
    [new World('Audit-2f649c10'), [-180759, 54655], 'p0/-3/1/b1tperw5~babbb']
  ]) {
    const sites = world.query(centerBox(q, 244), 18),
      walk = sites.find(f => f.id === block + '/walk0'),
      door = sites.find(f => f.id === block + '/main/door'),
      wall = sites.find(f => f.id === block + '/main');
    assert.ok(wall.p.some(q => dist(q, door.p[0]) < 0.001));
    assert.ok(!sites.some(f => f.tags.highway && f.tags.bridge && on(walk.p[0], f)));
    assert.ok(
      route(world, walk.p[0], door.p[0], { mode: 'walk', buffer: 260, maxSnap: 0.012 })?.ways.includes(walk.id)
    );
  }
});

test('river frontage reaches the side street along dry land outside other title boundaries', () => {
  const w = new World('Audit-5b2b44ce');
  for (const [p, ids] of [
    [[4798, 47618], ['p0/0/1/b16lm1l9~bbaaa/lot9-0']],
    [[5009, 48374], Array.from({ length: 6 }, (_, i) => 'p0/0/1/b7gykzj~bbaaba/lot0-' + i)]
  ]) {
    const b = centerBox(p, 125);
    const plots = w.parcelsIn(b),
      by = new Map(w.query(pad(b, 90), 19).map(f => [f.id, f]));
    const water = by.get('river/-1/2/banks');
    assert.ok(water);
    for (const id of ids) {
      const lot = plots.find(x => x.buildingId === id),
        walk = by.get(lot.accessId),
        street = by.get(lot.streetId);
      assert.ok(walk?.p.length >= 3 && on(walk.p[0], street) && !street.tags.bridge, id);
      assert.equal(walk.tags.access, by.has(id + '/business') ? 'customers' : 'private');
      assert.deepEqual(walk.p.at(-1), by.get(lot.entranceId).p[0]);
      for (let i = 1; i < walk.p.length; i++) {
        const segment = [walk.p[i - 1], walk.p[i]];
        assert.ok(!ringsIntersect(water.p, segment));
        assert.ok(!plots.some(g => g !== lot && ringsIntersect(g.p, segment)), id);
      }
    }
  }
});

test('frontage titles are reproducible across the edge of a crop, even after eviction', () => {
  const w = new World('Halcyon'),
    b = centerBox([0, -143], 230);
  const fs = w.query(pad(b, 210), 19),
    by = new Map(fs.map(f => [f.id, f]));
  const plots = w.parcelsIn(b);
  assert.ok(plots.length > 130);
  assert.ok(plots.filter(f => f.tenantIds.length).length > 30);
  const seen = new Grid(48);
  const shared = [];
  for (const plot of plots) {
    const { p, box } = plot,
      home = by.get(plot.buildingId),
      door = by.get(plot.entranceId),
      walk = by.get(plot.accessId),
      road = by.get(plot.streetId);
    assert.ok(home?.tags.building && home.p.every(q => inside(q, plot)), plot.id);
    assert.ok(plot.area > 0 && plot.coverage > 0 && plot.coverage <= 1.000001);
    assert.equal(plot.area, Math.abs(area(p)));
    assert.equal(plot.floorArea, plot.footprint * plot.levels);
    assert.ok(road?.tags.highway && on(walk.p[0], road), plot.id);
    assert.deepEqual(door.p[0], walk.p.at(-1));
    assert.ok(inside(door.p[0], home));
    assert.equal(home.tags['addr:housenumber'], plot.address.number);
    assert.equal(home.tags['addr:street'], plot.address.street);
    for (const id of plot.tenantIds) assert.ok(inside(by.get(id).p[0], home));
    for (const f of seen.query(box))
      if (hits(f.box, box) && ringsIntersect(p, f.p)) {
        assert.ok(sharesPartyWall(plot, f, by), plot.id);
        shared.push([plot.buildingId, f.buildingId].sort());
      }
    seen.add(box, plot);
  }
  const frontage = 'p0/0/0/ward/2k~babababbaa/lot6-';
  assert.deepEqual(shared, [[frontage + '1', frontage + '2']]);
  w.clear();
  const other = centerBox([105, -123], 245);
  const cold = new World('Halcyon').parcelsIn(other);
  assert.deepEqual(
    plots.filter(f => hits(f.box, other)),
    cold.filter(f => hits(f.box, b))
  );
  assert.deepEqual(w.parcelsIn(b), plots);
  assert.throws(() => w.parcelsIn([0, 0, 0, 0]), RangeError);
});
test('bridges leave dry paths to the original lots and both houses remain on a tight corner', () => {
  for (const [seed, p, ids] of [
    ['Audit-00751e87', [89611, -44738], ['p0/2/-1/b1c3l7pw~babab/lot4-3']],
    ['Audit-498e62ea', [2057, 391], ['p0/0/0/ward/2z~abaabab/lot0-4']],
    ['Survey-937080c0', [15183547, 850293], ['p1/967/54/b1oess6d~bbaa/lot7-0', 'p1/967/54/b1oess6d~bbaa/lot8-0']]
  ]) {
    const w = new World(seed),
      b = centerBox(p, 115);
    const plots = w.parcelsIn(b),
      by = new Map(w.query(pad(b, 95), 18).map(f => [f.id, f]));
    for (const id of ids) {
      const plot = plots.find(f => f.buildingId === id);
      assert.ok(plot?.accessId, id);
      const street = by.get(plot.streetId),
        walk = by.get(plot.accessId);
      assert.ok(on(walk.p[0], street) && !street.tags.bridge && !street.tags.tunnel);
      assert.deepEqual(walk.p.at(-1), by.get(plot.entranceId).p[0]);
      if (seed.startsWith('Audit')) assert.ok(walk.p.length >= 3);
    }
  }
});
test('river clipping keeps both occupied banks without manufacturing a new bridge', () => {
  const w = new World('Audit-1b52c3fe'),
    box = centerBox([-667, -3074], 390);
  const fs = w.query(box, 18),
    by = new Map(fs.map(f => [f.id, f]));
  const cuts = fs.filter(
    f => f.kind === 'line' && f.id.startsWith('p0/0/0/ward/6w/s/bank/') && f.tags.highway === 'residential'
  );
  assert.equal(cuts.length, 2);
  assert.ok(cuts.every(f => !f.tags.bridge));
  for (const lot of ['~ababaaaab/lot1-0', '~abbaaaa/lot1-6', '~babbaaba/lot0-4']) {
    const id = 'p0/0/0/ward/6w' + lot;
    const walk = by.get(id + '/access');
    assert.ok(
      walk &&
        fs.some(f => f.kind === 'line' && f.tags.highway && !f.tags.access && !f.tags.bridge && on(walk.p[0], f)),
      id
    );
  }
});
test('walk from a through street to a coastal school and a courtyard near a bridge without endpoint snapping', () => {
  for (const [seed, p, host, path, door] of [
    [
      'Audit-f9c09f1f',
      [9196261, -12771132],
      'p0/172/-239/inner',
      'p0/172/-239/bcx3cka~abbbaaab/approach',
      'p0/172/-239/bcx3cka~abbbaaab/main/door'
    ],
    [
      'Audit-f6f5d868',
      [518, -689],
      'p0/0/0/ward/3q~abbba/s/part/0',
      'p0/0/0/ward/3q~abbbabb/court/walk',
      'p0/0/0/ward/3q~abbbabb/court/door'
    ]
  ]) {
    const w = new World(seed),
      fs = w.query(centerBox(p, 172), 18),
      by = new Map(fs.map(f => [f.id, f])),
      s = by.get(host),
      gate = by.get(path).p[0];
    assert.ok(on(gate, s));
    assert.ok(!fs.some(f => f.tags.bridge && f.tags.highway && on(gate, f)));
    const i = s.p.findIndex((a, i) => i && segDist2(gate, a, s.p[i - 1]) < 0.01 ** 2);
    const end = [s.p[i - 1], s.p[i]].sort((a, b) => dist(gate, b) - dist(gate, a))[0];
    const start = lerp(gate, end, Math.min(1, 34 / dist(gate, end)));
    const trip = route(w, start, by.get(door).p[0], {
      mode: 'walk',
      buffer: 260,
      maxSnap: 0.012
    });
    assert.ok(trip?.ways.includes(path) && trip.ways.includes(host));
  }
});
