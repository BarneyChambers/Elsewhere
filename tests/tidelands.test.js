import test from 'node:test';
import assert from 'node:assert/strict';
import { World, extract, toGeoJSON, toOSM } from '../src/index.js';
import { centerBox, contains, hits, inside, lerp } from '../src/math.js';
import { sedimentCoast } from '../src/sediment.js';
import { lowlandFrame } from '../src/lowlands.js';
import { basinField, continentalField } from '../src/geography.js';
import { sheets } from '../src/terrain.js';
import { tidelands, tidalMargin, tidalSample } from '../src/tidelands.js';

const worlds = ['Halcyon', 'Ocean', 'Terra', 'London'].map(seed => new World(seed));

test('a different perennial river opens into each tidal estuary and both creeks stay connected to the sea', () => {
  for (const w of worlds) {
    const s = tidelands(w),
      delta = sedimentCoast(w);
    assert.ok(s);
    assert.notEqual(s.source, delta.source);
    assert.ok(!hits(s.box, delta.box) && !hits(s.box, lowlandFrame(w).box));
    const source = w.riverProfile(s.source);
    assert.ok(!source.intermittent);
    assert.deepEqual(s.main.p[0], source.points.at(-1).p);
    assert.equal(s.main.width, Math.round(source.points.at(-1).width));
    const sea = sheets(w, s.box, 14, 'sea');
    const wet = p => sea.some(f => inside(p, f.box) && contains(p, f.p) && !f.holes?.some(h => contains(p, h)));
    assert.equal(s.channels.length, 3);
    for (const c of s.channels) {
      assert.equal(c.tags.tidal, 'yes');
      for (const p of c.p.slice(1)) {
        assert.ok(wet(p) && continentalField(w, ...p) < 0);
        assert.equal(tidalSample(s, ...p, 1).water, 'sea');
      }
    }
    const e = w.terrainAt(...s.estuary.focus),
      l = w.terrainAt(...s.lagoon.focus);
    assert.ok(e.ocean && l.ocean && l.depth > 0 && l.depth < e.depth);
    for (const b of s.banks) {
      const p = b.f.focus;
      assert.ok(!wet(p) && continentalField(w, ...p) > 0);
      assert.equal(w.terrainAt(...p).cover, b.cover);
    }
  }
});

test('the spit attaches to one shore and the tombolo connects dry ground all the way to the crag', () => {
  for (const w of worlds) {
    const s = tidelands(w);
    for (const f of [s.neck, s.spit]) {
      const end = f.p.length / 2;
      assert.ok(basinField(w, ...f.p[0]) > 0);
      assert.ok(basinField(w, ...f.p[end]) < 0);
      for (let i = 1; i < end; i++) {
        const p = lerp(f.p[i], f.p.at(-i), 0.5);
        assert.ok(continentalField(w, ...p) > 0);
        assert.ok(tidalSample(s, ...p, 0).height > 0);
      }
    }
    assert.deepEqual(s.neck.p[s.neck.p.length / 2], s.rock.focus);
    assert.ok(w.groundAt(...s.rock.focus) > w.groundAt(...s.neck.focus));
    assert.equal(tidalMargin(w, s.box[0] - 1, s.box[1], -0.7), -0.7);
    assert.equal(tidalSample(s, s.box[0] - 1, s.box[1], 0), null);
  }
});

test('mudflats and marsh-edge inundation match the surveyed polygons, with all four stops above high water', () => {
  for (const w of worlds) {
    const s = tidelands(w);
    const bands = s.features.filter(f => f.waterscape.inundation);
    assert.equal(bands.length, 6);
    for (const f of bands) {
      for (let i = 2; i < f.p.length / 2; i += 3) {
        const p = lerp(f.p[i], f.p.at(-i), 0.5);
        assert.ok(contains(p, f.p));
        const sample = tidalSample(s, ...p, 0);
        assert.equal(sample.inundation, f.waterscape.inundation);
        assert.ok(!sample.water && sample.height > 0);
        assert.equal(tidalMargin(w, ...p, -1, true), sample.height);
      }
    }
    assert.deepEqual(
      s.stops.map(row => row.feature.waterscape.code),
      ['estuary', 'lagoon', 'spit', 'flats']
    );
    for (const row of s.stops) {
      assert.ok(row.feature.waterscape.facts.length >= 3);
      const sample = tidalSample(s, ...row.p, 0);
      assert.ok(sample.height > 1 && !sample.water && !sample.inundation);
      assert.ok(!bands.some(f => contains(row.p, f.p)));
      assert.ok(!w.terrainAt(...row.p).water);
    }
  }
});

test('tidal geometry survives small crops, cleared caches and map exports', () => {
  const w = worlds[0],
    s = tidelands(w),
    small = new World(w.seed, { cacheScale: 0.04 });
  for (const f of [s.spit, s.neck, s.flats[1], s.lagoon, s.channels[1]]) {
    small.clear();
    const box = centerBox(f.waterscape.centre, 64);
    const found = small.query(box, 17).find(x => x.id === f.id);
    assert.deepEqual(found.waterscape, f.waterscape);
    assert.deepEqual(found.p, f.p);
  }
  const bundle = extract(w, centerBox(s.flats[0].focus, 65));
  assert.ok(toGeoJSON(bundle).features.some(f => f.properties.wetland === 'tidalflat'));
  assert.match(toOSM(bundle), /k="tidal" v="yes"/);
});
