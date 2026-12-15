import test from 'node:test';
import assert from 'node:assert/strict';
import {
  World,
  clipFeatures,
  cargoStacks,
  roadGraph,
  pathfind,
  extract,
  toOSM,
  toGeoJSON,
  quayDatum,
  structureAt
} from '../src/index.js';
import {
  add,
  centerBox,
  dist,
  hits,
  contains,
  pad,
  rectangle,
  ringsIntersect,
  segDist2,
  intersection
} from '../src/math.js';
import { floorFinish } from '../src/grade.js';

const w = new World('Halcyon');
const port = w.containerPort();

test('cranes, cargo and the moored ship fit the original harbour', () => {
  assert.equal(port.terminals.length, 6);
  assert.equal(port.count, 6024);
  assert.deepEqual(port.terminals.map(a => a.deck.port.code).sort(), ['A1', 'A2', 'A3', 'B1', 'B2', 'B3']);
  assert.equal(
    port.terminals.reduce((n, a) => n + a.cranes.length, 0),
    17
  );
  assert.ok(port.ship.p.every(p => w.terrainAt(...p).ocean));
  assert.ok(port.ship.port.metres > 210);
  const yards = port.yards.concat(port.ship);
  let total = 0;
  for (const f of yards) {
    const ship = f === port.ship;
    const cells = cargoStacks(f),
      count = cells.reduce((n, c) => n + c.tiers, 0);
    assert.equal(count, +f.tags['container:count']);
    if (!ship) total += count;
    const deck = port.replacements.get(f.port.deck);
    for (const cell of cells) {
      const corners = rectangle(cell.p, cell.u, 12, 2.44);
      assert.ok(corners.every(p => contains(p, f.p)));
      assert.ok(corners.every(p => contains(p, deck.p) !== ship));
    }
  }
  assert.equal(total, port.count);
  const other = new World('Halcyon');
  other.query(centerBox(port.main.office.port.centre, 55), 19);
  assert.deepEqual(
    other.infrastructureDestinations().filter(a => a.feature.port),
    w.infrastructureDestinations().filter(a => a.feature.port)
  );
  assert.deepEqual(other.containerPort().yards, port.yards);
});

test('the public waterfront reaches every customs door and vehicles have clearance', () => {
  const fs = w.query(pad(port.box, 20), 19);
  const graph = roadGraph(fs, { mode: 'walk' });
  for (const a of port.terminals) {
    const start = a.drive.p[0],
      door = fs.find(f => f.id === a.office.id + '/door');
    assert.equal(door.entranceFor, a.office.id);
    assert.ok(pathfind(graph, start, door.p[0], { maxSnap: 0.05 }));
    assert.ok(Math.abs(w.groundAt(...start) - quayDatum) < 0.1);
    assert.equal(w.elevationProfile(a.office).structure, quayDatum + floorFinish);
    assert.equal(w.elevationProfile(door).structure, quayDatum + floorFinish);
    const items = fs.filter(f => f.port?.deck === a.deck.id);
    const plots = items.filter(f => ['shed', 'stack', 'office', 'warehouse'].includes(f.port.kind));
    const lanes = items.filter(f => ['access', 'lane', 'siding'].includes(f.port.kind));
    assert.equal(
      plots.filter(f => f.port.kind === 'stack').reduce((n, f) => n + f.port.count, 0),
      a.count
    );
    for (const f of plots) {
      for (const g of plots) if (f.id < g.id && hits(f.box, g.box)) assert.ok(!ringsIntersect(f.p, g.p));
      assert.ok(f.p.every(p => contains(p, a.deck.p)));
      for (const g of lanes) {
        if (f.port.kind === 'shed' && g.port.kind === 'siding') continue;
        for (let i = 1; i < g.p.length; i++) {
          const x = g.p[i - 1],
            y = g.p[i];
          for (let k = 0; k < f.p.length; k++) {
            const p = f.p.at(k - 1),
              q = f.p[k];
            assert.ok(!intersection(p, q, x, y));
            assert.ok(Math.min(segDist2(q, x, y), segDist2(x, p, q), segDist2(y, p, q)) > 4.7 ** 2);
          }
        }
      }
    }
  }
});

test('the sealed spur joins an actual rail vertex with a continuous, bounded grade', () => {
  for (const world of [w, new World('Tamer')]) {
    const { bore, turnout, link, passing } = world.containerPort().rail;
    const p = turnout.p[0],
      { path, heights } = bore.structure;
    const rails = world.query(centerBox(p, 60), 19).filter(f => f.id.startsWith(bore.port.connection));
    assert.ok(rails.some(f => f.tags.railway === 'rail' && f.p.some(q => dist(p, q) < 0.01)));
    assert.deepEqual(path[0], link.p[0]);
    assert.deepEqual(path.at(-1), p);
    assert.deepEqual(passing.p[0], link.p[1]);
    assert.deepEqual(passing.p.at(-1), link.p[2]);
    assert.equal(heights[0], quayDatum);
    assert.equal(heights.at(-1), world.groundAt(...p));
    assert.ok(Math.min(...heights) < -8);
    for (let i = 1; i < path.length; i++)
      assert.ok(Math.abs(heights[i] - heights[i - 1]) / dist(path[i - 1], path[i]) <= 0.0320001);
  }
});

test('partial extracts retain original stack positions, tunnel grade and export tags', () => {
  const yard = port.yards[0];
  const [sliver] = clipFeatures([yard], centerBox(add(yard.port.centre, yard.port.u, 8), 7));
  assert.deepEqual(cargoStacks(sliver), cargoStacks(yard));
  const b = extract(w, centerBox(port.rail.hall.port.centre, 105));
  const part = b.features.find(f => f.port?.kind === 'bore'),
    full = port.rail.bore;
  assert.ok(part.p.length < full.p.length);
  assert.equal(structureAt(part.structure, part.p.at(-1)), structureAt(full.structure, part.p.at(-1)));
  assert.ok(toGeoJSON(b).features.some(f => f.properties.industrial === 'container_yard'));
  const xml = toOSM(b);
  assert.match(xml, /k="container:count"/);
  assert.match(xml, /k="service" v="spur"/);
  assert.match(xml, /k="tunnel" v="yes"/);
});
