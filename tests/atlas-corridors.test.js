import test from 'node:test';
import assert from 'node:assert/strict';
import { World, pathfind, roadGraph } from '../src/index.js';
import { centerBox, hits, length } from '../src/math.js';
import { metersPerPixel } from '../src/world.js';
const seed = 'Survey-95354931',
  m = metersPerPixel(7.65),
  frame = centerBox([-6094019, 1729490], 640 * m, 377.5 * m);
const roads = (w, b, z) =>
  w.query(b, z, { display: true }).filter(f => f.tags.highway && (f.from || f.atlasConnector));

test('the isolated port keeps a real six-road corridor at zoom seven including its intervening town crossings', () => {
  const w = new World(seed),
    atlas = roads(w, frame, 7);
  const refs = ['Р-290', 'Р-480', 'Р-5', 'Р-317', 'Р-328', 'Р-214'];
  const chain = refs.map(ref => atlas.find(f => f.tags.ref === ref));
  assert.ok(chain.every(Boolean));
  assert.equal(chain[0].from, 'p0/-114/31');
  assert.equal(chain.at(-1).from, 'p0/-113/34');
  assert.equal(Math.round(chain.reduce((d, f) => d + length(f.p), 0)), 178788);
  const path = pathfind(roadGraph(atlas), chain[0].p[0], chain.at(-1).p[0], { maxSnap: 0.1 });
  assert.ok(path?.metres < 181000);
  assert.deepEqual(
    path.ways.filter(id => !id.endsWith('/inner')),
    chain.map(f => f.id)
  );
  const traced = w.routes.map.size;
  const full = new Map(w.query(frame, 8).map(f => [f.id, f]));
  for (const f of atlas) {
    assert.deepEqual(f.p, full.get(f.id)?.p, f.id);
    assert.deepEqual(f.tags, full.get(f.id)?.tags, f.id);
  }
  const intercity = [...full.values()].filter(f => f.from && f.tags.highway);
  assert.ok(atlas.filter(f => f.from).length < intercity.length / 3);
  assert.ok(traced < w.routes.map.size);
  assert.ok(roads(w, frame, 6).every(f => f.tier === 0));
});

test('an independent tile keeps the mid-corridor geometry even when neither city is visible', () => {
  const w = new World(seed, { cacheScale: 0.04 }),
    full = roads(w, frame, 7),
    b = centerBox([-6074040, 1741100], 18500);
  const expected = full.filter(f => hits(f.box, b));
  assert.ok(expected.some(f => f.tags.ref === 'Р-480'));
  w.clear();
  assert.deepEqual(roads(w, b, 7), expected);
  assert.deepEqual(roads(new World(seed), b, 7), expected);
});

test('dense inland highways need no secondary network and open water needs no invented link', () => {
  const w = new World('Survey-278a9113');
  const b = centerBox([-15132374, 9201267], 280000, 140000);
  const fs = roads(w, b, 7);
  assert.ok(fs.length > 45);
  assert.ok(fs.every(f => f.tier === 0));
  assert.equal(roads(w, centerBox(w.earth.ocean.p, 100000), 7).length, 0);
});
