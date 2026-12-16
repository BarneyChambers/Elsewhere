import test from 'node:test';
import assert from 'node:assert/strict';
import { World, extract, toOSM, toGeoJSON, roadGraph, structureAt, splitFloor } from '../src/index.js';
import { displayQuery } from '../src/display.js';
import { add, centroid, centerBox, dist, contains, line, normal, lerp } from '../src/math.js';

test('the village survey links both thresholds, both stair flights and a legal terrace to one lot', () => {
  const w = new World('barney'),
    box = centerBox([224226, 2485907], 640);
  const fs = w.query(box, 19),
    byId = new Map(fs.map(f => [f.id, f]));
  const houses = fs.filter(f => f.split);
  const lots = new Map(w.parcelsIn(box).map(l => [l.buildingId, l]));
  assert.ok(houses.length >= 6);
  const walk = roadGraph(fs, { mode: 'walk' });
  const compact = displayQuery(w, box, 15);
  for (const home of houses) {
    const s = home.split,
      lot = lots.get(home.id);
    const door = byId.get(lot.entranceId),
      rear = byId.get(lot.rearEntranceId),
      garden = byId.get(lot.gardenId);
    assert.deepEqual(lot.split, s);
    assert.ok(garden.p.every(q => contains(q, lot.p)));
    assert.deepEqual(door.p[0], s.origin);
    assert.equal(rear.entranceFor, home.id);
    assert.ok(dist(rear.p[0], add(s.origin, normal(s.u), s.depth)) < 1e-6);
    assert.equal(door.structure.start, s.front);
    assert.equal(rear.structure.start, s.rear);
    assert.equal(garden.structure.start, s.garden);
    assert.ok(s.front < s.rear && s.rear < s.garden && Math.abs(s.garden - s.front - 3.06) < 1e-7);
    assert.ok(w.groundAt(...rear.p[0]) > w.groundAt(...door.p[0]));
    const stairs = fs.filter(f => f.propertyId === home.id && f.tags.highway === 'steps');
    assert.equal(stairs.length, 2);
    assert.equal(+stairs[0].tags.step_count + +stairs[1].tags.step_count, 18);
    for (const f of stairs) {
      const { start, end } = f.structure;
      assert.ok(Math.abs((end - start) / Number(f.tags.step_count) - 0.17) < 1e-7);
      assert.equal(
        walk.edges.some(e => e.way === f.id),
        false
      );
      assert.ok(Math.abs(structureAt(f.structure, centroid(f.p)) - (start + end) / 2) < 1e-7);
    }
    assert.deepEqual(
      compact.fs.find(f => f.id === home.id),
      home
    );
    assert.equal(splitFloor(s, s.origin), s.front);
    assert.equal(splitFloor(s, rear.p[0]), s.rear);
  }
});

test('a cold crop, export and the City levels tour describe the same address', () => {
  const w = new World('Halcyon'),
    site = w.levelDestinations().find(a => a.feature.split);
  const f = site.feature,
    s = f.split;
  const zoom = new World(w.seed, { cacheScale: 0.05 });
  const box = centerBox(centroid(f.p), 40);
  const fs = zoom.query(box, 19, { elevations: true }),
    home = fs.find(g => g.id === f.id);
  const rear = fs.find(g => g.id === s.rearEntranceId);
  assert.deepEqual(home.split, s);
  assert.equal(rear.elevation.structure, s.rear);
  assert.equal(home.elevation.structure, s.front);
  assert.equal(fs.find(g => g.id === s.gardenId).elevation.structure, s.garden);
  assert.equal(zoom.query(box, 19).find(g => g.id === f.id).elevation, undefined);
  const bundle = extract(zoom, box);
  const door = bundle.features.find(g => g.id === s.rearEntranceId);
  const exported = bundle.features.find(g => g.id === f.id);
  assert.ok(exported.p.some(q => dist(q, door.p[0]) < 0.001));
  assert.deepEqual(exported.split, s);
  assert.match(toOSM(bundle), /k="building:split_level" v="yes"/);
  assert.ok(toGeoJSON(bundle).features.some(g => g.id === s.gardenId && g.properties.level === '1'));
  const stair = fs.find(g => g.id === f.id + '/garden-steps');
  const crop = extract(w, centerBox(lerp(...stair.p, 0.5), 0.42)).features.find(g => g.id === stair.id);
  assert.deepEqual(crop.structure, stair.structure);
  const sample = w.elevationProfile(crop).samples;
  assert.ok(sample[0].structure > s.rear && sample.at(-1).structure < s.garden);
  w.clear();
  assert.deepEqual(
    w.query(centerBox(centroid(f.p), 0.1), 19).find(g => g.id === f.id),
    f
  );
});

