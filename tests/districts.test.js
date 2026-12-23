import test from 'node:test';
import assert from 'node:assert/strict';
import { World, districtFor, districtNames, extract, toOSM } from '../src/index.js';
import { centerBox, contains, dist, segDist2, pad } from '../src/math.js';
import { site } from '../src/network.js';
import { fabricDefects, fabricFor } from '../src/fabric.js';
import { buildingHeight } from '../src/grade.js';
import { displayQuery, visibleBuildings } from '../src/display.js';
import { districtPlanFor, commissionTowers, markOfficeAvenues, maxTowerStoreys } from '../src/districts.js';
import { languages } from '../src/languages.js';

const seed = 'Salt-1XQQGTC';
const centres = [['zh', 70, -93, 'point'], ['ru', 74, -25, 'slab'], ['ar', -228, 62, 'court']];

test('each centre has a glass cluster and its own housing scale, with the same frontage in the map packet', () => {
  for (const [region, i, j, housing] of centres) {
    const w = new World(seed), town = site(w, 0, i, j);
    // Include the whole of the outlying groups, even where the old
    // crop would have captured only one corner of a block.
    const b = centerBox(town.p, 840);
    // Generate the map first, including lots that wait for a tower decision.
    const map = displayQuery(w, b, 15);
    const index = new Map([...visibleBuildings(map.houses), ...map.fs].map(f => [f.id, f]));
    const all = new Map(w.query(pad(b, 70), 19).map(f => [f.id, f]));
    const groups = new Map(), forms = new Set();
    for (const [id, f] of index) {
      const t = f.tags, plan = districtFor(t);
      if (!plan || !id.startsWith(town.id + '/')) continue;
      assert.equal(plan.region, region);
      assert.ok(districtNames[plan.district]);
      forms.add(plan.form);
      assert.deepEqual(all.get(id).p, f.p, id);
      assert.deepEqual(all.get(id).tags, t, id);
      assert.deepEqual(fabricDefects(t, f.holes), [], id);
      const door = all.get(id + '/door');
      assert.ok(door && segDist2(door.p[0], f.p[0], f.p[1]) < 1e-8, id);
      const business = all.get(id + '/business');
      if (business) {
        assert.ok(contains(business.p[0], f.p), id);
        assert.ok(!f.holes?.some(r => contains(business.p[0], r)), id);
      }
      if (plan.form !== 'tower') {
        assert.ok(+t['building:levels'] < 20);
        continue;
      }
      const levels = +t['building:levels'];
      assert.equal(t.building, 'commercial');
      assert.equal(fabricFor(t).wall, 'glass');
      assert.equal(f.p.length, 4);
      assert.ok(dist(f.p[0], f.p[1]) >= 13.999 && dist(f.p[1], f.p[2]) >= 13.999);
      assert.equal(buildingHeight(t), levels * 3.18 + 0.24);
      const block = id.split('/lot')[0];
      if (!groups.has(block)) groups.set(block, []);
      groups.get(block).push(levels);
    }
    assert.ok(forms.has(housing) && forms.has('market'), region);
    assert.ok(groups.size >= 1, region);
    for (const levels of groups.values()) {
      assert.ok(levels.length >= 3 && Math.min(...levels) >= 20);
      assert.equal(levels.filter(n => n >= 30).length, 1);
      assert.ok(Math.max(...levels) <= maxTowerStoreys);
      assert.ok(new Set(levels).size >= 3);
    }
    const tower = [...index.values()].filter(f => districtFor(f.tags)?.form === 'tower')
      .sort((a, b) => +b.tags['building:levels'] - +a.tags['building:levels'])[0];
    assert.ok(+tower.tags['building:levels'] > 34, town.name);
    const crop = centerBox(tower.p[0], 4);
    // Reversing cache order or showing only the corner cannot demote a tower.
    w.clear();
    const corner = w.query(crop, 19).find(f => f.id === tower.id);
    assert.deepEqual(corner.tags, tower.tags);
    assert.deepEqual(corner.p, tower.p);
    assert.ok(toOSM(extract(w, crop)).includes('k="elsewhere:district" v="' + tower.tags['elsewhere:district'] + '"'));
  }
});

test('small settlements retain residential streets and workplaces below the tower programme', () => {
  const w = new World(seed);
  for (const [region, t, i, j] of [['zh', 1, -955, 376], ['ru', 2, -2751, 3577], ['ar', 1, -706, 268]]) {
    const town = site(w, t, i, j);
    const local = w.query(centerBox(town.p, 305), 19)
      .filter(f => f.id.startsWith(town.id + '/') && districtFor(f.tags));
    assert.ok(local.length > 20);
    for (const f of local) {
      assert.equal(districtFor(f.tags).region, region);
      assert.ok(+f.tags['building:levels'] <= (t === 2 ? 3 : 6), f.id);
      assert.deepEqual(fabricDefects(f.tags, f.holes), []);
    }
  }
});

