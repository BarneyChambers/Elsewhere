import test from 'node:test';
import assert from 'node:assert/strict';
import { World, metersPerPixel, extract, toGeoJSON, toOSM, isOpenAt } from '../src/index.js';
import { centerBox } from '../src/math.js';

const seed = 'Survey-1e9f1744';
const origin = [522092.353, -10099883.872];
const monday = { day: 0, minutes: 720 };
const wednesday = { day: 2, minutes: 720 };
const time = (day, h, m = 0) => ({ day, minutes: h * 60 + m });

test('local opening intervals handle midday breaks, overnight shifts and weekly exceptions', () => {
  const check = (opening_hours, day, h, m) => isOpenAt({ opening_hours }, time(day, h, m));
  const dinner = 'We-Mo 12:00-15:00,18:00-22:30';
  assert.equal(check(dinner, 0, 12), true);
  assert.equal(check(dinner, 0, 15), false);
  assert.equal(check(dinner, 0, 22, 29), true);
  assert.equal(check(dinner, 0, 22, 30), false);
  assert.equal(check(dinner, 1, 12), false);
  for (const night of ['Fr,Su 20:00-02:00', 'Fr,Su 20:00-26:00']) {
    assert.equal(check(night, 0, 0), true);
    assert.equal(check(night, 0, 2), false);
    assert.equal(check(night, 5, 1, 59), true);
    assert.equal(check(night, 6, 1), false);
    assert.equal(check(night + '; Mo 09:00-17:00', 0, 1), false);
    assert.equal(check(night + '; Sa off', 5, 1), false);
  }
  assert.equal(check('07:00-24:00', 3, 23, 59), true);
  assert.equal(check('07:00-24:00', 4, 0), false);
  assert.equal(check('24/7', 6, 23, 59), true);
  for (const text of [undefined, 'no hours', 'Mo-Su 08:00-19:00; PH off', 'Sa sunrise-sunset', '09:30-19:65'])
    assert.equal(check(text, 1, 12), null);
  for (const invalid of [null, {}, time(7, 0), time(-1, 0), time(1, 24), time(1, -1), time(2, 0, 0.5)]) {
    assert.throws(() => isOpenAt({}, invalid), RangeError);
    assert.throws(() => new World(seed).nearby(origin, 'hairdresser', { openAt: invalid }), RangeError);
  }
});

test('scene 10 venues use varied category hours and keep their identity across queries and exports', () => {
  const world = new World(seed);
  const m = metersPerPixel(17.85);
  const box = centerBox([522132, -10099869], 640 * m, 377.5 * m);
  const venues = world.query(box, 17.85).filter(f => f.id.endsWith('/business'));
  assert.ok(venues.length >= 50);
  assert.ok(new Set(venues.map(f => f.tags.opening_hours)).size >= 20);
  for (const f of venues) assert.equal(typeof isOpenAt(f.tags, monday), 'boolean', f.id);
  const salon = venues.find(f => f.id === 'p0/10/-189/bp4ne9n~babbbb/lot4-0/business');
  assert.equal(salon.tags.shop, 'hairdresser');
  assert.ok(Math.hypot(...salon.p[0].map((x, i) => x - origin[i])) < 0.001);
  const hours = salon.tags.opening_hours;
  assert.equal(isOpenAt(salon.tags, monday), false);
  assert.equal(isOpenAt(salon.tags, wednesday), true);
  for (const z of [16, 18]) {
    const item = new World(seed).query(centerBox(origin, 68), z).find(f => f.id === salon.id);
    assert.deepEqual(item.tags, salon.tags);
    assert.deepEqual(item.p, salon.p);
  }
  const model = extract(world, centerBox(origin, 45));
  assert.equal(toGeoJSON(model).features.find(f => f.id === salon.id).properties.opening_hours, hours);
  assert.ok(toOSM(model).includes('k="opening_hours" v="' + hours + '"'));
});

test('openAt skips places with unknown hours and filters before applying the nearest result limit', () => {
  const world = new World(seed);
  const params = { radius: 230, limit: 250 };
  const all = world.nearby(origin, 'all', params);
  assert.ok(all.some(f => !f.feature.tags.opening_hours));
  const ids = rows => rows.map(r => r.id);
  for (const openAt of [monday, wednesday, time(6, 21), time(0, 1)]) {
    const expected = all.filter(r => isOpenAt(r.feature.tags, openAt));
    assert.ok(expected.length > 0 && expected.length < all.length);
    assert.deepEqual(ids(world.nearby(origin, 'all', { ...params, openAt })), ids(expected));
    assert.deepEqual(ids(world.nearby(origin, 'all', { ...params, limit: 4, openAt })), ids(expected.slice(0, 4)));
  }
  assert.deepEqual(ids(world.nearby(origin, 'all', params)), ids(all));
  const nearest = world.nearby(origin, 'barber', { ...params, openAt: wednesday })[0];
  assert.equal(nearest.id, all[0].id);
  assert.equal(world.nearby(origin, nearest.name, { ...params, openAt: monday }).length, 0);
  assert.equal(world.nearby(origin, 'barber', { ...params, openAt: time(0, 1) }).length, 0);
  const bar = world.nearby(origin, 'bar', { ...params, openAt: time(0, 1, 59) })[0];
  assert.equal(bar.feature.tags.amenity, 'bar');
  assert.equal(world.nearby(origin, 'bar', { ...params, openAt: time(0, 2) }).length, 0);
});

test('a branch office in another seed keeps a working week in the shop search', () => {
  const world = new World('Survey-10d7022a');
  const p = [670, 86];
  const expected = world.nearby(p, 'post offices', { radius: 100 });
  assert.ok(expected.length);
  assert.deepEqual(world.nearby(p, 'post offices', { radius: 100, openAt: monday }), expected);
  assert.deepEqual(world.nearby(p, 'post offices', { radius: 100, openAt: time(6, 12) }), []);
});
