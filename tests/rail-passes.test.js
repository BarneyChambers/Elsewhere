import test from 'node:test';
import assert from 'node:assert/strict';
import { World, extract, metersPerPixel, toOSM } from '../src/index.js';
import { alignRail, staysDry } from '../src/alignment.js';
import { transport } from '../src/network.js';
import { naturalTerrain } from '../src/relief.js';
import { inside, centerBox, length, along, unit, sub, dot, dist } from '../src/math.js';

const scale = metersPerPixel(9.6),
  box = centerBox([6317154, 3580347], 640 * scale, 377.5 * scale);
const seed = 'Survey-e2aaec5f';
function rails(w, b) {
  return transport(w, b, 0).filter(f => f.tags.railway === 'rail');
}
function checkRail(w, f) {
  const { p, railBed, works } = f;
  assert.ok(staysDry(w, p));
  assert.equal(railBed.length, p.length);
  assert.equal(works.length, p.length);
  assert.equal(works[1], null);
  assert.equal(works.at(-1), null);
  for (const i of [0, p.length - 1]) assert.ok(Math.abs(railBed[i] - w.terrainAt(...p[i]).elevation) < 0.001);
  for (let i = 1; i < p.length; i++) {
    const d = dist(p[i], p[i - 1]);
    assert.ok(d > 0);
    assert.ok(Math.abs(railBed[i] - railBed[i - 1]) / d <= 0.052001);
    if (i > 1 && f.detour) assert.ok(dot(unit(sub(p[i], p[i - 1])), unit(sub(p[i - 1], p[i - 2]))) > 0.9);
  }
}
test('mountain mainlines take gentler passes and keep the same station junctions', () => {
  const w = new World(seed),
    fs = rails(w, box);
  const station = [6243519.0558768185, 3558439.8003120883];
  assert.equal(fs.length, 4);
  assert.deepEqual(
    fs.map(f => [f.p[0], f.p.at(-1)]),
    [
      [[6179837.386852803, 3542373.231517841], station],
      [[6267129.326779616, 3530025.390979735], station],
      [station, [6267722.222114084, 3633233.4915023767]],
      [
        [6368261.976050462, 3530872.280010481],
        [6409754.434768625, 3576159.874410735]
      ]
    ]
  );
  let steps = 0,
    rough = 0,
    severe = 0,
    worked = 0;
  for (const f of fs) {
    checkRail(w, f);
    const ps = f.p,
      n = length(ps),
      cum = [0];
    for (let i = 1; i < ps.length; i++) cum.push(cum.at(-1) + dist(ps[i], ps[i - 1]));
    for (let d = 500; d < n; d += 500) {
      const p = along(ps, d - 500),
        q = along(ps, d);
      if (!inside(p, box) || !inside(q, box)) continue;
      const rise = Math.abs(naturalTerrain(w, ...p).elevation - naturalTerrain(w, ...q).elevation);
      steps++;
      if (rise > 50) rough++;
      if (rise > 125) severe++;
      if (Math.abs(w.terrainAt(...p).elevation - w.terrainAt(...q).elevation) > 125) {
        const i = cum.findIndex(s => s > d - 500),
          j = cum.findIndex(s => s > d);
        assert.ok(f.works.slice(i, j + 1).some(t => t === 'bridge' || t === 'tunnel'));
        worked++;
      }
    }
  }
  // The same terrain on the previous alignment had 92 rough spans of 331, seven severe.
  assert.ok(steps >= 325 && rough < 60 && severe < 6 && worked > 0);
  const near = w.query(centerBox(station, 50), 14);
  assert.ok(near.some(f => f.tags.railway === 'station' && dist(station, f.p[0]) < 0.001));
  for (const f of fs.slice(0, 3)) {
    const track = near.find(
      g =>
        (g.id.startsWith(f.id) || g.railwayLines?.some(line => line.id === f.id)) &&
        g.p.some(p => dist(station, p) < 0.001)
    );
    assert.ok(track, f.id);
    if (!track.railwayLines) continue;
    assert.ok(track.railwayLines.some(line => line.id === f.id && line.name === f.tags.name));
    const fresh = new World(seed);
    let q = station,
      section = track;
    const seen = new Set();
    while (section.railwayLines) {
      assert.ok(!seen.has(section.id));
      seen.add(section.id);
      q = dist(q, section.p[0]) < 0.001 ? section.p.at(-1) : section.p[0];
      const crop = fresh.query(centerBox(q, 0.5), 17);
      assert.deepEqual(
        crop.find(g => g.id === section.id),
        section
      );
      section = crop.find(
        g =>
          !seen.has(g.id) &&
          g.tags.railway === 'rail' &&
          (g.railwayLines?.some(r => r.id === f.id) || g.id.startsWith(f.id)) &&
          g.p.some(p => dist(q, p) < 0.001)
      );
      assert.ok(section, f.id);
    }
    assert.equal(section.tags.name, f.tags.name);
    assert.ok(dist(q, station) > 250);
  }
});
test('portal and viaduct ends are fixed shared nodes through zoom, clipping and OSM output', () => {
  const w = new World(seed),
    f = rails(w, box).find(f => f.id === 'p0/119/66~p0/120/67/rail');
  for (const type of ['bridge', 'tunnel']) {
    const i = f.works.indexOf(type);
    assert.ok(i > 1);
    const p = f.p[i - 1],
      b = centerBox(p, 135);
    const near = w.query(b, 14).filter(g => g.id.startsWith(f.id));
    const part = near.find(g => g.tags[type] === 'yes' && dist(g.p[0], p) < 0.001);
    assert.equal(part.tags.layer, type === 'bridge' ? '1' : '-1');
    assert.ok(near.some(g => dist(g.p.at(-1), p) < 0.001));
    assert.deepEqual(
      new World(seed).query(centerBox(p, 0.3), 17).find(g => g.id === part.id),
      part
    );
    assert.deepEqual(w.query(b, 9).find(g => g.id === f.id).p, f.p);
    const ways = toOSM(extract(w, b, { zoom: 15 }))
      .split('\n')
      .filter(s => s.includes('k="railway" v="rail"'));
    const way = ways.find(s => s.includes('k="' + type + '" v="yes"'));
    const ref = way.match(/<nd ref="\d+"\/>/)[0];
    assert.ok(ways.some(s => s !== way && s.includes(ref)));
  }
});
test('flat mainlines retain their path and dry checks, and another mountain region has feasible grades', () => {
  const low = new World('Halcyon'),
    old = rails(low, centerBox([0, -165], 40000));
  assert.ok(old.length > 1 && old.every(f => !f.railBed && !f.works));
  assert.equal(alignRail(low, [low.earth.ocean.p, [0, 0]]), null);
  const high = new World('Survey-b44b0f74'),
    fs = rails(high, centerBox([1339889, 7457016], 35000)).filter(f => f.railBed);
  assert.ok(fs.length > 1);
  for (const f of fs) checkRail(high, f);
});