test('a constrained lot never forces a single tower, and the plan leaves other regions alone', () => {
  const t = { p: [0, 0], r: 2500, t: 0, population: 190000 };
  const b = { c: [110, 30], A: 21000, kind: 'commercial', s: 13 };
  assert.equal(districtPlanFor({ lang: 'ja' }, t, b), null);
  assert.equal(districtFor({}), null);
  assert.equal(districtFor({ 'elsewhere:district': 'xx/estate/point' }), null);
  const plan = districtPlanFor({ lang: 'zh' }, t, b);
  assert.ok(plan.core);
  const plots = [0, 25, 61].map(x => ({ tags: {}, centre: [x, 0], w: 16, h: 21,
    home: { p: [[x, 0], [x + 16, 0], [x + 16, 21], [x, 21]] }, seed: x, score: 42 }));
  commissionTowers(plan, plots.slice(0, 2));
  commissionTowers(plan, plots, { height: x => x > 65 ? 4 : 0 });
  assert.ok(plots.every(p => !districtFor(p.tags)));
  commissionTowers(plan, plots);
  assert.ok(plots.every(p => districtFor(p.tags).form === 'tower'));
});

test('redevelopment keeps established stairs, service yards and the homes around a historic court', () => {
  const w = new World(seed);
  const sites = [
    [[3725742.67, -4977889.22], 'p0/70/-93/bpoqi1z~bbbabbbaba/lot3-1', 'workUnits', 3, 'gambrel'],
    [[3968271.82, -1349001.96], 'p0/74/-25/b1g6twrv~babaabba/lot3-3', 'estate', 3, 'half-hipped'],
    [[3968885.03, -1348054.68], 'p0/74/-25/budbxa7~abbbbbaa/lot1-1', 'foundry', 2, 'flat'],
    [[-120952.84, -6638189.68], 'p0/-2/-124/bclnyer~baaa/lot3-3', 'courts', 5, 'half-hipped']
  ];
  for (const [p, id, district, floors, roof] of sites) {
    const items = w.query(centerBox(p, 72), 19);
    const f = items.find(a => a.id === id);
    assert.equal(districtFor(f.tags).district, district, id);
    assert.equal(+f.tags['building:levels'], floors, id);
    assert.equal(f.tags['roof:shape'], roof, id);
    assert.ok(items.some(a => a.id === id + '/door'), id);
  }
});

test('commercial avenues prefer separated through streets and keep narrow plots and housing intact', () => {
  const city = (code, population = 215000) => ({
    t: 0, population, p: [0, 0], r: 3000, l: languages.findIndex(l => l.code === code)
  });
  const square = (id, x, y, highway = 'secondary', kind = 'commercial') => ({
    id, c: [x, y], A: 8000, s: 12, kind,
    ps: [[x - 50, y - 40], [x + 50, y - 40], [x + 50, y + 40], [x - 50, y + 40]],
    roads: [{ tags: { highway } }]
  });
  const blocks = [
    square('centre', 0, 0), square('south', 0, 440, 'primary'), square('adjacent', 104, 440, 'residential'),
    square('north', 0, -440), square('east', 440, 0), square('west', -440, 0),
    square('footway', 300, 300, 'footway'), square('out of town', 890, -500),
    square('homes', -300, -300, 'primary', 'residential'),
    { ...square('metro entrance', 310, -310), roadOffset: 3 },
    { ...square('tiny', -340, 340), A: 2300 }, { ...square('fringe', -300, 300), fringe: 0.8 }
  ];
  function planned(town, reverse = false) {
    const list = structuredClone(blocks);
    if (reverse) list.reverse();
    markOfficeAvenues(town, list);
    return list.filter(b => b.officeAvenue).map(b => b.id).sort();
  }
  const chinese = city('zh');
  assert.deepEqual(planned(chinese), ['east', 'north', 'south', 'west']);
  for (const code of ['zh', 'ru', 'ar']) {
    const town = city(code);
    assert.deepEqual(planned(town), planned(town, true));
    assert.deepEqual(planned({ ...town, metro: true }), []);
    assert.deepEqual(planned({ ...town, t: 1 }), []);
    assert.deepEqual(planned({ ...town, t: 2 }), []);
  }
  assert.equal(planned(city('ru')).length, 2);
  assert.equal(planned(city('ar')).length, 1);
  for (const code of ['ru', 'ar', 'en']) assert.deepEqual(planned(city(code, 95000)), []);
  assert.deepEqual(planned(city('en')), []);
  assert.equal(districtPlanFor({ lang: 'zh' }, chinese, blocks[1]).core, false);
  markOfficeAvenues(chinese, blocks);
  assert.ok(districtPlanFor({ lang: 'zh' }, chinese, blocks[1]).core);
  assert.equal(districtPlanFor({ lang: 'zh' }, chinese, blocks[2]).core, false);
});

test('an inward office landmark steps down toward housing and respects its floor plate', () => {
  const t = { p: [0, 0], r: 3500, t: 0, population: 250000 };
  const b = { c: [250, 0], A: 13000, s: 11, kind: 'commercial' };
  const plan = districtPlanFor({ lang: 'zh' }, t, b);
  function heights(plan, span) {
    const lots = [286, 250, 214].map(x => ({
      tags: {}, centre: [x, 0], seed: x, w: 32, h: span, score: 40
    }));
    commissionTowers(plan, lots);
    return lots.map(p => +p.tags['building:levels']);
  }
  const wide = heights(plan, 23);
  assert.ok(wide[2] >= 40 && wide[2] <= maxTowerStoreys);
  assert.ok(wide[0] < wide[1] && wide[1] < wide[2]);
  assert.ok(heights(plan, 14)[2] <= 34);
  assert.ok(heights(districtPlanFor({ lang: 'zh' }, t, { ...b, c: [460, 0], officeAvenue: true }), 23)[2] < wide[2]);
  assert.equal(heights({ ...plan, peak: 99 }, 36)[2], maxTowerStoreys);
});
