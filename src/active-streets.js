// Continue both paths past side streets and through signed crossings.
import {
  add, bounds, contains, dist, dist2, dot, hash, hits, inside, intersection, key,
  normal, pad, point, segDist2, sub, unit
} from './math.js';
import { activeStreet, rightOfWay } from './blocks.js';
import { roadWidth } from './traffic-rules.js';

const publicAccess = t => !['private','customers','no'].includes(t.access) && t.foot !== 'no';
export function activePavement(w,f,side) {
  if (!activeStreet(f)) return;
  if (side < 0 || f.tags.bicycle === 'no')
    return { highway:'footway', footway:'sidewalk', surface:'paving_stones', width:'1.9' };
  // A bridge cut can change the way ID. Carry the reference on the two
  // approaches and on the deck, including in a tiny detail window.
  const n = hash(f.source || f.parent || f.id,w.s) >>> 0;
  return { highway:'cycleway', surface:'asphalt', width:'2', foot:'designated', bicycle:'designated',
    segregated:'no', oneway:'no', ref:'C'+(100+n%9000) };
}

export function droppedKerbs(id, centre, road, tangent, crossing, out, detail=17) {
  const v = normal(tangent), factor = dot(crossing,v);
  if (Math.abs(factor) < 0.64) return;
  const reach = roadWidth(road.tags)/(2*factor);
  for (const side of [-1,1]) {
    const p = add(centre,crossing,reach*side);
    out.push(point(id+'/kerb'+side,p,{
      barrier:'kerb', kerb:'lowered', height:'0.01', tactile_paving:'yes', wheelchair:'yes'
    },{ detail, ramp:{ u:tangent, side, host:road.id } }));
  }
}

function guideClear(p, corridors) {
  if (corridors.onLand && !corridors.onLand(p)) return false;
  return !corridors.test(pad(bounds([p]),1),g => {
    if (g.area) return contains(p,g.area) && !g.holes?.some(h => contains(p,h));
    const t = g.f?.tags;
    if (t?.bridge || t?.tunnel) return false;
    const clearance = t?.highway ? Math.max(1.65, g.w - 1) : g.w;
    return segDist2(p,g.a,g.b) < clearance ** 2;
  });
}

export function activeCrossing(w,f,a,b,mark,corridors,out) {
  const u = unit(sub(b,a)), v = normal(u), centre = mark.p[0];
  droppedKerbs(mark.id,centre,f,u,v,out);
  const track = activePavement(w,f,1);
  if (!track?.ref) return;
  const post = add(centre,v,rightOfWay(f)-0.19);
  for (const offset of [5,-5,9,-9]) {
    const p = add(post,u,offset);
    if (!guideClear(p,corridors)) continue;
    out.push(point(mark.id+'/guide',p,{
      tourism:'information', information:'guidepost', bicycle:'yes', ref:track.ref, name:f.tags.name
    },{ detail:17, cycleSign:{ u, host:f.id } }));
    return;
  }
}

// The pavement continues over the mouth of a side road. At a skew junction
// measure along the pavement to each real carriageway edge. The street
// centreline and both kerbs then share exact nodes with the exported path.
const sideStreets = new Set(['residential','living_street','unclassified','tertiary']);
export function junctionKerbs(host,path,box,corridors,out) {
  const zone = pad(box,10), seen = new Set();
  for (let i = 1; i < path.p.length; i++) {
    const a = path.p[i-1], b = path.p[i], along = unit(sub(b,a)), span = bounds([a,b]);
    if (!hits(zone,span)) continue;
    const subview = [Math.max(zone[0],span[0]),Math.max(zone[1],span[1]),
      Math.min(zone[2],span[2]),Math.min(zone[3],span[3])];
    for (const g of corridors.query(subview)) {
      const road = g.f, t = road?.tags;
      if (!sideStreets.has(t?.highway) || t.bridge || t.tunnel || !publicAccess(t) || +t.maxspeed > 50) continue;
      if (road.id === host.id || road.id === host.source) continue;
      const hit = intersection(a,b,g.a,g.b);
      if (!hit || !inside(hit.p,zone)) continue;
      const tangent = unit(sub(g.b,g.a)), sin = Math.abs(dot(along,normal(tangent)));
      if (sin < 0.64) continue;
      const setback = roadWidth(t)/(2*sin) + 0.7;
      if (Math.min(dist2(a,hit.p),dist2(b,hit.p)) < setback**2 || dist(g.a,g.b) < 1) continue;
      const id = path.id+'/side/'+key(hit.p);
      if (seen.has(id)) continue;
      seen.add(id);
      droppedKerbs(id,hit.p,road,tangent,along,out);
    }
  }
}
