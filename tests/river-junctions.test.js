import test from 'node:test';
import assert from 'node:assert/strict';
import { World, route, extract, toOSM } from '../src/index.js';
import { along, centerBox, contains, dist, hits, length, pad, segDist2 } from '../src/math.js';

function bankStreet(fs, id, river) {
  const street = fs.find(f => f.id === id),
    bank = fs.find(f => f.id === river + '/banks');
  assert.ok(street && !street.tags.bridge && !street.tags.layer, id);
  for (let d = 0; d <= length(street.p); d++) assert.ok(!contains(along(street.p, d), bank.p), id);
  for (const f of fs) {
    if (!f.tags.building || !hits(f.box, pad(street.box, 6))) continue;
    for (const q of f.p)
      assert.ok(!street.p.some((p, i) => i && segDist2(q, p, street.p[i - 1]) < 2.7 ** 2), f.id);
  }
  return street;
}

test('both narrow-channel streets run on land and their cross street joins at grade', () => {
  const w = new World('Survey-b3a127f4'),
    p = [-126035, 278014],
    b = centerBox(p, 230, 300),
    fs = w.query(b, 18);
  const id = 'bay/ward/2c~bbbababaab/s',
    river = 'river/9/15';
  const bank = bankStreet(fs, id, river);
  bankStreet(fs, 'bay/ward/2c~bbbbaabaa/s', river);
  const parts = fs.filter(f => f.source === 'bay/ward/2c~bbbababaaba/s');
  assert.equal(parts.length, 3);
  const [entry, deck, end] = parts,
    joint = end.p.at(-1);
  assert.ok(!entry.tags.bridge && deck.tags.bridge === 'yes' && deck.tags.layer === '1' && !end.tags.bridge);
  assert.ok(length(deck.p) < 40 && length(end.p) > 6);
  assert.deepEqual(entry.p.at(-1), deck.p[0]);
  assert.deepEqual(deck.p.at(-1), end.p[0]);
  assert.ok(bank.p.some((q, i) => i && segDist2(joint, bank.p[i - 1], q) < 1e-6));
  const water = fs.find(f => f.id === river + '/banks');
  assert.ok([entry.p[0], deck.p[0], deck.p.at(-1), joint].every(q => !contains(q, water.p)));
  assert.ok(contains(along(deck.p, length(deck.p) / 2), water.p));
  for (const mode of ['drive', 'walk']) {
    const trip = route(w, entry.p[0], joint, { mode, maxSnap: 0.05, buffer: 200 });
    assert.deepEqual(
      trip.ways,
      parts.map(f => f.id)
    );
    assert.ok(Math.abs(trip.metres - parts.reduce((n, f) => n + length(f.p), 0)) < 0.01);
  }
  const tiny = centerBox(joint, 12);
  w.clear();
  const fresh = w.query(tiny, 16, { roadsOnly: true });
  for (const f of [deck, bank, end])
    assert.deepEqual(
      fresh.find(g => g.id === f.id),
      f
    );
  const data = extract(w, tiny, { zoom: 18 });
  assert.ok(data.features.find(f => f.id === bank.id).p.some(q => dist(q, joint) < 0.005));
  const xml = toOSM(data)
    .split('\n')
    .filter(row => row.includes('k="highway" v="residential"'));
  assert.ok(xml.some(row => row.includes('k="bridge" v="yes"') && row.includes('k="layer" v="1"')));
  const ground = xml
    .filter(t => !t.includes('k="bridge"'))
    .map(row => [...row.matchAll(/<nd ref="(\d+)"/g)].map(a => a[1]));
  assert.ok(ground.some((refs, i) => ground.slice(i + 1).some(others => others.some(q => refs.includes(q)))));
});

test('a turning head and its pedestrian continuation stay together on the bank', () => {
  const w = new World('Audit-85e371d7'),
    fs = w.query(centerBox([367, -970], 120), 18);
  const prefix = 'p0/0/0/ward/47~aaaaaaab/',
    river = 'river/-1/-1';
  const street = bankStreet(fs, prefix + 's', river),
    walk = bankStreet(fs, prefix + 'walk', river);
  const turn = fs.find(f => f.id === street.id + '/turn');
  assert.deepEqual(turn.p[0], street.p.at(-1));
  assert.deepEqual(turn.p[0], walk.p[0]);
  assert.ok(
    route(w, street.p[0], walk.p.at(-1), { mode: 'walk', maxSnap: 0.02, buffer: 140 })?.ways.includes(walk.id)
  );
});

test('both long frontages turn on dry land before the bridge on улица Леснское', () => {
  const w = new World('Audit-85e371d7'),
    centre = [-14168.207284, 323966.399675];
  const fs = w.query(centerBox(centre, 325), 18);
  const a = bankStreet(fs, 'bay/ward/y~bbaab/s', 'river/-3/18');
  const b = bankStreet(fs, 'bay/ward/y~bbaaabb/s', 'river/-3/18');
  const [near, deck, far] = fs.filter(f => f.source === 'bay/ward/y~bbaa/s');
  assert.equal(deck.tags.bridge, 'yes');
  assert.ok(length(deck.p) < 28);
  for (const p of [a.p.at(-1), b.p[0]]) {
    assert.ok(dist(p, centre) > 13);
    assert([near, far].some(g => segDist2(p, g.p[0], g.p.at(-1)) < 1e-6));
    for (const r of [3, 150]) {
      const data = extract(w, centerBox(p, r), { zoom: 18 });
      const arms = data.features.filter(
        f => f.tags.highway && !f.tags.bridge && f.p.some(q => dist(p, q) < 0.005)
      );
      assert(arms.length >= 2);
      assert(toOSM(data).includes('улица Леснское'));
    }
  }
  for (const mode of ['walk', 'drive']) {
    const trip = route(w, along(a.p, length(a.p) - 140), along(b.p, 110), { mode, maxSnap: 0.05, buffer: 240 });
    assert(trip && trip.metres < 340);
    assert(trip.ways.includes(a.id) && trip.ways.includes(b.id) && trip.ways.includes(deck.id));
  }
  w.clear();
  for (const street of [a, b]) {
    const narrow = w.query(centerBox(centre, 30), 14, { roadsOnly: true });
    assert.deepEqual(narrow.find(f => f.id === street.id)?.p, street.p);
  }
});
