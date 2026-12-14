import test from 'node:test';
import assert from 'node:assert/strict';
import { World, extract, toOSM, route } from '../src/index.js';
import { site } from '../src/network.js';
import { waterfront } from '../src/coast.js';
import { sheets, land } from '../src/terrain.js';
import {
  area,
  along,
  length,
  dist,
  key,
  centerBox,
  lerp,
  contains,
  intersection,
  overlaps,
  hits
} from '../src/math.js';

const wetAt = (w, b) => {
  const sea = sheets(w, b, 14, 'sea').filter(f => f.surface === 'sea');
  return p => sea.some(f => contains(p, f.p) && !f.holes?.some(h => contains(p, h)));
};

for (const [seed, x, y] of [
  ['Survey-52b668ea', 227, 326],
  ['Survey-3e84e718', -194, 28]
]) {
  test('the basin fits the actual water and the channel leaves through the mouth at ' + seed, () => {
    const w = new World(seed),
      t = site(w, 0, x, y),
      b = centerBox(t.coast.shore, 850),
      wet = wetAt(w, b);
    const port = waterfront(w, t);
    const basin = port.find(f => f.tags.leisure === 'marina');
    const walls = port.filter(f => f.tags.man_made === 'breakwater'),
      ferry = port.find(f => f.tags.amenity === 'ferry_terminal');
    assert.ok(basin && ferry && walls.length === 2);
    assert.ok(Math.abs(area(basin.p)) > 20000);
    for (let i = basin.box[0]; i < basin.box[2]; i += 2)
      for (let j = basin.box[1]; j < basin.box[3]; j += 2) if (contains([i, j], basin.p)) assert.ok(wet([i, j]));
    const [a, z] = walls.map(f => f.p.at(-1));
    const light = port.find(f => f.tags.man_made === 'lighthouse');
    assert.deepEqual(light.p[0], a);
    for (let i = 0; i <= 100; i++) assert.ok(wet(lerp(a, z, i / 100)));
    const channel = [ferry.p[0], ...ferry.channel];
    assert.ok(channel.some((p, i) => i && intersection(a, z, channel[i - 1], p)));
    for (let i = 0; i < length(channel); i++) assert.ok(wet(along(channel, i)));
    for (const wall of walls) {
      for (let i = 6; i < length(wall.p); i++) assert.ok(wet(along(wall.p, i)));
      for (let j = 1; j < wall.p.length; j++)
        assert.ok(!channel.some((p, i) => i && intersection(channel[i - 1], p, wall.p[j - 1], wall.p[j])));
    }
    if (seed === 'Survey-52b668ea') {
      // The full template formerly put the entire entrance across dry ground.
      for (let i = 0; i <= 100; i++)
        assert.ok(!wet(lerp([12117609.665, 17394444.047], [12117498.192, 17394329.275], i / 100)));
      const scene = w.query(b, 17);
      assert.ok(scene.some(f => f.tags.amenity === 'school' && f.tags.name.includes('Лесновка')));
      for (const f of scene.filter(f => f.tags.building || f.tags.amenity === 'school')) {
        if (hits(f.box, basin.box)) assert.ok(!overlaps(f.p, basin.p), f.id);
        for (const wall of walls)
          if (hits(f.box, wall.box))
            assert.ok(
              !wall.p.some((q, k) => k && f.p.some((r, i) => intersection(q, wall.p[k - 1], r, f.p.at(i - 1)))),
              f.id
            );
      }
      const data = extract(w, b, { zoom: 18 }),
        xml = toOSM(data);
      assert.match(xml, /k="leisure" v="marina"/);
      const landings = port.filter(f => f.id.includes('/landing'));
      assert.equal(landings.length, 5);
      for (const landing of landings) {
        const deck = data.features.find(f => f.id === landing.id.replace('/landing', '/pier'));
        assert.equal(key(deck.p[0]), key(landing.p.at(-1)));
        for (let i = 0; i <= 100; i++) assert.ok(!wet(lerp(landing.p[0], landing.p.at(-1), i / 100)));
        assert.ok(route(w, landing.p[0], ferry.p[0], { mode: 'walk', maxSnap: 0.05, buffer: 500 }));
      }
      const fresh = new World(seed, { cacheScale: 0.05 });
      for (const f of [basin, light, ...walls]) {
        const small = fresh.query(centerBox(f.p[0], 8), 15, { display: true });
        assert.deepEqual(small.find(g => g.id === f.id)?.p, f.p);
        assert.ok(data.features.some(g => g.id === f.id));
      }
    }
  });
}

