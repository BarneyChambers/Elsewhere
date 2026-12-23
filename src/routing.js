// The field map shares a worker with sector generation. Bound its search,
// while allowing the dedicated atlas worker to plan regional journeys.
import { dist } from './math.js';
import { route } from './path.js';
import { planIndoor } from './indoor.js';
import { planJourney } from './passenger-services.js';
import { parkingJourney } from './cycle-parking.js';

const routeProfiles = {
  field: { reach: 6200, buffer: 500 },
  atlas: { reach: 28000, buffer: 1300 }
};

export function routeLimit(start, end, { floors, mode, parking }, profile = 'atlas') {
  const distance = dist(start, end);
  if (floors) return distance > 1200 ? 'Public floors cover 1.2 km. Try a closer point.' : '';
  if (parking || mode === 'park') return distance > 6200 ? 'Park and walk covers 6.2 km. Try a closer point.' : '';
  if (['transit', 'stepTransit', 'parkTransit', 'stepParkTransit'].includes(mode)) return '';
  if (distance > routeProfiles[profile].reach) return profile === 'field'
    ? 'For longer journeys, plan a route in World Atlas.'
    : 'Street routes cover 28 km. Try Transit or a closer point.';
  return '';
}

export function planRoute(world, start, end, options = {}, profile = 'atlas') {
  const problem = routeLimit(start, end, options, profile);
  if (problem) throw new RangeError(problem);
  const { mode = 'walk', floors, maxSnap = 160 } = options;
  if (floors) return planIndoor(world, start, end, { mode, ...floors });
  if (options.parking || mode === 'park') return parkingJourney(world, start, end, { maxSnap });
  if (['transit', 'stepTransit', 'parkTransit', 'stepParkTransit'].includes(mode)) {
    const access = mode.startsWith('step') ? 'wheelchair' : options.access || 'walk';
    const parkBike = !!options.parkBike || mode === 'parkTransit' || mode === 'stepParkTransit';
    return planJourney(world, start, end, { access, maxSnap, parkBike });
  }
  return route(world, start, end, { mode, maxSnap, buffer: routeProfiles[profile].buffer, roadbook: mode === 'drive' });
}

// Two different floors can occupy a single point in plan.
export function usableRoute(path) {
  return !!path?.p?.length && (path.p.length > 1 || (path.mode === 'indoor' && path.legs?.length > 1));
}
