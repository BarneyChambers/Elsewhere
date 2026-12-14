import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/index.js';
import { centerBox, dist } from '../src/math.js';
import { continentalField, oceanSection } from '../src/geography.js';
import { summits } from '../src/relief.js';

test('the central ocean stays open north and south of the named basin', () => {
  for (const name of [
    'barney',
    'Halcyon',
    'Mara',
    'Orion',
    'Vela',
    'Cape',
    ...Array.from({ length: 24 }, (_, i) => 'Sea ' + i)
  ]) {
    const w = new World(name),
      o = w.earth.ocean;
    assert.ok(w.terrainAt(...o.p).ocean);
    for (let y = -7200000; y <= 7200000; y += 30000) {
      const { centre, width } = oceanSection(w, y);
      const margin = Math.min(293000, width * 0.35);
      for (const dx of [-margin, 0, margin]) assert.ok(continentalField(w, ...o.at(centre + dx, y)) < 0, name);
    }
  }
});

test('vegetation follows the climate, with no fields on ice or sand', () => {
  const totals = {};
  for (const name of ['Halcyon', 'barney']) {
    const w = new World(name);
    for (const { biome, p } of w.biomeDestinations()) {
      const t = (totals[biome] ??= { n: 0 });
      assert.equal(w.terrainAt(...p).biome, biome);
      for (let x = -5000; x <= 5000; x += 400)
        for (let y = -5000; y <= 5000; y += 400) {
          const a = w.habitatAt(p[0] + x, p[1] + y);
          if (a.biome !== biome) continue;
          t.n++;
          t[a.natural] = (t[a.natural] || 0) + 1;
          if (['dunes', 'ice', 'ocean'].includes(a.biome)) assert.equal(a.fertile, 0);
        }
      if (biome === 'ice') {
        const b = centerBox(p, 3400);
        assert.equal(w.placesIn(b).length, 0);
        assert.ok(!w.query(b, 14).some(f => ['farmyard', 'farmland', 'residential'].includes(f.tags.landuse)));
      }
    }
  }
  for (const [biome, cover, share] of [
    ['dunes', 'sand', 0.64],
    ['alpine', 'bare_rock', 0.46],
    ['wetland', 'wetland', 0.35],
    ['forest', 'wood', 0.6],
    ['taiga', 'wood', 0.62],
    ['rainforest', 'wood', 0.67],
    ['ice', 'glacier', 0.85]
  ]) {
    assert.ok(totals[biome].n > 0 && totals[biome][cover] / totals[biome].n >= share, biome);
  }
});
test('hill shading agrees on both sides of a sheet boundary and at negative coordinates', () => {
  const w = new World('barney');
  for (const z of [5, 10, 14.3, 17.8]) {
    const px = 100000 / 2 ** Math.floor(z);
    const p = [-649190, 3880154];
    const a = w.terrainRaster(centerBox(p, 390 * px, 320 * px), z);
    w.clear();
    const b = w.terrainRaster(centerBox([p[0] + 34 * px, p[1] - 17 * px], 136 * px, 112 * px), z);
    const x = Math.round((b.x - a.x) / a.step),
      y = Math.round((b.y - a.y) / a.step);
    assert.ok(x > 0 && y > 0 && a.step === b.step);
    for (let j = 0; j < b.height; j++) {
      const offset = ((j + y) * a.width + x) * 4;
      assert.deepEqual(
        a.data.subarray(offset, offset + b.width * 4),
        b.data.subarray(j * b.width * 4, (j + 1) * b.width * 4)
      );
    }
  }
});
test('summits match game elevation, language and feature IDs', () => {
  const w = new World(),
    p = w.biomeDestinations().find(d => d.biome === 'alpine').p;
  const a = summits(w, centerBox(p, 10000), 14);
  assert.ok(a.length > 2);
  for (const f of a) {
    assert.equal(Number(f.tags.ele), w.terrainAt(...f.p[0]).elevation);
    assert.equal(f.tags.name, f.tags['name:' + w.languageAt(...f.p[0]).code]);
    assert.ok(dist(p, f.p[0]) < 14200);
  }
  w.clear();
  assert.deepEqual(summits(w, centerBox(p, 10000), 14), a);
});
