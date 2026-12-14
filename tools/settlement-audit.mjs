// Survey real features in synthetic settlements. Count affected objects and
// sites separately. Reproducible findings are leads for a visual or graph check.
import { pathToFileURL } from 'node:url';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { World } from '../src/index.js';
import { site, findSites, transport, pitches } from '../src/network.js';
import { segments } from '../src/topology.js';
import { land } from '../src/terrain.js';
import {
  dist2,
  dist,
  segDist2,
  inside,
  pad,
  key,
  centerBox,
  contains,
  centroid,
  area,
  lerp
} from '../src/math.js';

const homes = new Set(['house', 'apartments', 'detached', 'semidetached_house']);
const walks = new Set(['footway', 'pedestrian', 'cycleway', 'path']);
const xy = p => p.map(v => +v.toFixed(2));
const sample = (n, series) =>
  createHash('sha256')
    .update('Elsewhere field tests / ' + series + ' / ' + n)
    .digest('hex');

function record(row, kind, item, flag, detail, p = item.p[0]) {
  const data = (row.checks[kind] ??= { total: 0, flagged: 0 });
  data.total++;
  if (flag) {
    data.flagged++;
    data.example ??= { id: item.id, p: xy(p), detail };
  }
}

// A 120 m guard band around each site keeps relevant adjacent streets and
// on-wall doors available even when they lie near the edge of the test area.
export function checkSite(world, category, p, r, owner) {
  const row = { seed: world.seed, category, p: xy(p), r, checks: {} };
  const box = centerBox(p, r);
  const outer = pad(box, 120);
  const fs = world.query(outer, 18);
  const paths = fs.filter(f => f.kind === 'line' && f.tags.highway && !f.tags.bridge && !f.tags.tunnel);
  const streets = segments(paths, 60, outer).grid;
  const doors = fs.filter(f => f.tags.entrance && f.kind === 'point');
  const structures = new Map(fs.filter(f => f.tags.building).map(f => [f.id, f]));
  const platforms = fs.filter(
    f => f.tags.railway === 'platform' || (f.tags.public_transport === 'platform' && f.tags.train === 'yes')
  );
  const tracks = new Map();
  const village = { homes: 0, apartments: 0, tall: 0, residentialFloor: 0 };
  for (const f of fs) {
    const t = f.tags;
    if (t.railway === 'rail' && f.kind === 'line') {
      for (let i = 1; i < f.p.length; i++) {
        const a = f.p[i - 1],
          b = f.p[i],
          mid = lerp(a, b, 0.5);
        if (!inside(mid, box) || dist2(a, b) < 1) continue;
        const edge =
          [key(a), key(b)].sort().join('~') +
          '/' +
          (t.layer || 0) +
          '/' +
          (t.tunnel || '') +
          '/' +
          (t.bridge || '');
        const ref = tracks.get(edge);
        record(
          row,
          'sharedTrack',
          f,
          ref !== undefined && ref !== f.id,
          { other: ref, metres: +dist(a, b).toFixed(2) },
          mid
        );
        tracks.set(edge, f.id);
      }
    }
    if (f.kind === 'line') continue;
    const at = f.kind === 'point' ? f.p[0] : centroid(f.p);
    if (!inside(at, box)) continue;
    if (t.railway === 'station' && t.train === 'yes' && t.station !== 'subway') {
      const boarded = platforms.some(g => g.p.some(q => dist2(q, at) <= 100 ** 2));
      record(row, 'station', f, !boarded, 'No rail platform vertex within 100 m');
    }
    if (t.natural === 'tree' && /\/tree\/\d+\/\d+$/.test(f.id)) {
      const hit = streets.query(centerBox(at, 10)).find(g => {
        const w = g.f.tags;
        if (!walks.has(w.highway)) return false;
        const radius = +w.width > 0 ? +w.width / 2 : 1;
        return segDist2(at, g.a, g.b) < radius ** 2;
      });
      record(row, 'tree', f, !!hit, hit?.f.id);
    }
    if (t.entrance && f.id.endsWith('/door') && homes.has(structures.get(f.id.slice(0, -5))?.tags.building)) {
      const connected = streets.test(centerBox(at, 0.05), s => segDist2(at, s.a, s.b) <= 0.05 ** 2);
      record(row, 'residentialDoor', f, !connected, 'No ground-level road or path within 5 cm');
    }
    if (t.building === 'school') {
      const door = doors.some(d => f.p.some((q, i) => segDist2(d.p[0], q, f.p[(i + 1) % f.p.length]) < 0.05 ** 2));
      record(row, 'schoolDoor', f, !door, 'No entrance on the wall', at);
    }
    if (t.leisure === 'marina' && f.kind === 'area') {
      let dry = 0,
        total = 0;
      for (let x = f.box[0] + 2; x < f.box[2]; x += 4)
        for (let y = f.box[1] + 2; y < f.box[3]; y += 4) {
          if (!contains([x, y], f.p) || f.holes?.some(h => contains([x, y], h))) continue;
          total++;
          if (land(world, x, y) >= 0) dry++;
        }
      if (total) record(row, 'marina', f, dry / total > 0.01, { dry, total }, at);
    }
    if (owner && f.id.startsWith(owner.id + '/') && homes.has(t.building)) {
      village.homes++;
      if (t.building === 'apartments') village.apartments++;
      if (+t['building:levels'] >= 5) village.tall++;
      village.residentialFloor += Math.abs(area(f.p)) * (+t['building:levels'] || 1);
    }
  }
  if (owner && village.homes) {
    village.residentialFloor = Math.round(village.residentialFloor);
    row.village = { ...village, population: owner.population };
    record(row, 'tallVillage', owner, village.tall > 0, village, owner.p);
  }
  return row;
}

