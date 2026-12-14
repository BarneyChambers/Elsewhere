import test from 'node:test';
import assert from 'node:assert/strict';
import { World, pathfind, roadGraph } from '../src/index.js';
import { centerBox, dist2, line, segDist2 } from '../src/math.js';
import { finishSpines } from '../src/fringe.js';

const reaches = (f, p) => f.p.slice(1).some((q, i) => segDist2(p, f.p[i], q) < 0.01);

test('collectors in a coastal and two rotated inland grids stop at live junctions', () => {
  const w = new World('Survey-ca4a6c3c');
  for (const centre of [
    [280387, -176761],
    [275796, -177182],
    [285232, -179014]
  ]) {
    const fs = w.query(centerBox(centre, 1800), 17);
    const publicWays = fs.filter(f => f.kind === 'line' && f.tags.highway && f.tags.access !== 'private');
    const streets = publicWays.filter(
      f =>
        !['footway', 'path', 'track', 'cycleway', 'service', 'motorway', 'motorway_link'].includes(f.tags.highway)
    );
    const collectors = streets.filter(
      f => f.id.includes('/spine/') && ['secondary', 'tertiary'].includes(f.tags.highway)
    );
    const tails = streets.filter(f => f.id.includes('/spine/') && f.id.includes('/tail-'));
    assert.ok(collectors.length >= 2 && tails.length);
    const graph = roadGraph(fs);
    for (const f of collectors) {
      for (const p of [f.p[0], f.p.at(-1)]) {
        assert.ok(
          streets.some(g => !g.id.startsWith(f.id) && reaches(g, p)),
          f.id
        );
        assert.ok(pathfind(graph, p, centre, { maxSnap: 1 }), f.id);
      }
    }
    for (const f of tails) {
      assert.equal(f.tags.highway, 'residential');
      assert.equal(f.tags.lanes, undefined);
      assert.ok(f.turningHead && dist2(f.turningHead, f.p.at(-1)) < 1e-6);
      assert.ok(fs.some(g => g.tags.highway === 'turning_circle' && dist2(f.turningHead, g.p[0]) < 1e-6));
      assert.ok(pathfind(graph, f.turningHead, centre, { maxSnap: 1 }), f.id);
    }
    const names = new Set(collectors.map(f => f.tags.name));
    const homes = new Map(
      fs.filter(f => f.tags.building && names.has(f.tags['addr:street'])).map(f => [f.id, f.tags['addr:street']])
    );
    const access = fs.filter(f => f.id.endsWith('/access') && homes.has(f.id.slice(0, -7)));
    assert.ok(access.length > 10);
    for (const f of access)
      assert.ok(
        publicWays.some(g => g.tags.name === homes.get(f.id.slice(0, -7)) && reaches(g, f.p[0])),
        f.id
      );
  }
});

test('a true cul-de-sac survives and graded crossings never anchor an arterial', () => {
  const main = line(
    'a/spine/0',
    [
      [-180, 0],
      [180, 0]
    ],
    { highway: 'secondary', lanes: '2' }
  );
  const side = (x, tags = {}) =>
    line(
      'cross/' + x,
      [
        [x, -40],
        [x, 40]
      ],
      { highway: 'residential', ...tags }
    );
  const cul = line(
    'close',
    [
      [20, 0],
      [20, -30]
    ],
    { highway: 'residential' },
    { turningHead: [20, -30] }
  );
  const plan = finishSpines(
    [main, cul],
    [],
    [side(-140, { highway: 'motorway' }), side(-80), side(90), side(130, { bridge: 'yes' })],
    centerBox([0, 0], 200),
    []
  );
  assert.equal(
    plan.find(f => f.id === 'close'),
    cul
  );
  const arterial = plan.find(f => f.id === main.id);
  assert.ok(dist2(arterial.p[0], [-80, 0]) < 1e-6 && dist2(arterial.p.at(-1), [90, 0]) < 1e-6);
});
