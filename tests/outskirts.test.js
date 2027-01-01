import test from 'node:test';
import assert from 'node:assert/strict';
import { World, extract, route } from '../src/index.js';
import { displayQuery } from '../src/display.js';
import { settlementPressure } from '../src/outskirts.js';
import { centerBox, contains, dist, hits, inside, intersection, lerp, pad, ringsIntersect, segDist2 } from '../src/math.js';

const sorrel = 'Sorrel-1UOCYIS';
const west = [5191360, -9859904, 5191872, -9859136];
const frontage = fs => fs.filter(f => f.fringe);
const yards = fs => fs.filter(f => f.fringe?.part === 'yard');
const crosses = (a, f) => f.kind === 'area' ? ringsIntersect(a.p, f.p) :
  f.p.some((p, i) => i && ringsIntersect(a.p, [f.p[i - 1], p]));

test('development extends out of settlements, thinning into genuine open country', () => {
  for (const t of [{ r: 180 }, { r: 950 }, { r: 3200 }, { metro: true, r: 22300 }]) {
    const town = { ...t, p: [0, 0] };
    const heat = x => settlementPressure([town], [x, 0])?.pressure;
    assert.equal(heat(0), undefined);
    assert.ok(heat(town.r) > 0.64);
    const samples = Array.from({ length: 90 }, (_, i) => heat(town.r + i * (t.metro ? 200 : 40)));
    assert.ok(samples.every((v, i) => !i || v <= samples[i - 1] && v >= samples[i - 1] - 0.1));
    assert.equal(samples.at(-1), 0);
  }
  const world = new World(sorrel);
  const settled = yards(world.query(west, 19)).filter(f => inside(f.fringe.centre, west));
  assert.ok(settled.length >= 6 && settled.length <= 14);
  assert.ok(new Set(settled.map(f => f.fringe.kind)).size >= 6);
  assert.ok(settled.some(f => f.fringe.road) && settled.some(f => !f.fringe.road));
  const remote = yards(world.query(centerBox([5186290, -9860890], 800), 16));
  assert.ok(remote.length < settled.length / 2);
});

test('the same dry yards, doors and power lines survive crops, exports and a cold survey', () => {
  const w = new World(sorrel), features = frontage(w.query(west, 19));
  assert.deepEqual(frontage(displayQuery(w, west, 16).fs), features);
  const exported = extract(w, west, { zoom: 19 }).features;
  assert.ok(exported.some(f => f.tags['elsewhere:site'] === 'salvage'));
  assert.ok(features.some(f => f.tags.power === 'minor_line'));
  assert.ok(features.filter(f => f.tags.building).length >= 4);
  w.clear();
  for (const f of features.reverse()) {
    const p = f.p.find(p => inside(p, west)) || f.p[0];
    assert.deepEqual(w.query(centerBox(p, 0.25), 14).find(q => q.id === f.id), f);
  }
});

test('local drives connect to their own streets for people and vehicles', () => {
  const world = new World(sorrel);
  const fs = world.query(pad(west, 160), 19);
  const yard = world.nearby([5191697, -9859447], 'scrapyard', { radius: 600 })[0];
  assert.ok(yard && yard.feature.fringe.road);
  const drive = fs.find(f => f.id === yard.id + '/lane');
  const road = fs.find(f => f.id === yard.feature.fringe.road);
  assert.deepEqual(yard.p, drive.p.at(-1));
  const goal = road.p.find(p => dist(p, drive.p[0]) > 20 && dist(p, drive.p[0]) < 440);
  for (const mode of ['drive', 'walk']) {
    const trip = route(world, yard.p, goal, { mode, buffer: 360, maxSnap: 0.15 });
    assert.ok(trip?.ways.includes(drive.id));
  }
  const pump = world.nearby([5191374, -9847948], 'petrol station', { radius: 180 })[0];
  assert.ok(pump && pump.feature.fringe.kind === 'fuel');
  const lot = world.query(centerBox(pump.p, 80), 19);
  assert.ok(lot.some(f => f.id === pump.id + '/carpark' && f.tags.amenity === 'parking'));
  assert.ok(lot.some(f => f.id === pump.id + '/kiosk/door' && f.tags.entrance));
});

