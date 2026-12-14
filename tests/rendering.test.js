import test from 'node:test';
import assert from 'node:assert/strict';
import { line, polygon, dist, centerBox, length, along } from '../src/math.js';
import { renderMap } from '../src/render.js';
import { metersPerPixel, World } from '../src/world.js';
import { displayQuery } from '../src/display.js';

// A recording context keeps the map tests dependency-free. Include only the
// drawing operations exercised by these small, isolated scenes.
function record(features, layers = {}, zoom = 17, [x, y] = [0, 0]) {
  const paths = [],
    strokes = [],
    rotations = [],
    names = [];
  let rings = 0,
    origin = [0, 0];
  const empty = () => {};
  const context = {
    save: empty,
    restore: empty,
    fillRect: empty,
    beginPath() {
      rings = 0;
    },
    closePath() {
      rings++;
    },
    moveTo: empty,
    lineTo: empty,
    stroke() {
      strokes.push({ color: this.strokeStyle, width: this.lineWidth });
    },
    fill(rule) {
      if (rings) paths.push({ rule, rings });
    },
    translate(x, y) {
      origin = [x, y];
    },
    rotate(angle) {
      rotations.push({ angle, p: origin });
    },
    measureText(t) {
      return { width: t.length * 6 };
    },
    strokeText: empty,
    fillText(name) {
      names.push({ name, p: origin });
    }
  };
  renderMap(context, features, { x, y, z: zoom, w: 1024, h: 512 }, { layers });
  return { paths, strokes, rotations, names };
}

test('unnamed pieces of an enclosed lake draw water without placeholder labels', () => {
  const w = new World('Survey-54a97865'),
    p = [7363678.5, 6692714.63],
    lakes = w.query(centerBox(p, 1200), 15).filter(f => f.coastalLake && !f.tags.name);
  assert.ok(lakes.length >= 4);
  const scene = record(lakes, {}, 15.08, p);
  assert.ok(scene.paths.length);
  assert.deepEqual(scene.names, []);
  const named = polygon(
    'named',
    [
      [-140, -80],
      [140, -80],
      [140, 80],
      [-140, 80]
    ],
    { natural: 'water', water: 'lake', name: 'Wind Lake' }
  );
  assert.deepEqual(
    record([named], {}, 16).names.map(item => item.name),
    ['Wind Lake']
  );
  assert.deepEqual(record([named], { labels: false }, 16).names, []);
});

test('regional links appear below zoom eight without bringing local streets into view', () => {
  const w = new World('Survey-a030d190'),
    p = [2976968, 1711452],
    m = metersPerPixel(7.84),
    b = centerBox(p, 640 * m, 377.5 * m);
  const primaries = displayQuery(w, b, 7).fs.filter(f => f.tags.highway === 'primary');
  const link = primaries.find(f => f.id === 'p0/55/32~p0/56/32');
  const approach = primaries.find(f => f.id === 'p0/59/32/access');
  assert.ok(link?.from && link.to && approach);
  assert.ok(primaries.length >= 20);
  const local = { ...link, tier: 2 };
  const trunk = { ...link, tags: { highway: 'trunk' } };
  const draw = (f, zoom, layers) => record([f], layers, zoom, f.p[0]).strokes;
  for (const f of primaries) {
    assert.equal(draw(f, 6.99).length, f.tier === 0 || f.id.endsWith('/access') ? 1 : 0);
    assert.equal(draw(f, 5.99).length, 0);
    assert.equal(draw(f, 7.84, { roads: false }).length, 0);
    const widths = [7, 7.84, 7.999, 8].map(z => draw(f, z)[0].width);
    for (let i = 1; i < widths.length; i++) assert.ok(widths[i] > widths[i - 1]);
    assert.deepEqual(draw(f, 8), draw(local, 8));
    assert.equal(draw(f, 7.84)[0].color, draw(local, 8)[0].color);
    assert.ok(widths[1] < draw(trunk, 7.84)[0].width);
  }
  assert.equal(draw(local, 7.84).length, 0);
  assert.equal(draw({ ...link, tier: undefined }, 7.84).length, 0);
  assert.equal(draw(approach, 7.84).length, 1);
  assert.deepEqual(draw(link, 7.84), draw({ ...link, tags: { ...link.tags, bridge: 'yes' } }, 7.84));
});

