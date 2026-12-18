import test from 'node:test';
import assert from 'node:assert/strict';
import { World, extract, toOSM } from '../src/index.js';
import { centerBox, key, dist, line, length } from '../src/math.js';
import { physicalMainlines, mainlineTurnouts } from '../src/topology.js';

const center = [-15132374.62, 9201267.05],
  seed = 'Survey-278a9113';
const tracks = fs => fs.filter(f => f.kind === 'line' && f.tags.railway === 'rail' && f.tags.usage === 'main');
const edge = (a, b) => [a, b].sort().join('/');
function verifyUnique(fs) {
  const seen = new Set();
  for (const f of tracks(fs))
    for (let i = 1; i < f.p.length; i++) {
      const pair = edge(key(f.p[i - 1]), key(f.p[i]));
      assert.ok(!seen.has(pair), f.id);
      seen.add(pair);
    }
  return seen.size;
}

test('four Harigram destinations use two station approaches and keep all branches across zooms and crops', () => {
  const w = new World(seed),
    b = centerBox(center, 550);
  for (const z of [8, 12, 19]) {
    const fs = tracks(w.query(b, z)),
      shared = fs.filter(f => f.railwayLines);
    assert.equal(shared.length, 2);
    assert.ok(Math.abs(shared.reduce((n, f) => n + length(f.p), 0) - 405.9185) < 0.01);
    verifyUnique(fs);
    const names = new Set();
    for (const trunk of shared) {
      assert.equal(trunk.railwayLines.length, 2);
      assert.ok(trunk.p.some(p => dist(p, center) < 0.01));
      const branch = trunk.p.find(p => dist(p, center) > 1);
      for (const rail of trunk.railwayLines) {
        names.add(rail.name);
        assert.ok(fs.some(f => f.tags.name === rail.name && f.p.some(p => dist(p, branch) < 0.001)));
      }
      const narrow = tracks(new World(seed).query(centerBox(branch, 1), z));
      assert.deepEqual(
        narrow.find(f => f.id === trunk.id),
        trunk
      );
    }
    assert.equal(names.size, 4);
  }
});

test('a lead shared across a change of grade retains the order of both railway lines', () => {
  const part = (parent, index, ps, extra = {}) =>
    line(parent + ':' + index, ps, { railway: 'rail', usage: 'main', name: parent, ...extra }, { parent });
  const viaduct = { bridge: 'yes', layer: '1' };
  const fs = physicalMainlines([
    part('Blue', 2, [
      [150, 0],
      [235, 0],
      [310, 65]
    ]),
    part(
      'Red',
      1,
      [
        [80, 0],
        [150, 0]
      ],
      viaduct
    ),
    part('Red', 2, [
      [150, 0],
      [235, 0],
      [280, -70]
    ]),
    part(
      'Blue',
      1,
      [
        [80, 0],
        [150, 0]
      ],
      viaduct
    ),
    part('Blue', 0, [
      [0, 0],
      [80, 0]
    ]),
    part('Red', 0, [
      [0, 0],
      [80, 0]
    ])
  ]);
  const xml = toOSM({ origin: [0, 0], bounds: [-400, -400, 400, 400], features: fs, version: 'test' });
  const ways = new Map();
  for (const [part, id] of xml.matchAll(/<way id="(\d+)".*?<\/way>/g)) {
    const refs = [...part.matchAll(/<nd ref="(\d+)"/g)].map(m => m[1]);
    ways.set(id, refs);
  }
  const routes = xml.split('\n').filter(s => s.includes('k="route" v="railway"'));
  assert.equal(routes.length, 2);
  for (const route of routes) {
    const members = [...route.matchAll(/<member type="way" ref="(\d+)"/g)].map(m => ways.get(m[1]));
    assert.equal(members.length, 4);
    for (let i = 1; i < members.length; i++) assert.equal(members[i - 1].at(-1), members[i][0]);
  }
});

