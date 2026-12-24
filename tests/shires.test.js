import test from 'node:test';
import assert from 'node:assert/strict';
import { clipFeatures, extract, isShire, roadWidth, shireKey, toGeoJSON, toOSM, World } from '../src/index.js';
import { add, bounds, centerBox, centroid, contains, dist, line, rectangle, polygon, segDist2 } from '../src/math.js';
import { site } from '../src/network.js';
import { shireBend, shireBridges, shireLane, shireSite } from '../src/shires.js';
import { shireField, shireHedges } from '../src/shire-gardens.js';
import { categoryOf } from '../src/search.js';

const seed = 'Halcyon';
const cottage = f => ['house', 'detached', 'semidetached_house'].includes(f.tags.building);
const local = (features, town) => features.filter(f => f.id.startsWith(town.id + '/'));

test('only small Atlantic English settlements in temperate European country qualify', () => {
  const world = new World(seed);
  const t = site(world, 2, -21, 7);
  assert.equal(t.name, 'Hencastle');
  assert.equal(t.tags.place, 'village');
  assert.equal(t.tags[shireKey], 'english');
  assert.ok(shireSite(world, { ...t, population: 500, r: 315 }));
  for (const override of [
    { t: 1 }, { t: 0 }, { r: 315.001 }, { population: 501 }, { population: 0 }, { coast: true },
    { metro: true }, { port: true }, { l: 5 }, { l: 1 }, { l: 7 }, { l: 9 }, { l: 14 }, { k: 5 },
    { population: NaN }, { r: Infinity }
  ]) assert.equal(shireSite(world, { ...t, ...override }), false, JSON.stringify(override));
  let shires = 0, others = 0;
  for (let i = -23; i <= -12; i++) for (let j = 3; j <= 12; j++) {
    const s = site(world, 2, i, j);
    if (!s) continue;
    assert.equal(isShire(s), shireSite(world, s), s.id);
    if (isShire(s)) {
      assert.ok(s.l === 2 && s.k >= 0 && s.k < 5 && s.population <= 500 && s.r <= 315);
      shires++;
    } else others++;
  }
  assert.ok(shires && others);
});

test('the main lane keeps its endpoints, width and walkability, with masonry reserved for small, clear river spans', () => {
  const village = { p: [0, 0], r: 201, tags: { [shireKey]: 'english' } };
  const route = [[0, 0], [250, 0], [350, 100]];
  const bend = shireBend(village, route, 140);
  assert.deepEqual(bend[0], route[0]);
  assert.deepEqual(bend.slice(-2), route.slice(-2));
  assert.ok(bend.length > 4 && bend.some(p => Math.abs(p[1]) > 3 && p[0] < 200));
  assert.equal(shireBend(village, bend, 140), bend);
  const tags = { highway: 'residential', oneway: 'yes' };
  shireLane(tags);
  assert.equal(tags.oneway, undefined);
  assert.equal(roadWidth(tags), 4.9);
  assert.equal(tags.lane_markings, 'no');
  const deck = line('road/bridge/0', [[-12, 0], [12, 0]], { bridge: 'yes', highway: 'unclassified' });
  const river = line('brook/1', [[0, -30], [0, 30]], { waterway: 'stream' });
  const [stone] = shireBridges([deck], [village], [river]);
  assert.equal(stone.tags['bridge:material'], 'stone');
  assert.equal(roadWidth(stone.tags), 5.6);
  assert.ok(isShire(stone) && !isShire(deck));
  const rail = line('rail', [[5, -30], [5, 30]], { railway: 'rail' });
  assert.equal(shireBridges([deck], [village], [river], [rail])[0], deck);
  assert.equal(shireBridges([deck], [], [river])[0], deck);
  assert.equal(shireBridges([deck], [{ ...village, p: [360, 0] }], [river])[0], deck);
  assert.equal(shireBridges([deck], [village], [rail])[0], deck);
  for (const extra of [{ highway: 'motorway' }, { lanes: '3' }, { ele: '20' }, { tunnel: 'yes' }, { oneway: 'yes' }]) {
    const f = { ...deck, tags: { ...deck.tags, ...extra } };
    assert.equal(shireBridges([f], [village], [river])[0], f);
  }
});

