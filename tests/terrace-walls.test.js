import test from 'node:test';
import assert from 'node:assert/strict';
import { World, extract, toOSM } from '../src/index.js';
import { displayQuery, visibleBuildings } from '../src/display.js';
import {
  contains,
  area,
  centerBox,
  pad,
  centroid,
  dist,
  inside,
  hits,
  segDist2,
  ringsIntersect
} from '../src/math.js';
import { sharesPartyWall } from '../tools/parcel-contact.mjs';

function survey(w, b) {
  const buildings = w.query(pad(b, 160), 18);
  const all = new Map(buildings.map(f => [f.id, f]));
  const plots = new Map(w.parcelsIn(pad(b, 78)).map(lot => [lot.buildingId, lot]));
  const packet = displayQuery(w, b, 15);
  const display = new Map([...packet.fs, ...visibleBuildings(packet.houses)].map(f => [f.id, f]));
  const homes = buildings.filter(g => g.tags.building && g.kind === 'area');
  return { all, plots, display, homes };
}

function checkAddress(scene, f) {
  const { all, plots, display } = scene;
  const lot = plots.get(f.id),
    door = all.get(lot.entranceId),
    gate = all.get(lot.accessId),
    street = all.get(lot.streetId);
  assert.ok(door && gate && street, f.id);
  assert.deepEqual(display.get(f.id).p, f.p);
  assert.deepEqual(display.get(f.id).tags, f.tags);
  assert.deepEqual(gate.p.at(-1), door.p[0]);
  assert.ok(segDist2(door.p[0], f.p[0], f.p[1]) < 1e-8);
  assert.ok(street.p.slice(1).some((p, i) => segDist2(gate.p[0], street.p[i], p) < 1e-6));
  assert.equal(lot.address.street, f.tags['addr:street']);
  assert.equal(lot.address.number, f.tags['addr:housenumber']);
  assert.equal(lot.footprint, Math.abs(area(f.p)));
  assert.equal(lot.area, Math.abs(area(lot.p)));
  assert.ok(lot.coverage <= 1.000001 && lot.coverage > 0);
  for (const p of f.p)
    assert.ok(lot.p.some((a, i) => segDist2(p, a, lot.p.at(i - 1)) < 1e-8) || contains(p, lot.p));
}

test('the five isolated homes in Дубино keep their individual frontages and street addresses', () => {
  const seed = 'Survey-3b7783a1',
    w = new World(seed),
    b = centerBox([4279170, -10735324], 136, 80);
  const scene = survey(w, b),
    stem = 'p0/80/-201/b1o0xqd~baabbab/lot';
  const ids = ['0-1', '0-2', '7-0', '1-0', '6-0'].map(suffix => stem + suffix);
  const homes = ids.map(id => scene.all.get(id));
  assert.deepEqual(
    homes.map(h => h.tags['addr:housenumber']),
    ['58', '54', '3', '46', '46']
  );
  assert.notEqual(homes[3].tags['addr:street'], homes[4].tags['addr:street']);
  for (const f of homes) {
    assert.equal(f.tags.house, undefined);
    assert.equal(f.tags.building, 'detached');
    checkAddress(scene, f);
    assert.ok(!scene.homes.some(g => g !== f && hits(g.box, f.box) && ringsIntersect(g.p, f.p)));
  }
  const xml = toOSM(extract(w, centerBox([4279170, -10735276], 46)));
  for (const f of homes.slice(3))
    assert.ok(
      xml
        .split('\n')
        .some(
          line =>
            line.includes('k="building" v="detached"') &&
            line.includes('k="addr:housenumber" v="46"') &&
            line.includes('v="' + f.tags['addr:street'] + '"')
        )
    );
});

test('the coastal district only tags actual party walls and keeps individual doors and parcel boundaries', () => {
  const w = new World('Survey-ff0222a0'),
    p = [13056351, 19803762],
    b = centerBox(p, 251, 148);
  const scene = survey(w, b),
    { all, homes, plots } = scene;
  const rows = homes.filter(g => g.tags.house === 'terraced' && inside(centroid(g.p), b));
  assert.ok(rows.length >= 24);
  for (const f of rows) {
    checkAddress(scene, f);
    const neighbors = homes.filter(g => g !== f && hits(f.box, g.box) && ringsIntersect(f.p, g.p));
    assert.ok(neighbors.length >= 1 && neighbors.length <= 2);
    for (const g of neighbors)
      assert.ok(sharesPartyWall(plots.get(f.id), plots.get(g.id), all), f.id + ' ' + g.id);
  }
  const row = Array.from({ length: 4 }, (_, i) => all.get('p0/245/371/b1ma5s8q~abaaabbbba/lot1-' + i));
  assert.deepEqual(
    row.map(f => f.tags['addr:housenumber']),
    ['43', '47', '51', '55']
  );
  assert.ok(row.every(f => f.tags.house === 'terraced'));
  const narrow = centerBox(centroid(row[2].p), 1);
  const cold = new World(w.seed);
  assert.deepEqual(
    cold.query(narrow, 18).find(f => f.id === row[2].id),
    row[2]
  );
  assert.deepEqual(
    cold.parcelsIn(narrow).find(f => f.buildingId === row[2].id),
    plots.get(row[2].id)
  );
  const data = extract(w, centerBox(centroid(row[2].p), 50)),
    lines = toOSM(data).split('\n');
  const references = row.map(f => {
    const way = lines.find(
      l =>
        l.includes('k="house" v="terraced"') &&
        l.includes('k="addr:housenumber" v="' + f.tags['addr:housenumber'] + '"') &&
        l.includes('k="addr:street" v="' + f.tags['addr:street'] + '"')
    );
    return [...way.matchAll(/<nd ref="(.*?)"/g)].map(m => m[1]).slice(0, -1);
  });
  for (let i = 1; i < references.length; i++)
    assert.equal(references[i].filter(ref => references[i - 1].includes(ref)).length, 2);
});

test('a touching corner, short wall, other block or actual overlap fails a title audit', () => {
  const left = [
      [0, 0],
      [5, 0],
      [5, 5],
      [0, 5]
    ],
    right = [
      [5, 0],
      [10, 0],
      [10, 5],
      [5, 5]
    ];
  const overlap = [
    [5, 0],
    [10, 0],
    [10, 7],
    [3, 7],
    [3, 4],
    [4, 4],
    [4, 6],
    [5, 6],
    [5, 5]
  ];
  const pair = (p, q, other = 'street', s = p, t = q) => {
    const homes = new Map([
      ['a', { p: s, tags: { house: 'terraced' } }],
      ['b', { p: t, tags: { house: 'terraced' } }]
    ]);
    return sharesPartyWall(
      { p, blockId: 'street', buildingId: 'a' },
      { p: q, blockId: other, buildingId: 'b' },
      homes
    );
  };
  assert.ok(pair(left, right));
  assert.ok(!pair(left, right, 'other'));
  assert.ok(
    !pair(
      left,
      right.map(([x, y]) => [x, y + 5])
    )
  );
  const squash = ([x, y]) => [x, y * 0.2];
  assert.ok(!pair(left.map(squash), right.map(squash)));
  assert.ok(!pair(left, overlap, 'street', left, right));
  assert.ok(!pair(left, right, 'street', left, overlap));
});