// Choose each location before inspecting the features being measured.
// A port destination may have no viable basin, and a rail site may have
// no station. Such sites stay in the plan but do not count as successes.
export function drawSites(i, series = 0, inspect = checkSite) {
  const token = sample(i, series);
  const w = new World('Audit-' + token.slice(0, 8));
  const random = (n, r) => Math.floor((parseInt(token.slice(n, n + 6), 16) / 2 ** 24 - 0.5) * r);
  const port = w.destinations().find(t => t.type === 'port');
  const centre = i % 2 ? w.earth.bay.p : w.home.p;
  const district = [centre[0] + random(20, 8200), centre[1] + random(26, 8200)];
  const rows = [inspect(w, 'urban', district, 480)];
  if (port) rows.push(inspect(w, 'port', port.p, 610));
  // Rural and coastal samples use independent cell draws around the wider
  // world. They include places far outside the curated starting area.
  for (const tier of [2, 0]) {
    const radius = Math.round(20000000 / pitches[tier]);
    const code = tier === 2 ? 'village' : 'coast';
    for (let n = 0; n < (tier === 2 ? 96 : 850); n++) {
      const raw = sample(n, token + code),
        k = s => Math.floor(((parseInt(raw.slice(s, s + 6), 16) / 2 ** 24) * 2 - 1) * radius);
      const spot = site(w, tier, k(0), k(6));
      if (!spot) continue;
      if (tier === 2) {
        if (!(spot.population > 0 && spot.population < 1000)) continue;
        rows.push(inspect(w, code, spot.p, Math.max(820, spot.r + 388), spot));
      } else {
        if (!spot.port || !spot.coast || spot.metro) continue;
        rows.push(inspect(w, code, spot.coast.shore, 630));
      }
      break;
    }
  }
  const railCentre = [random(32, 460000), random(38, 460000)];
  const region = centerBox(railCentre, 98000);
  const counts = new Map();
  for (const f of transport(w, region, 0))
    if (f.tags.railway === 'rail') for (const k of [f.from, f.to]) counts.set(k, (counts.get(k) || 0) + 1);
  const candidate = findSites(w, region, 0)
    .filter(t => t.stop && !t.metro && counts.has(t.id))
    .sort((a, b) => dist2(a.p, railCentre) - dist2(b.p, railCentre))[0];
  if (candidate) rows.push(inspect(w, 'station', candidate.stop, 425));
  return rows;
}

export function totals(rows) {
  const out = {};
  for (const r of rows)
    for (const [key, value] of Object.entries(r.checks)) {
      const a = (out[key] ??= { sites: 0, affected: 0, total: 0, flagged: 0 });
      a.sites++;
      a.affected += Number(value.flagged > 0);
      a.total += value.total;
      a.flagged += value.flagged;
    }
  return out;
}

export function pinnedSites() {
  const plan = JSON.parse(readFileSync(new URL('control-sites.json', import.meta.url), 'utf8'));
  let world;
  return plan.map(({ seed, category, p, r, owner }) => {
    if (world?.seed !== seed) world = new World(seed);
    return checkSite(world, category, p, r, owner);
  });
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const args = process.argv.slice(2);
  const format = args.at(-1) === '--json' && args.pop();
  const [input = '12', series = '0'] = args;
  const fixed = input === '--fixed';
  if (
    fixed
      ? args.length !== 1
      : !/^\d+$/.test(input) ||
        !(+input >= 1 && +input <= 1000) ||
        !/^\d+$/.test(series) ||
        !Number.isSafeInteger(+series) ||
        args.length > 2
  )
    throw Error('Use node tools/settlement-audit.mjs [--fixed | SEEDS [SERIES]] [--json]');
  const rows = fixed ? pinnedSites() : Array.from({ length: +input }, (_, i) => drawSites(i, +series)).flat();
  const seeds = new Set(rows.map(r => r.seed)).size;
  if (format)
    console.log(JSON.stringify({ seeds, series: fixed ? 'fixed' : +series, summary: totals(rows), rows }));
  else {
    console.log('Seeds', seeds, 'series', fixed ? 'fixed' : series, 'sites', rows.length);
    console.table(totals(rows));
    for (const k of Object.keys(totals(rows))) {
      const row = rows.find(r => r.checks[k]?.example);
      if (!row) continue;
      const e = row.checks[k].example;
      console.log(k, e.id, '#seed=' + row.seed + '&x=' + e.p[0] + '&y=' + e.p[1] + '&z=18', e.detail);
    }
  }
}
