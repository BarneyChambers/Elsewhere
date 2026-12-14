import test from 'node:test';
import assert from 'node:assert/strict';
import { World, extract, toGeoJSON, toOSM } from '../src/index.js';
import { metroLayout } from '../src/metro.js';
import { renderMap } from '../src/render.js';
import { centerBox, contains, dist, point, segDist2 } from '../src/math.js';
import { land } from '../src/terrain.js';

const seed = 'Survey-5e84131d';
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