test('four named railway route relations reuse physical way IDs even inside a station-only crop', () => {
  const w = new World(seed);
  for (const radius of [300, 12]) {
    const bundle = extract(w, centerBox(center, radius));
    verifyUnique(bundle.features);
    const xml = toOSM(bundle),
      ways = new Map(),
      seen = new Set();
    for (const [part, id] of xml.matchAll(/<way id="(\d+)".*?<\/way>/g)) {
      if (!part.includes('k="railway" v="rail"')) continue;
      const refs = [...part.matchAll(/<nd ref="(\d+)"/g)].map(m => m[1]);
      ways.set(id, refs);
      for (let i = 1; i < refs.length; i++) {
        const k = edge(refs[i - 1], refs[i]);
        assert.ok(!seen.has(k));
        seen.add(k);
      }
    }
    const routes = xml.split('\n').filter(s => s.includes('k="route" v="railway"'));
    assert.equal(routes.length, 4);
    const members = new Map();
    for (const route of routes) {
      const ids = [...route.matchAll(/<member type="way" ref="(\d+)"/g)].map(m => m[1]);
      assert.equal(ids.length, radius === 300 ? 2 : 1);
      assert.ok(route.includes('हरिग्राम'));
      for (const id of ids) {
        assert.ok(ways.has(id));
        members.set(id, (members.get(id) || 0) + 1);
      }
      if (ids.length > 1) assert.ok(ways.get(ids[0]).some(i => ways.get(ids[1]).includes(i)));
    }
    assert.equal([...members.values()].filter(n => n === 2).length, 2);
  }
});

test('a multi-segment station lead is shared once while other layers and neighbouring tracks stay separate', () => {
  const tags = { railway: 'rail', usage: 'main', gauge: '1435' };
  const a = line(
    'first',
    [
      [0, 0],
      [80, 0],
      [160, 0],
      [240, 40]
    ],
    tags
  );
  const b = line(
    'second',
    [
      [240, -40],
      [160, 0],
      [80, 0],
      [0, 0]
    ],
    tags
  );
  const fs = physicalMainlines([b, a]);
  assert.equal(fs.length, 3);
  const byId = items => new Map(items.map(f => [f.id, f]));
  assert.deepEqual(byId(fs), byId(physicalMainlines([a, b])));
  assert.equal(verifyUnique(fs), 4);
  const [turnout] = mainlineTurnouts(fs);
  assert.deepEqual(turnout.p, [[160, 0]]);
  assert.deepEqual(turnout.mainline, ['first', 'second']);
  assert.deepEqual(mainlineTurnouts(physicalMainlines([a, { ...a, id: 'same' }])), []);
  assert.deepEqual(mainlineTurnouts([a, b]), []);
  for (const tags of [{ layer: '1', bridge: 'yes' }, { tunnel: 'yes' }, { gauge: '1000' }])
    assert.deepEqual(mainlineTurnouts(fs.map(f => f.id === 'second' ? { ...f, tags: { ...f.tags, ...tags } } : f)), []);

  assert.equal(physicalMainlines([a, { ...a, id: 'same' }]).length, 1);
  for (const t of [
    { bridge: 'yes', layer: '1' },
    { tunnel: 'yes', layer: '-1' },
    { gauge: '1000' },
    { railway: 'subway' }
  ]) {
    const other = { ...b, tags: { ...tags, ...t } };
    assert.deepEqual(physicalMainlines([a, other]), [a, other]);
  }
  const near = line(
    'parallel',
    b.p.map(([x, y]) => [x, y + 3]),
    tags
  );
  assert.deepEqual(physicalMainlines([a, near]), [a, near]);
});

test('mainline switches share one XML node with each branch in full and narrow surveys', () => {
  for (const [name, p, count, branches] of [
    ['Survey-f1e9cef3', [11142601, 3132610], 1, 3],
    [seed, center, 2, 2]
  ]) {
    const w = new World(name);
    const features = w.query(centerBox(p, 500), 18);
    const switches = features.filter(f => f.tags.railway === 'switch');
    assert.equal(switches.length, count);
    verifyUnique(features);
    for (const marker of switches) {
      const at = marker.p[0];
      assert.equal(marker.mainline.length, branches);
      const arms = tracks(features).filter(f => f.p.some(q => key(q) === key(at)));
      assert.equal(arms.length, branches + 1);
      assert.equal(arms.filter(f => f.railwayLines).length, 1);
      const crop = centerBox(at, 6);
      const local = new World(name).query(crop, 19);
      assert.deepEqual(local.find(f => f.id === marker.id), marker);
      const xml = toOSM(extract(w, crop));
      const nodes = xml.split('\n').filter(s => s.includes('k="railway" v="switch"'));
      assert.equal(nodes.length, 1);
      const node = nodes[0].match(/<node id="(\d+)"/)[1];
      const ways = xml.split('\n').filter(s => s.includes('k="railway" v="rail"'));
      assert.equal(ways.filter(s => s.includes('<nd ref="' + node + '"')).length, branches + 1);
      const routes = xml.split('\n').filter(s => s.includes('k="route" v="railway"'));
      assert.equal(routes.length, branches);
      for (const arm of arms)
        if (arm.tags.name) assert.ok(routes.some(s => s.includes(arm.tags.name)));
    }
  }
});
