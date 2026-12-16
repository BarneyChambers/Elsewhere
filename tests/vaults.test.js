import test from 'node:test';
import assert from 'node:assert/strict';
import { World, formPoint, formationSample } from '../src/index.js';

test('a limestone chamber has a continuous walked floor and a distinct load-bearing roof', () => {
  const w = new World('Halcyon');
  const [s] = w.formationExamples('cave-chamber');
  assert.ok(s);
  assert.equal(s.rock, 'limestone');
  assert.ok(s.volume);
  const p = s.p,
    q = w.subsurfaceAt(...p);
  assert.ok(q && q.clearance >= 5 && q.roof > q.ceiling && q.ceiling > q.floor);
  assert.equal(w.groundAt(...p), q.roof);
  assert.equal(w.terrainAt(...p).formation, s.id);
  assert.equal(w.terrainAt(...p).floorElevation, q.floor);
  const rows = w.formationSection(s.id, { samples: 101 });
  assert.equal(rows[50].floor, q.floor);
  assert.equal(rows[50].ceiling, q.ceiling);
  assert.ok(rows.every(t => t.top >= t.floor));
  let previous;
  for (const station of w.formationRoute(s.id)) {
    const f = formationSample(s, ...station.p, s.level);
    assert.equal(f.floor, station.floor);
    if (previous) assert.ok(Math.abs(f.floor - previous.floor) < 1.1);
    if (station.inside) assert.ok(f.ceiling - f.floor >= 2.6);
    previous = f;
  }
  for (const end of [-1, 1]) {
    const p = formPoint(s, s.a * 0.69 * end);
    assert.equal(w.subsurfaceAt(...p), null);
  }
  w.clear();
  assert.deepEqual(w.subsurfaceAt(...p), q);
});

import { vaultFaces, vaultRoute } from '../src/index.js';
import { formationModels } from '../src/landforms.js';
import { formationFeatures } from '../src/form-survey.js';
const vaults = Object.values(formationModels).filter(m => m.engine === 'vault');
const w = new World('Halcyon');
const sites = new Map();
function findSite(id) {
  if (!sites.has(id)) {
    const [s] = w.formationExamples(id);
    assert.ok(s, 'missing ' + id);
    sites.set(id, s);
  }
  return sites.get(id);
}
function edgesOf(fs) {
  const edges = new Map();
  for (const t of fs) {
    const [a, b, c] = [t.a, t.b, t.c].map(p => p.join(','));
    for (const [i, j] of [
      [a, b],
      [b, c],
      [c, a]
    ]) {
      const key = i < j ? i + ';' + j : j + ';' + i;
      const e = edges.get(key) ?? { count: 0, flow: 0 };
      e.count++;
      e.flow += i < j ? 1 : -1;
      edges.set(key, e);
    }
  }
  return edges;
}

for (const m of vaults)
  test(m.id + ' has a bounded floor, a closed roof and repeatable apertures', () => {
    const s = findSite(m.id);
    const g = s.volume;
    assert.equal(s.rock, m.material);
    const rows = vaultRoute(s);
    assert.ok(rows[0].inside === false && rows.some(r => r.inside));
    assert.equal(rows.at(-1).inside, g.blind);
    assert.ok(rows.every(r => !r.inside || r.ceiling - r.floor > 2.7));
    assert.ok(rows.every((r, i) => !i || Math.abs(r.floor - rows[i - 1].floor) < 0.63));
    assert.equal(
      rows.some(r => Math.abs(r.u) < 0.78 * g.half && !r.inside),
      !!g.windows.length
    );
    for (let i = -24; i <= 24; i++)
      for (let j = -24; j <= 24; j++) {
        const f = formationSample(s, ...formPoint(s, (s.a * i) / 24, (s.b * j) / 24), s.level);
        if (!f) continue;
        assert.ok(f.top >= f.floor && f.top < s.level + 1.45 * g.height, m.id + ' outside rim ' + f.top);
      }
    const fs = vaultFaces(s);
    assert.ok(fs.length > 100);
    assert.equal(
      fs.some(t => t.part === 'shaft'),
      !!g.windows.length
    );
    assert.equal(new Set(fs.map(t => t.id)).size, fs.length);
    for (const { count, flow } of edgesOf(fs).values()) {
      assert.equal(count, 2, 'each edge meets exactly two faces');
      assert.equal(flow, 0, 'each edge runs in opposite directions');
    }
    const box = [s.p[0] - 17, s.p[1] - 15, s.p[0] + 8, s.p[1] + 11];
    assert.deepEqual(
      vaultFaces(structuredClone(s), box),
      fs.filter(f => {
        const vs = [f.a, f.b, f.c];
        return (
          !vs.every(p => p[0] < box[0]) &&
          !vs.every(p => p[0] > box[2]) &&
          !vs.every(p => p[2] < box[1]) &&
          !vs.every(p => p[2] > box[3])
        );
      })
    );
    for (let k = 0; k < fs.length; k += 41) {
      const f = fs[k];
      if (!['roof', 'soffit'].includes(f.part)) continue;
      const [x, y, z] = f.a.map((v, i) => (v + f.b[i] + f.c[i]) / 3);
      const q = formationSample(s, x, z, s.level);
      if (q.ceiling == null) {
        assert.ok(q.floor >= y - 1e-6);
        continue;
      }
      assert.ok(Math.abs((f.part === 'roof' ? q.top : q.ceiling) - y) < 1e-6);
      const ny = (f.b[2] - f.a[2]) * (f.c[0] - f.a[0]) - (f.b[0] - f.a[0]) * (f.c[2] - f.a[2]);
      assert.equal(ny > 0, f.part === 'roof');
    }
    const features = formationFeatures(s);
    assert.equal(features.filter(f => f.formation.part === 'portal').length, g.blind ? 1 : 2);
    assert.equal(features.filter(f => f.formation.part === 'shaft').length, g.windows.length);
    assert.ok(features.some(f => f.formation.part === 'passage' && f.tags.location === 'underground'));
  });

