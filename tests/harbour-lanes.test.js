import test from 'node:test';
import assert from 'node:assert/strict';
import { World, pathfind, roadGraph } from '../src/index.js';
import { add, centerBox, dist, length, lerp, line, normal, pad, polygon, rectangle, segDist2, sub, unit } from '../src/math.js';
import { site } from '../src/network.js';
import { waterfront } from '../src/coast.js';
import { connectHarbourStreets } from '../src/harbour-access.js';
import { clearOfCorridors, corridorIndex, rightOfWay } from '../src/blocks.js';
import { land } from '../src/terrain.js';

const modes = ['walk', 'cycle', 'drive'];
const snap = { maxSnap: 0.05 };

test('Nusa Wangi keeps the ends of its long walk and opens only the links to actual driveways', () => {
  const w = new World('Faubourg'),
    t = site(w, 1, -436, -959),
    roads = w.query(centerBox(t.p, 1900), 13, { roadsOnly: true }),
    base = t.id + '/b82z0u1',
    spans = roads.filter(f => f.id === base + '/s' || f.id.startsWith(base + '/s/part'));
  assert.deepEqual(spans.map(f => f.tags.highway), ['footway', 'service', 'footway']);
  assert.ok(length(spans[1].p) < 0.5 * spans.reduce((m, f) => m + length(f.p), 0));
  const paths = modes.map(mode => roadGraph(roads, { mode }));
  for (const ending of ['~b/s_shore1', '~baabbba/s', '~bbbab/s_shore1']) {
    const street = roads.find(f => f.id === base + ending);
    const local = w.query(pad(street.box, 54), 18);
    const drives = local.filter(f => f.tags.service === 'driveway' &&
      street.p.some((p, j) => j && segDist2(f.p[0], street.p[j - 1], p) < 0.01 ** 2));
    assert.ok(drives.length, ending);
    for (const f of drives) for (const g of paths) {
      assert.ok(pathfind(g, t.p, f.p[0], snap), f.id);
      assert.ok(pathfind(g, f.p[0], t.p, snap), f.id);
    }
  }
  const links = roads.filter(f => f.id.startsWith(base) && f.tags.service === 'alley' && f.tags.maxspeed === '10');
  assert.ok(links.length >= 3);
  for (const link of links) {
    const box = pad(link.box, 20), lanes = corridorIndex([link], box);
    for (const f of w.query(box, 18)) {
      if (f.tags.building) assert.ok(clearOfCorridors(f.p, f.box, lanes), f.id);
      if (f.tags.highway === 'turning_circle')
        assert.ok(!link.p.some(p => dist(p, f.p[0]) < 0.01), f.id);
    }
    for (let i = 1; i < link.p.length; i++) {
      const a = link.p[i - 1], b = link.p[i], v = normal(unit(sub(b, a)));
      const n = Math.ceil(dist(a, b) / 3);
      for (let j = 0; j <= n; j++) for (const sign of [-1, 1])
        assert.ok(land(w, ...add(lerp(a, b, j / n), v, sign * rightOfWay(link))) > 0);
    }
  }
});

test('clipped harbour streets work both ways, and detached quays remain named walks without changing the shore cache', () => {
  for (const [seed, tier, x, y] of [
    ['Survey-d8257a483bd4', 1, -795, 1535],
    ['Halcyon', 0, -8, 66],
    ['Halcyon', 1, -294, 184],
    ['Shamal', 1, -571, 53]
  ]) {
    const w = new World(seed), t = site(w, tier, x, y),
      cached = structuredClone(waterfront(w, t)),
      box = centerBox(t.p, t.r * 1.65 + 220),
      shores = w.query(box, 11, { roadsOnly: true }),
      roads = w.query(box, 13, { roadsOnly: true });
    assert.deepEqual(waterfront(w, t), cached);
    assert.ok(roads.some(f => f.id.startsWith(t.id + '/harbour/')), t.name);
    for (const mode of modes) {
      const graph = roadGraph(roads, { mode });
      const start = graph.nodes.find(n => dist(t.p, n.p) < 0.01);
      for (const reverse of [false, true]) {
        const next = graph.nodes.map(() => []);
        for (const n of graph.nodes) for (const [j] of n.next)
          if (reverse) next[j].push(n.id);
          else next[n.id].push(j);
        const reached = new Set([start.id]);
        for (const i of reached) for (const j of next[i]) reached.add(j);
        for (const e of graph.edges) if (e.way.startsWith(t.id + '/'))
          assert.ok(reached.has(e.a) && reached.has(e.b), mode + ' ' + e.way);
      }
    }
    if (tier === 0) continue;
    const walk = roads.find(f => f.id.startsWith(t.id + '/waterfront/promenade') && f.tags.highway === 'footway');
    const source = cached.find(f => f.id === walk.id);
    assert.equal(source.tags.highway, 'tertiary');
    assert.equal(walk.tags.name, source.tags.name);
    assert.equal(walk.tags.lanes, undefined);
    assert.equal(walk.tags.maxspeed, undefined);
    assert.equal(shores.find(f => f.id === walk.id).tags.highway, 'footway');
    assert.ok(!roadGraph(roads).edges.some(e => e.way === walk.id));
    for (const f of w.query(pad(walk.box, 65), 18)) if (f.tags.service === 'driveway')
      assert.ok(!walk.p.some((p, j) => j && segDist2(f.p[0], walk.p[j - 1], p) < 0.01 ** 2), f.id);
  }
});

test('a blocked verge selects a dry alternative, without opening restricted passages or a pier', () => {
  const w = new World('Faubourg'),
    p = (x, y) => [-6849626 - x, -15053807 + y],
    main = line('port/harbour/0', [p(0, 0), p(80, 0)], { highway: 'tertiary' }),
    local = line('port/b/s', [p(0, 30), p(80, 30)], { highway: 'residential' }, { turningHead: p(80, 30) }),
    path = (id, ps, tags) => line(id, ps, { highway: 'footway', surface: 'paving_stones', ...tags }, { tier: 3 }),
    shortest = path('port/b1/walk', [p(0, 0), p(0, 30)]),
    other = path('port/b2/walk', [p(80, 0), p(76, 15), p(80, 30)]),
    protectedWays = [
      path('port/b3/walk', [p(20, 0), p(20, 30)], { vehicle: 'no' }),
      path('port/b4/walk', [p(40, 0), p(40, 30)], { access: 'private' }),
      path('port/waterfront/pier', [p(60, 0), p(60, 30)], { man_made: 'pier' })
    ],
    pond = polygon('inlet', rectangle(p(2, 15), [1, 0], 1, 3), { natural: 'water' }, { surface: 'basin' }),
    roads = { plan: [main, local, shortest, other, ...protectedWays], shore: [] };
  const blocked = structuredClone(roads);
  const track = line('branch', [p(72, 15), p(85, 15)], { railway: 'rail' });
  connectHarbourStreets(w, blocked, [track], [pond]);
  assert.deepEqual(blocked, roads);
  connectHarbourStreets(w, roads, [], [pond]);
  assert.deepEqual(roads.plan.filter(f => f.tags.service === 'alley').map(f => f.id), [other.id]);
  assert.ok(!roads.plan.find(f => f.id === local.id).turningHead);
  assert.ok(pathfind(roadGraph(roads.plan), p(0, 0), p(0, 30), snap));
  const first = structuredClone(roads);
  connectHarbourStreets(w, roads, [], [pond]);
  assert.deepEqual(roads, first);
});