test('R51 and R42 meet on both sides of the zoom seven transition and when panning', () => {
  const w = new World('Survey-cae8c268'),
    p = [20923006.613, 2035381.789];
  const frame = [21079066, 2045189],
    m = metersPerPixel(6.94);
  const original = displayQuery(w, centerBox(frame, 640 * m, 377.5 * m), 6).fs;
  const r51 = original.find(f => f.tags.ref === 'R51'),
    r42 = original.find(f => f.tags.ref === 'R42');
  assert.ok(dist(r51.p[0], p) < 0.001);
  assert.deepEqual(r42.p[0], r51.p[0]);
  const shown = original.filter(f => f.tags.highway === 'primary');
  assert.ok(shown.filter(f => f.from).length >= 10 && shown.filter(f => !f.from).length >= 17);
  for (const f of shown) assert.equal(record([f], {}, 6.94, f.p[0]).strokes.length, 1);
  for (const z of [6, 6.94, 6.99, 7, 7.01]) {
    const ways = displayQuery(new World(w.seed), centerBox(p, 43000), Math.floor(z)).fs;
    for (const source of [r51, r42]) {
      const f = ways.find(g => g.id === source.id);
      // Zoom seven retains more intermediate bends. The junctions stay put.
      assert.deepEqual(f.p[0], source.p[0]);
      assert.deepEqual(f.p.at(-1), source.p.at(-1));
      if (z < 7) assert.deepEqual(f.p, source.p);
      assert.ok(record([f], {}, z, p).strokes.length);
      assert.equal(record([f], { roads: false }, z, p).strokes.length, 0);
    }
  }
});

test('regional secondary corridors remain visible through zoom eight with the roads layer enabled', () => {
  const f = line(
    'connection',
    [
      [0, 0],
      [50, 20]
    ],
    { highway: 'secondary' },
    { from: 'city', to: 'town', tier: 1 }
  );
  const draw = (z, features = [f], layers = {}) => record(features, layers, z).strokes;
  assert.deepEqual(draw(6.9), []);
  assert.deepEqual(draw(7.6, [f], { roads: false }), []);
  assert.deepEqual(draw(7.6, [{ ...f, tier: 2 }]), []);
  const widths = [7, 7.7, 8, 8.6, 9].map(z => draw(z)[0].width);
  for (let i = 1; i < widths.length; i++) assert.ok(widths[i] > widths[i - 1]);
  assert.equal(draw(7.7)[0].color, draw(9).at(-1).color);
});

test('white collectors grow continuously into street-scale roads above thinner overview links', () => {
  const support = line(
    'connector',
    [
      [-250, -200],
      [-250, 250]
    ],
    { highway: 'residential' },
    { overviewLink: true }
  );
  for (const bridge of [false, true]) {
    const street = line(
      'collector',
      [
        [-250, 0],
        [450, 0]
      ],
      { highway: 'tertiary', ...(bridge ? { bridge: 'yes' } : {}) }
    );
    const widths = [11, 11.5, 11.73, 11.999, 12].map(z => record([street], {}, z).strokes.at(-1).width);
    for (let i = 1; i < widths.length; i++) assert.ok(widths[i] > widths[i - 1]);
    assert.ok(widths[4] - widths[3] < 0.01);
    const scene = [street, support];
    const { strokes } = record(scene, {}, 11.73);
    assert.equal(strokes.at(-1).color, '#fff');
    assert.equal(strokes[0].color, '#b5b4b3');
    assert.ok(strokes.at(-1).width > 2 * strokes[0].width);
    assert.equal(record(scene, { roads: false }, 11.73).strokes.length, 0);
    assert.deepEqual(record(scene, { labels: false }, 11.73).strokes, strokes);
  }
});

test('sea sheets share a single fill while preserving interior island rings', () => {
  const water = { natural: 'water', water: 'sea' };
  const west = polygon(
    'w',
    [
      [-400, -200],
      [0, -200],
      [0, 200],
      [-400, 200]
    ],
    water,
    {
      surface: 'sea',
      holes: [
        [
          [-200, -50],
          [-200, 50],
          [-100, 50],
          [-100, -50]
        ]
      ]
    }
  );
  const east = polygon(
    'e',
    [
      [0, -200],
      [400, -200],
      [400, 200],
      [0, 200]
    ],
    water,
    { surface: 'sea' }
  );
  assert.deepEqual(
    record([west, east]).paths.map(p => p.rings),
    [3]
  );
});

test('street labels are spaced across adjacent ways but repeat on a long road', () => {
  const roads = Array.from({ length: 10 }, (_, i) =>
    line(
      'piece-' + i,
      [
        [(i - 5) * 72, 0],
        [(i - 4) * 72, 0]
      ],
      { highway: 'residential', name: 'Oak Road' }
    )
  );
  const names = record(roads).names.filter(k => k.name === 'Oak Road');
  assert.ok(names.length >= 2);
  for (const [i, a] of names.entries()) for (const b of names.slice(i + 1)) assert.ok(dist(a.p, b.p) >= 150);
  assert.equal(record(roads, { roads: false }).names.length, 0);
});