test('tubes, vertical trenches, incised keyholes and divided galleries are distinct', () => {
  function shape(id) {
    const s = findSite(id);
    const r = vaultRoute(s).find(r => r.u >= 0);
    const q = d => formationSample(s, ...formPoint(s, r.u, r.v + d * s.volume.radius), s.level);
    return { s, r, q };
  }
  const round = shape('phreatic-passage'),
    canyon = shape('vadose-passage'),
    key = shape('keyhole-passage');
  assert.ok(round.s.volume.crown < round.s.volume.radius * 1.3);
  assert.ok(round.q(0.51).floor > round.q(0).floor + 0.4);
  assert.ok(canyon.s.volume.crown > canyon.s.volume.radius * 2);
  assert.ok(key.q(0.445).floor > key.q(0).floor + 0.35 * key.s.volume.crown);
  assert.equal(key.q(0.445).unit, 'relict-tube-shelf');
  const s = findSite('solution-cave');
  for (const fraction of [-0.26, 0.25]) {
    const row = vaultRoute(s).find(r => r.u >= s.volume.half * fraction);
    const across = Array.from({ length: 105 }, (_, i) =>
      formationSample(s, ...formPoint(s, row.u, row.v + (i - 52) * 0.02 * s.volume.radius), s.level)
    );
    const open = across.map(f => f.ceiling - f.floor > 2);
    assert.equal(
      open.filter((v, i) => v && !open[i - 1]).length,
      2,
      'two connected passages around a residual wall'
    );
  }
});

test('dripstone columns meet the rock, hanging points face the floor and the survey line stays passable', async () => {
  const { vaultDeposits } = await import('../src/index.js');
  for (const m of vaults) {
    const s = findSite(m.id);
    const deposits = vaultDeposits(s);
    if (!m.drip) {
      assert.equal(deposits.length, 0);
      continue;
    }
    const route = vaultRoute(s);
    assert.deepEqual(new Set(deposits.map(d => d.kind)), new Set(['cave-column', 'stalactite', 'stalagmite']));
    assert.equal(new Set(deposits.map(d => d.id)).size, deposits.length);
    for (const d of deposits) {
      const voidAt = w.subsurfaceAt(...d.p);
      assert.ok(voidAt && d.y0 < d.y1 && Math.min(d.r0, d.r1) > 0);
      if (d.kind !== 'stalactite') assert.ok(d.y0 < voidAt.floor);
      if (d.kind !== 'stalagmite') assert.ok(d.y1 > voidAt.ceiling);
      assert.ok(voidAt.deposits.includes(d.id));
      assert.ok(route.every(r => Math.hypot(r.p[0] - d.p[0], r.p[1] - d.p[1]) > 2 + Math.max(d.r0, d.r1)));
    }
    assert.deepEqual(vaultDeposits(structuredClone(s)), deposits);
  }
});

