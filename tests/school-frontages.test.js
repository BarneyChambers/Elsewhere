import test from 'node:test';
import assert from 'node:assert/strict';
import { World, route } from '../src/index.js';
import { land } from '../src/terrain.js';
import { clearOfCorridors, corridorIndex, develop, zone } from '../src/blocks.js';
import {
  area,
  bounds,
  centerBox,
  centroid,
  contains,
  dist,
  intersection,
  lerp,
  line,
  polygon,
  rectangle,
  ringsIntersect,
  segDist2
} from '../src/math.js';

function enclosed(child, ring) {
  return child.every(
    (a, i) => contains(a, ring) && ring.every((b, j) => !intersection(a, child.at(i - 1), b, ring.at(j - 1)))
  );
}

// At Hirschels both a pond and a waterfront street cut across the old
// centred plans. Start on a different street to test the public approach.
for (const [seed, id, start, street, fullYard] of [
  ['Halcyon', 'p0/129/-30/bteg0s0~bbabbabbaba', [6868430.911, -1606783.507], 'Oberbachstraße'],
  // The frontage on улица Васильское clears the chart contour but puts
  // both hall and playground in the inlet on the continuous terrain.
  ['Halcyon', 'p0/-56/-47/b1sglzch~aabbabaaa', [-2987004.294, -2525857.465], 'улица Николов'],
  ['Salt-1XQQGTC', 'p0/70/-93/bpoqi1z~aabbbab', [3724887.098, -4976782.496], '新华街'],
  // The shore cuts into the centred plan between the contour vertices.
  // A move towards the same public street leaves room for a full yard.
  ['coast-check-26', 'p0/240/-213/b145zuaj~abaabab', [12824553.036, -11363322.784], 'Avenida del Carmen', 1006],
  ['coast-check-27', 'p0/-292/-354/bqfvcqj~bbbaabb', [-15581624.115, -18890153.532], 'Vicolo della Pace', 1040]
])
  test(street + ' serves a dry school hall and playground away from the obstructed centre', () => {
    const w = new World(seed),
      box = centerBox(start, 260),
      fs = w.query(box, 18),
      part = suffix => fs.find(f => f.id === id + suffix);
    const campus = part('/use'),
      hall = part('/main'),
      walk = part('/walk0'),
      door = part('/main/door'),
      yard = part('/yard');
    const streets = fs.filter(f => f.kind === 'line' && f !== walk && f.tags.highway);
    const obstacles = fs.filter(
      f => f.surface === 'basin' || f.surface === 'sea' || (f.kind === 'line' && (f.tags.waterway || f.tags.railway))
    );
    const corridors = corridorIndex([...streets, ...obstacles], box);
    assert.equal(hall.tags.building, 'school');
    assert.equal(yard.tags.leisure, 'playground');
    if (fullYard) assert.ok(Math.abs(area(yard.p)) >= fullYard);
    for (const shape of [hall, yard]) {
      assert.ok(enclosed(shape.p, campus.p));
      assert.ok(clearOfCorridors(shape.p, shape.box, corridors));
      for (const [i, p] of shape.p.entries())
        for (let k = 0; k < 100; k++) assert.ok(land(w, ...lerp(shape.p.at(i - 1), p, k / 100)) > 0, shape.id);
    }
    assert.ok(!ringsIntersect(hall.p, yard.p) && !ringsIntersect(walk.p, yard.p));
    const [gate, end] = walk.p;
    for (let k = 0; k <= 100; k++) assert.ok(land(w, ...lerp(gate, end, k / 100)) > 0, walk.id);
    assert.equal(door.tags.entrance, 'main');
    assert.deepEqual(door.p[0], end);
    assert.equal(hall.p.filter(p => dist(p, end) < 0.001).length, 1);
    assert.ok(
      streets.some(
        f =>
          f.tags.name === street &&
          !f.tags.access &&
          f.p.some((p, i) => i && segDist2(gate, f.p[i - 1], p) < 1e-6)
      )
    );
    const trip = route(w, start, end, { mode: 'walk', buffer: 250, maxSnap: 0.05 });
    assert.equal(trip?.ways.at(-1), walk.id);
    assert.ok(dist(trip.p.at(-1), end) < 0.001);
    const crop = new World(seed).query(centerBox(end, 0.2), 17, { display: true, compact: [] });
    for (const f of [hall, walk, door]) assert.deepEqual(crop.find(q => q.id === f.id)?.p, f.p);
  });

