import test from 'node:test';
import assert from 'node:assert/strict';
import { World, route, extract, roadGraph, pathfind, toGeoJSON, toOSM } from '../src/index.js';
import { metroLayout } from '../src/metro.js';
import { renderMap } from '../src/render.js';
import { bounds, centerBox, contains, dist, Grid, line, point, rectangle, segDist2 } from '../src/math.js';
import { subwayEntrance } from '../src/detail.js';
import { land } from '../src/terrain.js';

const seed = 'Survey-5e84131d';

test('a verge light clears the complete Clevemouth approach and its exported street node', () => {
  const w = new World('Halcyon'), box = centerBox([-10038,-7260], 54);
  const id = 'p0/0/0/metro/transit5.0/stop90/approach';
  const fs = w.query(box, 19), walk = fs.find(f => f.id === id);
  const end = walk.p.at(-1), street = walk.roadAnchor;
  assert.ok(dist(end, street) > 4);
  const lamp = fs.find(f => f.id === 'p0/0/0/ward/9m~a/s/lamp/2/1');
  assert.ok(lamp && segDist2(lamp.p[0], end, street) >= 1);
  assert.deepEqual(w.query(centerBox(lamp.p[0], 0.1), 19).find(f => f.id === lamp.id), lamp);
  const data = extract(w, box), link = data.features.find(f => f.id === id);
  assert.deepEqual(link.p.at(-1), street);
  const graph = roadGraph(data.features, { mode: 'walk', noded: true });
  for (const [a,b] of [[street, walk.p[0]], [walk.p[0], street]]) {
    const trip = pathfind(graph, a, b, { maxSnap: 0.01 });
    assert.ok(trip?.ways.includes(id));
  }
  const xml = toOSM(data).split('\n');
  const node = xml.find(row => row.includes('k="railway" v="subway_entrance"')).match(/<node id="(\d+)"/)[1];
  const path = xml.find(row => row.includes('<nd ref="' + node + '"') && row.includes('k="highway" v="footway"'));
  const junction = [...path.matchAll(/<nd ref="(\d+)"/g)].at(-1)[1];
  assert.ok(xml.some(row => row !== path && row.includes('<nd ref="' + junction + '"') && row.includes('k="highway"')));
});

test('a completely obstructed site never reuses a rejected kerb or cuts an unsurveyed shaft', () => {
  const w = new World('Halcyon'), centre = [0, 0];
  const stop = point('metro/stop', centre, { ref: 'M1' });
  const street = line('lane', [[-80,30],[80,30]], { highway:'residential' });
  const obstacles = new Grid(40), reserve = rectangle(centre, [1,0], 450, 450);
  obstacles.add(bounds(reserve), { area: reserve, buffer: bounds(reserve) });
  assert.equal(subwayEntrance(w, stop, [street], obstacles, [], () => true).exit, null);
  assert.equal(subwayEntrance(w, stop, [street], new Grid(40), [], () => false).exit, null);
  assert.ok(subwayEntrance(w, stop, [street], new Grid(40), [], () => true).walk);
});

test('six previously detached pavilions have public links in both directions across cropped windows', () => {
  const worlds = new Map();
  for (const [name, id, centre] of [
    ['Halcyon','p0/0/0/underworld/6/stop20',[3223.464,2403.261]],
    [seed,'p0/0/0/underworld/8/stop12',[-8540.95,-12489.61]],
    [seed,'p0/0/0/underworld/9/stop16',[-19978.14,4452.76]],
    [seed,'p0/0/0/underworld/14/stop11',[-1676.81,5012.65]],
    [seed,'p0/0/0/underworld/19/stop1',[2390.1,-17007.25]],
    ['tidal-5','bay/metro/transit3.1/stop30',[47852.48,320497.82]]
  ]) {
    if (!worlds.has(name)) worlds.set(name,new World(name));
    const w = worlds.get(name);
    const s = w.query(centerBox(centre,1),19).find(f => f.underworld?.id === id).underworld;
    assert.ok(dist(s.entry, s.centre) <= 170);
    const approach = p => w.query(centerBox(p,1),19).find(f => f.id === id + '/approach');
    const walk = approach(s.entry);
    assert.ok(walk?.roadAnchor,id);
    assert.deepEqual(walk.p[0],s.entry);
    assert.deepEqual(approach(walk.p.at(-1)),walk);
    for (const [a,b] of [[walk.roadAnchor,s.entry],[s.entry,walk.roadAnchor]]) {
      const trip = route(w,a,b,{mode:'walk',maxSnap:0.01});
      assert.ok(trip?.ways.includes(walk.id),id);
      assert.ok(dist(trip.p[0],a)<0.01 && dist(trip.p.at(-1),b)<0.01);
    }
  }
});

