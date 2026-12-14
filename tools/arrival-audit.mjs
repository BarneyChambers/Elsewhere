// A tagged door is only the start. Find its approach, check both ends
// against independently queried geometry, and route to school entrances.
import { readFileSync } from 'node:fs';
import { World, route } from '../src/index.js';
import { centerBox, pad, dist, segDist2, inside, lerp, centroid } from '../src/math.js';
import { segments } from '../src/topology.js';
import { drawSites } from './settlement-audit.mjs';

const homes = new Set(['house', 'apartments', 'detached', 'semidetached_house']);
const tolerance = 0.012;
const near = (p, a, b) => segDist2(p, a, b) < tolerance ** 2;
const [count = '24', series = '10'] = process.argv.slice(2);
if (!/^\d+$/.test(count) || Number(count) > 500 || !/^\d+$/.test(series) || !Number.isSafeInteger(+series))
  throw Error('Use node tools/arrival-audit.mjs [fresh seed count] [series]');
const issues = [],
  records = [],
  seen = new Set();
function inspect(w, category, p, r) {
  const box = centerBox(p, r),
    outer = pad(box, 170),
    fs = w.query(outer, 18),
    by = new Map(fs.map(f => [f.id, f]));
  const streets = segments(
    fs.filter(
      f =>
        f.kind === 'line' &&
        f.tags.highway &&
        !f.tags.tunnel &&
        !f.tags.bridge &&
        !f.tags.highway.startsWith('motorway') &&
        !['no', 'private', 'customers'].includes(f.tags.access) &&
        f.tags.foot !== 'no' &&
        !f.court &&
        !/\/(walk\d+|lot\d+-\d+\/access)$/.test(f.id)
    ),
    60,
    outer
  ).grid;
  const counts = {
    home: 0,
    court: 0,
    school: 0,
    customer: 0,
    private: 0,
    detour: 0,
    schoolRoutes: 0
  };
  const failures = {};
  for (const f of fs) {
    if (!f.tags.building || f.kind !== 'area') continue;
    const school = f.tags.building === 'school',
      court = f.id.endsWith('/court/wing');
    if (!school && !homes.has(f.tags.building)) continue;
    if (!inside(centroid(f.p), box)) continue;
    const key = w.seed + '|' + f.id;
    if (seen.has(key)) continue;
    seen.add(key);
    const kind = school ? 'school' : court ? 'court' : 'home';
    counts[kind]++;
    const fail = reason => {
      failures[kind] = (failures[kind] || 0) + 1;
      issues.push({ seed: w.seed, id: f.id, kind, p: centroid(f.p), reason });
    };
    const root = court ? f.id.slice(0, -5) : f.id;
    const door = by.get(root + '/door'),
      walk = by.get(court ? root + '/walk' : school ? root.slice(0, -5) + '/walk0' : root + '/access');
    if (!door || !f.p.some((q, i) => near(door.p[0], q, f.p.at(i - 1)))) {
      fail('missing wall point');
      continue;
    }
    const end = door.p[0];
    if (!walk || dist(walk.p.at(-1), end) > tolerance) {
      fail('missing path to door');
      continue;
    }
    if (!school && !court) {
      const use = door.tags.access === 'customers' ? 'customers' : 'private';
      if (walk.tags.access !== use) {
        fail('wrong access');
        continue;
      }
      counts[use === 'customers' ? 'customer' : 'private']++;
      counts.detour += Number(walk.p.length > 2);
    }
    const gate = walk.p[0],
      hosts = streets.query(centerBox(gate, 0.05)).filter(s => near(gate, s.a, s.b));
    if (!hosts.length) {
      fail('no surface street at gate');
      continue;
    }
    if (!school) continue;
    // Pick a point up to 30 m along the host street, not on the driveway.
    const ends = hosts.flatMap(s => [s.a, s.b]).sort((a, b) => dist(gate, b) - dist(gate, a));
    if (dist(ends[0], gate) < 1) {
      fail('short host');
      continue;
    }
    const start = lerp(gate, ends[0], Math.min(1, 30 / dist(ends[0], gate)));
    const result = route(w, start, end, {
      mode: 'walk',
      buffer: 260,
      maxSnap: tolerance
    });
    if (!result?.ways.includes(walk.id) || dist(result.p.at(-1), end) > tolerance)
      fail('walking route did not finish at wall');
    else counts.schoolRoutes++;
  }
  const row = { seed: w.seed, category, p, r, counts, failures };
  records.push(row);
  return row;
}
let w;
for (const { seed, category, p, r } of JSON.parse(
  readFileSync(new URL('control-sites.json', import.meta.url), 'utf8')
)) {
  if (w?.seed !== seed) w = new World(seed);
  inspect(w, category, p, r);
}
const fixed = records.length;
for (let n = 0; n < +count; n++) drawSites(n, +series, inspect);
function sum(rows, field) {
  const result = {};
  for (const row of rows) for (const [k, v] of Object.entries(row[field])) result[k] = (result[k] || 0) + v;
  return result;
}
const summary = rows => ({
  sites: rows.length,
  seeds: new Set(rows.map(r => r.seed)).size,
  counts: sum(rows, 'counts'),
  failures: sum(rows, 'failures')
});
console.log(
  JSON.stringify({
    generatorId: w.generatorId,
    series: +series,
    combined: summary(records),
    fixed: summary(records.slice(0, fixed)),
    extra: summary(records.slice(fixed)),
    issues,
    records
  })
);
