// Local land cover uses the same continuous climate as the atlas. Scores are
// relative suitability. Zero leaves open land for fields or settlement.
import { noise, clamp, dist, dist2, gridHash, roll } from './math.js';
import { climateBiome, climatePoint } from './relief.js';

// Older settlement and farming regions have stable centres independent of
// any actual town. The distances also describe travel into their hinterlands.
const REGION = 178000;
function regionalCentre(world, i, j) {
  const s = gridHash(world.s ^ 4129, i, j);
  return {
    id: 'zone/' + i + '/' + j,
    s,
    k: Math.floor(roll(s, 2) * 6),
    p: [(i + 0.66 * (roll(s, 3) - 0.5)) * REGION, (j + 0.66 * (roll(s, 4) - 0.5)) * REGION]
  };
}
export function regionAt(w, p) {
  const x = p[0],
    y = p[1],
    i = Math.round(x / REGION),
    j = Math.round(y / REGION);
  let d = Infinity,
    nearest;
  for (let r = i - 1; r <= i + 1; r++)
    for (let c = j - 1; c <= j + 1; c++) {
      const a = regionalCentre(w, r, c),
        cost = dist2(p, a.p);
      if (cost < d) {
        d = cost;
        nearest = a;
      }
    }
  return nearest;
}

export const naturalCovers = [
  'wood',
  'bare_rock',
  'glacier',
  'sand',
  'wetland',
  'scrub',
  'grassland',
  'heath',
  'scree'
];
export function coverScores(w, x, y, climate, scores) {
  const s = w.s,
    { wet, heat, height, forest } = climate;
  const coarse = noise(s + 71, x / 20800, y / 20800) * 0.29 + noise(s + 72, x / 4150, y / 4150) * 0.3;
  const ground = noise(s + 74, x / 1430, y / 1430) * 0.36 + noise(s + 78, x / 510, y / 510) * 0.24;
  const fine = noise(s + 89, x / 158, y / 158) * 0.136 + noise(s + 82, x / 62, y / 62) * 0.075;
  const texture = coarse + ground + fine;
  const mountain = clamp((height - 1510) / 1160);
  const boreal = clamp((0.374 - heat) * 15) * clamp((heat - 0.143) * 18);
  const treeline = clamp((0.196 - heat) * 14);
  const dry = clamp((0.4 - wet) * 5);
  const tree =
    texture +
    Math.min(0.309 + clamp((heat - 0.62) * 5) * 0.156, (forest - 0.68) * 1.86) +
    0.663 * boreal -
    0.98 * treeline -
    0.69 * mountain -
    0.35 * dry;
  const exposed = noise(s + 730, (x + 0.6 * y) / 790, (y - 0.6 * x) / 2730);
  const ice = (0.056 - heat) * 15 + texture * 0.42 + mountain * 0.105;
  const highland = clamp((0.332 - heat) * 12);
  const rock = Math.min(0.624, (height - 2740 + highland * 845) / 713) + exposed * 0.41 + fine + ground * 0.35;
  const sand =
    Math.min(0.594, (0.207 - wet) * 4.56) - 0.3 * clamp((0.32 - heat) * 9) + 0.18 * exposed + 0.44 * texture;
  const marsh = Math.min((wet - 0.74) * 5.6, (215 - height) / 122) + 0.44 * texture - 0.12 * exposed;
  const brush = 0.13 - Math.abs(wet - 0.34) * 2.2 + ground * 0.83 + 0.26 * exposed + fine;
  const grass =
    -0.11 - Math.abs(forest - 0.432) * 1.46 - 0.53 * treeline + 0.089 * mountain - texture * 0.85 + exposed * 0.16;
  const heath = Math.min((0.163 - heat) * 9, (heat - 0.026) * 6) - 0.142 + 0.61 * texture;
  scores[0] = tree;
  scores[1] = Math.max(
    rock,
    Math.min((0.21 - wet) * 2.67, (heat - 0.35) * 3.4) - 0.212 - 0.52 * exposed - 0.29 * texture
  );
  scores[2] = ice;
  scores[3] = Math.min(sand, (heat - 0.22) * 4);
  scores[4] = Math.min(marsh, (heat - 0.123) * 8);
  scores[5] = Math.min(brush, (heat - 0.184) * 6);
  scores[6] = Math.min(grass, (wet - 0.28) * 6);
  scores[7] = heath;
  scores[8] =
    Math.min(0.289, (height - 2280 + highland * 694) / 808) - 0.43 * exposed + 0.56 * ground - 0.5 * fine;
  return scores;
}
// Wet mountain belts can sustain continuous woodland even where a
// sheltered hollow is flat and fertile. Use the range envelope, not the
// local gradient alone, so adjacent valleys share the cost of access.
function transition(t) {
  const u = clamp(t);
  return u * u * (3 - 2 * u);
}
export function highlandIsolation(w, x, y, { range, wet, height }, region) {
  if (range <= 0.54 || wet <= 0.545 || height <= 310) return 0;
  const p = [x, y],
    distance = dist(p, (region || regionAt(w, p)).p);
  if (distance <= 82000) return 0;
  return (
    transition((range - 0.54) / 0.235) *
    transition((wet - 0.545) / 0.155) *
    transition((height - 310) / 450) *
    transition((distance - 82000) / 24000)
  );
}
// The same sample drives parcels, farmhouses, water and game inspection.
export function habitatAt(w, x, y) {
  const climate = climatePoint(w, x, y, {}),
    scores = coverScores(w, x, y, climate, []);
  let strength = 0,
    natural = null;
  for (let j = 0; j < scores.length; j++)
    if (scores[j] > strength) {
      strength = scores[j];
      natural = naturalCovers[j];
    }
  const { wet, heat, height } = climate;
  const cold = clamp((heat - 0.207) / 0.249),
    arable = clamp((wet - 0.223) / 0.244),
    high = clamp((2460 - height) / 1210);
  const cleared = clamp((0.162 - strength) * 6.2);
  const fertile = cold * arable * high * cleared * clamp((1.036 - wet) * 5);
  const isolation = highlandIsolation(w, x, y, climate);
  return {
    natural,
    strength,
    fertile,
    isolation,
    cultivation: fertile * (1 - isolation),
    heat,
    wet,
    height,
    biome: climate.biome
  };
}
export function settlementSuitability(w, p, access, region) {
  // Settlement capacity uses the regional climate. A sheltered patch of
  // trees on one slope should not move the town serving the whole valley.
  const climate = climatePoint(w, ...p, {});
  const viable = carryingCapacity(climate);
  if (!viable) return viable;
  const remote = highlandIsolation(w, p[0], p[1], climate, region);
  return !remote || access() ? viable : viable * (1 - remote);
}
function carryingCapacity(climate) {
  const { wet, height, regionalHeat: heat } = climate;
  const biome = heat === climate.heat ? climate.biome : climateBiome(climate, heat);
  if (biome === 'ice' || height > 3780 || heat < 0.065) return 0;
  if (biome === 'alpine') return 0.077;
  if (biome === 'tundra') return 0.085;
  if (biome === 'dunes') return 0.039;
  if (biome === 'desert') return 0.135;
  if (biome === 'taiga') return 0.343;
  if (biome === 'wetland' || biome === 'rainforest') return 0.478;
  if (biome === 'upland') return 0.322;
  if (biome === 'scrub' || biome === 'steppe') return 0.52 + clamp((wet - 0.26) * 3) * 0.374;
  return 1;
}