import { extract, toGeoJSON } from '../src/index.js';
test('passage topology survives vector export and cropping', () => {
  const s = findSite('cave-chamber');
  const data = toGeoJSON(extract(w, s.box)).features.filter(f => f.properties['formation:id'] === s.id);
  assert.equal(data.filter(f => f.properties.natural === 'cave_entrance').length, 2);
  const line = data.find(f => f.geometry.type === 'LineString' && f.properties.location === 'underground');
  assert.ok(line);
  assert.equal(line.geometry.coordinates.length, line.properties['floor:profile'].split(',').length);
  assert.ok(data.some(f => f.properties.speleothem === 'cave-column'));
  const p = vaultRoute(s).find(r => r.inside).p,
    b = [p[0] - 2, p[1] - 2, p[0] + 2, p[1] + 2];
  const direct = w.query(b, 17).find(f => f.formation?.part === 'passage');
  assert.deepEqual(
    direct,
    w.query(s.box, 15).find(f => f.id === direct.id)
  );
});

test('the survey also works on unseen seeds, negative cells and after eviction', () => {
  for (const seed of ['Grotto', 'Rifts']) {
    const w = new World(seed);
    for (const m of vaults.filter(m => m.family === 'karst')) {
      const [s] = w.formationExamples(m.id, { around: [-50000, -60000] });
      assert.ok(s, seed + ' · ' + m.id);
      const route = w.formationRoute(s.id);
      const high = s.volume.height;
      assert.ok(
        route.every(
          r => r.top >= r.floor && (!r.inside || r.ceiling > r.floor + 2.5) && r.top - s.level < high * 1.51
        )
      );
      const d = vaultFaces(s);
      assert.ok(
        [...edgesOf(d).values()].every(e => e.count === 2 && e.flow === 0),
        seed + ' · ' + m.id
      );
      w.clear();
      assert.deepEqual(w.formationRoute(s.id), route);
    }
  }
});

import { vaultInterval, depositRadius, vaultDeposits } from '../src/index.js';
test('the low-cost slab query retains the exact contact and calcite narrows at the join', () => {
  const s = findSite('solution-cave');
  for (const r of w.formationRoute(s.id)) {
    const a = vaultInterval(s, ...r.p);
    if (r.inside) {
      assert.equal(r.top, a.roof);
      assert.equal(r.ceiling, a.ceiling);
    } else assert.equal(a, null);
  }
  const col = vaultDeposits(s).find(d => d.kind === 'cave-column');
  assert.equal(depositRadius(col, col.y0), col.r0);
  assert.ok(depositRadius(col, (col.y0 + col.y1) / 2) < Math.min(col.r0, col.r1));
});

test('roof windows follow the interpolated diagonal cut between survey stations', async () => {
  const { formLocal } = await import('../src/landform-math.js');
  for (const id of ['vertical-shaft', 'collapse-chamber', 'lava-tube']) {
    const s = findSite(id),
      g = s.volume;
    const shafts = vaultFaces(s).filter(f => f.part === 'shaft');
    const fractions = shafts.map(t => {
      const [u] = formLocal(s, t.a[0], t.a[2]);
      const pos = (u / g.half + 1) * g.rows * 0.5;
      return Math.abs(pos - Math.round(pos));
    });
    assert.ok(fractions.filter(t => t > 0.01).length > 0.2 * fractions.length, 'no stair-stepped lip ' + id);
    for (const f of shafts) {
      const ps = [f.a, f.b, f.c];
      const [x, z] = [0, 2].map(k => ps.reduce((sum, p) => sum + p[k], 0) / 3);
      const [a, b] = ps.filter((p, i) => !ps.slice(0, i).some(q => p[0] === q[0] && p[2] === q[2]));
      const dx = b[2] - a[2],
        dz = a[0] - b[0],
        e = 0.0001 / Math.hypot(dx, dz);
      assert.notEqual(!!vaultInterval(s, x + e * dx, z + e * dz), !!vaultInterval(s, x - e * dx, z - e * dz));
    }
  }
});

test('a sandstone arch belongs to a wider joint set with exposed fins, slopes and native ground', () => {
  const s = findSite('rock-arch');
  assert.ok(s.host && s.b > 300 && s.host.fins.length >= 6);
  const units = new Set();
  let ridges = 0,
    last = false;
  for (let k = -100; k <= 100; k++) {
    const a = 0.007 * k * s.a;
    const p = formPoint(s, a, 0);
    const q = formationSample(s, ...p, s.level);
    assert.equal(w.formationAt(...p).id, s.id);
    const on = q.unit === 'sandstone-fin';
    if (on && !last) ridges++;
    last = on;
    for (let j = -6; j <= 6; j++) units.add(formationSample(s, ...formPoint(s, a, 0.08 * j * s.b), s.level).unit);
  }
  assert.ok(ridges >= 2, 'parallel remnants');
  for (const unit of ['sandstone-fin', 'talus-apron', 'pediment', 'arch-floor']) assert.ok(units.has(unit), unit);
});