test('a narrow creek keeps three accessible timber decks and room for boats', () => {
  const w = new World('coast-check-35'),
    t = site(w, 0, -343, 395),
    port = waterfront(w, t),
    wet = wetAt(w, centerBox(t.coast.shore, 510));
  assert.ok(!port.some(f => f.tags.leisure === 'marina' || f.tags.man_made === 'breakwater'));
  const piers = port.filter(f => f.tags.man_made === 'pier');
  assert.equal(piers.length, 3);
  const tips = [];
  for (const pier of piers) {
    const landing = port.find(f => f.id === pier.id.replace('/pier', '/landing'));
    assert.equal(pier.tags.material, 'wood');
    assert.deepEqual(pier.p[0], landing.p.at(-1));
    for (let d = 0; d < length(landing.p); d++) assert.ok(!wet(along(landing.p, d)));
    assert.ok(!wet(pier.p[0]));
    const tip = pier.p.at(-1);
    assert.ok(length(pier.p) >= 30);
    for (let d = 13; d <= length(pier.p); d++) assert.ok(wet(along(pier.p, d)));
    assert.ok(wet(tip) && wet(lerp(pier.p[0], tip, 1.15)));
    for (const other of tips) assert.ok(dist(tip, other) > 11);
    tips.push(tip);
    assert.ok(route(w, t.p, tip, { mode: 'walk', maxSnap: 0.05, buffer: 800 }));
  }
});

// These inlets include a very narrow spit, a second island between a road
// and a nominal berth, and a deck which used to run over the opposite cape.
for (const [seed, x, y] of [
  ['Audit-45769ade', -252, 79],
  ['Audit-7ae39c1b', -215, 14],
  ['Audit-3415aa90', -102, 22],
  ['Audit-4c7e1c41', -361, -332],
  ['Audit-a127d8ee', 234, -201]
]) {
  test('a marina stays in water on both the chart and the game terrain at ' + seed, () => {
    const w = new World(seed),
      t = site(w, 0, x, y),
      fs = waterfront(w, t),
      wet = wetAt(w, centerBox(t.coast.shore, 1200));
    const basin = fs.find(f => f.tags.leisure === 'marina'),
      isWater = p => wet(p) && land(w, ...p) < 0;
    assert.ok(basin && Math.abs(area(basin.p)) > 10000);
    for (let x = basin.box[0] + 1; x < basin.box[2]; x += 2)
      for (let y = basin.box[1] + 1; y < basin.box[3]; y += 2)
        if (contains([x, y], basin.p)) assert.ok(isWater([x, y]));
    const decks = fs.filter(f => f.kind === 'line' && f.tags.man_made === 'pier');
    assert.equal(decks.length, 5);
    for (const deck of decks) {
      const walk = fs.find(f => f.id === deck.id.replace('/pier', '/landing'));
      assert.deepEqual(walk.p.at(-1), deck.p[0]);
      assert.ok(length(walk.p) <= 490);
      for (let i = 0; i < length(walk.p); i++) {
        const q = along(walk.p, i);
        assert.ok(!wet(q) && land(w, ...q) > 0, walk.id);
      }
      assert.ok(isWater(deck.p.at(-1)));
      for (let i = 26; i < length(deck.p); i++) assert.ok(isWater(along(deck.p, i)), deck.id);
    }
    const ferry = fs.find(f => f.tags.amenity === 'ferry_terminal');
    const path = [ferry.p[0], ...ferry.channel];
    for (let d = 0; d < length(path); d++) assert.ok(isWater(along(path, d)));
  });
}
