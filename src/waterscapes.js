import { hits, inside } from './math.js';
import { floodplainAt, floodplainIn, floodplainSample, primaryFloodplain } from './floodplain.js';
import { tidelands, tidalSample } from './tidelands.js';
import { fjordCoast, fjordSample } from './fjord.js';

const waterNames = {
  braids: 'braided river',
  oxbow: 'oxbow lake',
  plain: 'floodplain',
  estuary: 'tidal estuary',
  fjord: 'fjord',
  lagoon: 'coastal lagoon',
  spit: 'sand spit and tombolo',
  flats: 'tidal channels and mudflats'
};

// Elapsed game minutes. Each surveyed band floods on both limbs of its
// cycle at the same level, so a saved journey can resume without a history.
export function waterCycle(minutes = 0) {
  return {
    tide: Math.sin((Math.PI * (minutes % 744)) / 744) ** 2,
    flood: Math.sin((Math.PI * (minutes % 8640)) / 8640) ** 8
  };
}
export function riverStage(code) {
  return code === 'plain' || code === 'braids' || code === 'oxbow';
}
export function waterStage(code, levels) {
  return riverStage(code) ? levels.flood : levels.tide;
}

export function waterscapesIn(w, box) {
  const sites = floodplainIn(w, box);
  for (const sea of [tidelands(w), fjordCoast(w)]) if (sea && hits(sea.box, box)) sites.push(sea);
  return sites;
}
export function waterscapeAt(w, x, y) {
  const sea = x < -1500000 ? fjordCoast(w) : tidelands(w);
  if (sea && inside([x, y], sea.box)) return sea;
  return floodplainAt(w, x, y);
}
export function waterscapeDestinations(w) {
  const stops = [primaryFloodplain(w), tidelands(w), fjordCoast(w)].flatMap(s => s?.stops || []);
  return Object.keys(waterNames)
    .map(code => stops.find(s => s.feature.waterscape.code === code))
    .filter(Boolean);
}
export function sampleWaterscape(site, x, y, base = 0) {
  if (!site) return null;
  if (site.channel && site.rows) return floodplainSample(site, x, y, base);
  if (site.banks) return tidalSample(site, x, y, base);
  return fjordSample(site, x, y);
}
export function surveyedTerrain(w, x, y, t) {
  const s = sampleWaterscape(waterscapeAt(w, x, y), x, y, t.elevation);
  if (!s) return t;
  const ocean = s.water === 'sea';
  const landform = waterNames[s.code];
  const biome = ocean
    ? 'ocean'
    : s.water || { grassland: 'grass', sand: 'dunes', gravel: 'rock', bare_rock: 'rock' }[s.cover] || s.cover;
  return {
    ...t,
    landform,
    biome,
    water: s.water,
    ocean,
    cover: s.cover,
    name: landform[0].toUpperCase() + landform.slice(1),
    depth: s.depth || 0,
    elevation: Math.round(s.height),
    waterscape: s.code,
    inundation: s.inundation
  };
}
