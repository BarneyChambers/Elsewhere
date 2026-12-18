import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, formPoint, formationSample, extract, toGeoJSON } from '../src/index.js';
import { TAU, centerBox, contains, dist } from '../src/math.js';

const near = (a, b, eps = 0.000001) => assert.ok(Math.abs(a - b) < eps, a + ' vs ' + b);
const sites = {
  Halcyon: ['136/-280/kettle-lake', '-583/-119/endorheic-lake', '-24/-13/maar', '417/243/playa'],
  Viridian: ['-47/-105/kettle-lake', '-8/39/endorheic-lake', '-3/-8/maar', '350/-5/playa']
};
const insideWater = (shore, p) => !!shore && contains(p, shore.p) && !shore.holes.some(ring => contains(p, ring));

for (const [seed, examples] of Object.entries(sites)) {
  const w = createWorld(seed);
  const low = createWorld(seed, { lakeStage: 'low' }),
    high = createWorld(seed, { lakeStage: 'high' });
  for (const key of examples)
    test(seed + ' ' + key + ' has a single bed and a continuous enclosing sill', () => {
      const id = 'formation/' + key,
        s = w.formation(id);
      assert.ok(s && Object.isFrozen(s.basin));
      const b = s.basin;
      const dry = s.model === 'playa';
      assert.equal(b.stage, 'current');
      assert.equal(b.outlet, null);
      assert.equal(b.loss, dry || s.model === 'endorheic-lake' ? 'evaporation' : 'infiltration');
      const { stages, spill } = b;
      assert.ok(stages.high < spill.elevation && stages.low < stages.current && stages.current < stages.high);
      near(w.groundAt(...spill.p), spill.elevation);
      near(w.groundAt(...s.p), b.bottom);
      const others = [low.formation(id), high.formation(id)];
      const lake = high.watercourseAt(...s.p);
      near(lake.depth, stages.high - b.bottom);
      assert.equal(lake.water, 'lake');
      // Include directions halfway between vertices, especially near the
      // lowest saddle. At the water's edge, test interiors of segments too.
      for (let k = 0; k < 769; k++) {
        const angle = (k * TAU) / 769;
        const p = formPoint(s, 0.62 * s.a * Math.cos(angle), 0.62 * s.b * Math.sin(angle));
        const rim = formationSample(s, ...p, s.level);
        assert.ok(rim.floor >= spill.elevation - 1e-7);
        assert.equal(rim.water, false);
      }
      for (const site of [s, ...others]) {
        const { shore, level } = site.basin;
        if (!shore) {
          assert.ok(dry && site !== others[1]);
          continue;
        }
        for (const ring of [shore.p, ...shore.holes]) {
          for (let j = 0; j < ring.length; j++) {
            const p = ring[j],
              q = ring[(j + 1) % ring.length],
              mid = p.map((v, n) => (v + q[n]) / 2);
            for (const pos of [p, mid]) near(formationSample(site, ...pos, site.level).floor, level);
          }
        }
      }
      for (let j = -14; j <= 14; j++)
        for (let i = -14; i <= 14; i++) {
          const p = formPoint(s, s.a * i * 0.037, s.b * j * 0.037);
          const f = formationSample(s, ...p, s.level);
          assert.equal(f.water, insideWater(b.shore, p));
          const [a, z] = others.map(t => formationSample(t, ...p, s.level));
          near(a.floor, f.floor);
          near(z.floor, f.floor);
          assert.ok(!a.water || f.water);
          assert.ok(!f.water || z.water);
        }
      const surface = w.terrainAt(...s.p),
        habitat = w.habitatAt(...s.p),
        ch = w.watercourseAt(...s.p);
      assert.equal(surface.formation, id);
      const context = w.contextAt(...s.p);
      assert.equal(context.basin.id, id);
      assert.equal(context.basin.outlet, null);
      assert.equal(context.channel, null);
      if (b.loss === 'evaporation' && !dry) assert.equal(context.resources.freshWater, 0);

      assert.equal(habitat.natural === 'water', !dry);
      assert.equal(!!ch, !dry);
      if (!dry) {
        assert.equal(ch.elevation, stages.current);
        assert.equal(surface.elevation, ch.elevation);
        assert.ok(ch.bankDistance < 0 && ch.closed && ch.depth > 1);
        const p = b.shore.p[0];
        const shore = w.watercourseAt(...p);
        near(shore.bankDistance, 0);
        const inland = p.map((x, k) => s.p[k] + (x - s.p[k]) * 1.065);
        const shelf = w.watercourseAt(...inland);
        assert.ok(shelf.bankDistance > 0 && shelf.bankDistance <= dist(p, inland) + 1e-7);
        assert.equal(shelf.depth, 0);
        assert.ok(high.watercourseAt(...inland).depth > 0);
        assert.equal(w.terrainAt(...inland).water, undefined);
      }
      const section = w.formationSection(id, { samples: 65 });
      near(section[32].floor, b.bottom);
      assert.equal(section[32].waterLevel, b.level);
      assert.ok(
        section.every(row => row.waterLevel == null || (row.waterLevel === b.level && row.floor < row.waterLevel))
      );
    });
}

test('a cold crop, drainage layer and export preserve the island at every wet stage', () => {
  for (const stage of ['current', 'high', 'low']) {
    const id = 'formation/' + sites.Viridian[1];
    const w = createWorld('Viridian', { lakeStage: stage });
    const site = w.formation(id);
    const island = formPoint(site, 0.157 * site.a, 0);
    const p = site.basin.shore.p[21];
    const box = centerBox(site.p, site.radius + 8);
    const crop = centerBox(p, 3);
    const fresh = createWorld('Viridian', { lakeStage: stage });
    const shore = fs => fs.find(row => row.id === id + '/water');
    const cut = shore(fresh.query(crop, 12, { display: true }));
    assert.ok(cut && cut.holes?.length === 1);
    assert.deepEqual(shore(w.query(box, 16)), cut);
    assert.deepEqual(shore(fresh.drainageIn(crop)), cut);
    assert.equal(shore(w.riversIn(crop)), undefined);
    assert.equal(shore(w.query(crop, 16, { roadsOnly: true })), undefined);
    assert.equal(shore(w.query(crop, 16, { poisOnly: true })), undefined);
    assert.equal(w.terrainAt(...island).water, undefined);
    assert.ok(w.watercourseAt(...island).bankDistance > 0);
    const map = toGeoJSON(extract(w, box));
    const lake = map.features.find(f => f.properties['formation:id'] === id && f.properties.water === 'lake');
    assert.equal(lake.geometry.type, 'Polygon');
    assert.equal(lake.geometry.coordinates.length, 2);
    assert.equal(+lake.properties.ele, site.basin.level);
    assert.equal(lake.properties['water:stage'], stage);
    for (const ring of lake.geometry.coordinates) assert.deepEqual(ring[0], ring.at(-1));
  }
});
test('a dry pan maps its high mark without inventing a present water surface', () => {
  const world = createWorld('Halcyon');
  const s = world.formation('formation/' + sites.Halcyon[3]),
    box = centerBox(s.p, s.radius);
  const fs = world.query(box, 17).filter(f => f.formation?.id === s.id);
  assert.ok(fs.some(f => f.formation.part === 'high-water'));
  assert.ok(!fs.some(f => f.tags.water));
  assert.ok(!world.drainageIn(box).some(f => f.formation));
  assert.throws(() => createWorld('Halcyon', { lakeStage: 'over' }), RangeError);
  assert.throws(() => {
    world.lakeStage = 'low';
  }, TypeError);
});
