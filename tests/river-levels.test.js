import { test } from 'node:test';
import assert from 'node:assert/strict';
import { World, metersPerPixel } from '../src/index.js';
import { add, centerBox, inside, lerp, length, normal, sub, unit } from '../src/math.js';

test('every complete mountain reach in the survey descends from source to outlet', () => {
  const w = new World('Survey-d0d10597');
  const z = 9.11,
    m = metersPerPixel(z);
  const b = centerBox([-1360934, 3180816], 640 * m, 377.5 * m);
  const reaches = w.riversIn(b, z).filter(f => f.tags.waterway && inside(f.p[0], b) && inside(f.p.at(-1), b));
  // The new survey retains all 77 original sections. Check each of the
  // six additional channels as well as the complete count.
  assert.equal(reaches.length, 83);
  for (const id of ['172/-106', '172/-104', '179/-99', '174/-97', '176/-97', '176/-95'])
    assert.ok(reaches.some(f => f.id === 'river/' + id), id);
  for (const reach of reaches) {
    let last = Infinity;
    for (const p of reach.p) {
      const { elevation, water } = w.terrainAt(...p);
      assert.ok(water);
      assert.ok(elevation >= 0 && elevation <= last, reach.id);
      last = elevation;
    }
    const profile = w.riverProfile(reach.id);
    assert.equal(profile.drainsTo, reach.drainsTo);
    if (reach.drainsTo?.startsWith('river/')) {
      const next = w.riverProfile(reach.drainsTo);
      assert.deepEqual(next.points[0].p, profile.points.at(-1).p);
      assert.equal(next.points[0].elevation, profile.points.at(-1).elevation);
    }
    assert.equal(Math.round(profile.points.at(-1).elevation), last);
    assert.ok(profile.points.every((p, i, ps) => !i || p.elevation <= ps[i - 1].elevation));
  }
});

test('the same water level and width survive eviction, camera changes and external edits', () => {
  const w = new World('Survey-d0d10597', { cacheScale: 0.04 });
  const id = 'river/178/-103',
    profile = w.riverProfile(id);
  assert.equal(profile.water, 'river');
  assert.equal(Math.round(profile.points[0].elevation), 2622);
  assert.equal(Math.round(profile.points.at(-1).elevation), 2619);
  assert.ok(profile.fall > 3 && profile.fall < 3.3);
  // The segment previously shed more than half its fall in its final 5%.
  const tail = profile.points.find(q => q.metres >= profile.metres * 0.95);
  assert.ok(tail.elevation - profile.points.at(-1).elevation < profile.fall * 0.1);
  assert.equal(profile.metres, length(profile.points.map(q => q.p)));
  const mid = profile.points[profile.points.length >> 1];
  const river = w.riversIn(centerBox(mid.p, 2), 16).find(f => f.id === id);
  assert.deepEqual(
    profile.points.map(q => q.p),
    river.p
  );
  assert.deepEqual(
    profile.points.map(q => q.width),
    river.widths
  );
  const terrain = w.terrainAt(...mid.p),
    habitat = w.habitatAt(...mid.p),
    flow = w.watercourseAt(...mid.p);
  assert.equal(flow.id, id);
  assert.ok(Math.abs(flow.bankDistance + mid.width / 2) < 1e-8);
  assert.ok(Math.abs(flow.elevation - mid.elevation) < 1e-8);
  assert.equal(terrain.elevation, Math.round(mid.elevation));
  assert.equal(terrain.water, 'river');
  assert.equal(habitat.natural, 'water');
  assert.equal(habitat.fertile, 0);
  assert.equal(habitat.height, flow.elevation);
  const copy = w.riverProfile(id + '/banks');
  copy.points[0].p[0] = 0;
  assert.deepEqual(w.riverProfile(id), profile);
  w.clear();
  assert.deepEqual(w.riverProfile(id + '/banks'), profile);
  assert.equal(w.riverProfile('river/1/NaN'), null);
  assert.equal(w.riverProfile('river/-999999999999/0'), null);
  assert.equal(w.riverProfile(null), null);
  assert.throws(() => w.watercourseAt(Infinity, 1), TypeError);
});

test('mountain banks descend toward water without a cliff or a suspended channel', () => {
  const w = new World('Survey-b44b0f74');
  // The first bank climbed 412 m in 50 m. Ground on the second fell
  // more than 400 m below the water within the first 200 m.
  for (const [id, i] of [
    ['river/342/-286', 512],
    ['river/341/-287', 204]
  ]) {
    const { points } = w.riverProfile(id),
      q = points[i];
    const across = normal(unit(sub(points[i + 1].p, points[i - 1].p)));
    let previous = q.elevation;
    for (let d = 0; d <= 900; d += 50) {
      const p = add(q.p, across, -(d + q.width / 2));
      const { elevation } = w.terrainAt(...p);
      if (d <= 100) assert.ok(elevation >= q.elevation - 2);
      assert.ok(Math.abs(elevation - previous) < 25, id + ' at ' + d + ' m');
      previous = elevation;
    }
  }
  const highway = new World('Survey-d0d10597');
  const a = [-1285506.5505753292, 3187616.7260904065];
  const b = [-1285227.064114435, 3188013.880588215];
  const start = highway.terrainAt(...a);
  assert.equal(start.water, 'river');
  const end = highway.terrainAt(...b);
  assert.ok(end.elevation > start.elevation && end.elevation - start.elevation < 90);
  highway.clear();
  assert.deepEqual(highway.terrainAt(...b), end);
  assert.deepEqual(highway.terrainAt(...a), start);
});

test('lakes have a common surface, mouths reach zero and displaced tributaries stay on course', () => {
  const w = new World('barney');
  const profile = w.riverProfile('river/-2/-5');
  const lake = w.riversIn(centerBox(profile.points.at(-1).p, 2000), 12).find(f => f.id === profile.drainsTo);
  const level = profile.points.at(-1).elevation;
  assert.equal(w.watercourseAt(...lake.centre).water, 'lake');
  for (const q of lake.p.filter((p, i) => i % 7 === 0)) {
    const interior = lerp(q, lake.centre, 0.15);
    assert.equal(w.watercourseAt(...interior).elevation, level);
    assert.equal(w.terrainAt(...interior).elevation, Math.round(level));
  }
  const mouth = w.riverProfile('river/2/-9');
  assert.equal(mouth.drainsTo, null);
  assert.equal(mouth.points.at(-1).elevation, 0);
  const valley = new World('Valley-0');
  for (const { p, elevation } of valley.riverProfile('river/-1/-1').points)
    assert.equal(valley.terrainAt(...p).elevation, Math.round(elevation));
});

test('lateral reaches preserve both banks and stage across cached segment blocks', () => {
  const w = new World('Halcyon');
  // Independent reference values from the complete polyline scan in 95b1f1e.
  const checks = [
    [18681.771818474765, 15701.35364961163, 162.74625570171486, 0.3958242875256479],
    [26096.008192004134, 11986.03768070261, 152.02441129450366, -1.0542788616590828],
    [31063.958024215215, 6015.60471483532, 141.04447039011006, 0.3692345649272655]
  ];
  for (const points of [checks, checks.toReversed()]) {
    w.clear();
    for (const [x, y, level, edge] of points) {
      const channel = w.watercourseAt(x, y, 50);
      assert.equal(channel.id, 'river/-1/-1');
      assert.ok(Math.abs(channel.elevation - level) < 1e-6);
      assert.ok(Math.abs(channel.bankDistance - edge) < 1e-6);
    }
  }
});
