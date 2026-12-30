import test from 'node:test';
import assert from 'node:assert/strict';
import { planRoute } from '../src/routing.js';
import {
  World,
  route,
  roadGraph,
  pathfind,
  extract,
  toOSM,
  clipFeatures,
  levelAt,
  structureAt
} from '../src/index.js';
import { centerBox, dist, lerp, line, add, normal, contains, segDist2 } from '../src/math.js';

const w = new World('Halcyon');
const features = w.cityLevels();
const byKind = kind => features.filter(f => f.transit.kind === kind);
const beam = byKind('guideway')[0],
  deck = byKind('viaduct')[0],
  arcade = byKind('arcade')[0];

test('a suspended service follows the avenue and binds real stations to the surveyed beam', () => {
  const stations = byKind('station');
  assert.ok(stations.length >= 3);
  assert.equal(stations.length, beam.transit.stops.length);
  assert.ok(new Set(stations.map(f => f.tags.name)).size === stations.length);
  assert.equal(beam.tags.monorail, 'suspended');
  assert.ok(byKind('column').length > 50);
  const profile = w.elevationProfile(beam);
  assert.ok(!profile.estimated);
  for (const s of profile.samples) assert.ok(s.structure - s.ground > 8);
  for (const [i, station] of stations.entries()) {
    assert.equal(station.id, beam.transit.stops[i].id);
    const a = station.transit;
    assert.ok(Math.abs(structureAt(beam.structure, station.p[0]) - a.platform - 3.85) < 1e-6);
    const area = w.query(centerBox(station.p[0], 72), 19);
    for (const lift of area.filter(g => g.transit?.kind === 'lift')) {
      assert.ok(area.some(g => g.id === lift.stationId));
      assert.ok(
        !area.some(
          g =>
            g.kind === 'point' &&
            (g.tags.natural === 'tree' || g.tags.highway === 'street_lamp') &&
            dist(g.p[0], lift.p[0]) < 2.35
        )
      );
      assert.ok(!area.some(g => g.kind === 'area' && g.tags.building && contains(lift.p[0], g.p)));
    }
  }
});

test('the connected station hall, street aprons and platform are separate levels', () => {
  const lifts = byKind('lift').filter(f => f.stationId === arcade.transit.station);
  assert.equal(lifts.length, 4);
  const g = roadGraph(features, { mode: 'walk' });
  const through = pathfind(g, lifts[3].p[0], arcade.p[0], { endLevel: -1, maxSnap: 0.01 });
  assert.deepEqual(through.ways, [lifts[3].id + '/-1', arcade.transit.station + '/cross', arcade.id]);
  assert.ok(through.metres > arcade.transit.half + 12);
  const top = byKind('boarding').find(f => f.transit.station === arcade.transit.station);
  const change = pathfind(g, arcade.p[1], top.p[1], { maxSnap: 0.01, startLevel: -1, endLevel: 1 });
  assert.deepEqual(change.ways, [lifts[0].id + '/-1', lifts[0].id + '/1']);
  assert.ok(change.metres > 13);
  assert.equal(
    pathfind(roadGraph(features), arcade.p[1], top.p[1], { maxSnap: 0.01, startLevel: -1, endLevel: 1 }),
    null
  );
  const actual = route(w, lifts[3].p[0], arcade.p[0], { mode: 'walk', buffer: 135, maxSnap: 0.1, endLevel: -1 });
  assert.ok(actual.ways.includes(arcade.id) && actual.ways.includes(lifts[3].id + '/-1'));
});

test('ramp tips join the existing street, the elevated lane crosses without creating junctions', () => {
  const cold = new World(w.seed, { cacheScale: 0.1 });
  const here = deck.p[6],
    fs = cold.query(centerBox(here, 3), 19);
  const copy = fs.find(f => f.id === deck.id);
  assert.deepEqual(copy, deck);
  assert.equal(levelAt(deck, deck.p[0]), 0);
  assert.equal(levelAt(deck, deck.p.at(-1)), 0);
  assert.equal(levelAt(deck, here), 1);
  const f = clipFeatures([deck], centerBox(here, 1))[0];
  assert.ok(f.p.every(q => levelAt(f, q) === 1));
  const top = route(w, deck.p[0], here, { buffer: 150, endLevel: 1, maxSnap: 0.1 });
  assert.deepEqual(top.ways, [deck.id]);
  const surface = route(w, deck.p[0], here, { buffer: 150, maxSnap: 2 });
  assert.ok(surface && !surface.ways.includes(deck.id));
  const mid = deck.p[Math.floor(deck.p.length / 2)],
    v = normal(deck.transit.u);
  const crossing = line('crossing', [add(mid, v, -30), mid, add(mid, v, 30)], { highway: 'residential' });
  const g = roadGraph([deck, crossing]);
  assert.equal(g.nodes.filter(q => dist(q.p, mid) < 0.01).length, 2);
  assert.equal(pathfind(g, mid, crossing.p[0], { maxSnap: 0.01, startLevel: 1 }), null);
  assert.equal(pathfind(g, deck.p[8], deck.p[3], { startLevel: 1, endLevel: 1, maxSnap: 0.01 }), null);
  for (const p of deck.p.slice(12, -12)) assert.ok(structureAt(deck.structure, p) - w.groundAt(...p) > 5.9);
});

