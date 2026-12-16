import test from 'node:test';
import assert from 'node:assert/strict';
import { World, extract, toOSM, toGeoJSON } from '../src/index.js';
import { canyonIn, canyonPoint, canyonSample, canyonHeight } from '../src/canyons.js';
import { add, centerBox, dist } from '../src/math.js';

const w = new World('Halcyon');
const close = (a, b, tolerance = 1e-5) => assert.ok(Math.abs(a - b) < tolerance, a + ' vs ' + b);
test('the canyon tour finds two different geological settings with six stable places', () => {
  const sites = w.canyonDestinations();
  assert.deepEqual(
    sites.map(d => d.feature.canyon.part),
    ['trail', 'floor', 'lookout', 'lookout', 'terrace', 'bank']
  );
  assert.equal(w.canyon('slot').rock, 'sandstone');
  assert.equal(w.canyon('gorge').channel, 'river/-132/714');
  assert.equal(w.canyon('valley'), null);
  assert.ok(sites.every(d => w.landformDestinations().includes(d)));
  const other = new World('Halcyon', { cacheScale: 0.04 });
  for (const row of sites.slice().reverse()) {
    const { feature: f, p } = row;
    const at = other.query(centerBox(p, 1), 19).find(q => q.id === f.id);
    assert.deepEqual(at, f);
    close(Number(f.tags.ele), w.groundAt(...p), 0.051);
    assert.ok(!w.terrainAt(...p).water);
    assert.equal(w.contextAt(...p).rock, f.canyon.rock);
    other.clear();
  }
  assert.deepEqual(other.canyonDestinations(), sites);
});
test('measured wall sections sample the continuous terrain used by both clients', () => {
  for (const kind of ['slot', 'gorge']) {
    const site = w.canyon(kind);
    const rim = site.features.filter(f => f.canyon.part === 'rim');
    assert.equal(rim.length, 2);
    const { section, sectionAxis, sectionOrigin, depth, width } = rim[0].canyon;
    assert.equal(section.find(([x]) => x === 0)[1], site.level);
    assert.equal(depth, Math.round(Math.max(...section.map(q => q[1])) - site.level));
    assert.ok(kind === 'slot' ? depth > width * 6 : depth > 210);
    for (const [d, h] of section.filter((_, i) => i % 7 === 0)) {
      const p = add(sectionOrigin, sectionAxis, d);
      close(w.groundAt(...p), h, 0.02);
      close(w.terrainAt(...p).elevation, h, 0.55);
    }
    for (const edge of rim) {
      assert.equal(edge.p.length, site.axis.length);
      for (let i = 4; i < site.axis.length - 4; i += 9) {
        const q = canyonSample(site, ...edge.p[i]);
        close(Math.abs(q.lateral), q.wall);
        assert.equal(Math.sign(q.lateral), edge.canyon.side);
      }
    }
    for (const x of [-site.half - 1, site.half + 1])
      assert.equal(canyonHeight(site, ...canyonPoint(site, x), 11), 11);
  }
});
test('sandstone and limestone washes wind downhill, stay dry and exclude field boundaries', () => {
  for (const world of [w, new World('Jacaranda')]) {
    const s = world.canyon('slot');
    assert.equal(s.rock, world === w ? 'sandstone' : 'limestone');
    let prev = Infinity;
    for (let x = -310; x <= 310; x += 4) {
      const p = canyonPoint(s, x, 1.12);
      const q = canyonSample(s, ...p),
        h = world.groundAt(...p);
      assert.ok(q.width > 5 && q.width < 10);
      assert.ok(h < prev);
      prev = h;
      close(q.level, h);
      assert.ok(!world.terrainAt(...p).water);
    }
    const fs = world.query(centerBox(s.p, 480), 17);
    assert.ok(fs.some(f => f.canyon?.part === 'wash' && f.tags.intermittent === 'yes'));
    assert.ok(fs.some(f => f.canyon?.part === 'trail' && f.tags.route === 'hiking'));
    assert.ok(!fs.some(f => f.tags.barrier && f.p.some(p => Math.abs(canyonSample(s, ...p)?.lateral) < 20)));
    assert.ok(s.axis.some((p, i) => dist(p, add(s.p, s.u, 3 * i - s.half)) > 10));
  }
});
test('the gorge preserves the main channel, downstream trace, banks and dry rock shelves', () => {
  const site = w.canyon('gorge'),
    profile = w.riverProfile(site.channel);
  const walk = w.traceRiver(site.channel, { spacing: 1800 });
  assert.equal(walk.selected, profile.id);
  assert.equal(profile.intermittent, false);
  for (let s = -1280; s <= 1280; s += 40) {
    const mid = canyonPoint(site, s),
      water = w.watercourseAt(...mid);
    assert.equal(water.id, site.channel);
    assert.ok(water.bankDistance < 0);
    close(canyonSample(site, ...mid).level, water.elevation, 0.08);
    assert.equal(w.terrainAt(...mid).water, 'river');
    for (const sign of [-1, 1]) {
      const q = canyonSample(site, ...canyonPoint(site, s, sign));
      const h = t => w.groundAt(...canyonPoint(site, s, sign * (q.width / 2 + (q.wall - q.width / 2) * t)));
      assert.ok(h(1) - water.elevation > 200);
      assert.ok(h(0.43) > h(0.1) + 50);
      assert.ok(Math.abs(h(0.46) - h(0.4)) < 2);
    }
  }
});
test('the crop and export retain the canyon trail and the dry stream separately', () => {
  const s = w.canyon('slot'),
    b = centerBox(s.p, 31);
  assert.equal(canyonIn(w, b)[0].id, s.id);
  const bundle = extract(w, b);
  assert.match(toOSM(bundle), /k="intermittent" v="yes"/);
  const fs = toGeoJSON(bundle).features;
  assert.ok(fs.some(f => f.properties.route === 'hiking'));
  assert.ok(fs.some(f => f.properties.natural === 'cliff'));
});