test('physical profiles separate the road, the deck and a below-grade passage without changing the XY shape', () => {
  const w = new World('Halcyon');
  const p = [
    [-100, 0],
    [0, 0],
    [100, 0]
  ];
  const road = line('street', p, { highway: 'residential' });
  const deck = line('deck', p, { highway: 'primary', layer: '1', bridge: 'yes' });
  const walk = line('walk', p, { highway: 'footway', layer: '-1', tunnel: 'yes' });
  const mid = f => w.elevationProfile(f).samples.find(q => q.metres === 100);
  const h = mid(road).structure;
  assert.equal(h, w.groundAt(0, 0));
  assert.equal(mid(deck).structure, h + 4.8);
  assert.equal(mid(walk).structure, h - 4.8);
  assert.equal(w.elevationProfile(deck).estimated, true);
  assert.equal(w.elevationProfile(deck).samples[0].structure, w.groundAt(-100, 0));
  assert.throws(() => w.groundAt(Infinity, 0), TypeError);
});

test('inland streets keep gentle contours and the outer districts roll over longer rises', () => {
  const w = new World('Salt-1XQQGTC');
  // Sample a full 256 m neighbourhood. A constant offset or a few
  // abrupt kerbs would fail either the relief or the slope check.
  function survey(x, z, minRise, maxSlope) {
    const values = [];
    let peak = 0;
    for (let j = -128; j <= 128; j += 16) {
      for (let i = -128; i <= 128; i += 16) {
        const h = w.groundAt(x + i, z + j);
        if (i > -128) peak = Math.max(peak, Math.abs(h - values.at(-1)) / 16);
        if (j > -128) peak = Math.max(peak, Math.abs(h - values.at(-17)) / 16);
        values.push(h);
      }
    }
    const rise = Math.max(...values) - Math.min(...values);
    assert.ok(rise > minRise && peak < maxSlope, 'rise ' + rise + ', steepest grade ' + peak);
    return rise;
  }
  const town = survey(2239946, 446727, 2.5, 0.045);
  const edge = survey(2243185, 446735, 6, 0.09);
  assert.ok(edge > town * 1.5);
  survey(10, 136, 4, 0.055);
});

test('contours agree across a negative region boundary and a cache reset', () => {
  const w = new World('Hollow-18PWFT0', { cacheScale: 0.1 });
  const points = [];
  for (let i = -80; i <= 80; i += 4) points.push([-3723264 + i, 8772921]);
  const heights = points.map(p => w.groundAt(...p));
  for (let i = 1; i < heights.length; i++) assert.ok(Math.abs(heights[i] - heights[i - 1]) < 1.25);
  w.clear();
  assert.deepEqual(points.reverse().map(p => w.groundAt(...p)), heights.reverse());
});

test('the Northwick floodplain stays gentle along the surveyed centreline', () => {
  const w = new World('Halcyon');
  const crossing = [-1163.96, -852.8];
  const water = w.watercourseAt(...crossing);
  const reach = w.riverProfile(water.id).points.filter(q => dist(q.p, crossing) < 75);
  assert.ok(reach.length >= 4);
  for (let i = 1; i < reach.length; i++) {
    const a = reach[i - 1].p,
      b = reach[i].p;
    const fall = w.groundAt(...a) - w.groundAt(...b);
    assert.ok(fall >= 0 && fall < 0.01 * dist(a, b), 'fall ' + fall);
  }
});
