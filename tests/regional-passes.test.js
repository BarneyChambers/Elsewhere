import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { World, metersPerPixel, roadGraph, pathfind } from '../src/index.js';
import { along, centerBox, inside, length, dist, segDist2, dot, sub, unit } from '../src/math.js';
import { staysDry } from '../src/alignment.js';
import { site, transport } from '../src/network.js';
import { climatePoint, naturalTerrain } from '../src/relief.js';
import { surveyEnds } from './approach-survey.js';

function survey(seed, p, z) {
  const w = new World(seed),
    m = metersPerPixel(z),
    b = centerBox(p, 640 * m, 377.5 * m);
  const roads = transport(w, b, 1).filter(f => ['primary', 'secondary', 'trunk'].includes(f.tags.highway));
  return { w, b, roads };
}
function fingerprint(rows) {
  return createHash('sha256').update(JSON.stringify(rows)).digest('hex').slice(0, 16);
}

function profile(w, b, roads) {
  let steps = 0,
    severe = 0,
    sustained = 0,
    broad = 0,
    raw = 0,
    worst = 0;
  for (const f of roads) {
    const d = length(f.p);
    let previous = null,
      run = 0;
    for (let s = 0; s <= d; s += 500) {
      const p = along(f.p, s);
      if (!inside(p, b)) {
        previous = null;
        run = 0;
        continue;
      }
      const h = w.terrainAt(...p).elevation,
        natural = naturalTerrain(w, ...p).elevation,
        hillside = climatePoint(w, ...p, null);
      if (previous) {
        const change = Math.abs(h - previous.h);
        worst = Math.max(worst, change);
        if (change > 125) {
          severe++;
          if (++run === 2) sustained++;
        } else run = 0;
        if (Math.abs(natural - previous.natural) > 125) raw++;
        if (Math.abs(hillside - previous.hillside) > 125) broad++;
        steps++;
      }
      previous = { h, natural, hillside };
    }
  }
  return { steps, severe, sustained, broad, raw, worst };
}

test('regional passes reduce long steep climbs on the hillside and the public terrain', () => {
  const { w, b, roads } = survey('Survey-d0d10597', [-1360934, 3180816], 9.11);
  // Compare anchors inside the frame so a bend entering its outer corner
  // cannot affect which roads are counted in the connectivity check.
  const anchors = roads.filter(f => inside(f.p[0], b) || inside(f.p.at(-1), b));
  assert.equal(anchors.length, 130);
  assert.equal(
    fingerprint(anchors.map(f => [f.id, ...surveyEnds(w, f), f.tags.highway, f.tags.ref])),
    '74e59f92f96473d6'
  );
  // Separating two overlapping grid streets moved one of the 260 ends.
  // N45 now joins the bend beside the centre. Check both levels of detail.
  const town = site(w, 1, -90, 199);
  const link = anchors.find(f => f.id === town.id + '~p1/-90/200');
  assert.equal(link.tags.ref, 'N45');
  assert.deepEqual(link.p[0], town.rim[3]);
  const local = w.query(centerBox(town.p, 1800), 14, { roadsOnly: true });
  const approach = pathfind(roadGraph(local), town.p, along(link.p, 450), { maxSnap: 0.2 });
  assert.ok(approach && Math.abs(approach.metres - dist(town.p, link.p[0]) - 450) < 0.2);
  for (const f of anchors) {
    assert.ok(staysDry(w, f.p), f.id);
    for (let j = 1; j < f.p.length - 1; j++) {
      const a = unit(sub(f.p[j], f.p[j - 1])),
        c = unit(sub(f.p[j + 1], f.p[j]));
      assert.ok(dot(a, c) > 0.8, f.id);
    }
  }
  // Previous 500 m changes above 125 m were 54 primary and 109 secondary.
  // On natural terrain before riverbank adjustments they were 59 and 111.
  const primary = profile(
    w,
    b,
    roads.filter(f => f.tags.highway === 'primary')
  );
  const secondary = profile(
    w,
    b,
    roads.filter(f => f.tags.highway === 'secondary')
  );
  assert.ok(primary.steps > 1650 && primary.severe < 30 && primary.raw < 35);
  assert.ok(secondary.steps > 2350 && secondary.severe < 70 && secondary.raw < 80);
  assert.ok(primary.broad + secondary.broad < 35);
  assert.ok(primary.sustained + secondary.sustained < 11);
  for (const [ref, offset] of [
    ['N368', 13000],
    ['N340', 16000]
  ]) {
    const f = roads.find(f => f.tags.ref === ref);
    const d = length(f.p);
    assert.ok(d < 1.25 * dist(f.p[0], f.p.at(-1)));
    const trip = pathfind(roadGraph([f], { noded: true }), f.p[0], f.p.at(-1), { maxSnap: 0.05 });
    assert.ok(trip && Math.abs(trip.metres - d) < 0.1);
    assert.ok(profile(w, b, [f]).worst < 200);
    const p = along(f.p, offset),
      view = centerBox(p, 2100);
    const overview = w.query(view, 9, { roadsOnly: true }).find(r => r.id === f.id);
    assert.deepEqual(overview.p, f.p);
    w.clear();
    const detail = w
      .query(view, 13, { roadsOnly: true })
      .filter(r => r.id.startsWith(f.id + ':') && r.tags.ref === ref);
    assert.ok(detail.some(r => r.p.slice(1).some((q, i) => segDist2(p, r.p[i], q) < 0.001)));
  }
});

test('a separate mountain range sees fewer severe rises while the lowland curves stay unchanged', () => {
  const { w, b, roads } = survey('Survey-b44b0f74', [1339889, 7457016], 9.6);
  const { steps, severe, broad, sustained } = profile(w, b, roads);
  // These roads had 168 severe intervals, including 28 runs, and 64 on the broad relief.
  assert.ok(steps > 3000 && severe < 100 && sustained < 16 && broad < 45);
  const low = survey('Halcyon', [0, -165], 10.7);
  assert.equal(low.roads.length, 25);
  assert.equal(fingerprint(low.roads.map(f => [f.id, fingerprint(f.p)])), 'fc9c4764e3b192e5');
});
