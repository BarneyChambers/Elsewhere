import test from 'node:test';
import assert from 'node:assert/strict';
import { World, extract, toOSM, roadGraph, pathfind, renderMap } from '../src/index.js';
import { centerBox, pad, dist, contains, intersection, segDist2 } from '../src/math.js';

test('seeded residence arrivals leave open sites and all private drives connected', () => {
  const examples = ['Survey-47a1ee31', 'Survey-10e39129', 'barney', 'Halcyon'];
  for (const seed of examples) {
    const w = new World(seed);
    const sites = w.landmarkSites(w.home),
      residence = sites.find(s => s.type === 'residence');
    const b = pad(residence.box, 20),
      all = w.query(b, 18),
      features = all.filter(f => f.site === residence.id);
    const gate = features.find(f => f.tags.barrier === 'gate');
    const walks = features.filter(f => f.tags.highway);
    assert.equal(walks.length, 7);
    assert.ok(walks.every(f => f.tags.access === 'private'));
    assert.equal(features.filter(f => f.tags.landuse === 'flowerbed').length, 6);
    const door = features.find(f => f.tags.entrance === 'main');
    const graph = roadGraph(
      walks.map(f => ({ ...f, tags: { ...f.tags, access: 'yes' } })),
      { mode: 'walk' }
    );
    assert.ok(pathfind(graph, residence.front, door.p[0], { maxSnap: 0.01 }));
    assert.equal(roadGraph(walks, { mode: 'walk' }).edges.length, 0);
    assert.ok(!sites.some(s => s.type !== 'residence' && s.parts.some(f => f.tags.barrier === 'gate')));
    if (seed === 'Halcyon') {
      assert.ok(!features.some(f => f.tags.barrier));
      continue;
    }
    assert.equal(gate.tags.access, 'private');
    const drive = walks.find(f => dist(f.p[0], residence.front) < 0.01);
    assert.deepEqual(drive.p[1], gate.p[0]);
    assert.ok(segDist2(gate.p[0], drive.p[0], drive.p[2]) < 1e-8);
    assert.ok(dist(residence.front, gate.p[0]) >= 12);
    const hedge = features.filter(f => f.tags.barrier === 'hedge');
    assert.equal(hedge.length, 2);
    const grounds = features.find(f => f.tags.leisure === 'garden');
    for (const h of hedge) {
      assert.ok(h.p.every(p => contains(p, grounds.p)));
      for (const f of all.filter(f => f.tags.highway && f.kind === 'line'))
        assert.ok(!f.p.slice(1).some((p, i) => intersection(...h.p, f.p[i], p)), f.id);
      for (const f of features.filter(f => f.tags.natural === 'tree'))
        assert.ok(segDist2(f.p[0], ...h.p) >= 3.25 ** 2);
    }
    const clip = centerBox(gate.p[0], 1);
    assert.ok(!w.query(clip, 15).some(f => f.id === gate.id));
    assert.deepEqual(
      w.query(clip, 17, { display: true }).find(f => f.id === gate.id),
      gate
    );
    const xml = toOSM(extract(w, centerBox(gate.p[0], 15), { zoom: 18 })).split('\n');
    const node = xml.find(s => s.includes('k="barrier" v="gate"')).match(/<node id="(\d+)"/)[1];
    const attached = xml.filter(s => s.includes('<nd ref="' + node + '"/>') && s.includes('k="highway"'));
    assert.equal(attached.length, 1);
    assert.ok(attached[0].includes('v="driveway"') && attached[0].includes('v="private"'));
    if (seed === examples[0]) {
      const [x, y] = gate.p[0];
      for (const [z, roads, count] of [
        [17, true, 2],
        [15, true, 0],
        [18, false, 0]
      ]) {
        let posts = 0;
        const ctx = new Proxy({ arc: () => posts++ }, { get: (o, k) => o[k] ?? (() => {}) });
        renderMap(ctx, [gate], { x, y, z, w: 160, h: 160 }, { layers: { roads, labels: false } });
        assert.equal(posts, count);
      }
    }
  }
});

test('residence searches and names use the public end of the drive with no shortcut inside', () => {
  for (const seed of ['Survey-1a9d7786', 'Halcyon']) {
    const w = new World(seed);
    const residence = w.landmarkSites(w.home).find(s => s.type === 'residence');
    const origin = seed === 'Halcyon' ? residence.front : [-641.486603, 2225.794138];
    for (const term of ['residence', residence.name, 'landmark']) {
      const place = w.nearby(origin, term, { radius: 1 }).find(f => f.id === residence.id);
      assert.deepEqual(place.p, residence.front);
      assert.ok(place.distance < 0.001);
      assert.ok(dist(place.p, place.feature.focus) > 20);
    }
    const fs = w.query(pad(residence.box, 50), 18);
    const ground = roadGraph(fs, { mode: 'walk' });
    const drive = fs.find(f => f.site === residence.id && f.tags.service === 'driveway');
    assert.equal(drive.tags.access, 'private');
    assert.equal(pathfind(ground, origin, drive.p.at(-1), { maxSnap: 0.1 }), null);
    const road = fs.find(f => (f.source || f.id) === residence.road &&
      f.p.some((p, i) => i && segDist2(residence.front, p, f.p[i - 1]) < 1e-6));
    assert.ok(road);
    assert.ok(pathfind(ground, road.p[0], residence.front, { maxSnap: 0.1 }));
  }
});
