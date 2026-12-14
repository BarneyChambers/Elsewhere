// Local land cover uses the same continuous climate as the atlas. Scores are
// relative suitability. Zero leaves open land for fields or settlement.
import { noise, clamp } from './math.js';
import { climatePoint } from './relief.js';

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
  return { natural, strength, fertile, heat, wet, height, biome: climate.biome };
}
export function settlementSuitability(w, p) {
  const { biome, wet, height, heat } = climatePoint(w, ...p, {});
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