test('a drive from the upper street leaves by the ramp and can return to the same lane', () => {
  const k = Math.floor(deck.p.length / 2);
  const a = deck.p[k], b = deck.p[k - 4];
  const ground = planRoute(w, a, b, { mode:'drive' }, 'field');
  const options = { mode:'drive', upperRoads:{ from:deck.id } };
  const outward = planRoute(w, a, b, options, 'field');
  assert.equal(outward.ways[0], deck.id, 'started on the street under U1');
  assert.ok(!ground.ways.includes(deck.id));
  assert.ok(outward.metres > ground.metres + 100);
  assert.ok(outward.p.some(p => dist(p, deck.p.at(-1)) < .01));
  assert.equal(outward.roadbook.steps[0].way, deck.id);
  assert.deepEqual(outward.upperRoads, options.upperRoads);
  assert.notEqual(outward.upperRoads, options.upperRoads);
  const back = planRoute(w, b, a, { mode:'drive', upperRoads:{ to:deck.id } }, 'field');
  assert.equal(back.ways.at(-1), deck.id);
  assert.ok(back.p.some(p => dist(p, deck.p[0]) < .01));
  assert.ok(back.metres > ground.metres + 100);
  const between = planRoute(w, b, a, { mode:'drive', upperRoads:{ from:deck.id, to:deck.id } }, 'field');
  assert.deepEqual(between.ways, [deck.id]);
  assert.ok(between.metres < 45);
  assert.deepEqual(ground, planRoute(w, a, b, { mode:'drive' }, 'field'));
});

test('a drive cannot silently substitute the street for a missing or distant upper lane', () => {
  const k = Math.floor(deck.p.length / 2);
  const a = deck.p[k], b = deck.p[k - 4];
  const query = (upperRoads, mode='drive', start=a) => planRoute(w, start, b, { mode,upperRoads }, 'field');
  assert.equal(query({ from:deck.id + '-removed' }), null);
  assert.equal(query({ to:deck.id + '-removed' }), null);
  assert.equal(query({ from:deck.id }, 'drive', add(a,normal(deck.transit.u),12)), null);
  for (const mode of ['walk','cycle','wheelchair','transit']) assert.equal(query({ from:deck.id },mode), null);
  for (const invalid of [null, {}, [], { from:'' }, { to:1 }, { from:deck.id, level:1 },
    { get from() { throw Error('accessor'); } }]) assert.equal(query(invalid), null);
});

test('a cropped OSM extract does not fuse the two storeys of the lift or shorten a ramp to grade', () => {
  const b = centerBox(arcade.p[1], 24);
  const crop = extract(w, b);
  const xml = toOSM(crop);
  assert.match(xml, /k="railway" v="monorail"/);
  assert.match(xml, /k="level" v="-1"/);
  const down = crop.features.find(g => g.id === arcade.id);
  const up = crop.features.find(
    g => g.transit?.station === arcade.transit.station && g.transit.kind === 'boarding'
  );
  assert.notEqual(levelAt(down, arcade.p[1]), levelAt(up, arcade.p[1]));
  const p = lerp(deck.p[4], deck.p[5], 0.5);
  const ramp = extract(w, centerBox(p, 2)).features.find(g => g.id === deck.id);
  assert.ok(ramp.p.every(q => structureAt(ramp.structure, q) - w.groundAt(...q) > 2.5));
  const clipped = clipFeatures([beam], b)[0];
  assert.ok(clipped.p.some((q, i) => i && segDist2(arcade.p[1], clipped.p[i - 1], q) < 16));
});
