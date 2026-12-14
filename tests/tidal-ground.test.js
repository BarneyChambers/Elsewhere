import test from 'node:test';
import assert from 'node:assert/strict';
import { World, renderMap, extract, toOSM } from '../src/index.js';
import { centerBox, pad, area, contains, centroid, hits, intersection } from '../src/math.js';
import { land, sheets } from '../src/terrain.js';
import { booleanRings, ringExterior } from '../src/geometry.js';

function occupied([p, ...holes]) {
  return Math.abs(area(p)) - holes.reduce((n, g) => n + Math.abs(area(g)), 0);
}
function paint(f, z, land) {
  const [x, y] = centroid(f.p),
    steps = [];
  const ctx = new Proxy(
    {
      stroke() {
        steps.push(this.strokeStyle);
      },
      fill() {
        steps.push(this.fillStyle);
      }
    },
    { get: (o, k) => o[k] ?? (() => {}) }
  );
  renderMap(ctx, [f], { x, y, z, w: 380, h: 240 }, { layers: { land, labels: false } });
  return steps;
}
for (const [seed, c, type] of [
  ['Survey-b9ff7355', [346752, -3740], 'sand'],
  ['Survey-4c6ed165', [13210248, 7304909], 'wetland']
])
  test(seed + ' marks distinct ' + type + ' foreshore without changing water or port access', () => {
    const w = new World(seed),
      box = centerBox(c, 2100),
      fs = w.query(box, 16),
      flats = fs.filter(f => f.tags.tidal === 'yes');
    const example = flats.find(f => f.tags.natural === type && occupied(ringExterior(f)) > 2000);
    assert.ok(example);
    if (type === 'wetland') assert.equal(example.tags.wetland, 'tidalflat');
    for (const f of flats) {
      const source = ringExterior(f),
        sea = sheets(w, pad(f.box, 10), 14, 'sea').filter(g => g.surface === 'sea');
      const cover = booleanRings(source, sea.map(ringExterior), 'intersect').reduce(
        (n, poly) => n + occupied(poly),
        0
      );
      assert.ok(Math.abs(cover - occupied(source)) < 0.25, f.id);
      for (const g of fs.filter(g => g !== f && hits(f.box, g.box))) {
        if (
          g.kind === 'area' &&
          (g.tags.leisure === 'marina' || g.tags.natural === 'beach' || g.tags.tidal || g.tags.building)
        )
          assert.equal(booleanRings(source, [ringExterior(g)], 'intersect').length, 0, g.id);
        if (g.kind === 'line' && (g.tags.man_made || g.tags.highway))
          assert.ok(
            !g.p.some((p, i) => i && f.p.some((q, k) => intersection(p, g.p[i - 1], q, f.p.at(k - 1)))),
            g.id
          );
      }
    }
    const small = centerBox(example.p[0], 60);
    assert.deepEqual(
      new World(seed).query(small, 15, { display: true }).find(g => g.id === example.id),
      example
    );
    const xml = toOSM(extract(w, small));
    assert.match(xml, /k="tidal" v="yes"/);
    if (type === 'wetland') assert.match(xml, /k="wetland" v="tidalflat"/);
    const ink = type === 'wetland' ? '#86a59e' : '#bfba8f';
    assert.ok(paint(example, 15, true).includes(ink));
    assert.ok(!paint(example, 15, false).includes(ink));
    if (type === 'sand') {
      const cliff = [345776.828, -3997.927];
      assert.ok(land(w, ...cliff) < 0);
      assert.ok(!flats.some(g => contains(cliff, g.p)));
      assert.ok(flats.some(g => contains([346728.55, -3666.54], g.p)));
      const marina = fs.find(g => g.id === 'cape/2/waterfront/basin');
      assert.ok(marina && Math.abs(area(marina.p)) > 42000);
    }
  });
