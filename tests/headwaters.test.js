import test from 'node:test';
import assert from 'node:assert/strict';
import { World, extract, toGeoJSON, toOSM, clipFeatures } from '../src/index.js';
import { centerBox, dist, lerp, inside, length } from '../src/math.js';

const id = 'brook/-236/326/4824',
  fallId = id + '/fall';
const lip = [-6819810.560933544, -948928.5199996353];

test('a waterfall is a real step in the channel, terrain, watershed and coarsest sampled trace', () => {
  const w = new World('Jacaranda');
  const area = centerBox(lip, 145);
  const fall = w.query(area, 11, { display: true }).find(f => f.id === fallId);
  assert.equal(fall.tags.waterway, 'waterfall');
  assert.equal(fall.tags['name:sv'], fall.tags.name);
  assert.equal(fall.channel, id);
  const section = w.riverProfile(id);
  assert.deepEqual(w.riverProfile(fall.id), section);
  const step = section.points.filter(q => q.waterfall === fall.id);
  assert.equal(step.length, 2);
  assert.deepEqual(step[0].p, fall.p[0]);
  assert.equal(step[0].elevation - step[1].elevation, Number(fall.tags.height));
  assert.ok(dist(step[0].p, step[1].p) < 10);
  const trace = w.traceRiver(fall.id, { spacing: 50000 });
  assert.deepEqual(
    trace.points.filter(p => p.waterfall === fall.id).map(p => p.p),
    step.map(p => p.p)
  );
  for (const q of step) {
    const terrain = w.terrainAt(...q.p),
      ground = w.contextAt(...q.p);
    assert.equal(terrain.water, 'stream');
    assert.equal(terrain.elevation, Math.round(q.elevation));
    assert.equal(ground.channel.id, id);
    assert.equal(ground.basin.first, id);
    assert.equal(ground.basin.id, trace.basinId);
    assert.equal(ground.basin.outlet, trace.outlet);
  }
});

