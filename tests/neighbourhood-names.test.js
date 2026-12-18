import test from 'node:test';
import assert from 'node:assert/strict';
import { World, extract, toOSM, metersPerPixel } from '../src/index.js';
import { centerBox, dist, inside } from '../src/math.js';
import { venueName, placeName, nameWorshipSites } from '../src/names.js';

test('restaurants in neighbouring blocks keep independent names in search, crops and exports', () => {
  const seed = 'Survey-de01223c',
    w = new World(seed),
    reverse = new World(seed);
  const a = [-17782053.204, 3944913.459],
    b = [-17782158.592, 3945050.727],
    c = [-17782443.434, 3944580.604];
  const shops = w.nearby(a, 'restaurant', { radius: 600, limit: 150 });
  const three = [a, b, c].map(p => shops.find(f => dist(f.p, p) < 0.01));
  assert.deepEqual(
    three.map(f => f.feature.tags.cuisine),
    ['asian', 'pizza', 'regional']
  );
  assert.deepEqual(
    three.map(f => f.feature.tags['addr:housenumber']),
    ['338', '370', '12']
  );
  assert.equal(three[0].name, '四季餐厅');
  assert.match(three[1].name, /披萨$/);
  assert.match(three[2].name, /地方菜馆$/);
  assert.deepEqual(
    w.nearby(a, '四季餐厅', { radius: 600, limit: 20 }).map(f => f.id),
    [three[0].id]
  );
  for (const f of three.reverse()) {
    const box = centerBox(f.p, 14);
    assert.equal(reverse.query(box, 16).find(g => g.id === f.id)?.tags.name, f.name);
    const xml = toOSM(extract(w, box));
    assert.ok(xml.includes('k="name" v="' + f.name + '"'));
  }
  const m = metersPerPixel(15.12),
    frame = centerBox([-17781794, 3944125], 640 * m, 377.5 * m);
  const venues = w
    .query(frame, 15)
    .filter(f => f.kind === 'point' && f.tags.name && (f.tags.amenity || f.tags.shop) && inside(f.p[0], frame));
  assert.ok(venues.length >= 300);
  for (const f of venues)
    for (const g of venues) if (f.id < g.id && f.tags.name === g.tags.name) assert.ok(dist(f.p[0], g.p[0]) > 500);
});

test('specialities respect the sign language, while explicit brands keep their shared name', () => {
  for (const [l, sign] of [
    [2, /Pizza/],
    [10, /পিৎজা/],
    [16, /Pizzeria/],
    [7, /披萨/]
  ]) {
    const t = { l, name: 'Town' },
      p = [800, 520];
    const food = { type: 'restaurant', cuisine: 'pizza' };
    assert.match(venueName(t, 2224014, food, p, new Set()), sign);
    const brand = 'Bellini';
    for (let i = 0; i < 2; i++) {
      assert.equal(venueName(t, i, { ...food, brand }, p, new Set([brand])), brand);
    }
  }
});

test('medical premises have distinct local signs in every language, including the Louvault clinic', () => {
  const clinic = 'p0/0/0/ward/2t~bbaaaba/lot6-2/business';
  const w = new World('Salt-1XQQGTC');
  const office = w.query(centerBox([14.704,125.945],35),19).find(f => f.id === clinic);
  assert.equal(office.tags.amenity, 'doctors');
  assert.equal(office.tags.name, 'Cabinet médical Lorier');
  assert.equal(office.tags['addr:street'], 'Rue de Fleurac');
  assert.equal(office.tags['addr:housenumber'], '6');
  for (let l = 0; l < 17; l++) {
    const t = { l, name: 'Town' };
    const sign = type => venueName(t, 2224014, { type }, [800, 520], new Set());
    const names = ['doctors','dentist','optician','pharmacy','shop'].map(sign);
    assert.equal(new Set(names).size, names.length, l + ' ' + names.join(' / '));
    assert(names.every(text => text && !text.includes('@') && !text.includes('undefined')));
    assert.equal(venueName(t, 2224014, { type: 'doctors', brand: 'Riverside' }, [0,0], new Set()), 'Riverside');
  }
});

test('Spanish roots do not repeat their own modifier and metro names respect nearby villages', () => {
  for (let i = 1; i < 12000; i++)
    assert.doesNotMatch(placeName(3, i * 379), /^(Sol del Sol|Río del Río|Valle del Valle|Sierra de la Sierra)$/);
  const w = new World('Survey-53ecd387'), box = centerBox([-11897, 3828], 27585, 17672);
  const fs = w.query(box, 11).filter(f => f.tags.place && f.tags.name && inside(f.p[0], box));
  const names = new Map(fs.map(f => [f.id, f.tags.name]));
  assert.equal(new Set(names.values()).size, names.size);
  for (const i of [2, 28, 66]) assert.ok(names.has('p0/0/0/metro/centre/' + i));
  for (const id of ['p2/-9/-3', 'p2/-8/2', 'p2/-7/1', 'p2/-6/-3']) {
    assert.ok(names.has(id));
    const point = fs.find(f => f.id === id).p[0];
    w.clear();
    assert.equal(w.query(centerBox(point, 800), 11).find(f => f.id === id).tags.name, names.get(id));
  }
});

test('nearby seafront churches retain distinct local names in search, tight crops and XML', () => {
  const w = new World('Survey-adca1a3a'), p = [290600, -74822];
  const church = 'Chiesa di Poggio di Sotto';
  assert.equal(w.nearby(p, church, { radius: 1100 }).length, 1);
  const hits = w.nearby(p, 'church', { radius: 1100 });
  assert.equal(new Set(hits.map(f => f.name)).size, hits.length);
  for (const id of ['cape/2/b2f2mz4~aa/main', 'cape/2/b7jhy4j~abaaa/main']) {
    const f = hits.find(f => f.id === id);
    assert.match(f.name, /^Chiesa di /);
    w.clear();
    assert.equal(w.query(centerBox(f.p, 2), 18).find(g => g.id === id).tags.name, f.name);
    assert.ok(toOSM(extract(w, centerBox(f.p, 60))).includes(f.name));
  }
  const plans = ['a', 'b', 'c'].map((id, i) => ({ id, kind: 'church', c: [0, i === 2 ? 5500 : i * 500], s: 12, roads: [] }));
  nameWorshipSites({ l: 1, name: 'Eichendorf' }, [...plans].reverse());
  assert.notEqual(plans[0].worshipName, plans[1].worshipName);
  assert.equal(plans[0].worshipName, plans[2].worshipName);
});