test('village, town and metropolitan outskirts fit around public corridors and old plots', () => {
  const kinds = new Set();
  for (const [seed, centre, radius] of [
    [sorrel, [5190892, -9848535], 1370],
    ['Salt-1XQQGTC', [2233242, 442978], 830],
    ['Halcyon', [-21400, 0], 830]
  ]) {
    const w = new World(seed, { cacheScale: 0.1 }), b = centerBox(centre, radius);
    const all = w.query(pad(b, 86), 19), local = yards(all).filter(f => inside(f.fringe.centre, b));
    assert.ok(local.length >= 5 && local.some(f => f.fringe.road));
    assert.equal(new Set(all.map(f => f.id)).size, all.length);
    for (const yard of local) {
      kinds.add(yard.fringe.kind);
      const parts = all.filter(f => f.fringe?.id === yard.id);
      for (const f of all) {
        if (f.fringe?.id === yard.id || f.kind === 'point' || !hits(yard.box, f.box)) continue;
        if (f.fringe?.part === 'trail' && f.fringe.to === yard.id) {
          assert.deepEqual(f.p.at(-1), yard.focus);
          continue;
        }
        const t = f.tags;
        if (t.building || t.highway || t.waterway || t.railway || t.natural === 'water' ||
            t.barrier || t.aeroway || t.amenity === 'parking' || f.fringe || f.surface === 'field')
          assert.ok(!crosses(yard, f), yard.id + ' vs ' + f.id);
      }
      for (const f of parts.filter(f => f.tags.building)) {
        assert.ok(f.p.every(p => contains(p, yard.p)));
        const door = parts.find(g => g.id === f.id + '/door');
        assert.ok(door && segDist2(door.p[0], f.p[0], f.p[1]) < 1e-8);
      }
      const lane = parts.find(f => f.fringe.part === 'lane');
      if (lane) assert.ok(all.some(f => !f.fringe && f.kind === 'line' && f.tags.highway &&
        !f.tags.bridge && !f.tags.tunnel && f.p.some((p, i) => i && segDist2(lane.p[0], f.p[i - 1], p) < 0.01)));
    }
  }
  assert.ok(kinds.size >= 11);
});

test('foot trails join neighbouring sites and the tower driveway joins a live road', () => {
  const world = new World(sorrel);
  const features = world.query(pad(west, 310), 19);
  const trails = features.filter(f => f.fringe?.part === 'trail' && hits(west, f.box));
  const byId = new Map(features.map(f => [f.id, f]));
  assert.ok(trails.length >= 6);
  assert.ok(trails.some(f => f.fringe.to && f.fringe.kind === 'cottage'));
  let drive, walk;
  for (const f of trails) {
    const { id, to, road } = f.fringe;
    assert.deepEqual(f.p[0], byId.get(id).focus);
    if (to) assert.deepEqual(f.p.at(-1), byId.get(to).focus);
    if (road) {
      const street = byId.get(road);
      assert.ok(street.p.some((a, i) => i && segDist2(f.p.at(-1), street.p[i - 1], a) < 0.001));
      if (f.tags.highway === 'path') walk = f;
      if (f.tags.service === 'driveway') drive = f;
    }
    for (const obstacle of features) {
      if (!hits(f.box, obstacle.box)) continue;
      const t = obstacle.tags;
      if (t.building || t.natural === 'water' || obstacle.surface === 'field')
        assert.ok(!crosses(obstacle, f), f.id + ' vs ' + obstacle.id);
      if (obstacle.kind === 'line' && (t.waterway || t.barrier || t.railway))
        assert.ok(!f.p.some((p, i) => i && obstacle.p.some((q, j) => j &&
          intersection(f.p[i - 1], p, obstacle.p[j - 1], q))));
    }
    for (let i = 1; i < f.p.length; i++) {
      const a = f.p[i - 1], b = f.p[i], n = Math.ceil(dist(a, b) / 8);
      let y = world.groundAt(...a);
      for (let j = 1; j <= n; j++) {
        const p = lerp(a, b, j / n), z = world.groundAt(...p);
        assert.ok(z > 2.99 && Math.abs(z - y) / (dist(a, b) / n) <= (f.tags.service ? 0.127 : 0.191));
        y = z;
      }
    }
    const middle = f.p[Math.floor(f.p.length / 2)];
    assert.deepEqual(world.query(centerBox(middle, 0.2), 14).find(x => x.id === f.id), f);
  }
  assert.ok(drive && walk);
  for (const [trail, mode] of [[drive, 'drive'], [walk, 'walk']]) {
    const road = byId.get(trail.fringe.road);
    const p = road.p.find(p => dist(p, trail.p.at(-1)) > 20 && dist(p, trail.p.at(-1)) < 500);
    const trip = route(world, trail.p[0], p, { mode, maxSnap: 0.15, buffer: 360 });
    assert.ok(trip?.ways.includes(trail.id));
  }
});
