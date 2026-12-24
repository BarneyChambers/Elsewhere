import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/world.js';
import { bounds, centerBox, cross, dist, intersection, pad, segDist2, sub, unit } from '../src/math.js';
import { segments } from '../src/topology.js';

function survey(seed, p, name) {
  const box = centerBox(p, 95);
  const fs = new World(seed).query(box, 18);
  const water = segments(fs.filter(f => f.tags.waterway), 136, pad(box, 350)).grid;
  const road = fs.filter(f => f.tags.highway && f.tags.name === name);
  assert.ok(road.length && water.query(box).length, name);
  return { water, road, decks: road.filter(f => f.tags.bridge) };
}

test('skew village routes use one short, straight crossing with both landings on dry ground', () => {
  for (const [seed, p, name] of [
    ['Cotswold', [-4185932, 10269806], 'Harholm Road'],
    ['Cotswold', [-3853449, 10129604], 'Spring Road'],
    ['Cotswold', [-4099233, 10289442], 'Fernhurst Road'], // a 625 m survey leg
    ['Elsewhere', [5378490, -8789254], 'Hillhead Road'],
    ['Weald', [-11393289, -9965448], 'Hartwall Road'], // formerly 7° to the bank
    ['Weald', [-11337383, -10040555], 'Langwood Road'] // 34 m wide river
  ]) {
    const { water, decks } = survey(seed, p, name);
    assert.equal(decks.length, 1, name);
    const [deck] = decks;
    assert.equal(deck.p.length, 2, name);
    const [a, b] = deck.p;
    assert.ok(dist(a, b) <= 65, name);
    let crossings = 0;
    for (const g of water.query(pad(deck.box, 45))) {
      const bank = (g.f.widths?.[g.i] ?? g.f.width) / 2;
      for (const q of deck.p) assert.ok(segDist2(q, g.a, g.b) > (bank + 5) ** 2, name);
      if (!intersection(a, b, g.a, g.b)) continue;
      crossings++;
      assert.ok(Math.abs(cross(unit(sub(a, b)), unit(sub(g.a, g.b)))) > 0.8, name);
    }
    assert.equal(crossings, 1, name);
    if (name === 'Hartwall Road') {
      const crop = new World(seed).query(centerBox(p, 8), 15);
      assert.deepEqual(crop.find(f => f.id === deck.id)?.p, deck.p);
    }
  }
});

test('Fernden Road skirts one meander on dry land while Claystead still crosses both tributaries', () => {
  const p = [-12486079, -9814130];
  const { road, water, decks } = survey('Weald', p, 'Fernden Road');
  assert.equal(decks.length, 0);
  for (const f of road) for (let i = 1; i < f.p.length; i++) {
    const a = f.p[i - 1], b = f.p[i];
    if (Math.min(dist(p, a), dist(p, b)) > 300) continue;
    for (const g of water.query(pad(bounds([a, b]), 55))) {
      const bank = (g.f.widths?.[g.i] ?? g.f.width) / 2;
      assert.ok(!intersection(a, b, g.a, g.b));
      assert.ok(Math.min(segDist2(a, g.a, g.b), segDist2(b, g.a, g.b),
        segDist2(g.a, a, b), segDist2(g.b, a, b)) > (bank + 6) ** 2);
    }
  }
  const clay = survey('Cotswold', [-610560, 10220214], 'Claystead Road');
  const channels = new Set();
  for (const f of clay.decks) for (const g of clay.water.query(f.box))
    if (f.p.some((b, i) => i && intersection(f.p[i - 1], b, g.a, g.b))) channels.add(g.f.id);
  assert.equal(channels.size, 2);
});

test('the floodplain below Harbrook meets the lake inlet on both banks', () => {
  const w = new World('Silver'), centre = [13145994, 7472564];
  const road = w.query(centerBox(centre, 75), 19)
    .find(f => f.tags.name === 'Harbrook Road' && f.tags.bridge);
  const channel = w.riverProfile('river/698/-541'), lake = channel.receivingLake;
  assert.ok(road && lake);
  const elevations = road.p.map(p => w.grade.height(...p));
  for (const y of elevations) {
    assert.ok(y >= lake.elevation + 2.6 && y <= lake.elevation + 10);
  }
  w.clear();
  assert.deepEqual(road.p.map(p => w.grade.height(...p)), elevations);
});

test('a village facing a steep valley spreads the descent beyond the abutments', () => {
  for (const [seed, p, name] of [
    ['Quay', [-10696402, 739540], 'Farnley Road'],
    ['Cotswold', [-3611958, 10191667], 'Wincastle Road'],
    ['Weald', [-11330845, -10043504], 'Cleveley Road']
  ]) {
    const w = new World(seed);
    const deck = w.query(centerBox(p, 60), 19).find(f => f.tags.bridge && f.tags.name === name);
    assert.ok(deck, name);
    const a = deck.p[0], b = deck.p.at(-1);
    assert.ok(Math.abs(w.grade.height(...a) - w.grade.height(...b)) < 0.09 * dist(a, b), name);
  }
});
