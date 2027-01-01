import { clamp, noise, roll, TAU } from './math.js';

function erodedEdge(v) {
  const t = clamp(v);
  return t * t * (3 - 2 * t);
}

// World metres, including the rebased horizon. All four potentials are
// continuous and dimensionless. The same cuts guide relief, sediment
// colour and plant associations. Climate and reservations are separate.
export function weathering(seed, x, z, out = {}) {
  const wind = roll(seed, 6371) * TAU, c = Math.cos(wind), s = Math.sin(wind);
  const u = x * c + z * s, v = z * c - x * s;
  const bend = noise(seed + 8451, u / 278, v / 213);
  const a = u + 58 * bend + 19 * noise(seed + 8452, u / 97, v / 123);
  const b = v - 42 * bend + 34 * noise(seed + 8453, a / 146, v / 231);
  // A wider valley carries a wandering dry thread. Secondary gullies
  // run into it, fading in the higher reaches of each catchment.
  const thread = Math.abs(Math.sin((b - a * 0.43) / 87 + 0.19 * Math.sin(a / 31)));
  const spur = Math.abs(Math.sin((a + b * 0.53) / 48 + bend));
  const wash = Math.max(erodedEdge(1 - thread * 3.7),
    erodedEdge(1 - spur * 4.5) * erodedEdge(1.16 - thread * 1.36) * 0.8);
  // Differential erosion leaves resistant beds with a sharp outer
  // shoulder. Rubble follows the scarp and extends partway onto the toe.
  const beds = noise(seed + 8454, (a + b * 0.52) / 116, (b - a * 0.52) / 188);
  const breakage = noise(seed + 8455, a / 40, b / 55);
  const axis = beds + 0.29 * breakage;
  const bench = erodedEdge((axis - 0.12) * 2.48);
  const stone = erodedEdge(0.39 + 0.74 * bench + 0.54 * breakage + 0.32 * beds);
  // Wind shadows separate dune trains. The second harmonic shortens
  // the slip face. Bare rock and active channels interrupt the crests.
  const wave = (u + 37 * bend + 9 * noise(seed + 8456, a / 70, b / 102)) / 15;
  const sand = erodedEdge(0.62 + noise(seed + 8457, u / 218, v / 165));
  out.wash = wash;
  out.bench = bench * (1 - wash * 0.75);
  out.stone = stone * (1 - wash * 0.84);
  out.dune = (0.5 + 0.46 * Math.sin(wave) - 0.1 * Math.sin(2 * wave)) *
    sand * (1 - 0.88 * stone) * (1 - wash);
  return out;
}
