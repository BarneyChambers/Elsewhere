import { noise } from './math.js';
const rockPermeability = { granite: 0.39, limestone: 0.78, basalt: 0.49, shale: 0.31, sandstone: 0.76 };
export const permeability = rock => rockPermeability[rock];

// Broad rock units govern drainage, available stone and clay. Fluvial
// deposits overlie those units on the low banks of perennial streams.
export function parentMaterial(w, x, y, height) {
  const fold = noise(w.s + 7856, (x + 0.43 * y) / 97000, (y - 0.43 * x) / 234000);
  const stratum = noise(w.s + 7857, x / 78300, y / 110000);
  if (height > 1010 && fold > 0.51 && stratum > 0.18) return 'basalt';
  if (height > 1530 || fold < -0.54) return 'granite';
  if (stratum < -0.29) return 'limestone';
  if (stratum > 0.4) return 'sandstone';
  return 'shale';
}
