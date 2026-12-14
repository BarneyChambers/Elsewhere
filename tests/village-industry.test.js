import test from 'node:test';
import assert from 'node:assert/strict';
import { World, extract, toOSM } from '../src/index.js';
import { centerBox, area, inside } from '../src/math.js';
import { site } from '../src/network.js';

function settlement(w, i, j) {
  const t = site(w, 2, i, j),
    box = centerBox(t.p, 650),
    inner = centerBox(t.p, 550);
  const ids = fs =>
    fs
      .filter(f => f.id.startsWith(t.id + '/') && f.tags.landuse === 'industrial')
      .map(f => f.id)
      .sort();
  const overview = ids(w.query(box, 12));
  const fs = w.query(box, 17),
    detailed = ids(fs);
  assert.deepEqual(detailed, overview);
  const plan = w.townPlan(t),
    budget = plan.industry;
  assert.ok(budget.area <= budget.areaBudget && budget.jobs <= budget.jobBudget);
  const plots = w.parcelsIn(inner).filter(p => p.settlementId === t.id);
  assert.ok(plots.every(p => p.address && p.streetId && p.entranceId && p.accessId));
  const uses = fs.filter(f => inside(f.p[0], inner) && f.id.startsWith(t.id + '/'));
  const cover = type => uses.filter(f => f.tags.landuse === type).reduce((s, f) => s + Math.abs(area(f.p)), 0);
  return {
    box,
    budget,
    plots,
    work: cover('industrial'),
    homes: cover('residential'),
    buildings: uses.filter(f => ['warehouse', 'industrial'].includes(f.tags.building)).length
  };
}
test('a small steppe works serves the village without displacing housing or extending into the hamlet', () => {
  const w = new World('Survey-6fa401aa');
  const village = settlement(w, 777, -362),
    hamlet = settlement(w, 777, -363);
  assert.ok(village.work > 9000 && village.work < village.homes * 0.1);
  assert.ok(village.buildings > 0 && village.buildings <= 6);
  assert.ok(village.plots.filter(p => p.landuse === 'residential').length > 100);
  assert.equal(hamlet.budget.jobs, 0);
  assert.equal(hamlet.work, 0);
  assert.equal(hamlet.buildings, 0);
  assert.ok(hamlet.homes > 19000 && hamlet.plots.length >= 11);
});
test('a forest processing centre has a connected catchment and a local timber supply', () => {
  const w = new World('Hearth');
  const mill = settlement(w, -71, 1056),
    remote = settlement(w, -73, 1057);
  assert.equal(mill.budget.resource, 'timber');
  assert.equal(mill.budget.product, 'lumber');
  assert.ok(mill.budget.catchment > 1000 && mill.budget.jobs > 20 && mill.buildings > 0);
  assert.match(toOSM(extract(w, mill.box, { zoom: 13 })), /k="product" v="lumber"/);
  assert.ok(remote.budget.freight < mill.budget.freight);
  assert.equal(remote.budget.product, null);
  assert.equal(remote.budget.jobs, 0);
});
