import test from 'node:test';
import assert from 'node:assert/strict';
import { World, metersPerPixel, roadGraph } from '../src/index.js';
import { displayQuery } from '../src/display.js';
import { segments } from '../src/topology.js';
import { centerBox, inside, pad, segDist2, intersection } from '../src/math.js';

function checkJunctions(features, box) {
  const roads = features.filter(f => f.tags.highway && f.kind === 'line');
  const collectors = roads.filter(f => f.tags.highway === 'tertiary' && f.id.includes('/ward/'));
  const grid = segments(roads, 250, pad(box, 10)).grid;
  assert.ok(collectors.length > 1400);
  let tips = 0;
  for (const f of collectors) {
    for (const p of [f.p[0], f.p.at(-1)]) {
      if (!inside(p, box)) continue;
      tips++;
      assert.ok(
        grid.test(centerBox(p, 0.1), g => g.f !== f && segDist2(p, g.a, g.b) < 0.01),
        f.id
      );
    }
  }
  assert.ok(tips > 2800);
}

test('overview collectors retain their real parents on inland and bay maps', () => {
  const seed = 'Survey-00af9e7b',
    zoom = 11.76,
    mpp = metersPerPixel(zoom);
  for (const centre of [
    [7372, -4104],
    [-91406, 244451]
  ]) {
    const world = new World(seed),
      box = centerBox(centre, 640 * mpp, 377.5 * mpp);
    const overview = world.query(box, zoom);
    checkJunctions(overview, box);
    checkJunctions(displayQuery(world, box, zoom).fs, box);
    assert.equal(world.wards.map.size, 0);
    assert.equal(world.blocks.map.size, 0);
    const links = overview.filter(f => f.overviewLink);
    assert.ok(links.length > 600);
    assert.ok(links.some(f => f.tags.bridge === 'yes'));
    const detail = world.query(box, 12);
    // Detailed queries can add an initial :0 section to very long ways.
    const streets = new Map(detail.filter(f => f.tags.highway).map(f => [f.id.replace(/:0(?=\/|$)/, ''), f]));
    const barriers = segments(
      detail.filter(
        f => f.tags.waterway || f.tags.railway === 'rail' || ['motorway', 'motorway_link'].includes(f.tags.highway)
      ),
      280,
      box
    ).grid;
    for (const f of links) {
      const parent = streets.get(f.id);
      assert.deepEqual(f.tags, parent?.tags, f.id);
      assert.deepEqual(f.p, parent?.p, f.id);
      if (!f.tags.bridge)
        assert.ok(
          !barriers.test(f.box, g => f.p.slice(1).some((q, i) => intersection(f.p[i], q, g.a, g.b))),
          f.id
        );
    }
    const neighbourhood = centerBox(centre, 460);
    const warm = roadGraph(world.query(neighbourhood, 16));
    const cold = roadGraph(new World(seed).query(neighbourhood, 16));
    assert.deepEqual(warm, cold);
  }
});
