import { test } from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/world.js';
import { centerBox, contains, dist, inside } from '../src/math.js';
import { roadGraph } from '../src/path.js';
import { nearby } from '../src/search.js';
import { utilitiesIn } from '../src/utilities.js';

const world = new World('Halcyon');
const site = world.utilityDistrict();
test('Utility lots survive a cache reset and a crop at each starting point', () => {
  const rows = world.infrastructureDestinations().filter(row => row.feature.yard);
  assert.equal(rows.length, 10);
  assert.equal(new Set(site.parts.map(f => f.id)).size, site.parts.length);
  const other = new World('Halcyon');
  for (const { feature, p } of rows) {
    assert.ok(contains(p, feature.p));
    const fs = other.query(centerBox(p, 8), 19);
    assert.deepEqual(
      fs.find(f => f.id === feature.id),
      feature
    );
    assert.equal(other.groundAt(...p), site.h);
    assert.equal(other.utilityDistrict(p).id, site.id);
  }
  other.clear();
  assert.deepEqual(other.utilityDistrict(site.c).parts, site.parts);
});

test('The shared approach joins a through road and all ten sites on three seeds', () => {
  for (const w of [world, new World('barney'), new World('Delta')]) {
    const d = w.utilityDistrict();
    assert.ok(d);
    const fs = w.query(d.box, 19);
    const all = fs.filter(f => f.yard?.id === d.id);
    assert.equal(all.length, d.parts.length);
    assert.ok(
      !fs.some(
        f => !f.yard && (f.tags.building || f.tags.barrier === 'hedge') && f.p.some(p => contains(p, d.claim.p))
      ),
      d.id
    );
    assert.deepEqual(utilitiesIn(w, centerBox(d.c, 1)), [d]);
    for (const mode of ['walk', 'drive']) {
      const { nodes } = roadGraph(w.query(d.box, 13, { roadsOnly: true }), { mode });
      const n = nodes.find(a => dist(a.p, d.junction) < 0.05);
      assert.ok(n && n.next.length >= 3, 'missing turn off ' + d.roadName);
      const reach = new Set([n]);
      for (const a of reach) for (const [j] of a.next) reach.add(nodes[j]);
      for (const plot of d.plots) {
        assert.ok(inside(plot.start, plot.lot.box));
        assert.ok(
          [...reach].some(n => contains(n.p, plot.lot.p)),
          plot.name
        );
      }
    }
  }
});

test('Nearby utility searches return the actual starting point inside each plot', () => {
  const terms = [
    'wind farm',
    'power lines',
    'substations',
    'solar panels',
    'radio mast',
    'waterworks',
    'sewage',
    'district heating',
    'greenhouses',
    'recycling centre'
  ];
  for (const [k, plot] of site.plots.entries()) {
    const all = nearby(world, site.c, terms[k], { radius: 540 });
    assert.equal(all[0]?.id, plot.lot.id, terms[k]);
    assert.ok(dist(all[0].p, plot.start) < 0.01);
  }
});
