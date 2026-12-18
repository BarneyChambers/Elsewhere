// Resolve passenger stops on complete service geometry before consulting
// the street crop. Multiple named services can share one physical approach.
import {
  add, bounds, centerBox, dist, dist2, dot, hits, key, length, lerp, line, nearest, normal,
  point, rectangle, segDist2, sub, unit
} from './math.js';
import { nodeLines } from './topology.js';
import { roadGraph } from './path.js';
import { roadWidth } from './traffic-rules.js';
import { clearOfCorridors, corridorIndex } from './blocks.js';
import { gentleWalk, stationSite } from './detail.js';

export const railReach = 232;

// Through lines keep their stops on actual track vertices. A stop number
// counts samples of the original alignment, not consecutive stations.
const serviceBooks = new WeakMap();
function passengerRail(f) {
  const t = f.tags;
  return !['private','no'].includes(t.access) && t.passenger !== 'no' &&
    t.usage !== 'freight' && !['siding','yard','spur'].includes(t.service);
}
export function railwayServices(model) {
  if (serviceBooks.has(model)) return serviceBooks.get(model);
  const services = [];
  for (const f of model.network) {
    if (f.kind !== 'line' || !['rail','subway'].includes(f.tags.railway) || !passengerRail(f)) continue;
    const stops = [];
    if (f.tags.usage === 'main' && f.from && f.to) {
      const names = f.terminalNames;
      stops.push({ id: f.from + '/station', p: f.p[0], name: names?.[0] ?? f.from, at: 0 });
      stops.push({ id: f.to + '/station', p: f.p.at(-1), name: names?.[1] ?? f.to, at: length(f.p) });
    } else if (f.tags.usage === 'branch') {
      // Coastal cuts can separate two dead ends. Only sell the trip if
      // this one piece of track reaches a public halt at both ends.
      for (const p of [f.p[0],f.p.at(-1)]) {
        const s = model.network.find(s => s.tags.railway === 'station' &&
          passengerRail(s) && dist2(s.p[0],p) < 0.01);
        if (s) stops.push({ id: s.id, p, name: s.tags.name, at: stops.length ? length(f.p) : 0 });
      }
      if (stops[0]?.id === stops[1]?.id) continue;
    } else if (model.stops) {
      const sites = new Map();
      for (const s of model.stops)
        if (passengerRail(s) && s.id.startsWith(f.id + '/stop')) sites.set(key(s.p[0]), s);
      let at = 0;
      for (let i = 0; i < f.p.length; i++) {
        const p = f.p[i];
        if (i) at += dist(p, f.p[i-1]);
        const s = sites.get(key(p));
        if (s) {
          stops.push({ id: s.id, p, name: s.tags.name, at });
          sites.delete(key(p));
        }
      }
    }
    if (stops.length > 1)
      services.push({ id: f.id, ref: f.tags.ref, name: f.tags.name, mode: f.tags.railway, stops });
  }
  serviceBooks.set(model, services);
  return services;
}

export function railCalls(services, station) {
  const calls = [];
  for (const service of services) {
    const i = service.stops.findIndex(s => s.id === station);
    if (i < 0) continue;
    for (const sign of [-1,1]) {
      const next = service.stops[i+sign];
      if (!next) continue;
      const end = service.stops.at(sign < 0 ? 0 : -1);
      calls.push({ line: service.id, ref: service.ref, sign, next: next.id, destination: end.id, direction: end.name });
    }
  }
  return calls;
}

// Arrivals at a terminus use its sole return face. At a through station
// determine the face first, then check whether its approach is available.
export function servicePlatform(platforms, line, sign, arrival = false) {
  const serves = (p, direction) => p.calls.some(c => c.line === line && (!direction || c.sign === direction));
  const exact = platforms.find(p => serves(p, sign));
  if (exact || !arrival) return exact;
  const shared = platforms.filter(p => serves(p));
  if (shared.length === 1) return shared[0];
}

// One record drives the station search result, the individual boarding
// signs and the departures panel. A two-way local halt stays a halt even
// though its neighbouring headlands are separate branch services.
export function stationRecord(stop, services) {
  const id = stop.id, calls = railCalls(services,id);
  const layout = id.endsWith('/halt') ? 'halt' : new Set(calls.map(c => c.line)).size > 1
    ? 'interchange' : calls.length === 2 ? 'through' : 'terminus';
  const record = { id, layout, calls, platforms: [] };
  if (!passengerRail(stop)) record.blocked = 'restricted station';
  else if (!calls.length) record.blocked = 'no passenger service';
  return record;
}

