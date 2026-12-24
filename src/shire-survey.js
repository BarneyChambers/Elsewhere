// Places looks for generated settlements, never a hand-placed showcase.
// The regional search honours the requested radius. The world tour can
// also sample distant English provinces without generating intervening
// road networks or changing the climate of the player's starting town.
import { centerBox, centroid, dist2, point, hash, roll, lerp } from './math.js';
import { site, pitches } from './network.js';
import { languageAt, languageCell } from './languages.js';
import { isShire } from './shires.js';
import { climatePoint } from './relief.js';
import { land } from './terrain.js';

export function nearestShires(w, origin, radius, limit) {
  if (!Array.isArray(origin) || origin.length !== 2 || !origin.every(Number.isFinite))
    throw new TypeError('Expected a village search origin in world metres');
  if (origin.some(v => Math.abs(v) > 2 ** 40) || !(radius > 0 && radius <= 250000) ||
      !Number.isInteger(limit) || limit < 1 || limit > 250)
    throw new RangeError('Village search outside the supported world or regional window');
  const [x, y] = origin, step = pitches[2];
  const queue = [];
  for (let i = Math.floor((x - radius) / step); i <= Math.ceil((x + radius) / step); i++)
    for (let j = Math.floor((y - radius) / step); j <= Math.ceil((y + radius) / step); j++) {
      // A village moves at most .393 pitches per axis inside a cell.
      const dx = Math.max(0, Math.abs(i * step - x) - step * 0.393);
      const dy = Math.max(0, Math.abs(j * step - y) - step * 0.393);
      const d = dx * dx + dy * dy;
      if (d <= radius * radius) queue.push({ i, j, d });
    }
  queue.sort((a, b) => a.d - b.d);
  const result = [];
  for (const { i, j, d } of queue) {
    if (result.length === limit && d > result.at(-1).d) break;
    const t = site(w, 2, i, j);
    if (!isShire(t)) continue;
    const actual = dist2(origin, t.p);
    if (actual > radius * radius) continue;
    result.push({ t, d: actual });
    result.sort((a, b) => a.d - b.d || a.t.id.localeCompare(b.t.id, 'en'));
    if (result.length > limit) result.pop();
  }
  return result.map(({ t, d }) => ({
    id: t.id, name: t.name, p: t.p, type: 'english_village', distance: Math.sqrt(d),
    feature: point(t.id, t.p, t.tags, { region: t.k })
  }));
}

function findShire(w) {
  const step = pitches[2];
  const seen = new Set();
  let selected;
  for (let ring = 0; ring <= 32; ring++) {
    for (let i = -ring; i <= ring; i++) for (let j = -ring; j <= ring; j++) {
      if (Math.max(Math.abs(i), Math.abs(j)) !== ring) continue;
      const cell = languageCell(w, i, j);
      if (cell.l !== 2) continue;
      const s = hash(cell.id, w.s);
      for (let k = 0; k < 12; k++) {
        const q = cell.anchor.map((x, a) => x + (k ? (roll(s, 2 * k + a) - 0.5) * 770000 : 0));
        if (land(w, ...q) < -0.01 || languageAt(w, q) !== 2) continue;
        const climate = climatePoint(w, ...q, {});
        if (climate.heat < 0.31 || climate.heat > 0.72 || climate.wet < 0.35) continue;
        const [u, v] = q.map(x => Math.round(x / step));
        for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) {
          const t = site(w, 2, u + a, v + b);
          if (!isShire(t) || t.population < 150 || seen.has(t.id)) continue;
          // A nominal population alone says nothing about the actual
          // street frontage left after crossing and slope reservations.
          // Generate a bounded sample of complete, inhabited walks.
          seen.add(t.id);
          const rows = shireWalk(w, t);
          const overview = rows[0]?.feature.shireSurvey;
          if (overview?.samples.some(f => !['church', 'retail'].includes(f.tags.building))) {
            const church = overview.samples.some(f => f.tags.building === 'church');
            const span = rows.some(row => row.feature.tags['bridge:material'] === 'stone');
            const score = rows.length + (church ? 6 : 0) + (span ? 3 : 0) + (overview.thatch ? 3 : 0);
            if (!selected || score > selected.score) selected = { id: t.id, rows, score };
            if (church && overview.thatch && rows.length >= 7) return selected;
          }
          if (selected && seen.size >= 4) return selected;
          if (seen.size >= 12) return null;
        }
      }
    }
  }
  return selected || null;
}

