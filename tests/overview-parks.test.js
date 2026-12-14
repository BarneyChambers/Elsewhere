import test from 'node:test';
import assert from 'node:assert/strict';
import { World, metersPerPixel } from '../src/index.js';
import { segments } from '../src/topology.js';
import { centerBox, contains, intersection, overlaps, hits, pad } from '../src/math.js';

const seed = 'Survey-00af9e7b';
function localParks(fs) {
  return new Map(
    fs
      .filter(f => f.tags.leisure === 'park' && f.id.includes('/ward/') && f.surface !== 'districtGreen')
      .map(f => [f.id, f])
  );
}
function checkParks(parks, features) {
  const visible = localParks(features);
  const roads = segments(
    features.filter(
      f =>
        f.kind === 'line' && f.tags.highway && !['footway', 'path', 'cycleway', 'track'].includes(f.tags.highway)
    ),
    280
  ).grid;
  const footprints = features.filter(f => f.tags.building || (f.landmark && f.kind === 'area'));
  for (const [id, park] of parks) {
    assert.deepEqual(visible.get(id)?.p, park.p, id);
    assert.deepEqual(visible.get(id)?.tags, park.tags, id);
    assert.ok(
      !roads.test(
        park.box,
        g =>
          contains(g.a, park.p) ||
          park.p.some((p, k) => intersection(p, park.p[(k + 1) % park.p.length], g.a, g.b))
      ),
      id
    );
    assert.ok(!footprints.some(g => hits(park.box, g.box) && overlaps(g.p, park.p)), id);
  }
}
test('metropolitan overviews retain the same neighbourhood parks through street zooms', () => {
  const w = new World(seed),
    m = metersPerPixel(11.76),
    centre = [7372, -4104],
    b = centerBox(centre, 640 * m, 377.5 * m);
  assert.equal(localParks(w.query(centerBox(centre, 550), 10)).size, 0);
  const overview = w.query(b, 11);
  const parks = localParks(overview);
  assert.ok(parks.size > 100);
  checkParks(parks, overview);
  checkParks(parks, w.query(b, 12));
  assert.equal(w.wards.map.size, 0);
  assert.equal(w.blocks.map.size, 0);
  checkParks(parks, w.query(b, 13));
  const other = new World(seed);
  for (const [i, [id, park]] of [...parks].entries()) {
    if (i % 31) continue;
    const crop = pad(park.box, 20);
    for (const z of [14, 11]) checkParks(new Map([[id, park]]), other.query(crop, z));
  }
});
