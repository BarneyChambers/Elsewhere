// Profiles are sampled once at the bedrock step and shared by the river,
// both terrain samplers, the field notes and the 3D mesh. All distances are
// metres. Each station is [distance from the lip, water level, wet width].
import { TAU, add, bounds, clamp, dir, dist, gridHash, mix, pad, polygon, roll, sub, unit } from './math.js';

export const fallNames = {
  cascade: 'Cascade',
  plunge: 'Plunge',
  horsetail: 'Horsetail',
  tiered: 'Tiered falls',
  curtain: 'Wide curtain',
  drop: 'Steep single drop'
};

function fallKind(w, lip, rock, height, width) {
  // A wide shelf needs enough flow to spread. Closely spaced bedding
  // favours stairs, resistant caprock and higher heads favour free falls.
  const joint = roll(gridHash(w.s + 1733, Math.round(lip[0]), Math.round(lip[1])), 1);
  if (joint < 0.24 && width > 2.03) return 'curtain';
  const bedding = rock === 'sandstone' ? 0.08 : rock === 'basalt' ? 0.04 : 0;
  if (joint < 0.31 + bedding) return 'cascade';
  if (joint < 0.47 + bedding) return 'tiered';
  if (joint < (height >= 16 ? 0.7 : 0.61)) return 'plunge';
  return joint < 0.83 ? 'horsetail' : 'drop';
}

export function bedrockFall(w, lip, next, head, height, rock, streamWidth) {
  const type = fallKind(w, lip, rock, height, streamWidth);
  const widths = { cascade: 1.45, plunge: 1.13, horsetail: 1, tiered: 1.42, curtain: 4.5, drop: 1.25 };
  const runs = { cascade: 1.37, plunge: 0.38, horsetail: 0.83, tiered: 1.12, curtain: 0.37, drop: 0.22 };
  const width = Math.min(13, streamWidth * widths[type]);
  const radius = clamp(2.1 + width * 0.5 + height * 0.084, 4.6, 8);
  // Leave a straight, level apron inside the original segment. Never
  // overshoot a surveyed turn or confluence even on the shortest reach.
  const axis = unit(sub(next, lip));
  const length = Math.min(dist(next, lip) * 0.86 - 2 * radius, 19, Math.max(3.6, height * runs[type]));
  const foot = add(lip, axis, length);
  const pool = add(foot, axis, radius);
  const tail = head - height;
  const steps = [[0, head, width]];
  const station = (t, drop, spread) => steps.push([t * length, head - height * drop, width * spread]);
  let spread = 1;
  if (type === 'cascade') {
    const flights = height >= 17 ? 5 : 4;
    for (let i = 1; i < flights; i++) {
      station((i - 0.39) / flights, (i - 0.09) / flights, 1.33);
      station(i / flights, i / flights, 1.04);
    }
    spread = 1.45;
  } else if (type === 'tiered') {
    station(0.28, 0.51, 1.28);
    station(0.65, 0.54, 1.09);
    spread = 1.36;
  } else if (type === 'horsetail') {
    station(0.28, 0.39, 1.23);
    station(0.64, 0.76, 1.7);
    spread = 2.35;
  } else if (type === 'plunge') spread = 0.76;
  steps.push([length, tail, width * spread]);
  return { type, rock, width, head, tail, lip, foot, pool, radius, steps };
}

export function fallExtent(fall) {
  return pad(bounds([fall.lip, fall.pool]), Math.max(fall.radius, ...fall.steps.map(s => s[2] / 2)));
}

export function plungeBasin(f) {
  const { pool, radius, tail } = f.fall;
  const rim = Array.from({ length: 40 }, (_, i) => add(pool, dir((TAU * i) / 40), radius));
  return polygon(
    f.id + '/pool',
    rim,
    { natural: 'water', water: 'plunge_pool' },
    { channel: f.channel, level: tail, detail: f.detail }
  );
}

// Signed distances let the two clients agree on the wet line. Use the
// finite ends of the reach so its influence cannot extend along a valley.
export function fallSection(fall, x, y) {
  const { lip, foot, pool, radius, steps } = fall;
  const length = steps.at(-1)[0];
  const u = (foot[0] - lip[0]) / length,
    v = (foot[1] - lip[1]) / length;
  const along = (x - lip[0]) * u + (y - lip[1]) * v;
  const lateral = (y - lip[1]) * u - (x - lip[0]) * v;
  const poolDistance = Math.hypot(x - pool[0], y - pool[1]) - radius;
  let i = 1;
  while (i < steps.length - 1 && along > steps[i][0]) i++;
  const a = steps[i - 1],
    b = steps[i],
    t = clamp((along - a[0]) / (b[0] - a[0]));
  const width = mix(a[2], b[2], t);
  const gap = Math.hypot(lateral, along - clamp(along, 0, length));
  const bankDistance = Math.min(gap - width / 2, poolDistance);
  if (bankDistance > 14) return null;
  return { level: mix(a[1], b[1], t), width, along, lateral, bankDistance, poolDistance };
}

export function fallGrade(section, h) {
  const dry = Math.max(0, section.bankDistance),
    t = 1 - dry / 14;
  return mix(h, section.level + dry * 0.28, t * t * (3 - 2 * t));
}
