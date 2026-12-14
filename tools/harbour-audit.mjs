// Sample compact and distant coasts independently of the review gallery.
// Measure the game terrain and the drawn shoreline separately. A ferry
// needs both a dry trip to the pier and a clear exit to open water.
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { World } from '../src/index.js';
import { site, pitches } from '../src/network.js';
import { coastalPlaces, waterfront } from '../src/coast.js';
import { sheets, land } from '../src/terrain.js';
import { centerBox, contains, inside, along, length, dist, key } from '../src/math.js';

const hash = (series, i) =>
  createHash('sha256')
    .update('Elsewhere harbour survey / ' + series + ' / ' + i)
    .digest('hex');
function samplePort(w, token) {
  const radius = Math.round(20000000 / pitches[0]);
  for (let n = 0; n < 900; n++) {
    const h = hash(token, n);
    const k = i => Math.floor((parseInt(h.slice(i, i + 6), 16) / 2 ** 24 - 0.5) * 2 * radius);
    const t = site(w, 0, k(0), k(6));
    if (t?.port && t.coast && !t.metro) return t;
  }
}

export function checkHarbour(w, t) {
  const fs = waterfront(w, t),
    basin = fs.find(f => f.tags.leisure === 'marina');
  const row = { seed: w.seed, id: t.id, shore: t.coast.shore, basin: !!basin };
  if (!basin) return row;
  const sea = sheets(w, centerBox(t.coast.shore, 1250), 14, 'sea').filter(f => f.surface === 'sea');
  const wet = p => sea.some(f => inside(p, f.box) && contains(p, f.p) && !f.holes?.some(h => contains(p, h)));
  const atSea = p => land(w, ...p) < 0 && wet(p);
  const errors = { dry: 0, chart: 0, orphan: 0, walk: 0, deck: 0, wall: 0, exit: 0 };
  let samples = 0;
  for (let x = basin.box[0] + 1; x < basin.box[2]; x += 2)
    for (let y = basin.box[1] + 1; y < basin.box[3]; y += 2) {
      const p = [x, y];
      if (!contains(p, basin.p) || basin.holes?.some(h => contains(p, h))) continue;
      samples++;
      if (land(w, x, y) >= 0) errors.dry++;
      if (!wet(p)) errors.chart++;
    }
  const count = (ps, start, test) => {
    let n = 0;
    const total = length(ps);
    for (let d = start; d < total; d++) if (!test(along(ps, d))) n++;
    if (!test(ps.at(-1))) n++;
    return n;
  };
  const piers = fs.filter(f => f.kind === 'line' && f.tags.man_made === 'pier');
  let walks = 0;
  for (const deck of piers) {
    // The first part spans the uncertain shore between contour samples.
    errors.deck += count(deck.p, 26, atSea);
    const walk = fs.find(f => f.id === deck.id.replace('/pier', '/landing'));
    if (!walk || key(walk.p.at(-1)) !== key(deck.p[0])) {
      errors.orphan++;
      continue;
    }
    walks++;
    errors.walk += count(walk.p, 0, p => land(w, ...p) > 0 && !wet(p));
  }
  const walls = fs.filter(f => f.tags.man_made === 'breakwater');
  for (const wall of walls) errors.wall += count(wall.p, 26, atSea);
  const ferry = fs.find(f => f.tags.amenity === 'ferry_terminal');
  if (
    !ferry?.channel?.length ||
    walls.length !== 2 ||
    !piers.some(g => g.p.some(p => dist(p, ferry.p[0]) < 0.001))
  )
    errors.exit++;
  else errors.exit += count([ferry.p[0], ...ferry.channel], 0, atSea);
  return {
    ...row,
    samples,
    piers: piers.length,
    walks,
    errors,
    passed: samples > 0 && piers.length >= 1 && Object.values(errors).every(n => n === 0)
  };
}

export function harbourSurvey(count, series) {
  const rows = [];
  let noSite = 0;
  for (let i = 0; i < count; i++) {
    const token = hash(series, i),
      w = new World('Harbour-' + token.slice(0, 10));
    const near = coastalPlaces(w).find(t => t.port && t.coast);
    const far = samplePort(w, token);
    for (const town of [near, far]) {
      if (town) rows.push(checkHarbour(w, town));
      else noSite++;
    }
  }
  const marinas = rows.filter(r => r.basin);
  const flagged = marinas.filter(r => !r.passed);
  const total = k => marinas.reduce((n, r) => n + r[k], 0);
  return {
    count,
    series,
    noSite,
    withoutBasin: rows.length - marinas.length,
    marinas: marinas.length,
    samples: total('samples'),
    piers: total('piers'),
    walks: total('walks'),
    flagged
  };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const [n = '60', series = '1', ...rest] = process.argv.slice(2);
  if (rest.length || !/^\d+$/.test(n) || +n < 1 || +n > 1000 || !/^\d+$/.test(series))
    throw Error('Use node tools/harbour-audit.mjs [SEEDS [SERIES]]');
  const report = harbourSurvey(+n, series);
  console.log(JSON.stringify(report, null, 2));
  if (!report.marinas || report.flagged.length) process.exitCode = 1;
}
