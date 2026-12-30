import { bankDepth } from '../../boat-water.js';

// A river polygon closes at its last survey station. The closing line sits
// in water when the tidal channel continues at that same station. It is not
// a dry bank. Inside that small join, use the native signed bank distance
// from the supplying reach. Keep the surveyed estuary, deposits and real
// banks authoritative. This fills only the gap between the two surveys.
export function inletColumn(world, site, x, z) {
  if (!site?.banks || !site.main || !Number.isFinite(x) || !Number.isFinite(z)) return null;
  const dx = x - site.p[0], dz = z - site.p[1];
  // The ordinary bank estimate saturates within ten metres. Allow one
  // metre for the sampled grid and use the actual width at this outlet.
  if (dx * dx + dz * dz > (site.main.width / 2 + 1) ** 2 + 11 ** 2) return null;
  const course = world.watercourseAt(x, z);
  if (course?.id !== site.source || course.intermittent || !(course.bankDistance < -Math.SQRT1_2)) return null;
  const ground = world.terrainAt(x, z);
  if (ground.waterscape || ground.island || ground.inundation != null ||
      !(ground.ocean || ground.water === 'river' || ground.water === 'stream')) return null;
  // The whole metre square must fit. Discount the half diagonal before
  // applying the same profile used by the chart for unsounded rivers.
  const depth = bankDepth(-course.bankDistance - Math.SQRT1_2);
  if (!(depth > 0) || !Number.isFinite(course.elevation)) return null;
  return { code: 'estuary', cover: 'water', water: 'river', height: course.elevation, depth, estimated: true };
}
