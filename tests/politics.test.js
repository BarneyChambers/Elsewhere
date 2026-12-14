import test from 'node:test';
import assert from 'node:assert/strict';
import { World, metersPerPixel } from '../src/index.js';
import { countryName } from '../src/country-names.js';
import { languageList } from '../src/languages.js';
import { politicalMap } from '../src/politics.js';
import { centerBox, hits, inside, key, length, lerp, pad } from '../src/math.js';
import { land } from '../src/terrain.js';

test('every inhabited country on the continental sample has one real, local capital', () => {
  const w = new World('Survey-7db42ee9'),
    m = metersPerPixel(4.16);
  const box = centerBox([944033, 574509], 640 * m, 377.5 * m);
  const features = w.query(box, 4.16, { display: true });
  const labels = features.filter(f => f.tags.place === 'country');
  const capitals = features.filter(f => f.tags.capital === 'yes');
  const countries = w.countriesIn(box);
  assert.ok(labels.length >= 24 && capitals.length >= 24);
  assert.equal(new Set(capitals.map(f => f.countryId)).size, capitals.length);
  assert.equal(new Set(features.map(f => f.id)).size, features.length);
  assert.deepEqual(
    new Set(countries.map(c => c.id)),
    new Set([...labels.map(c => c.id), ...capitals.map(c => c.countryId)])
  );
  assert.ok(features.some(f => f.tags.boundary === 'administrative' && f.tags.admin_level === '2'));
  assert.ok(!features.some(f => f.tags.admin_level === '4'));
  for (const f of labels) {
    const c = w.countryAt(...f.p[0]);
    assert.equal(c.id, f.id);
    assert.deepEqual(c.capital, f.capital);
    assert.equal(f.tags['name:' + c.language], c.name);
    assert.equal(w.languageAt(...c.p).code, c.language);
    assert.equal(w.languageAt(...c.capital.p).code, c.language);
    assert.equal(w.countryAt(...c.capital.p).id, c.id);
    const actual = w.placesIn(centerBox(c.capital.p, 2), 0).filter(a => a.id === c.capital.id);
    assert.equal(actual.length, 1);
    assert.equal(actual[0].tags.capital, 'yes');
    assert.equal(actual[0].countryId, c.id);
    assert.equal(actual[0].name, c.capital.name);
  }
  const home = w.countryAt(0, 0);
  assert.equal(home.capital.id, w.home.id);
  assert.equal(w.countryAt(...w.earth.ocean.p), null);
  assert.throws(() => w.countryAt(NaN, 4), TypeError);
  assert.throws(() => w.countriesIn([3, 2, 1, 0]), RangeError);
});

test('frontiers stay dry, joined and identical on overlapping map queries', () => {
  for (const [seed, x, y, z] of [
    ['barney', 1005340, -444561, 4],
    ['Halcyon', -141570, 0, 7],
    ['Borders 4', -146473, 142196, 8]
  ]) {
    const w = new World(seed),
      m = metersPerPixel(z),
      box = centerBox([x, y], 601 * m, 372 * m);
    const view = centerBox([x + 102 * m, y + 134 * m], 286 * m, 172 * m);
    const frame = politicalMap(w, box, z);
    const sub = politicalMap(new World(seed), view, z);
    assert.deepEqual(
      sub,
      frame.filter(f => hits(f.box, view))
    );
    const lines = frame.filter(f => f.kind === 'line'),
      nodes = new Map(),
      ends = [];
    assert.ok(lines.length);
    for (const f of lines) {
      assert.ok(length(f.p) > 0);
      assert.equal(f.tags.boundary, 'administrative');
      for (let i = 0; i < f.p.length; i++) {
        const p = f.p[i],
          h = land(w, ...p);
        assert.ok(h > 0, f.id);
        if (i) assert.ok(land(w, ...lerp(f.p[i - 1], p, 0.5)) > 0, f.id);
        const id = key(p, 100);
        nodes.set(id, (nodes.get(id) || 0) + 1);
        if ((i === 0 || i === f.p.length - 1) && inside(p, pad(box, -60)) && h > 0.006) ends.push(id);
      }
    }
    for (const id of ends) assert.ok(nodes.get(id) > 1, seed + ' leaves a border hanging at ' + id);
    if (z === 7) assert.ok(lines.some(f => f.tags.admin_level === '4'));
  }
});

test('island shelves and open channel shoulders have continuous coast fields', () => {
  for (const [seed, x, y] of [
    ['Borders 4', -146472.62227417, 142195.86588623],
    ['barney', -1534907.454941025, -2318405.2359951776]
  ]) {
    const w = new World(seed),
      h = land(w, x, y);
    for (const [u, v] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1]
    ])
      assert.ok(Math.abs(land(w, x + u, y + v) - h) < 0.002, seed);
  }
});

test('each country naming pack covers 128 slots without nearby repetitions', () => {
  assert.equal(languageList.length, 16);
  for (const { code } of languageList) {
    const labels = new Set();
    for (let j = -16; j < 16; j++)
      for (let k = 0; k < 4; k++) {
        const name = countryName(code, 839, -8, j, k);
        assert.ok(name.trim() && !name.includes('undefined'), code);
        labels.add(name);
      }
    assert.equal(labels.size, 128, code);
  }
});

test('neighbouring countries avoid translation repeats in every language', () => {
  for (const { code } of languageList) {
    for (const seed of [839, 1451987]) {
      const names = new Set();
      for (let i = -5; i < 3; i++)
        for (let j = -2; j < 2; j++)
          for (let k = 0; k < 4; k++) {
            const name = countryName(code, seed, i, j, k);
            assert.notEqual(countryName(code, seed, i + 1, j - 5, k), name);
            names.add(name);
          }
      assert.equal(names.size, 128, code);
    }
  }
});

test('country labels, Places and inspection agree after evicting the territory cache', () => {
  const w = new World('Survey-33c86510', { cacheScale: 0.04 });
  const m = metersPerPixel(5.34),
    box = centerBox([-5196054, -521121], 640 * m, 377.5 * m);
  const labels = w.query(box, 5, { display: true }).filter(f => f.tags.place === 'country' && inside(f.p[0], box));
  const english = labels.filter(f => f.tags['name:en']);
  assert.ok(english.length >= 10);
  const roots = english.map(f => f.tags.name.replace(/(land|ia|mark|vale|mere|wick|shire|haven)$/, ''));
  assert.equal(new Set(roots).size, roots.length);
  w.clear();
  const places = w.countriesIn(box);
  w.clear();
  for (const label of labels) {
    const record = places.find(t => t.id === label.id);
    assert.equal(record.name, label.tags.name);
    assert.deepEqual(w.countryAt(...label.p[0]), record);
    assert.equal(record.capital?.id, label.capital?.id);
  }
});
