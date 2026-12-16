import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/world.js';
import { centerBox, contains, dist, overlaps, segDist2 } from '../src/math.js';
import { extract, toGeoJSON, toOSM } from '../src/export.js';

const world = new World('Halcyon');
const site = world.utilityDistrict();
const yards = site.plots.filter(p => ['radio', 'waste'].includes(p.code));

test('each service yard connects to the public spine and keeps its lorry routes clear', () => {
  assert.equal(yards.length, 2);
  for (const yard of yards) {
    const fixtures = yard.parts.filter(f => f.kind === 'area' && f !== yard.lot);
    const drive = yard.links.find(f => f.yard.key === 'drive');
    assert.ok(site.street.p.some(p => dist(p, drive.p[0]) < 0.001));
    assert.ok(contains(yard.start, yard.lot.p));
    for (const [i, f] of fixtures.entries()) {
      assert.ok(f.tags.name);
      assert.ok(f.p.every(p => contains(p, yard.lot.p)));
      assert.ok(!contains(yard.start, f.p));
      assert.ok(!fixtures.slice(i + 1).some(g => overlaps(f.p, g.p)), f.id);
      for (const road of yard.links)
        for (let j = 1; j < road.p.length; j++)
          assert.ok(
            f.p.every(p => segDist2(p, road.p[j - 1], road.p[j]) > (+road.tags.width / 2 + 1) ** 2),
            f.id
          );
    }
  }
});

test('exports retain the four recycling streams, both cell covers and measured radio installations', () => {
  const bundle = extract(world, centerBox(site.c, 445)),
    xml = toOSM(bundle);
  const exported = toGeoJSON(bundle).features;
  for (const yard of yards)
    for (const f of yard.parts.filter(f => f.kind === 'area')) {
      const item = exported.find(g => g.id === f.id);
      assert.equal(item.properties.name, f.tags.name);
      assert.equal(item.geometry.type, 'Polygon');
      assert.equal(item.properties.height, f.tags.height);
    }
  const tags = exported.map(f => f.properties);
  for (const kind of ['metal', 'plastic', 'paper', 'glass'])
    assert.ok(tags.some(t => t.amenity === 'recycling' && t['recycling:' + kind] === 'yes'));
  assert.deepEqual(
    tags
      .filter(t => t.landuse === 'landfill')
      .map(t => t.surface)
      .sort(),
    ['earth', 'grass']
  );
  assert.deepEqual(
    tags
      .filter(t => t.man_made === 'satellite_dish')
      .map(t => +t.diameter)
      .sort((a, b) => a - b),
    [14, 18, 24]
  );
  assert.match(xml, /waste_transfer_station/);
  assert.match(xml, /communication:mobile_phone/);
  assert.match(xml, /communication:radio/);
});
