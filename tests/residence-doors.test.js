import test from 'node:test';
import assert from 'node:assert/strict';
import { World, extract, toOSM, roadGraph, pathfind, route } from '../src/index.js';
import { centerBox, dist, area, length } from '../src/math.js';

function xmlContact(xml, type) {
  const nodes = xml.filter(
    s => s.startsWith('<node ') && s.includes('k="entrance" v="' + type + '"') && s.includes('v="private"')
  );
  assert.equal(nodes.length, 1);
  const id = nodes[0].match(/<node id="(\d+)"/)[1],
    joined = xml.filter(l => l.includes('<nd ref="' + id + '"/>'));
  assert.ok(joined.some(l => l.includes('v="mansion"') && l.includes('v="private"')));
  assert.ok(joined.some(l => l.includes('v="footway"') && l.includes('v="private"')));
}

for (const seed of ['Survey-f1900bf6', 'Halcyon']) {
  test(seed + ' joins the private rear garden and forecourt to separate mansion doors', () => {
    const w = new World(seed),
      sites = w.landmarkSites(w.home),
      site = sites.find(s => s.type === 'residence'),
      paths = site.parts.filter(f => f.tags.highway),
      doors = site.parts.filter(f => f.tags.entrance),
      main = doors.find(f => f.tags.entrance === 'main'),
      garden = doors.find(f => f.tags.entrance === 'secondary'),
      full = toOSM(extract(w, centerBox(site.centre, 155), { zoom: 19 })).split('\n');
    assert.equal(doors.length, 2);
    assert.equal(garden.entranceFor, site.id);
    assert.equal(paths.length, 7);
    assert.ok(paths.every(f => f.tags.access === 'private'));
    assert.equal(sites.find(s => s.type === 'palace').parts.filter(f => f.tags.entrance).length, 1);
    for (const door of [main, garden]) {
      const p = door.p[0],
        b = centerBox(p, 4);
      assert.equal(door.tags.access, 'private');
      assert.equal(site.feature.p.filter(v => dist(p, v) < 1e-7).length, 1);
      assert.equal(paths.filter(f => f.p.some(v => dist(p, v) < 1e-7)).length, 1);
      assert.deepEqual(
        w.query(b, 16).find(f => f.id === door.id),
        door
      );
      xmlContact(full, door.tags.entrance);
      xmlContact(toOSM(extract(w, b, { zoom: 19 })).split('\n'), door.tags.entrance);
    }
    const opts = { mode: 'walk', maxSnap: 0.05, buffer: 440 };
    assert.equal(route(w, site.front, garden.p[0], opts), null);
    const privateGraph = roadGraph(
      paths.map(f => ({ ...f, tags: { ...f.tags, access: 'yes' } })),
      opts
    );
    assert.ok(pathfind(privateGraph, site.front, garden.p[0], opts));
    if (seed === 'Survey-f1900bf6') {
      assert.ok(dist(main.p[0], [-1805.519, -331.386]) < 0.001);
      assert.ok(dist(garden.p[0], [-1851.605, -328.636]) < 0.001);
      assert.ok(Math.abs(Math.abs(area(site.feature.p)) - 3596.598) < 0.001);
      assert.ok(Math.abs(paths.reduce((s, f) => s + length(f.p), 0) - 930.491) < 0.001);
      assert.deepEqual(paths.find(f => f.id.endsWith('/path/11')).p[0], garden.p[0]);
      assert.equal(site.parts.filter(f => f.tags.amenity === 'fountain').length, 1);
      assert.equal(site.parts.filter(f => f.tags.barrier === 'gate').length, 1);
    }
  });
}
