// Compare nearby public stands. A stand must have a legal cycling arrival
// and a walk into the destination, both joined to its actual entry apron.
import { dist } from './math.js';
import { route } from './path.js';

const parkingSeconds = 30;
const parkingPoint = p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite);

// Several platforms can share a stand. Keep the measured ride, including
// an unavailable one, only for the duration of this enquiry.
export function parkingSurvey(world, start, {
  maxWalk = 600, maxSnap = 80, buffer = 300, walkMode = 'walk', maxCycle = Infinity
} = {}) {
  if (!parkingPoint(start)) throw new TypeError('Two finite points are required');
  if (!Number.isFinite(buffer) || buffer <= 0) throw new RangeError('Expected a positive search buffer');
  if (!Number.isFinite(maxWalk) || !(maxWalk > 0 && maxWalk <= 1400) || !Number.isFinite(maxSnap) || maxSnap < 0)
    throw new RangeError('Expected a walk up to 1400 m and a non-negative snap distance');
  if (walkMode !== 'walk' && walkMode !== 'wheelchair') throw new RangeError('Expected a pedestrian connection');
  const rides = new Map();
  return (end, exact = false) => {
    if (!parkingPoint(end)) throw new TypeError('Two finite points are required');
    if (dist(start, end) > 6200) {
      if (exact) return null;
      throw new RangeError('Choose a destination within 6.2 km for bicycle parking');
    }
    const stands = world.nearby(end, 'bicycle parking', { radius: maxWalk, limit: 5 });
    let best;
    for (const rack of stands) {
      if (rack.feature && (!rack.feature.bikeStand || rack.feature.tags.access !== 'yes')) continue;
      const minimum = Math.max(0, dist(start, rack.p) - maxSnap) / 5 + parkingSeconds;
      const walk = route(world, rack.p, end, { mode: walkMode, maxSnap: exact ? 0.02 : maxSnap, buffer });
      if (!walk || walk.metres > maxWalk || dist(walk.p[0], rack.p) > 0.02) continue;
      if (best && minimum + walk.seconds >= best.seconds) continue;
      if (!rides.has(rack.id)) rides.set(rack.id, route(world, start, rack.p, { mode: 'cycle', maxSnap, buffer }));
      const cycle = rides.get(rack.id);
      if (!cycle || dist(cycle.p.at(-1), rack.p) > 0.02 || cycle.metres < 25 ||
          cycle.metres + walk.metres > maxCycle) continue;
      const seconds = cycle.seconds + parkingSeconds + walk.seconds;
      if (best && seconds >= best.seconds) continue;
      const parking = { id: rack.id, name: rack.name, p: rack.p, seconds: parkingSeconds };
      best = {
        mode: 'cycle', p: cycle.p.concat(walk.p.slice(1)), ways: cycle.ways.concat(walk.ways), parking,
        metres: cycle.metres + walk.metres, seconds, snap: [cycle.snap[0], walk.snap[1]],
        legs: [
          { ...cycle, role: 'park', mode: 'cycle', seconds: cycle.seconds + parkingSeconds, parking },
          { ...walk, role: 'egress', mode: walkMode }
        ]
      };
    }
    return best || null;
  };
}

export function parkingJourney(world, start, end, options = {}) {
  return parkingSurvey(world, start, options)(end);
}