test('lateral confluences enter at the surveyed level and count only downstream travel', () => {
  const w = new World('Jacaranda');
  const trace = w.traceRiver(id, { spacing: 225 });
  const { sections, points } = trace;
  assert.equal(trace.selected, id);
  assert.equal(trace.outlet, 'lake');
  assert.equal(trace.complete, true);
  assert.ok(sections.some(s => s.id === id));
  assert.ok(trace.metres > 25000 && trace.metres < 27000);
  assert.equal(points[0].metres, 0);
  assert.equal(points.at(-1).metres, trace.metres);
  assert.ok(points.slice(1).every((q, i) => q.metres > points[i].metres && q.elevation <= points[i].elevation));
  const main = sections.find(s => s.startIndex);
  assert.ok(main.laterals.length > 0);
  const profile = w.riverProfile(main.id);
  assert.ok(main.metres < profile.metres);
  assert.equal(main.metres, profile.metres - profile.points[main.startIndex].metres);
  const upstream = sections[sections.indexOf(main) - 1];
  assert.equal(w.riverProfile(upstream.id).joinIndex, main.startIndex);
  assert.deepEqual(upstream.to, main.from);
  assert.equal(upstream.endLevel, main.startLevel);
  assert.deepEqual(main.to, profile.points.at(-1).p);
  assert.ok(main.laterals.every(s => s.index >= main.startIndex && s.id !== upstream.id));
  for (const side of main.laterals) {
    const branch = w.riverProfile(side.id);
    assert.equal(branch.drainsTo, main.id);
    assert.equal(branch.joinIndex, side.index);
    const at = profile.points[side.index];
    assert.deepEqual(branch.points.at(-1).p, at.p);
    assert.equal(branch.points.at(-1).elevation, at.elevation);
    assert.deepEqual(points.find(p => Math.abs(p.metres - main.offset - side.metres) < 1e-6)?.p, at.p);
  }
  const limited = w.traceRiver(fallId, { limit: 1 });
  assert.equal(limited.complete, false);
  assert.equal(limited.sections[0].id, id);
  assert.equal(limited.outlet, 'limit');
});
test('the lip exports on its own stream and the lateral outlet shares a node with the larger river', () => {
  const w = new World('Jacaranda');
  const bundle = extract(w, centerBox(lip, 920));
  const xml = toOSM(bundle),
    geo = toGeoJSON(bundle).features;
  const match = /<node id="(\d+)"[^>]*><tag k="waterway" v="waterfall"/.exec(xml);
  assert.ok(match);
  assert.ok(
    xml
      .split('</way>')
      .some(row => row.includes('<nd ref="' + match[1] + '"') && row.includes('<tag k="waterway" v="stream"'))
  );
  const point = geo.find(f => f.id === fallId);
  assert.equal(point.properties.height, '17');
  assert.ok(geo.find(f => f.id === id).geometry.coordinates.some(p => dist(p, point.geometry.coordinates) === 0));
  const main = w.traceRiver(id).sections.find(s => s.startIndex);
  const mouth = extract(w, centerBox(main.from, 82));
  const junction = toGeoJSON(mouth).features.filter(
    f => f.properties.waterway && f.geometry.type === 'LineString'
  );
  const anchor = mouth.anchor;
  const onNode = junction.filter(f => f.geometry.coordinates.some(p => dist(p, [anchor.lon, anchor.lat]) < 1e-7));
  assert.ok(onNode.length >= 2);
  const osm = toOSM(mouth),
    shared = /<node id="(\d+)"[^>]*lon="-30.0000000" lat="50.6300000"/.exec(osm);
  assert.ok(shared);
  assert.ok(
    osm
      .split('</way>')
      .filter(row => row.includes('<nd ref="' + shared[1] + '"') && row.includes('<tag k="waterway"')).length >= 2
  );
});
test('subcatchments retain their identities after panning, cache eviction and caller edits', () => {
  const w = new World('Jacaranda', { cacheScale: 0.04 });
  const first = w.riverProfile(id),
    copy = structuredClone(first),
    trace = w.traceRiver(id, { spacing: 170 }),
    saved = structuredClone(trace);
  first.points[0].p[0] = 0;
  trace.sections[0].from[0] = 0;
  trace.sections.find(s => s.laterals)?.laterals.splice(0);
  const water = w.riversIn(centerBox(lip, 4800), 12).filter(f => f.id.startsWith('brook/'));
  assert.ok(water.length > 10);
  w.clear();
  w.riversIn(centerBox([lip[0] - 35000, lip[1] + 30000], 16000), 12);
  assert.deepEqual(w.riverProfile(id), copy);
  assert.deepEqual(w.traceRiver(fallId, { spacing: 170 }), saved);
  for (const f of water.slice(0, 18)) {
    const p = f.p[Math.floor(f.p.length / 2)];
    const small = w.riversIn(centerBox(p, 8), 18);
    assert.deepEqual(small.find(g => g.id === f.id)?.p, f.p);
    if (f.detail === 11) assert.deepEqual(w.riversIn(centerBox(p, 8), 11).find(g => g.id === f.id)?.p, f.p);
  }
  const missing = water.find(f => !w.riverProfile(f.id + '/fall'));
  for (const bad of [
    missing.id + '/fall',
    id + '/banks',
    'brook/0/0/1',
    'brook/not/an/id',
    id + '/fall/2',
    'brook/999999999/0/0'
  ]) {
    assert.equal(w.riverProfile(bad), null);
    assert.equal(w.traceRiver(bad), null);
  }
});
test('moist forest streams follow the channel surface and terminate on visible water at both scales', () => {
  for (const [seed, x, y] of [
    ['Jacaranda', ...lip],
    ['Douglas', 13110626, -764846],
    ['barney', 19540499.69, 10064062.2]
  ]) {
    const w = new World(seed),
      b = centerBox([x, y], 7700);
    for (const z of [11, 12]) {
      const rivers = w.riversIn(b, z),
        byId = new Map(rivers.map(f => [f.id, f]));
      const brooks = rivers.filter(f => f.id.startsWith('brook/'));
      assert.ok(brooks.length > 1, seed);
      for (const f of brooks) {
        const end = f.p.at(-1);
        if (inside(end, b)) {
          const next = byId.get(f.drainsTo);
          assert.ok(next);
          assert.deepEqual(next.p[f.joinIndex], end);
        }
        const stages = w.riverProfile(f.id).points;
        for (let i = 1; i < stages.length; i++) {
          const a = stages[i - 1],
            q = stages[i];
          assert.ok(q.elevation < a.elevation);
          const p = lerp(a.p, q.p, 0.5);
          const actual = w.watercourseAt(...p);
          assert.ok(actual.bankDistance <= 0);
          assert.ok(Math.abs(actual.elevation - (a.elevation + q.elevation) * 0.5) < 0.01);
        }
      }
      assert.ok(clipFeatures(brooks, b).reduce((sum, f) => sum + length(f.p), 0) > 1000);
    }
    assert.equal(w.riversIn(b, 10).filter(f => f.id.startsWith('brook/')).length, 0);
  }
});