function shireWalk(w, t) {
  const fs = w.query(centerBox(t.p, t.r * 1.54 + 95), 19);
  const local = fs.filter(f => f.id.startsWith(t.id + '/'));
  const houses = local.filter(f => isShire(f) && f.tags.building);
  const stops = [];
  function stop(feature, name, description, icon, z = 18.9) {
    if (!feature) return;
    const p = feature.kind === 'point' ? feature.p[0] :
      feature.kind === 'line' ? lerp(feature.p[0], feature.p.at(-1), 0.5) : centroid(feature.p);
    stops.push({ id: feature.id, feature, name: name || feature.tags.name, p, z, icon, description, group: t.name });
  }
  // Only the tour pin needs the sketch. Leave cached features untouched,
  // and send a handful of palette samples rather than all the footprints.
  const pin = fs.find(f => f.id === t.id);
  const samples = houses.slice().sort((a, b) => (
    Number(b.tags.building === 'church') - Number(a.tags.building === 'church') ||
    Number(a.tags.building === 'retail') - Number(b.tags.building === 'retail') || a.id.localeCompare(b.id, 'en')
  )).slice(0, 8).map(({ id, tags }) => ({ id, tags }));
  const shireSurvey = { samples, count: houses.length, thatch: houses.filter(h => h.tags['roof:material'] === 'thatch').length };
  stop(pin && { ...pin, shireSurvey }, t.name, 'English ' + t.tags.place + ' · ' + t.population + ' residents', 'town', 17.5);
  stop(houses.find(f => f.tags.building === 'church'), null, 'Parish church and close', 'building', 18.65);
  for (const [type, use] of [['pub', 'Village inn'], ['convenience', 'Village shop']]) {
    const tenant = local.find(f => (f.tags.amenity || f.tags.shop) === type && f.id.endsWith('/business'));
    if (tenant) stop(houses.find(f => f.id + '/business' === tenant.id) || tenant, tenant.tags.name, use, 'building', 18.7);
  }
  stop(local.find(f => f.shire?.kind === 'pump'), null, 'Village green', 'tree', 18.6);
  for (const [cover, title] of [['thatch', 'Thatched cottage'], ['stone', 'Stone-tiled cottage'], ['slate', 'Slate roof']]) {
    const h = houses.find(f => f.tags['roof:material'] === cover && !['church', 'retail'].includes(f.tags.building));
    if (h) stop(h, title, [h.tags['addr:housenumber'], h.tags['addr:street']].filter(Boolean).join(' ') || t.name, 'building', 19);
  }
  const bridge = fs.find(f => isShire(f) && f.tags['bridge:material'] === 'stone' &&
    dist2(lerp(f.p[0], f.p.at(-1), 0.5), t.p) <= (t.r * 1.4 + 60) ** 2);
  stop(bridge, 'Stone bridge', 'River crossing', 'road', 18.75);
  return stops;
}

export function shireDestinations(w, origin) {
  const local = origin && nearestShires(w, origin, 16000, 1)[0];
  if (w._shire === undefined) w._shire = findShire(w);
  const tour = w._shire;
  const t = local && local.id !== tour?.id && w.placesIn(centerBox(local.p, 1)).find(s => s.id === local.id);
  const rows = t ? shireWalk(w, t) : [];
  if (tour) rows.push(...tour.rows);
  return rows;
}
