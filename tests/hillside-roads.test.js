import test from 'node:test';
import assert from 'node:assert/strict';
import { World, route, roadGraph, pathfind, extract, toOSM } from '../src/index.js';
import { site, transport } from '../src/network.js';
import { hillside } from '../src/climbs.js';
import { structureAt } from '../src/grade.js';
import { surveyedRoad } from '../src/pass-grade.js';
import { staysDry } from '../src/alignment.js';
import { naturalTerrain } from '../src/relief.js';
import { length, centerBox, dist, along, sub, dot, unit, intersection, segDist2 } from '../src/math.js';

function road(w, p, id) {
  const f = transport(w, centerBox(p, 820), 2).find(g => g.id === id);
  assert.ok(f, id);
  return f;
}
function drive(w, f) {
  const ps = f.p,
    l = length(ps);
  const graph = roadGraph([f]);
  for (const [from, to] of [
    [0, 1],
    [1, 0]
  ]) {
    const trip = pathfind(graph, along(ps, l * from), along(ps, l * to), { maxSnap: 0.05 });
    assert.ok(trip && Math.abs(trip.metres - l) < 0.05);
  }
  for (const [from, to] of [
    [0.43, 0.59],
    [0.59, 0.43]
  ]) {
    const trip = route(w, along(ps, l * from), along(ps, l * to), { buffer: 190, maxSnap: 0.05 });
    // The original length is horizontal. A switchback still follows the
    // same bends, but the odometer also counts the climb between them.
    assert.ok(trip && Math.abs(length(trip.p) - l * 0.16) < 0.05);
    const { structure } = surveyedRoad(w, f);
    const y = p => structureAt(structure, p, 0);
    const metres = trip.p.slice(1).reduce((m, p, i) => m + Math.hypot(dist(p, trip.p[i]), y(p) - y(trip.p[i])), 0);
    assert.ok(Math.abs(trip.metres - metres) < 0.05);
  }
  assert.ok(staysDry(w, ps));
}

test('an alpine road can double back without a false junction across the hairpin', () => {
  const w = new World('barney'),
    id = 'p2/53/594~p2/54/594',
    f = road(w, [224174, 2482062], id);
  const axis = unit(sub(f.p.at(-1), f.p[0]));
  let reverse = 0;
  for (let i = 1; i < f.p.length; i++) {
    const step = sub(f.p[i], f.p[i - 1]);
    reverse += Math.max(0, -dot(axis, step));
    if (i > 1) assert.ok(dot(unit(step), unit(sub(f.p[i - 1], f.p[i - 2]))) > 0.89);
  }
  assert.ok(reverse > 250);
  drive(w, f);
  const bend = f.p.find((p, i) => i && dot(unit(sub(p, f.p[i - 1])), axis) < -0.3);
  const other = new World(w.seed, { cacheScale: 0.06 });
  const tiny = road(other, bend, id);
  assert.deepEqual(tiny.p, f.p);
  const fs = other.query(centerBox(bend, 160), 16, { roadsOnly: true });
  assert.ok(
    fs.some(g => g.id.startsWith(id) && g.p.some((p, i) => i && segDist2(bend, g.p[i - 1], p) < 0.02 ** 2))
  );
  const crop = extract(other, centerBox(bend, 160));
  assert.ok(crop.features.some(g => g.tags.ref === f.tags.ref));
  assert.match(toOSM(crop), /k="ref" v="N-592"/);
});

test('low hills with a real climb get a gentler road even below 500 metres', () => {
  const w = new World('Survey-b44b0f74'),
    f = road(w, [1736233, -767372], 'p2/415/-184~p2/416/-183');
  const profile = w.roadProfile(f);
  assert.ok(profile.max < 500 && profile.max - profile.min > 95);
  assert.deepEqual(profile.points[0].p, f.p[0]);
  assert.ok(dist(profile.points.at(-1).p, f.p.at(-1)) < 0.001);
  assert.ok(profile.points.every(q => Number.isFinite(q.grade) && w.terrainAt(...q.p).elevation === q.elevation));
  let peak = 0,
    previous = naturalTerrain(w, ...f.p[0]).elevation;
  for (let s = 100; s <= profile.metres; s += 100) {
    const h = naturalTerrain(w, ...along(f.p, s)).elevation;
    peak = Math.max(peak, Math.abs(previous - h));
    previous = h;
  }
  // Previously the same link had a rise of 18 m per 100 m.
  assert.ok(peak <= 12);
  drive(w, f);
  assert.equal(w.roadProfile({ kind: 'point' }), null);
});

test('two adjacent mountain roads share the village junction without weaving across one another', () => {
  const w = new World('London'),
    p = [2181519, -780031];
  const a = road(w, p, 'p2/522/-187~p2/523/-186'),
    b = road(w, p, 'p2/522/-187~p2/523/-187');
  let n = 0;
  for (let i = 1; i < a.p.length; i++)
    for (let j = 1; j < b.p.length; j++) {
      const x = intersection(a.p[i - 1], a.p[i], b.p[j - 1], b.p[j]);
      if (x) {
        n++;
        assert.ok(dist(x.p, a.p[0]) < 0.001 && dist(x.p, b.p[0]) < 0.001);
      }
    }
  assert.equal(n, 1);
  const v = new World(w.seed, { cacheScale: 0.05 });
  assert.deepEqual(road(v, b.p.at(-1), b.id).p, b.p);
  v.clear();
  assert.deepEqual(road(v, p, a.id).p, a.p);
});

test('a low coastal shelf keeps its streets even under a steep regional ridge', () => {
  for (const [seed, tier, x, y] of [
    ['Survey-27879f9c', 2, -4233, -2511],
    ['Survey-937080c0', 1, 967, 54]
  ]) {
    const w = new World(seed);
    const place = site(w, tier, x, y);
    assert.ok(place && !place.coast);
    assert.ok(w.terrainAt(...place.p).elevation < 250);
    assert.equal(hillside(w, place), undefined);
  }
});

test('the hillside village has contour streets and the itinerary visits actual bends', () => {
  const w = new World('barney'),
    p = [224184, 2485776];
  const fs = w.query(centerBox(p, 625), 16);
  const spines = fs.filter(f => f.id.startsWith('p2/54/595/spine/') && f.tags.highway === 'residential');
  assert.ok(spines.length >= 3);
  assert.ok(spines.some(f => f.p.length > 6 && length(f.p) > dist(f.p[0], f.p.at(-1)) * 1.035));
  assert.ok(fs.filter(f => f.tags.building).length > 40);
  const views = w.mountainRoads();
  assert.ok(views.length >= 2 && views.length <= 6);
  for (const view of views) {
    const f = road(w, view.p, view.id);
    assert.ok(f.p.some(p => dist(p, view.p) < 0.001));
    assert.ok(view.description.includes('hairpin') && view.name.includes(f.tags.name));
  }
  assert.deepEqual(new World(w.seed, { cacheScale: 0.08 }).mountainRoads(), views);
});
