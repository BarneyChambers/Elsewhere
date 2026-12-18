import test from 'node:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import assert from 'node:assert/strict';
import { World } from '../src/world.js';
import { candidateReach } from '../src/drainage.js';
import { centerBox, dist, segDist2, contains, intersection } from '../src/math.js';

test('an overflow does not open the original lake inlet or spillway to a dam', () => {
  const w = new World('RangeAudit-16');
  assert.equal(w.riverProfile('river/-257/-1541').receivingLake.id, 'basin/-256/-1541');
  assert.equal(w.riverProfile('river/-256/-1541').spill.lake, 'basin/-256/-1541');
  for (const id of ['river/-257/-1541', 'river/-256/-1541']) {
    assert.equal(candidateReach(w, id), undefined);
    assert.ok(!w.riverProfile(id).dam);
  }
});

test('a tributary across the opposite bank ends on the trunk without crossing it twice', () => {
  const w = new World('RangeAudit-9');
  const stream = w.riverProfile('brook/-728/-1149/5229');
  const trunk = w.riverProfile('river/-729/-1149');
  assert.ok(stream && trunk);
  assert.equal(stream.drainsTo, trunk.id);
  const mouth = stream.points.at(-1);
  assert.deepEqual(mouth.p, trunk.points[stream.joinIndex].p);
  assert.equal(mouth.elevation, trunk.points[stream.joinIndex].elevation);
  for (let i = 1; i < stream.points.length; i++) {
    for (let j = 1; j < trunk.points.length; j++) {
      const hit = intersection(stream.points[i - 1].p, stream.points[i].p, trunk.points[j - 1].p, trunk.points[j].p);
      if (hit) assert.ok(dist(hit.p, mouth.p) < 1e-5);
    }
  }
});

const lake = 'basin/-256/-1541', exit = 'river/-256/-1541';
const first = 'brook/-256/-1542/7316';

test('a waterfall-fed mountain stream crosses a humid lake and follows its overflow to a different catchment', () => {
  const w = new World('RangeAudit-16');
  const reach = w.riverProfile(exit);
  assert.ok(reach, 'missing outlet at RangeAudit-16 lake');
  const trace = w.traceRiver(first, { spacing: 175 });
  assert.ok(trace?.complete);
  assert.ok(trace.sections.some(s => s.id === first));
  assert.ok(trace.sections.some(s => s.id === exit));
  assert.notEqual(trace.basinId, lake);
  for (const [i, q] of trace.points.entries()) if (i) {
    const prior = trace.points[i - 1];
    assert.ok(q.metres > prior.metres, 'duplicate sample distance ' + q.metres);
    assert.ok(q.elevation <= prior.elevation + 0.001);
  }
  const seen = new Set();
  for (let i = 0; i < trace.sections.length; i++) {
    const s = trace.sections[i];
    assert.ok(!seen.has(s.id), s.id);
    seen.add(s.id);
    assert.ok(s.startLevel >= s.endLevel);
    if (i) {
      const prior = trace.sections[i - 1];
      assert.equal(prior.drainsTo, s.id);
      assert.ok(dist(prior.to, s.from) < 1e-5);
      assert.ok(Math.abs(prior.endLevel - s.startLevel) < 0.001);
    }
  }
  const p = reach.points[0].p;
  const pool = w.riversIn(centerBox(p, 900), 12).find(f => f.id === lake);
  assert.equal(pool?.tags.water, 'lake');
  assert.equal(pool.drainsTo, exit);
  assert.equal(w.watercourseAt(...p).water, 'lake');
  assert.equal(w.contextAt(...p).basin.id, trace.basinId);
});

test('the mapped spill is on the shore, flat across the lake and retained in a sparse trace', () => {
  const w = new World('RangeAudit-16');
  const profile = w.riverProfile(exit);
  const p = profile.points[0].p;
  const features = w.riversIn(centerBox(p, 1750), 12);
  const outline = features.find(f => f.id === lake);
  assert.ok(outline.spill);
  assert.equal(profile.spill.lake, lake);
  assert.deepEqual(profile.spill.p, outline.spill.p);
  let travelled = 0;
  for (let i = 1; i < profile.points.length; i++) {
    const q = profile.points[i];
    travelled += dist(q.p, profile.points[i - 1].p);
    assert.equal(q.metres, travelled);
  }
  const { index, p: rim, elevation } = profile.spill;
  assert.ok(index > 0);
  assert.deepEqual(features.find(f => f.id === exit).p[index], rim);
  assert.ok(outline.p.some((q, i, ps) => segDist2(rim, q, ps[(i + 1) % ps.length]) < 1e-8));
  assert.equal(profile.points[index].elevation, elevation);
  for (const sample of profile.points.slice(0, index)) {
    assert.ok(contains(sample.p, outline.p));
    assert.equal(sample.elevation, elevation);
    assert.ok(Math.abs(w.watercourseAt(...sample.p).elevation - elevation) < 1e-6);
  }
  assert.ok(profile.points[index + 1].elevation < elevation);
  const trace = w.traceRiver(first, { spacing: 50000 });
  assert.deepEqual(trace.points.find(q => q.spill === lake).p, rim);
  assert.deepEqual(trace.sections.find(s => s.id === exit).spill, profile.spill);
  profile.spill.p[0] = -1;
  assert.deepEqual(w.riverProfile(exit).spill, trace.sections.find(s => s.id === exit).spill);
});

