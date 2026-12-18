// Rules shared by the interactive planner and the sector worker. Keep a
// pedal bicycle distinct from a motorbike, including on one-way streets.
import { bounds, dist, Grid, intersection, lerp, pad, segDist2 } from './math.js';
import { direction, driveDirection } from './traffic-rules.js';
import { levelAt } from './topology.js';
import { structureAt } from './grade.js';

export function streetMode(mode) {
  if (mode === 'car') return 'drive';
  if (mode === 'bike' || mode === 'bicycle') return 'cycle';
  if (mode === 'step-free' || mode === 'stepFree') return 'wheelchair';
  if (!['drive','walk','cycle','wheelchair'].includes(mode)) throw new RangeError('Unknown street mode');
  return mode;
}

const prohibited = new Set(['private','no']);
const restrictedCycle = new Set(['private','no','dismount','use_sidepath']);
const explicitPermission = new Set(['yes','designated','permissive','official']);
const roadTraffic = new Set(['trunk','trunk_link','primary','primary_link','secondary','secondary_link']);
const ordinaryCycle = new Set([
  ...roadTraffic,'tertiary','tertiary_link','unclassified','residential','living_street',
  'service','road','track','cycleway'
]);
const unsafeWheel = new Set(['sand','mud','grass','deep_gravel','cobblestone','rock']);
const tooRough = new Set(['bad','very_bad','horrible','very_horrible','impassable']);
const wheelBarrier = new Set(['stile','kissing_gate','turnstile','full-height_turnstile','block','wall','fence']);

function raisedKerb(t) {
  if (t.kerb === 'raised' || t.kerb === 'rolled') return true;
  if (t.barrier !== 'kerb' && !t.kerb && !t['kerb:height']) return false;
  const height = String(t['kerb:height'] ?? t.height ?? '').trim();
  const metres = parseFloat(height) / (height.endsWith('mm') ? 1000 : height.endsWith('cm') ? 100 : 1);
  return metres > 0.02;
}
function wheelchairBarrier(t) {
  if (t.wheelchair === 'no' || t.wheelchair === 'limited' || t.highway === 'steps' ||
      wheelBarrier.has(t.barrier) || raisedKerb(t) || tooRough.has(t.smoothness) || unsafeWheel.has(t.surface))
    return true;
  const width = parseFloat(t['maxwidth:physical'] ?? t.width);
  if (Number.isFinite(width) && width < 0.9) return true;
  const value = String(t.incline ?? '').trim(), n = Math.abs(parseFloat(value));
  return (value.endsWith('°') ? 100 * Math.tan(n * Math.PI / 180) : n) > 5;
}

function pedalDirection(t) {
  if (t.highway === 'steps' || t.highway === 'construction' || t.motorroad === 'yes' ||
      restrictedCycle.has(t.bicycle) || t.access === 'private' || t.access === 'customers') return;
  if (!explicitPermission.has(t.bicycle) &&
      (!ordinaryCycle.has(t.highway) || t.access === 'no' || prohibited.has(t.vehicle))) return;
  const one = t['oneway:bicycle'];
  const contraflow = ['cycleway','cycleway:left','cycleway:right','cycleway:both']
    .some(k => /^opposite(?:_|$)/.test(t[k]));
  const dir = one != null ? direction({ oneway:one }) : contraflow ? 0 :
    t.junction === 'roundabout' && t.oneway == null ? 1 : direction(t);
  const forward = dir >= 0 && !restrictedCycle.has(t['bicycle:forward']);
  const back = dir <= 0 && !restrictedCycle.has(t['bicycle:backward']);
  return forward ? back ? 0 : 1 : back ? -1 : undefined;
}

