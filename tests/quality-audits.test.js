import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { line, polygon, point } from '../src/math.js';
import { compareWindow, stats, surveyPlan } from '../tools/continuity-audit.mjs';
import { checkSite, totals } from '../tools/settlement-audit.mjs';

test('the continuity check distinguishes real seams from offscreen changes and extra detail', () => {
  const b = [0, 0, 20, 20];
  const s = (x, name = 'Vale') => point('s', [x, 5], { name, place: 'village' });
  const a = line(
    'a',
    [
      [-4, 5],
      [24, 5]
    ],
    { name: 'Grove', highway: 'tertiary' }
  );
  const a2 = line(
    'a',
    [
      [-2, 5],
      [22, 5]
    ],
    { highway: 'tertiary', name: 'Grove' }
  );
  const outside = line(
    'off',
    [
      [-4, 11],
      [-4, 25],
      [25, 25]
    ],
    { highway: 'residential' }
  );
  const l = point('c', [4, 15], { place: 'country', name: 'Test' });
  const lamp = point('light', [12, 13], { highway: 'street_lamp' });
  const compare = (x, y, z = 17, zoom = false) => compareWindow(x, y, b, z, zoom).misses.map(m => m.kind);
  assert.deepEqual(compare([a, outside], [a2]), []);
  assert.deepEqual(compare([s(10)], [s(11)]), ['changed']);
  assert.deepEqual(compare([s(10)], [s(10, 'Other')]), ['changed']);
  assert.deepEqual(compare([s(10)], [s(10), s(10)]), ['duplicate']);
  assert.deepEqual(compare([s(10)], [lamp]), ['missing', 'extra']);
  assert.deepEqual(compare([l, s(10)], [s(10), lamp], 7, true), []);
  assert.deepEqual(compare([l, s(10)], [s(10)], 6, true), ['missing']);
  assert.deepEqual(compare([a], [], 15, true), ['missing']);
  assert.deepEqual(compare([a], [], 10, true), []);
});

test('the survey reports skipped comparisons and keeps replay cameras separate', () => {
  const plan = surveyPlan(3, 0, true);
  assert.equal(plan.filter(s => s.source === 'review').length, 10);
  assert.ok(plan.some(s => s.source === 'replay' && s.label.startsWith('01/')));
  assert.throws(() => surveyPlan(-1, 3), /positive/);
  assert.throws(() => surveyPlan(3, 1.5), /positive/);
  const s = stats([
    { source: 'fresh', seed: 'one', pan: { checked: 0, misses: [] }, zoom: { checked: 2, misses: [{}] } }
  ]);
  assert.equal(s.fresh.pan.active, 0);
  assert.equal(s.fresh.zoom.flagged, 1);
  assert.equal(s.replay.views, 0);
  const controls = JSON.parse(readFileSync(new URL('../tools/control-sites.json', import.meta.url), 'utf8'));
  assert.equal(controls.length, 119);
  assert.equal(new Set(controls.map(f => f.seed)).size, 24);
  assert.equal(new Set(controls.map(f => f.seed + '/' + f.category)).size, controls.length);
  for (const f of controls) {
    assert.ok(f.p.every(Number.isFinite) && Number.isFinite(f.r) && f.r > 0);
    if (f.category === 'village') assert.ok(f.owner.population > 0 && f.owner.population < 1000);
  }
});

test('access audit detects gaps without counting unrelated platforms or separated rail levels', () => {
  const home = polygon(
    'block/lot1',
    [
      [0, 0],
      [10, 0],
      [10, 10],
      [0, 10]
    ],
    { building: 'house' }
  );
  const door = point('block/lot1/door', [5, 0], { entrance: 'main' });
  const school = polygon(
    'school',
    [
      [30, 0],
      [45, 0],
      [45, 10],
      [30, 10]
    ],
    { building: 'school' }
  );
  const path = line(
    'walk',
    [
      [5, -20],
      [5, 0]
    ],
    { highway: 'footway', width: '4' }
  );
  const tree = point('side/tree/0/1', [6, -9], { natural: 'tree' });
  const station = point('st', [0, 35], { railway: 'station', train: 'yes' });
  const bus = point('bus', [0, 36], { public_transport: 'platform', bus: 'yes' });
  const rail = (id, h = '0') =>
    line(
      id,
      [
        [-20, 35],
        [20, 35]
      ],
      { railway: 'rail', layer: h }
    );
  const base = [home, door, school, station, bus, tree, rail('a'), rail('b', '-1')];
  const row = fs => checkSite({ query: () => fs, seed: 'fixture' }, 'urban', [0, 0], 80);
  const first = row(base);
  assert.equal(first.checks.station.flagged, 1);
  assert.equal(first.checks.schoolDoor.flagged, 1);
  assert.equal(first.checks.residentialDoor.flagged, 1);
  assert.equal(first.checks.sharedTrack.flagged, 0);
  assert.equal(first.checks.tree.flagged, 0);
  const second = row([
    ...base,
    point('e', [40, 0], { entrance: 'main' }),
    point('p', [0, 39], { railway: 'platform' }),
    path,
    rail('c')
  ]);
  assert.equal(second.checks.station.flagged, 0);
  assert.equal(second.checks.schoolDoor.flagged, 0);
  assert.equal(second.checks.residentialDoor.flagged, 0);
  assert.equal(second.checks.sharedTrack.flagged, 1);
  assert.equal(second.checks.tree.flagged, 1);
  const total = totals([first, second, row([])]);
  assert.deepEqual(total.station, { sites: 2, affected: 1, total: 2, flagged: 1 });
});