test('established campuses keep their original gates, hall sizes and playgrounds', () => {
  const w = new World('Halcyon');
  for (const [id, gate, footprint] of [
    ['p0/-101/27/bqschbr~babaabab', [-5391369.524, 1438938.637], 2526.486],
    ['p0/-66/-162/b7eak60~ab', [-3517083.26, -8636074.044], 2521.518],
    ['p0/-56/-47/bku2vxt~abbb', [-2986094.182, -2525769.574], 2787.784]
  ]) {
    const fs = w.query(centerBox(gate, 160), 18),
      part = suffix => fs.find(f => f.id === id + suffix);
    assert.ok(dist(part('/walk0').p[0], gate) < 0.001);
    assert.ok(Math.abs(area(part('/main').p) - footprint) < 0.001);
    assert.equal(part('/yard').tags.leisure, 'playground');
  }
});

const town = { l: 2, name: 'Hill' };
function campus({ tags, removed, barrier, notch, depth = 12 } = {}) {
  const axis = [1, 0],
    ps = rectangle([0, 0], axis, 120, 108);
  if (notch) ps.splice(2, 0, [60, -25], [25, -25], [25, -23], [60, -23]);
  const street = line('street', [ps[0], ps[1]], { highway: 'residential', ...tags }),
    pond = polygon('pond', rectangle([0, 0], axis, 130, depth), { natural: 'water' }, { surface: 'basin' });
  const roads = ps.map((_, i) => (i ? { tags: {} } : street));
  const b = { id: 'block', kind: 'school', s: 15, axis, ps, roads, c: centroid(ps), A: area(ps) };
  const g = corridorIndex([street, pond, barrier].filter(Boolean), bounds(ps));
  if (removed) g.gradeAccess = { changed: new Set([street.id]), parts: corridorIndex([], bounds(ps)) };
  return { ps, grounds: zone(b, town).p, buildings: develop(b, town, g) };
}

test('a recess in the inset can pass between all four corners of the proposed school', () => {
  const { ps, grounds, buildings } = campus({ notch: true });
  const blocked = rectangle([0, -33.75], [1, 0], 48, 26.5);
  assert.ok(enclosed(blocked, ps) && blocked.every(p => contains(p, grounds)));
  assert.ok(!enclosed(blocked, grounds));
  for (const suffix of ['/main', '/yard']) {
    const shape = buildings.find(f => f.id === 'block' + suffix);
    assert.ok(enclosed(shape.p, ps) && enclosed(shape.p, grounds));
  }
});

test('a surviving public gate is mandatory even when the street-facing hall fits', () => {
  assert.ok(campus().buildings.some(f => f.tags.entrance));
  for (const tags of [
    { access: 'private' },
    { access: 'customers' },
    { foot: 'no' },
    { foot: 'private' },
    { bridge: 'yes' },
    { tunnel: 'yes' }
  ])
    assert.deepEqual(campus({ tags }).buildings, []);
  assert.deepEqual(campus({ removed: true }).buildings, []);
  const fence = line('fence', [[-60, -51], [60, -51]], { barrier: 'fence' });
  assert.deepEqual(campus({ barrier: fence }).buildings, []);
});

test('a narrowing strip can hold a hall without moving the playground into water', () => {
  const { buildings } = campus({ depth: 50 });
  assert.ok(area(buildings.find(f => f.tags.building).p) > 600);
  assert.ok(buildings.some(f => f.tags.entrance));
  assert.ok(!buildings.some(f => f.tags.leisure));
  assert.deepEqual(campus({ depth: 80 }).buildings, []);
});
