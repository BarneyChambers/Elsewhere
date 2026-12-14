import test from 'node:test';
import assert from 'node:assert/strict';
import { World, extract, toOSM, metersPerPixel } from '../src/index.js';
import { centerBox, inside } from '../src/math.js';
import { site } from '../src/network.js';
import { placeName, waterNameKind } from '../src/names.js';
import { riverProximity } from '../src/drainage.js';

test('geographic terms in local names respect word and script boundaries', () => {
  const terms = [
    'Beau-sur-Lys',
    'Altensee',
    'Eastport',
    'Mar Viejo',
    'Sjövik',
    'Pine Beach',
    '海山',
    '白港',
    'नदीपुर',
    'تل البحر',
    'নদীপুর',
    'Praia do Sol',
    'Sungai Indah',
    null,
    'Озерск',
    'Denizköy',
    'Marina sul Mare'
  ];
  for (const [i, word] of terms.entries()) {
    if (word) assert.ok(waterNameKind(i, word), word);
    else assert.equal(waterNameKind(i, 'محمد نگر'), undefined);
    assert.equal(typeof placeName(i, 12), 'string');
  }
  for (const [l, s] of [
    [3, 'Santa María'],
    [11, 'Portela do Sol'],
    [11, 'Portão da Cruz'],
    [16, 'Santa Maria della Pace']
  ])
    assert.equal(waterNameKind(l, s), undefined);
});

test('the savanna loses nautical terms without moving the cities or splitting local names', () => {
  const w = new World('Survey-81b1dcd4'),
    m = metersPerPixel(9.31),
    b = centerBox([3810504, 2422700], m * 640, m * 377.5);
  const fs = w.query(b, 9.31, { display: true }).filter(f => f.tags.place && inside(f.p[0], b));
  assert.equal(fs.length, 95);
  assert.ok(!fs.some(f => /(?:^| )(?:Mar|Port|Playa|Costa)(?: |$)/.test(f.tags.name)));
  for (const [j, p, old] of [
    [45, [3747752, 2413060], 'Playa Dorada'],
    [46, [3757592, 2467103], 'Port Viejo']
  ]) {
    const t = site(w, 0, 70, j),
      area = centerBox(t.p, 120);
    assert.deepEqual(t.p.map(Math.round), p);
    assert.equal(placeName(t.l, t.s), old);
    assert.notEqual(t.name, old);
    assert.equal(fs.find(f => f.id === t.id).tags.name, t.name);
    assert.equal(w.placesIn(area, 0)[0].tags['name:es'], t.name);
    const local = extract(w, area, { zoom: 18 });
    assert.equal(local.features.find(f => f.id === t.id).tags.name, t.name);
    assert.ok(toOSM(local).includes('k="name:es" v="' + t.name + '"'));
    w.clear();
    assert.equal(site(w, 0, 70, j).name, t.name);
  }
});

test('a sea port, an inland river and a lake can keep their original terms', () => {
  for (const [seed, t, i, j, kind] of [
    ['r12-coast-0', 0, -1, -2, 'port'],
    ['r12-coast-0', 0, -2, 1, 'river'],
    ['r12-lake-24', 2, 15, -2, 'lake']
  ]) {
    const w = new World(seed),
      a = site(w, t, i, j);
    assert.equal(waterNameKind(a.l, a.name), kind);
    if (kind === 'port') assert.ok(a.port);
    else assert.ok(riverProximity(w, a.p, kind) < [3600, 1800, 850][t]);
  }
});
