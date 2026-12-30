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

// Optional driving endpoints name surveyed upper lanes. A missing endpoint
// uses the existing street graph. Indoor floor numbers are a separate query.
export function validUpperRoads(value) {
  if (!value || typeof value !== 'object' || Object.getPrototypeOf(value) !== Object.prototype) return false;
  const keys = Reflect.ownKeys(value);
  return keys.length > 0 && keys.every(key => {
    if (key !== 'from' && key !== 'to') return false;
    const field = Object.getOwnPropertyDescriptor(value,key);
    return field.enumerable && typeof field.value === 'string' && field.value.length <= 512 && !!field.value.trim();
  });
}

// A level alone could select a different deck within the ordinary street
// search radius. Check both the actual road and the 3.9 m lane footprint.
export function matchesUpperRoads(roads,plan,start,end) {
  if (!validUpperRoads(roads) || !validUpperRoads(plan?.upperRoads)) return false;
  const steps = plan.roadbook?.steps;
  if (!Array.isArray(steps) || !steps.length || !Array.isArray(plan.p) || plan.p.length < 2 ||
      !Array.isArray(plan.snap) || plan.snap.length !== 2) return false;
  const matches = (key,i,point) => {
    if (!Object.hasOwn(roads,key)) return !Object.hasOwn(plan.upperRoads,key);
    const id = roads[key], step = steps.at(i), snap = plan.snap.at(i);
    return id === plan.upperRoads[key] && step?.way === id && step.level === 1 && step.kind === 'Bridge' &&
      Number.isFinite(snap) && snap >= 0 && snap <= 1.951 &&
      Array.isArray(point) && Array.isArray(plan.p.at(i)) && Math.abs(dist(point,plan.p.at(i))-snap) < .0001;
  };
  return matches('from',0,start) && matches('to',-1,end);
}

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
  const { mode = 'walk', floors, maxSnap = 160, upperRoads } = options;
  if (upperRoads !== undefined) {
    if (mode !== 'drive' || floors || options.parking || !validUpperRoads(upperRoads)) return null;
    const path = route(world,start,end,{
      mode,maxSnap,buffer:routeProfiles[profile].buffer,roadbook:true,
      startLevel:Object.hasOwn(upperRoads,'from') ? 1 : 0,endLevel:Object.hasOwn(upperRoads,'to') ? 1 : 0
    });
    if (!path) return null;
    path.upperRoads = { ...upperRoads };
    return matchesUpperRoads(upperRoads,path,start,end) ? path : null;
  }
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
