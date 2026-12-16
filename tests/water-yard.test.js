import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/world.js';
import { contains, dist, overlaps, segDist2 } from '../src/math.js';
import { extract, toGeoJSON, toOSM } from '../src/export.js';

const world = new World('Halcyon');
const site = world.utilityDistrict();
const byCode = code => site.plots.find(plot => plot.code === code);
const plots = ['water', 'sewage', 'heat', 'glass'].map(byCode);
const part = (code, key) => byCode(code).parts.find(f => f.yard.key === key);
const near = (a, b) => assert.ok(dist(a, b) < 1e-6);

test('all four plots have clear roads, usable arrival points and separate equipment footprints', () => {
  for (const plot of plots) {
    const fixed = plot.parts.filter(f => f !== plot.lot && f.kind === 'area');
    const drive = part(plot.code, 'drive');
    assert.ok(site.street.p.some(p => dist(p, drive.p[0]) < 1e-6));
    assert.ok(contains(plot.start, plot.lot.p));
    assert.equal(plot.links.length, 3);
    for (const f of plot.links.slice(1)) assert.ok(drive.p.some(p => dist(p, f.p[1]) < 1e-6));
    for (const [index, f] of fixed.entries()) {
      assert.ok(f.tags.name && f.p.every(p => contains(p, plot.lot.p)), f.id);
      assert.ok(!contains(plot.start, f.p));
      assert.ok(!fixed.slice(index + 1).some(g => overlaps(f.p, g.p)), f.id);
      for (const r of plot.links)
        for (let i = 1; i < r.p.length; i++)
          assert.ok(
            f.p.every(p => segDist2(p, r.p[i - 1], r.p[i]) > (+r.tags.width / 2 + 1) ** 2),
            f.id
          );
    }
  }
});

test('process piping connects the treatment stages and supplies heat across the shared boundary', () => {
  for (const i of [1, 2]) {
    const feed = part('sewage', 'transfer' + i);
    near(feed.p[0], part('sewage', 'air' + i).yard.centre);
    near(feed.p.at(-1), part('sewage', 'clarifier' + i).yard.centre);
    near(part('water', 'clean' + i).p.at(-1), part('water', 'reservoir' + i).yard.centre);
    near(part('water', 'raw' + i).p[0], part('water', 'pump').yard.centre);
  }
  near(part('sewage', 'outfall').p.at(-1), part('sewage', 'outlet').yard.centre);
  near(part('heat', 'supply').p.at(-1), part('glass', 'supply').p[0]);
  near(part('glass', 'supply').p.at(-1), part('glass', 'plant').yard.centre);
  for (const y of [-55, 3, 48])
    assert.ok(part('heat', 'tunnel').p.some(p => dist(p, part('heat', 'access' + y).yard.centre) < 1e-6));
});

test('atlas export retains the service networks, raised tanks and all protected crops', () => {
  const bundle = extract(world, site.box);
  const rows = new Map(toGeoJSON(bundle).features.map(f => [f.id, f.properties]));
  for (const plot of plots) {
    for (const f of plot.parts.filter(f => f.yard.type !== 'road')) {
      assert.equal(rows.get(f.id)?.name, f.tags.name, f.id);
      assert.ok(!f.tags.waterway && !f.tags.water);
    }
  }
  assert.equal(rows.get(part('heat', 'header').id).location, 'overground');
  assert.equal(rows.get(part('heat', 'supply').id).location, 'underground');
  assert.equal(byCode('glass').parts.filter(f => f.tags.material === 'plastic').length, 10);
  const xml = toOSM(bundle);
  for (const tag of ['water_works', 'wastewater_plant', 'hot_water', 'greenhouse_horticulture'])
    assert.ok(xml.includes(tag));
});
