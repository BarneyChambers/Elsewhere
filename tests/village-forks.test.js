import test from 'node:test';
import assert from 'node:assert/strict';
import { World, roadGraph, pathfind, extract } from '../src/index.js';
import { metroLayout } from '../src/metro.js';
import { coastalPlaces } from '../src/coast.js';
import { dist, along, segDist2, centerBox } from '../src/math.js';
import { land } from '../src/terrain.js';

function checkFork(seed, bay, at, stem, branches) {
  const w = new World(seed),
    t = bay ? coastalPlaces(w).find(t => t.metro) : w.home;
  const m = metroLayout(w, t);
  const id = i => t.id + '/metro/artery' + i;
  const approaches = i => m.network.filter(f => f.id.split('_shore')[0] === id(i));
  const ends = f => [f.p[0], f.p.at(-1)];
  const lead = approaches(stem).find(f => ends(f).some(p => dist(p, at) < 1));
  const village = ends(lead).find(p => dist(p, at) < 1);
  const graph = roadGraph(m.network.filter(f => f.id.includes('/artery')));
  const forks = [];
  for (const i of branches) {
    const branch = approaches(i).find(f => ends(f).some(p => dist(p, at) < 3000));
    const path = dist(branch.p[0], at) < 3000 ? branch.p : branch.p.slice().reverse();
    const q = path[0];
    assert.ok(lead.p.some(p => dist(p, q) < 0.001));
    assert.ok(dist(q, village) > 150);
    assert.ok(forks.every(p => dist(q, p) >= 140));
    forks.push(q);
    const node = graph.nodes.find(n => dist(n.p, q) < 0.001);
    assert.ok(node.next.length >= 3);
    const sample = along(path, 100);
    assert.ok(lead.p.slice(1).every((p, j) => segDist2(sample, lead.p[j], p) > 30 ** 2));
    for (let d = 0; d <= 200; d += 4) assert.ok(land(w, ...along(path, d)) > 0);
    const travel = pathfind(graph, sample, village, { maxSnap: 0.1 });
    assert.ok(travel.ways.includes(lead.id) && travel.ways.includes(branch.id));
    if (seed === 'Survey-951a746e') {
      assert.equal(lead.tags.ref, 'Р-41');
      assert.equal(branch.tags.ref, 'Р-60');
      assert.notEqual(lead.tags.name, branch.tags.name);
      const exported = extract(w, centerBox(q, 60), { zoom: 16 }).features;
      for (const f of [lead, branch])
        assert.ok(exported.some(g => g.tags.ref === f.tags.ref && g.p.some(p => dist(p, q) < 0.001)));
      const town = w.query(centerBox([-23762.39, 317561.86], 130), 16);
      const approaches = town.filter(f => f.id.includes('/artery') && f.tags.ref);
      assert.deepEqual(
        approaches.map(f => f.tags.ref),
        ['Р-41']
      );
    }
  }
}
test('the two approaches to Озероречье share a single village road', () => {
  checkFork('Survey-951a746e', true, [-23610.06, 317772.56], 0, [1]);
});
test('inland and three-way approaches split before their roads crowd one another', () => {
  checkFork('tidal-5', false, [-35408, 15042], 0, [6]);
  checkFork('Survey-85ebdbf6', false, [-32921, 2569], 3, [2]);
  checkFork('tidal-20', true, [-101699, 267428], 1, [2, 4]);
});
