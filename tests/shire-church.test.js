import test from 'node:test';
import assert from 'node:assert/strict';
import { corridorIndex, develop, zone } from '../src/blocks.js';
import { toOSM } from '../src/export.js';
import { bounds, contains, line, rectangle, ringsIntersect, segDist2 } from '../src/math.js';
import { pathfind, roadGraph } from '../src/path.js';
import { parishGrounds } from '../src/shire-church.js';

const centre = [4126789.158, -4723663.557];
const axis = [0.6, 0.8];

function campus(detail = 19, shire = true) {
  const ps = rectangle(centre, axis, 96, 84);
  const lane = line('lane', ps.slice(0, 2), { highway: 'residential', name: 'Church Lane' });
  const block = {
    id: 'p2/717/-366/b1', kind: 'church', s: 774, ps, c: centre, A: 96 * 84, box: bounds(ps), axis,
    roads: [lane, { tags: {} }, { tags: {} }, { tags: {} }]
  };
  const town = { name: 'Honeycombe', t: 2, k: 2, l: 2, s: 9861, tags: shire ? { 'elsewhere:village': 'english' } : {} };
  const roads = corridorIndex([lane], block.box);
  return [zone(block, town, roads), ...develop(block, town, roads, detail)];
}

test('a parish church keeps its mapped entrance, grass close and a continuous walk through the lychgate', () => {
  const fs = campus();
  const church = fs.find(f => f.tags.building === 'church');
  const gate = fs.find(f => f.tags.barrier === 'gate');
  const door = fs.find(f => f.tags.entrance === 'main');
  const walk = fs.find(f => f.tags.highway === 'footway');
  assert.equal(church.tags.denomination, 'anglican');
  assert.equal(church.tags['roof:material'], 'stone');
  assert.equal(fs[0].tags.surface, 'grass');
  assert.ok(!fs.some(f => f.tags.amenity === 'parking'));
  assert.equal(gate.tags['gate:type'], 'lychgate');
  assert.deepEqual(walk.p[1], gate.p[0]);
  assert.deepEqual(walk.p.at(-1), door.p[0]);
  assert.ok(church.p.some(p => p[0] === door.p[0][0] && p[1] === door.p[0][1]));
  for (const mode of ['walk', 'wheelchair'])
    assert.ok(pathfind(roadGraph(fs, { mode }), walk.p[0], door.p[0], { maxSnap: 0.01 }));
  assert.deepEqual(campus(15).find(f => f.id === walk.id), walk);
  assert.ok(!campus(15).some(f => f.parish));
  assert.ok(!campus(19, false).some(f => f.parish || f.tags['elsewhere:village']));
  const xml = toOSM({ origin: centre, bounds: fs[0].box, features: fs, version: 'test' }).split('\n');
  const node = xml.find(s => s.includes('k="barrier" v="gate"')).match(/<node id="(\d+)"/)[1];
  assert.ok(xml.some(s => s.includes('<nd ref="' + node + '"/>') && s.includes('k="highway" v="footway"')));
});

test('the carved headstones, yews and walls leave room for both feet beside the path', () => {
  const fs = campus(), garden = fs.filter(f => f.parish);
  const stones = garden.filter(f => f.parish.kind === 'grave');
  const walk = fs.find(f => f.tags.highway === 'footway').p;
  const door = walk.at(-1);
  assert.ok(stones.length >= 12 && stones.length <= 48);
  assert.ok(garden.some(f => f.tags.species === 'Taxus baccata'));
  assert.equal(garden.filter(f => f.parish.kind === 'wall').length, 5);
  assert.equal(new Set(fs.map(f => f.id)).size, fs.length);
  assert.deepEqual(campus(), fs);
  for (const f of garden) {
    if (f.parish.kind === 'gate') continue;
    for (const p of f.p) {
      assert.ok(contains(p, fs[0].p));
      assert.ok(segDist2(p, walk[0], door) > 1.4 ** 2, f.id);
    }
  }
  for (let i = 0; i < stones.length; i++) for (let j = 0; j < i; j++)
    assert.ok(!ringsIntersect(stones[i].p, stones[j].p));
});

test('a channel or concave boundary can take a grave out of a row without moving its neighbours', () => {
  const ps = [[-31, -19], [31, -19], [31, 20], [7, 20], [7, 8], [2, 8], [2, 20], [-31, 20]];
  const block = { id: 'parish', ps, s: 87259 };
  const site = { c: [0, 0], u: [1, 0], w: 31, h: 13 };
  const reach = rectangle([0, -11.7], [1, 0], 62, 0.26);
  const full = [], kept = [];
  parishGrounds(block, { ...site, fits: () => true }, full);
  parishGrounds(block, { ...site, fits: ring => !ringsIntersect(reach, ring) }, kept);
  const lost = full.filter(f => f.parish.kind === 'grave' && ringsIntersect(reach, f.p));
  assert.ok(lost.length && kept.length && !kept.some(f => lost.some(g => g.id === f.id)));
  assert.ok(!kept.some(f => f.tags.barrier));
  for (const f of kept.filter(f => f.parish.kind === 'grave')) {
    assert.ok(f.p.every(p => contains(p, ps)));
    assert.ok(!ringsIntersect(reach, f.p));
    const original = full.find(g => g.id === f.id);
    if (original) assert.deepEqual(f, original);
  }
});
