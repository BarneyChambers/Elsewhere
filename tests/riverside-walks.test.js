import test from 'node:test';
import assert from 'node:assert/strict';
import { World, structureAt, extract, pathfind, roadGraph, route, toOSM } from '../src/index.js';
import { corridorIndex } from '../src/blocks.js';
import { riverWalks } from '../src/detail.js';
import { displayQuery } from '../src/display.js';
import {
  along,
  centerBox,
  contains,
  dist,
  hits,
  intersection,
  length,
  line,
  pad,
  polygon,
  rectangle,
  segDist2
} from '../src/math.js';

const seed = 'Survey-79d76cfd',
  at = [48.66, 867.66];
const prefix = 'p0/0/0/river/0/0/bank-1/riverside/';
const onLine = (p, f) => f.p.some((q, i) => i && segDist2(p, f.p[i - 1], q) < 1e-6);

test('the developed residential bank has a continuous walking route with shared street nodes', () => {
  const w = new World(seed),
    box = centerBox(at, 480),
    fs = w.query(box, 17);
  const paths = fs.filter(f => f.id.startsWith(prefix));
  const walks = paths.filter(f => !f.id.includes('/link'));
  const links = paths.filter(f => f.id.includes('/link'));
  const bank = fs.find(f => f.bank === -1);
  assert.equal(bank.tags.highway, 'residential');
  assert.ok(fs.some(f => f.bank === 1 && f.tags.highway === 'tertiary'));
  assert.equal(fs.filter(f => f.id.includes('/bank1:0/pavement')).length, 2);
  assert.ok(!fs.some(f => f.id.includes('/bank1/riverside/')));
  const access = links.find(f => dist(f.p[0], at) < 1);
  assert.ok(access && onLine(access.p[0], bank));
  assert.equal(walks.filter(f => onLine(access.p[1], f)).length, 2);
  const longest = walks.find(f => onLine(access.p[1], f) && length(f.p) > 300);
  const a = longest.p[0],
    b = longest.p.at(-1),
    opts = { mode: 'walk', buffer: 150, maxSnap: 0.1 };
  const trip = route(new World(seed), a, b, opts);
  assert.ok(trip?.ways.includes(longest.id) && Math.abs(trip.metres - length(longest.p)) < 0.01);
  assert.equal(route(w, a, b, { buffer: 150, maxSnap: 0.1 }), null);
  const endpoints = [a, b].map(p => links.find(g => dist(g.p[1], p) < 0.001));
  for (const g of endpoints) {
    const [street, p] = g.p;
    assert.ok(fs.some(f => !f.bank && f.layout && f.tags.highway && onLine(street, f)));
    assert.ok(route(w, street, p, opts)?.ways.includes(g.id));
  }
  const data = extract(w, box, { zoom: 17 });
  const walking = pathfind(roadGraph(data.features, opts), a, b, opts);
  assert.ok(walking?.ways.includes(longest.id));
  const xml = toOSM(extract(w, centerBox(access.p[0], 20), { zoom: 17 })).split('\n');
  const foot = xml.filter(s => s.includes('k="highway" v="footway"'));
  const streets = xml.filter(s => s.includes('k="highway" v="residential"'));
  assert.ok(
    foot.some(s => {
      const refs = s.match(/<nd ref="\d+"\/>/g);
      return (
        refs.length === 2 &&
        streets.filter(g => g.includes(refs[0])).length >= 2 &&
        foot.filter(g => g.includes(refs[1])).length === 3
      );
    })
  );
  const fresh = new World(seed),
    mid = along(longest.p, length(longest.p) / 2);
  for (const z of [15, 17, 18]) {
    const crop = displayQuery(fresh, centerBox(mid, 0.4), z).fs;
    assert.deepEqual(
      crop.find(f => f.id === longest.id),
      longest
    );
  }
  assert.ok(!w.query(box, 14).some(f => f.id.startsWith(prefix)));
});
test('riverside segments stay on land and clear of streets, structures and water on two banks', () => {
  for (const [seed, c] of [
    ['Survey-79d76cfd', at],
    ['Survey-297319e3', [-394, -779]]
  ]) {
    const w = new World(seed),
      b = centerBox(c, 600),
      fs = w.query(pad(b, 475), 17);
    const all = fs.filter(f => f.id.includes('/riverside/'));
    const walks = all.filter(f => hits(f.box, b) && !f.id.includes('/link'));
    const links = all.filter(f => f.id.includes('/link'));
    assert.ok(walks.length >= 2);
    const obstacles = fs.filter(f => f.tags.building || f.tags.natural === 'water');
    const ways = fs.filter(
      f => f.kind === 'line' && (f.tags.highway || f.tags.railway) && !f.id.includes('/riverside/')
    );
    for (const f of walks) {
      for (const p of [f.p[0], f.p.at(-1)]) assert.equal(links.filter(g => dist(g.p[1], p) < 0.001).length, 1);
      for (let s = 0; s <= length(f.p); s += 10) assert.ok(w.watercourseAt(...along(f.p, s)).bankDistance > 3);
      for (let i = 1; i < f.p.length; i++) {
        const a = f.p[i - 1],
          b = f.p[i];
        assert.ok(
          !obstacles.some(
            g =>
              hits(g.box, f.box) && (contains(a, g.p) || g.p.some((q, k) => intersection(a, b, g.p.at(k - 1), q)))
          )
        );
        for (const g of ways) {
          if (!hits(g.box, f.box)) continue;
          for (let k = 1; k < g.p.length; k++) {
            const crossing = intersection(a, b, g.p[k - 1], g.p[k]);
            if (!crossing) continue;
            // Only a surveyed bore with real clearance can pass below the
            // walk. A surface railway or a nominal tunnel still fails.
            assert.equal(g.tags.railway, 'subway');
            assert.equal(g.tags.tunnel, 'yes');
            const bore = fs.find(q => q.underworld?.kind === 'tunnel' &&
              q.underworld.line.id === (g.parent ?? g.id) && onLine(crossing.p, q));
            assert.ok(bore);
            assert.ok(w.groundAt(...crossing.p) - structureAt(bore.structure, crossing.p) > 6);
          }
        }
      }
    }
  }
});
test('narrow or undeveloped banks, existing paths and at-grade obstructions veto new walks', () => {
  const box = centerBox([0, 0], 250);
  const bank = line(
    'bank',
    [
      [-220, 0],
      [220, 0]
    ],
    { highway: 'residential' },
    { bank: -1, bankRiver: 'water' }
  );
  const side = x =>
    line(
      'street' + x,
      [
        [x, -90],
        [x, 0]
      ],
      { highway: 'living_street' },
      { layout: 'grid' }
    );
  const river = (y, width = 30) =>
    line(
      'water',
      [
        [-250, y],
        [250, y]
      ],
      { waterway: 'river' },
      { width, widths: [width, width] }
    );
  const run = (obstacles = [], stream = river(34), entry = side(120)) => {
    const roads = [bank, side(-120), entry, ...obstacles];
    return riverWalks(roads, corridorIndex([...roads, stream], box), box);
  };
  assert.equal(run().length, 3);
  assert.equal(run([], river(25)).length, 0);
  assert.equal(run([], river(34, 12)).length, 0);
  assert.equal(run([], river(34), { ...side(120), layout: null }).length, 0);
  assert.equal(
    run([], river(34), { ...side(120), tags: { highway: 'living_street', access: 'private' } }).length,
    0
  );
  for (const tags of [{ railway: 'rail' }, { highway: 'secondary' }])
    assert.equal(
      run([
        line(
          'crossing',
          [
            [0, -30],
            [0, 40]
          ],
          tags
        )
      ]).length,
      0
    );
  assert.equal(
    run([
      line(
        'existing',
        [
          [-160, 8],
          [160, 8]
        ],
        { highway: 'footway' }
      )
    ]).length,
    0
  );
  assert.equal(
    run([polygon('pond', rectangle([0, 8], [1, 0], 12, 7), { natural: 'water' }, { surface: 'basin' })]).length,
    0
  );
});
