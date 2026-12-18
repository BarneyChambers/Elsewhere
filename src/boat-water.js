// A chart describes the undisturbed water surface. Terrain fitted to streets,
// rendered slabs, moored craft and current flood stages belong to the client.
import { clamp } from './math.js';
import { onIslandShelf } from './isles.js';

// Beyond the individual island surveys the rendered shelf uses this
// uniform column until the regional ocean mesh resumes.
export const boatShelfSea = Object.freeze({ water: 'sea', cover: 'water', depth: 95 });

export function boatWaterKind(water) {
  if (water === 'sea' || water === 'ocean') return 'sea';
  if (['lake', 'pond', 'reservoir', 'basin', 'lagoon'].includes(water)) return 'lake';
  return 'river';
}

// Only use this profile when there is no surveyed bed. Existing swimmers
// reach 0.89 m immersion 2.68 m from the bank. Do not extrapolate abyssal
// depths from the width of a simple polygon or a canal.
export function bankDepth(distance) {
  return clamp(distance * (0.89 / 2.68), 0, 3.2);
}

function wet(terrain) {
  return terrain.ocean || terrain.water || terrain.biome === 'lake';
}

function nearestBank(w, p) {
  let nearest = 10;
  for (let i = 0; i < 8; i++) {
    const dx = Math.cos(i * Math.PI / 4), dy = Math.sin(i * Math.PI / 4);
    const inside = r => wet(w.terrainAt(p[0] + r * dx, p[1] + r * dy));
    if (inside(nearest)) continue;
    let lo = 0, hi = nearest;
    for (let j = 0; j < 8; j++) {
      const mid = (lo + hi) / 2;
      if (inside(mid)) lo = mid;
      else hi = mid;
    }
    nearest = lo;
  }
  return nearest;
}

// For map inspection and berth discovery. This is deliberately independent
// of zoom, vector crop, query cache order and the active game sector ring.
// Metres above the world datum for level, positive downwards for depth.
export function surveyWater(w, p) {
  if (!Array.isArray(p) || p.length !== 2 || !p.every(x => Number.isFinite(x) && Math.abs(x) <= 2 ** 40))
    throw new RangeError('Expected a finite world point');
  const t = w.terrainAt(...p);
  if (!wet(t)) return null;
  // A surveyed fjord, oxbow, estuary or island channel has a local bed.
  // Preserve it even if the broad ocean relief extends below that inlet.
  if ((t.waterscape || t.island) && t.depth > 0) {
    const kind = boatWaterKind(t.water);
    const level = kind === 'sea' ? 0 : (w.watercourseAt(...p)?.elevation ?? t.elevation);
    return { kind, level, depth: t.depth };
  }
  if (t.ocean && !t.island && onIslandShelf(w, [...p, ...p]))
    return { kind: 'sea', level: 0, depth: boatShelfSea.depth, estimated: true };
  if (t.ocean) {
    const bed = Number.isFinite(t.bedElevation) ? -t.bedElevation : w.seafloorAt(...p)?.depth;
    if (bed > 0) return { kind: 'sea', level: 0, depth: bed };
  }
  const channel = w.watercourseAt(...p);
  const bank = channel?.bankDistance;
  const reach = bank <= 0 ? channel : null;
  const kind = boatWaterKind(reach?.water || t.water || t.biome);
  const level = reach?.elevation ?? t.elevation;
  if (reach?.depth > 0) return { kind, level, depth: reach.depth };
  const depth = bankDepth(reach ? -bank : nearestBank(w, p));
  return depth > 0 ? { kind, level, depth, estimated: true } : null;
}
