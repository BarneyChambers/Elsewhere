import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/index.js';
import { centerBox } from '../src/math.js';
import { displayQuery, displayTransfer, visibleBuildings } from '../src/display.js';
import { nearby } from '../src/search.js';

// This ward reaches beyond the local street survey around the first stop.
// Its two southern paths must still reach their doors at the second stop.
const seed = 'pair-' + String.fromCharCode(0xd800) + '-A';
const ward = 'p0/0/0/ward/63~b';
const first = [3584, -7424, 3840, -7168];
const second = [3584, -6656, 3840, -6400];
const gates = [
  [[3801.7386873900205, -6428.190233847711], [3801.039400676528, -6438.303050452997]],
  [[3781.808070081662, -6426.812060345766], [3781.1868204238795, -6435.796334941625]]
];

function fresh() {
  const w = new World(seed, { cacheScale: 0.08 });
  // The gameplay survey reads these before opening a sector.
  assert.ok(w.home);
  w.cityLevels();
  return w;
}

function checkDoors(features) {
  for (const [i, line] of gates.entries()) {
    const lot = ward + '/lot6-' + i;
    const paths = features.filter(f => f.id === lot + '/access');
    assert.equal(paths.length, 1, lot + ' has one path');
    assert.equal(paths[0].tags.highway, 'footway');
    assert.equal(paths[0].tags.access, 'private');
    assert.deepEqual(paths[0].p, line);
    const door = features.find(f => f.id === lot + '/door');
    assert.equal(door.tags.entrance, 'main');
    assert.deepEqual(door.p[0], line[1]);
  }
}

test('visiting the first elevated stop cannot erase the two footpaths at the next stop', () => {
  const south = fresh(), north = fresh();
  const expected = south.chunk(14, -26, 19);
  const before = north.chunk(14, -29, 19);
  assert.deepEqual(before.bounds, first);
  assert.deepEqual(expected.bounds, second);
  for (const [i, tile] of [before, expected].entries()) {
    const stop = tile.features.find(f => f.id === 'p0/0/0/metro/suspended/stop/' + i);
    assert.equal(stop.transit.kind, 'station');
  }
  checkDoors(expected.features);
  const after = north.chunk(14, -26, 19);
  checkDoors(after.features);
  assert.deepEqual(after, expected);
  assert.deepEqual(south.chunk(14, -29, 19), before);
  assert.deepEqual(north.chunk(14, -26, 19), expected);
  // Force real evictions between visits without deleting a known block.
  const small = fresh();
  small.blocks.cap = 3;
  for (const [j, tile] of [[-26, expected], [-29, before], [-26, expected]]) {
    assert.deepEqual(small.chunk(14, j, 19), tile);
    assert.equal(small.blocks.map.size, small.blocks.cap);
  }
});

function packet(w, box) {
  const data = displayQuery(w, box, 15);
  const copy = structuredClone(data, { transfer: displayTransfer(data) });
  assert.equal(data.houses.data.byteLength, 0);
  return copy.fs.concat([...visibleBuildings(copy.houses)]);
}

function checkCompact(cache) {
  assert.ok(cache.map.size <= cache.cap);
  assert.ok(cache.bytes <= cache.max || cache.map.size === 1);
  const refs = new Map();
  let bytes = 0;
  for (const block of cache.map.values()) {
    bytes += block.weight;
    for (const index of block.attributes) if (index) refs.set(index, (refs.get(index) || 0) + 1);
  }
  assert.equal(cache.dictionary.size, refs.size);
  for (const entry of cache.dictionary.values()) {
    assert.equal(cache.slots[entry.index], entry);
    assert.equal(refs.get(entry.index), entry.refs);
    bytes += entry.bytes;
  }
  assert.equal(cache.bytes, bytes);
}

test('compact pans preserve both lots through transfer, crop reuse and slot eviction', () => {
  const w = fresh();
  const ordinary = w.query(second, 15, { display: true });
  const expected = new Map(ordinary.map(f => [f.id, f]));
  assert.equal(expected.size, ordinary.length);
  for (const i of [0, 1]) assert.ok(expected.has(ward + '/lot6-' + i));
  const warm = fresh(), cache = warm.displayBlocks;
  packet(warm, first);
  const full = packet(warm, second);
  assert.equal(full.length, expected.size);
  for (const f of full) assert.deepEqual(f, expected.get(f.id));
  checkCompact(cache);
  cache.cap = 3;
  packet(warm, first);
  checkCompact(cache);
  assert.deepEqual(packet(warm, second), full);
  checkCompact(cache);
  cache.max = 1;
  assert.deepEqual(packet(warm, second), full);
  assert.equal(cache.map.size, 1);
  checkCompact(cache);
  warm.clear();
  assert.equal(cache.bytes, 0);
  assert.equal(cache.map.size, 0);
  assert.equal(cache.dictionary.size, 0);
  assert.deepEqual(packet(warm, second), full);
  checkCompact(cache);
});

test('a limited walking query and a full station survey agree on the Clevemouth entrance', () => {
  const here = [-10038, -7260], box = centerBox(here, 54);
  const stop = 'p0/0/0/metro/transit5.0/stop90';
  const opts = { roadsOnly: true, walkAccess: true, accessPoints: [here] };
  const cold = new World('Halcyon', { cacheScale: 0.08 });
  const warm = new World('Halcyon', { cacheScale: 0.08 });
  const all = cold.query(box, 19);
  const limited = warm.query(box, 19, opts);
  const entrance = all.find(f => f.id === stop + '/entrance');
  const approach = all.find(f => f.id === stop + '/approach');
  assert.equal(entrance.tags.railway, 'subway_entrance');
  assert.deepEqual(entrance.p[0], [-10040.742715353166, -7269.362583086424]);
  assert.deepEqual(approach.p[0], entrance.p[0]);
  assert.deepEqual(limited.find(f => f.id === approach.id), approach);
  assert.deepEqual(warm.query(box, 19), all);
  assert.deepEqual(cold.query(box, 19, opts), limited);
  const search = () => nearby(warm, here, 'station', { radius: 170, limit: 4 }).find(f => f.id === stop);
  const result = search();
  assert.equal(result.name, 'Clevemouth');
  assert.deepEqual(result.p, entrance.p[0]);
  assert.deepEqual(search(), result);
  assert.ok(warm.blocks.map.size <= warm.blocks.cap);
  assert.ok(warm.stationEntries.map.size <= warm.stationEntries.cap);
});
