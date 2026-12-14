import test from 'node:test';
import assert from 'node:assert/strict';
import { World, extract, toOSM } from '../src/index.js';
import { centerBox } from '../src/math.js';
import { site } from '../src/network.js';
import { corridorIndex, develop } from '../src/blocks.js';

const seed = 'Survey-27879f9c';
test('Puncak Maju keeps its houses and street numbers with smaller village apartments', () => {
  const w = new World(seed),
    town = site(w, 2, -4233, -2511);
  assert.equal(town.population, 803);
  const b = centerBox(town.p, 820);
  const homes = w
    .query(b, 16)
    .filter(
      f =>
        f.id.startsWith(town.id + '/') &&
        ['house', 'semidetached_house', 'detached', 'apartments'].includes(f.tags.building)
    );
  assert.equal(homes.length, 136);
  assert.ok(homes.every(f => +f.tags['building:levels'] <= 3));
  const flats = homes.filter(f => f.tags.building === 'apartments');
  assert.ok(flats.length >= 2 && flats.length < 15);
  assert.ok(flats.some(f => +f.tags['building:levels'] === 3));
  const house = homes.find(f => f.id === town.id + '/btxswji~bb/lot2-3');
  assert.equal(house.tags['addr:housenumber'], '153');
  assert.equal(house.tags['addr:street'], 'Jalan Raya Bumi Raharja');
  assert.equal(house.tags['building:levels'], '2');
  assert.equal(house.tags.house, 'terraced');
  const crop = extract(new World(seed), centerBox(house.p[0], 48));
  assert.deepEqual(crop.features.find(f => f.id === house.id).tags, house.tags);
  const xml = toOSM(crop);
  const way = xml.split('</way>').find(f => f.includes('k="addr:housenumber" v="153"'));
  assert.ok(way?.includes('k="building:levels" v="2"'));
});

test('hamlets stay low, busy villages support some flats and towns retain taller blocks', () => {
  const w = new World(seed),
    town = site(w, 2, -4233, -2511),
    box = centerBox(town.p, 820);
  w.query(box, 16);
  const blocks = w.townPlan(town).blocks.filter(b => b.kind === 'residential');
  const build = (population, t = 2) =>
    blocks.flatMap(b => develop(b, { ...town, population, t }, corridorIndex(b.roads, box)));
  const hamlet = build(82),
    village = build(973),
    larger = build(5000, 1);
  const geometry = fs => fs.map(f => [f.id, f.p, f.tags['addr:housenumber'], f.tags['addr:street'], f.tags.name]);
  assert.deepEqual(geometry(hamlet), geometry(village));
  assert.ok(!hamlet.some(f => f.tags.building === 'apartments' || +f.tags['building:levels'] > 2));
  assert.ok(village.some(f => f.tags.building === 'apartments'));
  assert.ok(larger.some(f => f.tags.building === 'apartments' && +f.tags['building:levels'] >= 5));
});