test('one plan owns the church, green, homes, named shops and direct trading entrances at every detail', () => {
  const world = new World(seed), town = site(world, 2, -21, 7);
  const box = centerBox(town.p, 540), detail = world.query(box, 19), fs = local(detail, town);
  const all = new Map(fs.map(f => [f.id, f]));
  const homes = fs.filter(cottage), traders = fs.filter(f => f.id.endsWith('/business'));
  assert.ok(homes.length >= 40 && homes.length <= Math.ceil(town.population / 2.16));
  assert.ok(homes.filter(f => f.tags.house === 'terraced').length > 10);
  assert.ok(homes.some(f => f.tags['roof:material'] === 'thatch'));
  assert.ok(homes.some(f => f.tags['roof:material'] === 'stone'));
  assert.ok(homes.some(f => f.tags['building:material'] === 'plaster'));
  assert.equal(fs.filter(f => f.tags.building === 'church').length, 1);
  assert.ok(!fs.some(f => ['industrial', 'apartments', 'commercial', 'warehouse'].includes(f.tags.building)));
  for (const f of homes) {
    assert.ok(isShire(f) && Number(f.tags['building:levels']) <= 2, f.id);
    assert.ok(/^#[0-9a-f]{6}$/.test(f.tags['building:colour']));
    assert.ok(+f.tags['roof:height'] > 1 && f.tags['roof:shape'] === 'gabled');
    assert.ok(all.has(f.id + '/door'));
  }
  const plots = new Map(world.parcelsIn(box).map(p => [p.buildingId, p]));
  assert.equal(traders.length, 4);
  assert.equal(traders.filter(f => f.tags.amenity === 'pub').length, 1);
  const mid = new Map(local(new World(seed).query(box, 15), town).map(f => [f.id, f]));
  for (const business of traders) {
    const id = business.id.slice(0, -9), shop = all.get(id), approach = all.get(id + '/access');
    assert.equal(shop.tags.building, 'retail');
    assert.equal(shop.tags.name, business.tags.name);
    assert.equal(mid.get(id)?.tags.name, business.tags.name, id);
    assert.ok(contains(business.p[0], shop.p));
    assert.ok(isShire(shop) && isShire(approach) && isShire(business));
    assert.equal(approach.p.length, 2);
    assert.deepEqual(approach.p[1], all.get(id + '/door').p[0]);
    assert.equal(plots.get(id)?.ownership, 'business');
    assert.deepEqual(plots.get(id)?.tenantIds, [business.id]);
    assert.equal(plots.get(id)?.accessId, approach.id);
  }
  for (const kind of ['tree', 'border', 'garden', 'vegetables', 'pump', 'seat', 'callbox', 'pillar', 'board'])
    assert.ok(fs.some(f => f.shire?.kind === kind), kind);
  const pump = fs.find(f => f.shire?.kind === 'pump');
  assert.equal(pump.tags.drinking_water, 'no');
  assert.ok(!detail.some(f => f.surface === 'field' && contains(pump.p[0], f.p) && !f.holes?.some(h => contains(pump.p[0], h))));
  for (const f of fs.filter(f => f.shire?.gate)) {
    const access = all.get(f.id.replace(/\/gate-?1$/, '/access'));
    assert.ok(access && segDist2(f.p[1], ...access.p) >= (access.tags.highway === 'service' ? 1.6 : 0.85) ** 2, f.id);
  }
});

test('a fresh street crop, the atlas guide and raw and tagged exports agree on one parish', () => {
  const w = new World(seed), town = site(w, 2, -21, 7);
  const rows = w.shireDestinations(town.p);
  assert.ok(rows.length >= 6);
  assert.equal(new Set(rows.map(f => f.id)).size, rows.length);
  const pin = rows.find(f => f.id === town.id);
  assert.ok(pin.feature.shireSurvey.thatch > 5 && pin.feature.shireSurvey.count > pin.feature.shireSurvey.thatch);
  assert.ok(pin.feature.shireSurvey.samples.some(f => f.tags.building === 'church'));
  assert.ok(rows.every(f => f.id === f.feature.id && f.z <= 19 && f.z >= 16));
  const inn = rows.find(f => f.name === 'The Bell' && f.group === town.name);
  assert.ok(inn && inn.feature.tags.building === 'retail');
  const b = centerBox(inn.p, 118), crop = extract(new World(seed), b);
  assert.deepEqual(crop.features.find(f => f.id === inn.id).tags, inn.feature.tags);
  assert.ok(crop.features.some(f => f.parish?.style && f.tags.historic === 'tomb'));
  assert.ok(crop.features.some(f => f.shire?.kind === 'boundary'));
  assert.ok(toGeoJSON(crop).features.some(f => f.properties[shireKey] === 'english'));
  assert.match(toOSM(crop), /k="elsewhere:village" v="english"/);
  for (const term of ['English village', 'English countryside villages', 'thatched cottages nearby']) {
    assert.equal(categoryOf(term), 'english_village');
    const [nearest] = w.nearby(town.p, term, { radius: 6000, limit: 1 });
    assert.ok(nearest.id === town.id && nearest.distance === 0 && isShire(nearest.feature));
  }
  assert.deepEqual(w.nearby(town.p, 'english villages', { radius: 100, openAt: { day: 0, minutes: 720 } }), []);
  assert.throws(() => w.shireDestinations([1, Infinity]), TypeError);
  assert.throws(() => w.shireDestinations([2 ** 41, 1]), RangeError);
});

test('surveyed paddock walls keep stable segments, clear track openings and gate posts', () => {
  const p = [354, 0];
  const field = polygon('field/shire', rectangle(p, [1, 0], 294, 202), { landuse: 'meadow' }, { surface: 'field' });
  assert.equal(shireField(field, [], p), field);
  const t = { p: [0, 0], r: 122 }, pasture = shireField(field, [t], p);
  assert.ok(isShire(pasture) && !isShire(field));
  const clear = ([a, b]) => Math.min(a[0], b[0]) > 365 || Math.max(a[0], b[0]) < 355;
  const whole = shireHedges([pasture], [t], clear, bounds(field.p));
  assert.ok(whole.some(f => f.shire.field));
  for (const f of whole) {
    if (f.posts) {
      assert.equal(f.shire.kind, 'farmgate');
      assert.ok(Math.abs(dist(...f.posts) - 3.76) < 1e-6);
      continue;
    }
    if (!f.shire.field) continue;
    const m = centroid(f.p);
    assert.ok(clear(f.p) && dist(...f.p) <= 55.001);
    const b = centerBox(m, 0.63);
    assert.deepEqual(shireHedges([pasture], [t], clear, b).find(g => g.id === f.id), f);
    const [piece] = clipFeatures([f], b);
    assert.deepEqual(piece.shire, f.shire);
  }
  const grass = polygon('grass', rectangle(add(p, [1, 0], 1), [1, 0], 30, 14), { landuse: 'grass' });
  assert.equal(shireField(grass, [t], p), grass);
});