// Undefined excludes a street. Zero means it is usable in both directions.
export function travelDirection(t,mode,avoidTolls = false) {
  if (t.highway === 'construction' || t.highway === 'proposed') return;
  if (mode === 'drive') return driveDirection(t,avoidTolls);
  if (t.highway === 'motorway' || t.highway === 'motorway_link') return;
  if (mode === 'cycle') return pedalDirection(t);
  if (prohibited.has(t.foot) || t.access === 'private' || (t.access === 'no' && t.foot !== 'yes')) return;
  if (mode === 'wheelchair' && (wheelchairBarrier(t) || roadTraffic.has(t.highway))) return;
  return 0;
}

// Compare bicycle trips by estimated time. Protected tracks are faster than
// sharing a busy traffic lane. Distance still measures the actual geometry.
export function cycleSpeed(t) {
  const track = t.highway === 'cycleway' || t.bicycle === 'designated' || t.cycleway === 'track';
  const rough = ['gravel','dirt','ground','unpaved','fine_gravel'].includes(t.surface);
  const kmh = unsafeWheel.has(t.surface) ? 6 : rough ? 9 : track ? 18 :
    t.highway === 'track' ? 12 : roadTraffic.has(t.highway) ? 13 : 16;
  return +t.maxspeed > 0 ? Math.min(+t.maxspeed,kmh) : kmh;
}

export function pathBarriers(features,mode) {
  if (mode !== 'wheelchair' && mode !== 'cycle') return;
  let index;
  for (const f of features) {
    const t = f.tags;
    if (mode === 'wheelchair' && f.kind === 'line' && roadTraffic.has(t.highway) && !t.bridge && !t.tunnel) {
      index ??= new Grid(64);
      for (let i = 1; i < f.p.length; i++) {
        const a = f.p[i-1], b = f.p[i];
        index.add(bounds([a,b]),{ f,a,b });
      }
    }
    if (f.kind !== 'point') continue;
    if (!t.barrier && !t.kerb && !t['kerb:height'] && !t.entrance && t.highway !== 'crossing') continue;
    const blocked = mode === 'wheelchair' ? wheelchairBarrier(t) || prohibited.has(t.foot) :
      restrictedCycle.has(t.bicycle) || ['stile','turnstile','kissing_gate'].includes(t.barrier);
    if (!blocked && !prohibited.has(t.access)) continue;
    index ??= new Grid(64);
    index.add(pad(bounds(f.p),0.02),{ f });
  }
  if (!index) return;
  return (way,a,b) => index.test(bounds([a,b]),g => {
    const f = g.f;
    if (g.a) {
      // Crossing the busy road along the centre of a side street would
      // bypass a raised kerb. Turn along the pavement to a real crossing.
      const t = way.tags;
      if (t.bridge || t.tunnel || t.footway === 'crossing' || t.cycleway === 'crossing') return false;
      const hit = intersection(a,b,g.a,g.b);
      return !!hit && levelAt(way,hit.p) === levelAt(f,hit.p);
    }
    const p = f.p[0];
    if (segDist2(p,a,b) > 0.02**2 || levelAt(f,p) !== levelAt(way,p)) return false;
    // A high kerb prevents crossing the road. It does not obstruct the
    // continuous path along the top of the kerb.
    return !(way.tags.footway === 'sidewalk' && (f.tags.kerb || f.tags['kerb:height'] || f.tags.barrier === 'kerb'));
  });
}

// Sample untagged paths as well as surveyed ramps. A flat pair of endpoints
// can conceal a short hill. Use the deck profile over a cutting or bridge.
export function accessibleGrade(f,a,b,groundAt) {
  const profile = f.structure && (f.stratum || f.structure.path || f.tags.bridge || f.tags.tunnel);
  if (!groundAt && !profile) return true;
  const elevation = p => profile ? structureAt(f.structure,p) : groundAt(...p);
  const span = dist(a,b), count = Math.max(1,Math.ceil(span/6));
  const rise = Math.max(0.02,0.05*span/count+1e-6);
  let previous = elevation(a);
  for (let i = 1; i <= count; i++) {
    const height = elevation(i === count ? b : lerp(a,b,i/count));
    if (!(Math.abs(height-previous) <= rise)) return false;
    previous = height;
  }
  return true;
}
