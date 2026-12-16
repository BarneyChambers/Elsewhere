import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld } from '../src/index.js';
import { oceanSection, coastRay } from '../src/geography.js';

test('signed seafloor rises to shore and tracks a rift down the meandering ocean', () => {
  for (const seed of ['Dacite', 'Halcyon', 'Talon']) {
    const w = createWorld(seed);
    assert.equal(w.seafloorAt(0, 0), null);
    const o = w.earth.ocean;
    let hits = 0;
    for (let v = -1000000; v <= 1000000; v += 200000) {
      const { centre } = oceanSection(w, v);
      const along = u => w.seafloorAt(...o.at(centre + u, v));
      const ridge = along(0),
        flank = along(210000);
      assert.ok(ridge && flank);
      assert.ok(ridge.elevation < 0 && ridge.depth === -ridge.elevation);
      if (ridge.depth < flank.depth - 500 && ridge.forms.includes('mid-ocean-ridge')) hits++;
      const t = w.terrainAt(...o.at(centre, v));
      assert.equal(t.elevation, 0);
      assert.equal(t.bedElevation, ridge.elevation);
    }
    assert.ok(hits >= 8, hits);
    const h = w.earth.head,
      coast = coastRay(w, h.p, h.u, 18000, 90);
    const at = d => w.seafloorAt(coast.shore[0] + d * h.u[0], coast.shore[1] + d * h.u[1]);
    assert.equal(at(-1), null);
    assert.ok(at(1).depth < 1 && at(1).depth > 0);
    assert.ok(at(10).depth > at(1).depth);
  }
});

test('relative plate motion deforms the shared continental profile and survives eviction', () => {
  const w = createWorld('Dacite', { cacheScale: 0.04 });
  const sites = [];
  for (let j = -46; j <= 46; j++)
    for (let i = -26; i <= 26; i++) {
      const p = [i * 311657 + 1000, j * 312499 - 3900];
      const s = w.geologyAt(...p);
      assert.ok(s.plate !== s.neighbour && s.boundaryDistance >= 0);
      assert.ok(Math.abs(Math.hypot(...s.wind.axis) - 1) < 1e-9);
      for (const value of [
        s.shear,
        s.extension,
        s.compression,
        s.ice,
        s.weathering,
        s.wind.supply,
        s.wind.anchors
      ])
        assert.ok(value >= 0 && value <= 1);
      if (Math.abs(s.deformation) > 40 && !s.ocean) sites.push([p, s]);
    }
  assert.ok(sites.some(([, s]) => s.deformation > 100));
  assert.ok(sites.some(([, s]) => s.deformation < 0));
  w.clear();
  for (const [p, s] of sites.reverse()) assert.deepEqual(w.geologyAt(...p), s);
  assert.equal(w.geologyAt(0, 0).deformation, 0);
  assert.throws(() => w.geologyAt(NaN, 0), RangeError);
  assert.throws(() => w.geologyAt(0, 2 ** 41), RangeError);
});
