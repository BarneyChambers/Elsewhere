// Check woodland, relief and human footprint separately. Querying only the
// regional display would miss a farm or a street across the boundary.
import { World, clipFeatures, GENERATOR_ID } from '../src/index.js';
import { centerBox, length, inside } from '../src/math.js';
import { findSites } from '../src/network.js';
import { pathToFileURL } from 'node:url';

export const forestControls = [
  ['cascade', 'Jacaranda', -6819903, -949452],
  ['fir', 'barney', 19542994, 10062754],
  ['cliffs', 'Halcyon', 2733261, -19815254],
  ['valley', 'Douglas', 13110626, -764846],
  ['fringe', 'Halcyon', 2749686, -15195233],
  ['ice', 'barney', -18319072, 17715336]
];

export function surveyForest(w, b) {
  const ids = new Set();
  const report = {
    bounds: b,
    queries: 0,
    samples: 0,
    minElevation: Infinity,
    maxElevation: -Infinity,
    wood: 0,
    rock: 0,
    ice: 0,
    settlements: findSites(w, b).length,
    buildings: 0,
    roads: 0,
    rail: 0,
    fields: 0,
    facilities: 0,
    peaks: 0,
    lakes: 0,
    channels: 0,
    falls: 0,
    riverKm: 0,
    roadKm: 0
  };
  for (let y = b[1] + 500; y < b[3]; y += 1000)
    for (let x = b[0] + 500; x < b[2]; x += 1000) {
      const a = w.habitatAt(x, y),
        height = w.terrainAt(x, y).elevation;
      report.samples++;
      report.minElevation = Math.min(report.minElevation, height);
      report.maxElevation = Math.max(report.maxElevation, height);
      if (a.natural === 'wood') report.wood++;
      if (a.natural === 'glacier') report.ice++;
      if (a.natural === 'bare_rock' || a.natural === 'scree') report.rock++;
    }
  for (let y = b[1]; y < b[3]; y += 7200)
    for (let x = b[0]; x < b[2]; x += 7200) {
      const box = [x, y, Math.min(x + 7200, b[2]), Math.min(y + 7200, b[3])];
      report.queries++;
      for (const f of w.query(box, 17)) {
        if (ids.has(f.id)) continue;
        const t = f.tags;
        if (
          !t.highway &&
          !t.building &&
          !t.landuse &&
          !t.railway &&
          !t.man_made &&
          !t.aeroway &&
          !t.amenity &&
          !t.shop &&
          !t.power &&
          !t.tourism &&
          !t.leisure &&
          t.natural !== 'peak' &&
          !t.water &&
          !t.waterway
        )
          continue;
        ids.add(f.id);
        const pieces = clipFeatures([f], b);
        if (!pieces.length) continue;
        if (t.building) report.buildings++;
        if (t.highway) report.roads++;
        if (t.railway) report.rail++;
        if (t.amenity || t.man_made || t.power || t.shop || t.aeroway || t.tourism || t.leisure)
          report.facilities++;
        if (['meadow', 'farmyard', 'farmland', 'orchard', 'vineyard'].includes(t.landuse)) report.fields++;
        if (t.natural === 'peak') report.peaks++;
        if (t.water === 'lake' || t.water === 'pond') report.lakes++;
        if (t.waterway === 'waterfall') report.falls++;
        if (f.kind === 'line') {
          if (t.waterway) report.channels++;
          for (const part of pieces) {
            if (t.highway) report.roadKm += length(part.p) / 1000;
            if (t.waterway) report.riverKm += length(part.p) / 1000;
          }
        }
      }
    }
  for (const key of ['roadKm', 'riverKm']) report[key] = Number(report[key].toFixed(3));
  return report;
}
function main() {
  const [mode = 'all', arg = '10'] = process.argv.slice(2);
  if (mode === 'tour') {
    const n = Number(arg);
    if (!(Number.isSafeInteger(n) && n >= 1 && n <= 1000)) throw Error('Use 1 to 1000 seeds');
    let found = 0,
      spots = 0,
      missing = [],
      invalid = [];
    const timings = [];
    for (let i = 0; i < n; i++) {
      const seed = 'RemoteRange-' + i,
        w = new World(seed);
      const t = performance.now(),
        tours = w.wildernessDestinations();
      timings.push(Math.round(performance.now() - t));
      if (tours.length) found++;
      else missing.push(seed);
      for (const a of tours) {
        spots++;
        const peak = w.query(centerBox(a.peak, 250), 12).find(f => f.id === a.peakId);
        if (
          !peak ||
          !inside(a.peak, a.bounds) ||
          peak.tags.name !== a.name ||
          Number(peak.tags.ele) !== a.elevation ||
          findSites(w, a.bounds).length
        )
          invalid.push([seed, a.peakId]);
      }
    }
    timings.sort((a, b) => a - b);
    console.log(
      JSON.stringify({
        generator: GENERATOR_ID,
        seeds: n,
        found,
        spots,
        missing,
        invalid,
        medianMs: timings[Math.floor(n * 0.5)],
        p95Ms: timings[Math.ceil(n * 0.95) - 1]
      })
    );
    if (invalid.length) process.exitCode = 1;
    return;
  }
  const rows = forestControls.filter(([slug]) => mode === 'all' || slug === mode);
  if (!rows.length) throw Error('Unknown survey frame');
  for (const [slug, seed, x, y] of rows) {
    const w = new World(seed, { cacheScale: 0.45 });
    console.log(
      JSON.stringify({ generator: GENERATOR_ID, slug, seed, ...surveyForest(w, centerBox([x, y], 39000, 17000)) })
    );
  }
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) main();
