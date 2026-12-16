import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/index.js';
import { add, centerBox, contains, dir } from '../src/math.js';
import { basinField, continentalField } from '../src/geography.js';
import { fjordCoast, fjordMargin, fjordSample } from '../src/fjord.js';

test('the glacial trough opens to the ocean over a shallower sill and ends in a closed head', () => {
  const sites = new Set();
  for (const seed of ['Halcyon', 'barney', 'Rime', 'Scarp', 'Skerries']) {
    const w = new World(seed),
      site = fjordCoast(w);
    assert.equal(fjordCoast(w), site);
    sites.add(site.p.join('/'));
    const inlet = site.features.find(f => f.tags.bay === 'fjord');
    assert.ok(inlet.tidal && inlet.tags.natural === 'bay');
    for (const p of site.axis) {
      const q = fjordSample(site, ...p);
      assert.equal(q.water, 'sea');
      assert.ok(q.depth > 0 && q.height === 0);
      assert.ok(fjordMargin(w, ...p, -1) < 0);
    }
    assert.ok(contains(site.axis[100], inlet.p));
    assert.ok(fjordSample(site, ...site.axis[100]).depth > 2 * fjordSample(site, ...site.axis[10]).depth);
    const end = site.axis.at(-1);
    assert.ok(fjordSample(site, ...add(end, site.u, 420)).height > 100);
    for (let i = 0; i <= 1200; i += 25) assert.ok(fjordMargin(w, ...add(site.axis[0], site.u, -i), -1) < 0);
    assert.equal(fjordSample(site, 0, 0), null);
    assert.equal(fjordMargin(w, 0, 0, 0.1), 0.1);
    assert.deepEqual(fjordCoast(new World(seed, { cacheScale: 0.04 })), site);
  }
  assert.equal(sites.size, 5);
});

test('dry ledge, steep inner slopes and snowline use the same elevations as the coastal ceiling', () => {
  const w = new World('Halcyon'),
    site = fjordCoast(w);
  const [stop] = site.stops;
  assert.ok(stop.feature.waterscape.facts.length >= 4);
  assert.equal(fjordSample(site, ...stop.look).water, 'sea');
  for (let i = 0; i < 32; i++) {
    const p = add(stop.p, dir(i), 5);
    const q = fjordSample(site, ...p);
    assert.equal(q.water, null);
    assert.ok(Math.abs(q.height - Number(stop.feature.tags.ele)) < 0.3);
  }
  const peaks = site.features.filter(f => f.tags.natural === 'peak');
  assert.equal(peaks.length, 2);
  for (const f of peaks) {
    const q = fjordSample(site, ...f.p[0]);
    assert.equal(q.cover, 'snow');
    assert.equal(f.tags.ele, q.height.toFixed(1));
  }
  for (const side of [-1, 1]) {
    const p = site.axis[125],
      h = d => fjordSample(site, ...add(p, site.v, d * side)).height;
    assert.ok(h(480) > 220);
    let steep = false;
    for (let d = 10; d <= 700; d += 10) {
      const at = add(p, site.v, d * side);
      const raw = basinField(w, ...at);
      assert.ok(raw < -0.08);
      assert.equal(fjordMargin(w, ...at, raw) < 0, Boolean(fjordSample(site, ...at).water));
      if (h(d)) assert.equal(fjordMargin(w, ...at, raw, true), h(d));
      if (h(d) - h(d - 10) > 25) steep = true;
    }
    assert.ok(steep);
  }
});

test('the atlas exposes the offshore lookout and keeps the inlet connected to the sea', () => {
  const w = new World('Halcyon'),
    site = fjordCoast(w);
  const { feature, p } = site.stops[0];
  assert.ok(continentalField(w, ...p) > 0);
  assert.equal(w.groundAt(...p).toFixed(1), feature.tags.ele);
  assert.ok(w.query(centerBox(p, 8), 17).some(f => f.id === feature.id));
  for (let k = 0; k < site.axis.length; k += 20) {
    const q = site.axis[k];
    assert.ok(continentalField(w, ...q) < 0);
    assert.ok(w.terrainAt(...q).water);
  }
});
