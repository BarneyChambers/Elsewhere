import test from 'node:test';
import assert from 'node:assert/strict';
import { World, extract, toGeoJSON, toOSM } from '../src/index.js';
import { displayQuery, buildingAt } from '../src/display.js';
import { centerBox, contains, dist, segDist2 } from '../src/math.js';
import { land } from '../src/terrain.js';

const examples = [
  ['Survey-db9ebe01', [298804.16, -27695.88], 'Avenue de Vauxès'],
  ['Survey-db9ebe01', [298856.02, -27686.03], 'Avenue de Vauxès'],
  ['Survey-5e84131d', [5243.08, 378.42], 'улица Орлское'],
  ['Survey-85ebdbf6', [-2143.91, 1863.05], 'Boulevard de Rocheier'],
  ['Survey-4d6faa07', [-15367604.57, 18793128.31], 'Октябрьская улица'],
  ['Survey-4d6faa07', [-15367772.25, 18793188.13], 'проспект Соколовский']
];

test('bus platforms stay on the served street and clear neighbouring intersections and frontages', () => {
  for (const [seed, origin, name] of examples) {
    const w = new World(seed),
      box = centerBox(origin, 80),
      features = w.query(box, 18);
    const f = features.find(
      f => f.tags.highway === 'bus_stop' && f.tags.name === name && dist(f.p[0], origin) < 24
    );
    assert.ok(f, name);
    const p = f.p[0];
    assert.equal(f.tags.public_transport, 'platform');
    assert.equal(f.tags.bus, 'yes');
    assert.ok(land(w, ...p) > 0);
    let served = false;
    for (const g of features) {
      if (g.tags.building) assert.ok(!contains(p, g.p), g.id);
      if (
        g.kind !== 'line' ||
        g.tags.bridge ||
        g.tags.tunnel ||
        ![
          'motorway',
          'trunk',
          'primary',
          'secondary',
          'tertiary',
          'residential',
          'living_street',
          'unclassified'
        ].includes(g.tags.highway)
      )
        continue;
      const d = Math.min(...g.p.slice(1).map((q, i) => segDist2(p, q, g.p[i])));
      assert.ok(d >= 1.5 ** 2, g.id);
      if (g.tags.name === name && d < 7 ** 2) served = true;
    }
    assert.ok(served);
    const compact = displayQuery(w, box, 15.5);
    assert.deepEqual(
      compact.fs.find(g => g.id === f.id),
      f
    );
    assert.equal(buildingAt(compact.houses, p), null);
    const small = new World(seed).query(centerBox(p, 0.15), 17);
    assert.deepEqual(
      small.find(g => g.id === f.id),
      f
    );
    const data = extract(w, centerBox(p, 32));
    assert.deepEqual(data.features.find(g => g.id === f.id)?.p, f.p);
    assert.equal(toGeoJSON(data).features.find(g => g.id === f.id).properties.public_transport, 'platform');
    assert.ok(toOSM(data).includes('k="highway" v="bus_stop"'));
  }
});