test('Campo Blanco shows its addressed alleys without changing the street or its numbers', () => {
  const w = new World('Survey-87f89cf3'),
    b = centerBox([-66, 72], 0.435 * 640, 0.435 * 377.5),
    fs = displayQuery(w, b, 19).fs;
  for (const [id, name, houses, repeats] of [
    ['bab', 'Calle de Manzana de la Vega', ['5', '13', '14'], [1, 2, 3]],
    ['babb', 'Calle de Pinar de Arriba', ['11', '16', '17', '24', '25'], [1, 1, 1]]
  ]) {
    const f = fs.find(g => g.id === 'p0/0/0/ward/4z~' + id + '/s'),
      mid = along(f.p, length(f.p) / 2),
      before = structuredClone(f);
    assert.equal(f.tags.highway, 'service');
    assert.equal(f.tags.service, 'alley');
    assert.equal(f.tags.name, name);
    const numbers = fs
      .filter(g => g.tags.building && g.tags['addr:street'] === name)
      .map(g => g.tags['addr:housenumber']);
    assert.ok(houses.every(n => numbers.includes(n)));
    for (const [i, z] of [17.81, 18.5, 19].entries()) {
      const drawn = record([f], {}, z, mid).names;
      assert.equal(drawn.length, repeats[i]);
      assert.ok(drawn.every(d => d.name === name));
      for (let j = 1; j < drawn.length; j++) assert.ok(dist(drawn[j - 1].p, drawn[j].p) >= 215);
    }
    assert.equal(record([f], {}, 16.99, mid).names.length, 0);
    assert.equal(record([f], { labels: false }, 19, mid).names.length, 0);
    assert.equal(record([f], { roads: false }, 19, mid).names.length, 0);
    assert.deepEqual(f, before);
  }
});

test('public alley names yield to larger streets, short segments and sharp bends', () => {
  const path = [
      [-40, 0],
      [40, 0]
    ],
    tags = { highway: 'service', service: 'alley', name: 'خیر کوٹ روڈ' },
    alley = line('side', path, tags),
    main = line('main', path, { highway: 'primary', name: 'Main Street' }),
    names = fs => record(fs, {}, 17.81).names.map(d => d.name);
  assert.deepEqual(names([alley]), [tags.name]);
  assert.deepEqual(names([alley, main]), [main.tags.name]);
  assert.deepEqual(names([main, alley]), [main.tags.name]);
  for (const attrs of [
    { access: 'private' },
    { access: 'customers' },
    { access: 'no' },
    { service: 'driveway' },
    { service: 'parking_aisle' },
    { name: undefined }
  ]) {
    assert.deepEqual(names([line('excluded', path, { ...tags, ...attrs })]), []);
  }
  assert.deepEqual(
    names([
      line(
        'short',
        [
          [0, 0],
          [5, 0]
        ],
        tags
      )
    ]),
    []
  );
  assert.deepEqual(
    names([
      line(
        'bend',
        [
          [-40, 0],
          [0, 0],
          [0, 40]
        ],
        tags
      )
    ]),
    []
  );
});

test('one-way cues follow bends, avoid junctions and honour the roads layer', () => {
  const path = [
      [-190, 80],
      [80, 80],
      [80, -120]
    ],
    tags = { highway: 'residential', oneway: 'yes' };
  for (const reverse of [false, true]) {
    const f = line('bend', reverse ? [...path].reverse() : path, tags);
    const { rotations } = record([f]);
    const sign = reverse ? -1 : 1;
    assert.ok(rotations.some(q => Math.cos(q.angle) * sign > 0.95));
    assert.ok(rotations.some(q => -Math.sin(q.angle) * sign > 0.95));
    assert.ok(rotations.every(q => dist(q.p, [512 + 80 / metersPerPixel(17), 256 + 80 / metersPerPixel(17)]) > 6));
    assert.equal(record([f], { roads: false }).rotations.length, 0);
    assert.ok(record([f], { labels: false }).rotations.length);
  }
  const street = line(
    'street',
    [
      [-42, 0],
      [42, 0]
    ],
    tags
  );
  const crossing = line(
    'crossing',
    [
      [0, -20],
      [0, 20]
    ],
    { highway: 'residential' }
  );
  const { rotations } = record([street, crossing]);
  assert.ok(rotations.length && rotations.every(q => Math.abs(q.p[0] - 512) >= 10));
  assert.equal(
    record([
      line(
        'tiny',
        [
          [0, 0],
          [5, 0]
        ],
        tags
      )
    ]).rotations.length,
    0
  );
  assert.equal(record([line('both', path, { ...tags, oneway: 'no' })]).rotations.length, 0);
  assert.equal(record([street], {}, 14).rotations.length, 0);
});
