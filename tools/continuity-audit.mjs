// Compare game chunks to a clean, continuous query. Use pinned review locations
// and an independent survey of unseen seeds. A mismatch is a lead for inspection.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { World, chunkSize, clipFeatures } from '../src/index.js';
import { centerBox, hits } from '../src/math.js';
import { drawCamera } from './survey-locations.mjs';

const root = new URL('../docs/reviews/', import.meta.url);
const read = url => JSON.parse(readFileSync(url, 'utf8'));

export function surveyPlan(round, fresh = 0, archive = false) {
  if (
    !Number.isSafeInteger(round) ||
    round < 1 ||
    round > 9999 ||
    !Number.isSafeInteger(fresh) ||
    fresh < 0 ||
    fresh > 1000
  )
    throw new Error('Expected a positive round and 0 to 1000 independent cameras');
  const id = String(round).padStart(2, '0');
  const scenes = read(new URL(id + '/locations.json', root)).picks.map(p => ({
    ...p,
    source: 'review',
    label: p.slug
  }));
  if (archive) {
    for (const folder of readdirSync(root)
      .filter(f => /^\d+$/.test(f) && +f < round)
      .sort()) {
      const path = new URL(folder + '/closeups.json', root);
      const covered = new Set();
      if (existsSync(path))
        for (const p of read(path).views) {
          covered.add(p.issue);
          if (p.revision) scenes.push({ ...p, source: 'replay', label: '#' + p.issue });
        }
      // The earliest rounds predate individual close-ups. Keep their actual
      // problem scenes as well, once per view even if several fixes used it.
      const original = read(new URL(folder + '/locations.json', root));
      if (original.followUp)
        for (const p of original.picks)
          if (p.issues?.some(i => !covered.has(i)))
            scenes.push({ ...p, source: 'replay', label: folder + '/' + p.slug });
    }
  }
  for (let k = 0; k < fresh; k++) {
    // A separate sequence leaves future hourly screenshots unseen.
    const p = drawCamera(1000000 + 100 * round + Math.floor(k / 10), k % 10);
    scenes.push({ ...p, source: 'fresh', label: k + 1 + '-' + p.category });
  }
  return scenes;
}

const stamp = (f, zoom) =>
  JSON.stringify([
    f.kind,
    f.p,
    f.holes,
    zoom
      ? [f.tags.name, f.tags.building, f.tags.highway, f.tags.railway]
      : Object.keys(f.tags)
          .sort()
          .map(k => [k, f.tags[k]])
  ]);

function persistent(f, z) {
  const t = f.tags;
  // Political labels have deliberate upper zoom cutoffs in politicalMap.
  if ((t.place === 'country' && z === 7) || (t.place === 'state' && z === 8)) return false;
  if (f.kind === 'point') return !!(t.place || t.railway === 'station' || f.landmark);
  if (z < 14) return false;
  return !!(t.building || t.highway || t.railway || f.landmark);
}

function index(fs, b, zoom, z) {
  const map = new Map(),
    duplicates = new Set();
  for (const f of fs) {
    if (!hits(f.box, b) || (zoom && !persistent(f, z))) continue;
    if (map.has(f.id)) duplicates.add(f.id);
    map.set(f.id, f);
  }
  return { map, duplicates };
}

// Filter disagreements outside the overlap by actually clipping geometry,
// including holes and disjoint fragments. Equal records need no clipping.
export function compareWindow(a, b, box, z, zoom = false) {
  const left = index(a, box, zoom, z),
    right = index(b, box, zoom, z);
  const misses = [],
    ids = new Set([...left.map.keys(), ...right.map.keys()]);
  let checked = 0;
  for (const id of ids) {
    const f = left.map.get(id),
      g = right.map.get(id);
    if (zoom && !f) continue; // Newly revealed details are expected.
    checked++;
    const duplicate = left.duplicates.has(id) || right.duplicates.has(id);
    if (!duplicate && f && g && stamp(f, zoom) === stamp(g, zoom)) continue;
    const clip = v => (v ? clipFeatures([v], box).map(h => stamp(h, zoom)) : []);
    const l = clip(f),
      r = clip(g);
    if (!l.length && !r.length) {
      checked--;
      continue;
    }
    if (!duplicate && JSON.stringify(l) === JSON.stringify(r)) continue;
    const witness = clipFeatures([l.length ? f : g], box)[0];
    misses.push({
      id,
      kind: duplicate ? 'duplicate' : !l.length ? 'extra' : !r.length ? 'missing' : 'changed',
      p: witness.p[0].map(n => +n.toFixed(2))
    });
  }
  return { checked, misses };
}