function boardingFace(record, name, face, calls, wheelchair) {
  const { id, layout, platforms } = record;
  const { p, u, size } = face;
  const number = String(platforms.length + 1), suffix = platforms.length ? number : '';
  const platform = id+'/platform'+suffix, access = id+'/access'+suffix;
  const railStop = { id, layout, number, calls, u, size, access };
  platforms.push({ id: platform, p, access, number, calls, wheelchair });
  const verge = add(p,normal(u),-1.5);
  return [
    point(platform,p,{ railway:'platform', public_transport:'platform', train:'yes',
      name, local_ref:number, wheelchair }, { railStop }),
    line(platform+'/edge',[add(verge,u,-size/2),add(verge,u,size/2)],
      { railway:'platform_edge', tactile_paving:'yes', ref:number, width:'0.38' }, { railStop })
  ];
}

// Ordinary towns choose their public street before developing the plots.
// Fit the shelter to the remaining land between that street and the tracks.
// At a bend, also try a face perpendicular to the platform setback.
export function townPlatforms(w, record, name, stop, roads, water, extra) {
  const reach = centerBox(stop,40);
  const corridors = corridorIndex([...water,...roads.filter(f => f.turningHead)],reach);
  const site = stationSite(w,reach,[...roads,...extra],corridors,[],true);
  const services = new Set(record.calls.map(c => c.line));
  const tracks = roads.filter(f => services.has(f.id) && hits(reach,f.box));
  const sizes = record.layout === 'halt' ? [6] : record.layout === 'interchange' ? [14,10,8,6] : [10,8,6];
  return path => {
    const p = path.at(-1), axes = [];
    for (const f of tracks) for (let i = 1; i < f.p.length; i++) {
      const a = f.p[i-1], b = f.p[i];
      if (segDist2(p,a,b) > 8**2) continue;
      const u = unit(sub(b,a));
      axes.push(dot(sub(p,a),normal(u)) < 0 ? [-u[0],-u[1]] : u);
    }
    if (!axes.length) return;
    const v = unit(sub(p,stop));
    axes.push([v[1],-v[0]]);
    for (const size of sizes) for (const u of axes) {
      const area = rectangle(p,u,size+0.25,3.24);
      if (!site.clear(area) || !clearOfCorridors(area,bounds(area),site.paths)) continue;
      const wheelchair = gentleWalk(w,path,0.05) ? 'yes' : 'limited';
      return boardingFace(record,name,{ p, u, size },record.calls,wheelchair);
    }
  };
}

// A gate on an isolated lane is no better than a gate into a yard. Retain
// public components which continue out of the station block. Use the same
// split roads and bridge exclusions as the walking graph.
const stationStreets = new Set(['primary','secondary','tertiary','residential','unclassified','living_street']);
function stationVerges(roads, centre, reach) {
  const candidates = roads.filter(f => hits(f.box, reach) && stationStreets.has(f.tags.highway) &&
    !['private','customers','no'].includes(f.tags.access) && !f.tags.tunnel && !f.tags.bridge &&
    f.tags.foot !== 'no' && !f.site);
  const { lines } = nodeLines(candidates, { limit: reach });
  const { nodes } = roadGraph(lines, { mode: 'walk', noded: true });
  const streets = new Map(lines.map(f => [f.id, f]));
  const seen = new Set(), verges = [];
  for (const root of nodes) {
    if (seen.has(root)) continue;
    const queue = new Set([root]), edges = [];
    for (const n of queue) {
      seen.add(n);
      for (const [id, metres, way] of n.next) {
        const m = nodes[id];
        if (seen.has(m)) continue;
        queue.add(m);
        if (metres < 1 || segDist2(centre, n.p, m.p) > railReach ** 2) continue;
        const street = streets.get(way);
        edges.push({ a: n.p, b: m.p, edge: roadWidth(street.tags) / 2, bulb: street.turningHead });
      }
    }
    const box = bounds([...queue].map(n => n.p));
    if (Math.hypot(box[2]-box[0],box[3]-box[1]) >= 160) verges.push(...edges);
  }
  return verges;
}

