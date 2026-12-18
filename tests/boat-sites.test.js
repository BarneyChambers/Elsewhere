import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, boatSites, boatTier } from '../src/index.js';
import { centerBox, dist, inside, pad } from '../src/math.js';

test('the same full pier stations survive a tighter crop, reversed features and a fresh world', () => {
  const w = createWorld('Halcyon');
  const box = centerBox([333765, 33347], 130);
  const fs = w.query(pad(box, 48), 19);
  const sites = boatSites(w, box, fs);
  assert.ok(sites.length >= 8);
  assert.ok(sites.some(f => f.site === 'harbour') && sites.some(f => f.site === 'marina'));
  assert.ok(sites.every(f => f.gate && f.gate.x % 4 === 0 && !f.gate.id.endsWith('/pier0')));
  assert.equal(new Set(sites.map(f => f.id)).size, sites.length);
  for (const s of sites) {
    assert.ok(w.seafloorAt(...s.p).depth >= s.depth && s.depth > 0.55);
    for (const other of sites) if (other !== s) assert.ok(dist(s.p, other.p) >= 20);
  }
  assert.deepEqual(boatSites(w, box, fs.slice().reverse()), sites);
  const small = centerBox([333824, 33280], 64);
  const expected = sites.filter(s => inside(s.p, small));
  assert.deepEqual(boatSites(createWorld('Halcyon'), small), expected);
});

test('a sparse offshore find is independent of zoom and leaves marked ferry approaches clear', () => {
  const w = createWorld('Halcyon');
  const box = centerBox([-568286, -2733338], 60);
  const [s] = boatSites(w, box);
  assert.ok(s.offshore && s.depth > 14 && s.site === 'mooring' && s.water === 'sea');
  const fs = w.query(pad(box, 48), 19);
  fs.push({ id: 'service', box, tags: { route: 'ferry' } });
  assert.deepEqual(boatSites(w, box, fs), []);
  assert.throws(() => boatSites(w, [0, -1, Infinity, 2]), RangeError);
  assert.throws(() => boatSites(w, [0, 0, 2 ** 39, 3], fs), RangeError);
});

test('a surveyed lake shelf points the port ladder back towards its original bank', () => {
  const w = createWorld('Halcyon');
  const lake = w.formation('formation/-24/-13/maar');
  const chart = boatSites(w, lake.box).find(f => f.id.endsWith('/water/bank/165'));
  assert.ok(chart.swim && chart.site === 'mooring' && chart.water === 'lake');
  assert.equal(chart.side, 1);
  assert.ok(Math.abs(dist(chart.p, chart.edge) - 10.6) < 1e-6);
  assert.ok(w.watercourseAt(...chart.p).depth > 1);
});

test('place-weighted classes stay ordered and rare finds stay scarce across 300,000 independent draws', () => {
  const classes = ['common', 'uncommon', 'rare', 'epic', 'legendary'];
  const count = {};
  for (const site of ['marina', 'harbour', 'pier', 'fishing', 'mooring', 'offshore']) {
    const n = count[site] = Array(5).fill(0);
    for (let seed = 0; seed < 50000; seed++) {
      const selected = site === 'offshore' ? boatTier(seed, 'mooring', true) : boatTier(seed, site);
      n[classes.indexOf(selected)]++;
    }
    assert.equal(n.reduce((a, b) => a + b), 50000);
    if (site === 'offshore') assert.equal(n[0], 0);
    else assert.ok(n[0] > n[1] && n[0] > 30000);
    assert.ok(n[1] > n[2] && n[2] > n[3] && n[3] > n[4] && n[4] < 300);
  }
  assert.ok(count.marina[4] > 65 && count.marina[4] > count.harbour[4]);
  assert.ok(count.fishing[0] > count.pier[0] && count.harbour[2] > count.fishing[2]);
  assert.throws(() => boatTier(1, 'dockyard'), RangeError);
  assert.throws(() => boatTier(1, 'pier', true), RangeError);
});