export function continuityAt({ seed, x, y, z: cameraZoom, source, label }) {
  const z = Math.min(19, Math.max(4, Math.floor(cameraZoom)));
  const n = chunkSize(z),
    i = Math.round(x / n),
    j = Math.round(y / n);
  // The nearest corner lies no further than half a chunk away on each axis.
  // Include both the named camera and parts of all four adjoining chunks.
  const box = centerBox([i * n, j * n], n * 0.55);
  const reference = new World(seed).query(box, z);
  const tiled = new World(seed, { cacheScale: 0.35 });
  let checks = 0;
  const conflicts = new Map();
  for (const [a, b] of [
    [i, j],
    [i - 1, j - 1],
    [i - 1, j],
    [i, j - 1]
  ]) {
    const chunk = tiled.chunk(a, b, z);
    const overlap = chunk.bounds.map((q, k) => (k < 2 ? Math.max(q, box[k]) : Math.min(q, box[k])));
    const result = compareWindow(reference, chunk.features, overlap, z);
    checks += result.checked;
    for (const hit of result.misses) if (!conflicts.has(hit.id)) conflicts.set(hit.id, { ...hit, chunk: [a, b] });
  }
  const zoom = compareWindow(reference, new World(seed).query(box, z + 1), box, z, true);
  return { source, label, seed, x, y, z, box, pan: { checked: checks, misses: [...conflicts.values()] }, zoom };
}

export function stats(rows) {
  return Object.fromEntries(
    ['review', 'replay', 'fresh'].map(source => {
      const batch = rows.filter(r => r.source === source);
      const metrics = kind => ({
        checked: batch.reduce((n, r) => n + r[kind].checked, 0),
        active: batch.filter(r => r[kind].checked).length,
        flagged: batch.filter(r => r[kind].misses.length).length,
        conflicts: batch.reduce((n, r) => n + r[kind].misses.length, 0)
      });
      return [
        source,
        {
          views: batch.length,
          seeds: new Set(batch.map(r => r.seed)).size,
          pan: metrics('pan'),
          zoom: metrics('zoom')
        }
      ];
    })
  );
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const [round, fresh = '0', ...options] = process.argv.slice(2);
  if (
    !/^\d+$/.test(round) ||
    !/^\d+$/.test(fresh) ||
    options.some(o => !['--archive', '--json', '--strict'].includes(o))
  )
    throw new Error('Use node tools/continuity-audit.mjs ROUND [FRESH] [--archive] [--json] [--strict]');
  const plan = surveyPlan(+round, +fresh, options.includes('--archive'));
  const rows = plan.map(continuityAt);
  const summary = stats(rows);
  if (options.includes('--json')) console.log(JSON.stringify({ round: +round, summary, rows }));
  else {
    for (const [s, d] of Object.entries(summary)) {
      if (!d.views) continue;
      console.log(s, d.views, 'views', d.seeds, 'seeds');
      for (const k of ['pan', 'zoom']) {
        const a = d[k];
        console.log(
          ' ',
          k,
          a.flagged + '/' + a.active,
          'active views flagged,',
          a.conflicts,
          'features,',
          a.checked,
          'comparisons'
        );
      }
    }
    for (const r of rows)
      for (const k of ['pan', 'zoom'])
        if (r[k].misses.length) {
          const a = r[k].misses[0];
          console.log(
            r.source,
            r.label,
            k,
            r[k].misses.length,
            a.kind,
            a.id,
            '#seed=' + encodeURIComponent(r.seed) + '&x=' + a.p[0] + '&y=' + a.p[1] + '&z=' + r.z
          );
        }
  }
  if (options.includes('--strict') && rows.some(r => r.pan.misses.length || r.zoom.misses.length))
    process.exitCode = 1;
}