// Put the waiting area on a straight, at-grade part of the service, clear
// of crossings and of the adjoining track even at an oblique junction.
function boardingSites(roads, centre, services, site) {
  const lines = new Set(services.map(l => l.id));
  const candidates = [];
  for (const f of roads) {
    if (f.tags.railway !== 'rail' || f.tags.tunnel || f.tags.bridge) continue;
    if (!lines.has(f.parent || (f.source || f.id).split(':')[0]) &&
        !f.railwayLines?.some(l => lines.has(l.id))) continue;
    for (let i = 1; i < f.p.length; i++) {
      const a = f.p[i-1], b = f.p[i];
      if (segDist2(centre,a,b) > 0.01) continue;
      const axis = unit(sub(b,a)), side = normal(axis), span = dist(a,b);
      const at = dist(nearest(centre,a,b),a);
      for (const offset of [8,13,18,23,29,37,47,59,74,91,112,138,159]) for (const step of [-offset,offset]) {
        const d = at + step;
        if (d < 5 || span - d < 5) continue;
        for (const sign of [1,-1]) {
          const u = [axis[0]*sign,axis[1]*sign], p = add(add(a,axis,d),side,5*sign);
          for (const size of [24,14,8]) {
            if (Math.min(d,span-d) < size/2 + 0.5) continue;
            const area = rectangle(p,u,size+0.6,3.5);
            if (!site.clear(area) || !clearOfCorridors(area,bounds(area),site.paths)) continue;
            candidates.push({ u, p, sign, size, cost: offset*0.45 + (24-size)*0.55 });
            break;
          }
        }
      }
    }
  }
  return candidates;
}

function boardingWalk(w, centre, locations, verges, site) {
  const options = [];
  for (const location of locations) {
    const { p, u, cost } = location;
    for (const { a, b, edge, bulb } of verges) {
      const foot = nearest(p,a,b);
      // The last street segment can end in a 15 m turning circle. Keep
      // paving outside the full bulb and node the graph at its centre.
      const turn = bulb && dist2(bulb,foot) < 8.2**2 && segDist2(bulb,a,b) < 0.001;
      const anchor = turn ? bulb : foot, radius = turn ? 8.2 : edge;
      const span = dist(p,anchor);
      if (span < radius+1.2 || dist2(centre,anchor) > railReach**2 || dot(sub(anchor,p),normal(u)) < -1) continue;
      const kerb = add(anchor,unit(sub(p,anchor)),radius+0.95);
      options.push({ location, anchor, kerb, score: cost+span });
    }
  }
  options.sort((a,b) => a.score - b.score || a.anchor[0] - b.anchor[0] || a.anchor[1] - b.anchor[1]);
  for (const { location, anchor, kerb, score } of options) {
    const { p } = location;
    const walk = [p,kerb];
    const clear = rectangle(lerp(p,kerb,0.5),unit(sub(kerb,p)),dist(p,kerb),1.65);
    if (!site.clear(clear) || !gentleWalk(w,[...walk,anchor])) continue;
    return { ...location, anchor, walk, score };
  }
}

export function railBoarding(w, stop, services, roads, corridors, plans) {
  const centre = stop.p[0], parts = [], record = stationRecord(stop,services);
  const { calls, layout } = record;
  const blocked = reason => ({ record: { ...record, blocked: reason }, parts });
  if (record.blocked) return { record, parts };
  const reach = centerBox(centre,railReach+16);
  const verges = stationVerges(roads,centre,reach);
  if (!verges.length) return blocked('no public street');
  const site = stationSite(w,reach,roads,corridors,plans,true);
  const locations = boardingSites(roads,centre,services,site);
  if (!locations.length) return blocked('no clear platform');
  const faces = [1,-1].map(sign => boardingWalk(w,centre,locations.filter(s => s.sign === sign),verges,site))
    .filter(Boolean).sort((a,b) => a.score-b.score);
  if (!faces.length) return blocked('blocked station walk');
  if (layout !== 'through') faces.length = 1;
  for (const face of faces) {
    const { sign, walk, anchor } = face;
    const serving = faces.length === 1 ? calls : calls.filter(c => c.sign === sign);
    const wheelchair = gentleWalk(w,[...walk,anchor],0.05) ? 'yes' : 'limited';
    const [pad,edge] = boardingFace(record,stop.tags.name,face,serving,wheelchair);
    parts.push(
      pad,edge,
      line(pad.railStop.access,walk,{ highway:'footway', surface:'paving_stones', foot:'yes', vehicle:'no', wheelchair },
        { boarding:pad.id, roadAnchor:anchor })
    );
  }
  return { record, parts };
}