test('subway entrances use nearby public streets and preserve underground stations and surface trains', () => {
  const w = new World(seed),
    model = metroLayout(w, w.home);
  const first = model.stops.find(f => f.id.endsWith('/transit5.0/stop66'));
  assert.equal(first.tags.name, 'Липинск');
  assert.equal(first.tags.ref, 'M6');
  assert.ok(dist(first.p[0], [5278.35, 303.41]) < 0.01);
  for (const s of [first, model.stops.find(f => f.id.endsWith('/transit3.0/stop62'))]) {
    const p = s.p[0],
      box = centerBox(p, 185);
    const features = w.query(box, 17);
    assert.deepEqual(
      features.find(g => g.id === s.id),
      s
    );
    assert.equal(s.tags.layer, '-2');
    const track = features.find(g => g.tags.railway === 'subway' && g.tags.ref === s.tags.ref);
    assert.ok(track.p.some(q => dist(q, p) < 0.01));
    const exits = features.filter(f => f.stationId === s.id);
    assert.equal(exits.length, 1);
    const exit = exits[0],
      q = exit.p[0];
    assert.equal(exit.tags.railway, 'subway_entrance');
    assert.equal(exit.tags.ref, s.tags.ref);
    assert.equal(exit.tags.layer, '0');
    assert.ok(dist(p, q) < 80 && dist(p, q) > 16);
    assert.ok(land(w, ...q) > 0);
    let publicAccess = false;
    for (const f of features) {
      if (f.tags.building) assert.ok(!contains(q, f.p));
      if (f.kind !== 'line' || !f.tags.highway || f.tags.bridge || f.tags.tunnel) continue;
      const d = Math.min(...f.p.slice(1).map((r, i) => segDist2(q, r, f.p[i])));
      if (!['footway', 'path', 'cycleway'].includes(f.tags.highway)) assert.ok(d > 1.5 ** 2);
      if (f.tags.access !== 'private' && d < 7 ** 2) publicAccess = true;
    }
    assert.ok(publicAccess);
    assert.ok(!w.query(box, 16).some(f => f.stationId === s.id));
    const tiny = new World(seed).query(centerBox(q, 0.1), 19);
    assert.deepEqual(
      tiny.find(f => f.id === exit.id),
      exit
    );
    const stations = w.nearby(p, 'subway', { radius: 110 });
    assert.deepEqual(
      stations.map(f => f.id),
      [s.id]
    );
    const data = extract(w, centerBox(q, 65));
    const record = toGeoJSON(data).features.find(f => f.id === exit.id);
    assert.equal(record.properties.ref, s.tags.ref);
    assert.equal(record.properties.railway, 'subway_entrance');
    const node = toOSM(data)
      .split('</node>')
      .find(s => s.includes('k="railway" v="subway_entrance"'));
    assert.ok(node.includes('k="ref" v="' + s.tags.ref + '"'));
  }
  const train = model.stops.find(f => f.id.endsWith('/transit0.0/stop62'));
  const surface = w.query(centerBox(train.p[0], 100), 18);
  assert.equal(train.tags.train, 'yes');
  assert.ok(!surface.some(f => f.stationId === train.id));
});

test('a station label can move above a linked entrance at street zoom and obey the POI layer', () => {
  const original = globalThis.Image;
  globalThis.Image = class {
    complete = true;
    naturalWidth = 14;
  };
  const station = point('station', [0, 0], { railway: 'station', name: 'North End' });
  const exit = point('station/entrance', [-21, 8], { railway: 'subway_entrance' }, { stationId: station.id });
  function scene(features, z, layers = {}) {
    const labels = [],
      images = [],
      noop = () => {};
    const context = {
      save: noop,
      restore: noop,
      fillRect: noop,
      fill: noop,
      stroke: noop,
      arc: (...args) => images.push(args),
      beginPath: noop,
      strokeText: noop,
      measureText: s => ({ width: s.length * 6 }),
      drawImage: (...args) => images.push(args),
      fillText: (name, x, y) => labels.push({ name, x, y })
    };
    renderMap(context, features, { x: 0, y: 0, z, w: 420, h: 240 }, { layers });
    return { images, labels };
  }
  try {
    const both = [station, exit];
    assert.equal(scene(both, 17).images.length, 2);
    const named = { ...exit, p: [[42, 8]], tags: { ...exit.tags, name: station.tags.name } };
    const linked = scene([station, named], 17.5);
    assert.equal(linked.images.length, 2);
    assert.deepEqual(linked.labels.map(l => l.name), ['North End']);
    assert.deepEqual(scene([named], 17.5).labels.map(l => l.name), ['North End']);
    named.tags.name = 'West gate';
    assert.deepEqual(scene([station, named], 17.5).labels.map(l => l.name), ['North End', 'West gate']);
    assert.ok(scene(both, 17).labels[0].y < 120);
    assert.ok(scene([station], 17).labels[0].y > 120);
    assert.deepEqual(scene(both, 16), scene([station], 16));
    assert.equal(scene(both, 17, { pois: false }).images.length, 0);
    assert.equal(scene(both, 17, { labels: false }).images.length, 0);
  } finally {
    if (original === undefined) delete globalThis.Image;
    else globalThis.Image = original;
  }
});

test('search measures stop 90 at its surface entrance and routes pedestrians to it once', () => {
  const world = new World('Survey-9845da68', { cacheScale: 0.04 });
  const id = 'p0/0/0/metro/transit5.0/stop90',
    centre = [9498.153, -8919.532],
    origin = [9521.89333, -8916.13205];
  const found = world.nearby(origin, 'subway', { radius: 10 });
  assert.deepEqual(found.map(f => f.id), [id]);
  const result = found[0];
  const fs = world.query(centerBox(centre, 70), 19);
  const entry = fs.find(f => f.id === id + '/entrance');
  const approach = fs.find(f => f.id === id + '/approach');
  assert.ok(result.distance < 0.001);
  assert.deepEqual(result.p, entry.p[0]);
  assert.deepEqual(result.feature.p, fs.find(f => f.id === id).p);
  assert.ok(dist(result.feature.p[0], result.p) > 20);
  const trip = route(world, approach.roadAnchor, result.p, { mode: 'walk', maxSnap: 0.01 });
  assert.ok(trip && dist(trip.p.at(-1), entry.p[0]) < 0.01);
  assert.ok(trip.ways.includes(approach.id));
  result.p[0] = 0;
  assert.deepEqual(world.nearby(origin, 'metro', { radius: 1 })[0].p, entry.p[0]);
  world.clear();
  assert.deepEqual(world.nearby(origin, result.name, { radius: 1 }).find(f => f.id === id).p, entry.p[0]);
});