test('closed and overflowing pools stay distinct across crop order, eviction and different receivers', () => {
  for (const [seed, p, id, reason, last] of [
    ['RangeAudit-16', [19133400, -18631940], 'basin/-256/-1541', 'overflow', 'lake'],
    ['Halcyon', [2785062, -15178267], 'basin/902/-20', 'overflow', 'coast'],
    ['RangeAudit-4', [1234790, -8848158], 'basin/126/-507', 'overflow', 'lake'],
    ['Orion', [100233, 167263], 'basin/5/-10', 'lowland', 'lake'],
    ['Jacaranda', [-6807710, -963870], 'basin/-235/326', 'enclosed', 'lake'],
    ['Douglas', [13096228, -777489], 'basin/759/-112', 'enclosed', 'lake']
  ]) {
    const w = new World(seed, { cacheScale: 0.04 });
    const inspect = zoom => {
      const pool = w.riversIn(centerBox(p, 1750), zoom).find(f => f.id === id);
      assert.ok(pool, seed);
      const channel = w.watercourseAt(...pool.centre);
      assert.equal(channel.id, pool.id);
      assert.equal(channel.drainage, reason);
      assert.equal(pool.drainage, reason);
      const basin = w.contextAt(...pool.centre).basin;
      assert.equal(basin.outlet, last);
      if (reason === 'overflow') {
        assert.notEqual(basin.id, id);
        assert.equal(basin.first, pool.drainsTo);
        assert.equal(channel.drainsTo, pool.drainsTo);
        assert.equal(channel.elevation, pool.spill.elevation);
        assert.deepEqual(channel.sill, pool.spill.p);
        const trace = w.traceRiver(pool.drainsTo, { spacing: 50000 });
        assert.ok(trace.complete);
        assert.equal(trace.basinId, basin.id);
        assert.equal(trace.outlet, last);
      } else {
        assert.equal(basin.id, id);
        assert.equal(basin.termination, reason);
        assert.ok(!channel.sill && !pool.drainsTo);
      }
      return { channel, basin };
    };
    const initial = inspect(12);
    w.clear();
    assert.deepEqual(inspect(10), initial);
    assert.deepEqual(inspect(11), initial);
  }
});

test('the profile can step through lake outlets and clears the control on the next road or stream', () => {
  const nodes = new Map();
  function $(id) {
    if (!nodes.has(id)) nodes.set(id, {
      setAttribute(k,v) { this[k] = v; },
      get valueAsNumber() { return +this.value; }
    });
    return nodes.get(id);
  }
  let marker, centre, changes = 0;
  const ui = {
    $, measure: n => n + ' m', focusMap: (x,y) => centre = [x,y],
    state: { z: 12 }, dist2: (p,q) => (p[0]-q[0])**2
  };
  runInNewContext(readFileSync(new URL('../app/river.js', import.meta.url), 'utf8'), ui);
  const points = [0,1,2,3,4].map(i => ({
    metres: i*100, p: [i*100,0], elevation: 300-i, width: 18,
    ...(i % 2 && { spill: 'basin/' + i + '/0' })
  }));
  const profile = { points, fall: 4, metres: 400 };
  $('profile-range').onchange = () => changes++;
  ui.showHeightProfile(profile, [0,0], p => marker = p);
  const button = $('trace-spill');
  assert.equal(button.hidden,false);
  assert.match($('water-spills').d, /^M/);
  for (const k of [1,3,1]) {
    button.onclick();
    assert.deepEqual(marker, points[k].p);
    assert.deepEqual(centre, marker);
    assert.match($('profile-range')['aria-valuetext'], /lake outlet/i);
  }
  assert.equal(changes, 3);
  ui.showHeightProfile({ ...profile, points: points.map(q => ({...q,spill:null})) }, null, () => {});
  assert.ok(button.hidden);
  assert.equal(button.onclick, null);
  assert.equal($('water-spills').d, '');
});
