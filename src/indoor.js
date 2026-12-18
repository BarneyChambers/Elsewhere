// Walking on a floor and changing floor are different operations. Node
// corridors first, then join only full, surveyed landings. A crossing
// halfway up a flight cannot turn into an accidental mezzanine.
import { add, bounds, centroid, contains, dist, dist2, Grid, intersection, key, length, lerp,
  line, normal, pad, point, segDist2, sub } from './math.js';
import { nodeLines, walkConnection } from './topology.js';
import { pathfind, roadGraph } from './path.js';
import { streetMode, travelDirection } from './travel-modes.js';

const validLanding = stop => stop && Number.isFinite(stop.level) && Number.isFinite(stop.y) &&
  Array.isArray(stop.p) && stop.p.length === 2 && stop.p.every(Number.isFinite);
const floorKey = (level, p) => level + '/' + key(p,100);
const sameLanding = (a,b) => dist2(a,b)<0.01**2;
const indoorLevel = f => f.stratum?.level ?? Number(f.tags.level ?? 0);
const passageSpeed = mode => mode === 'wheelchair' ? 1 : 4/3;

function publicPassage(f, access, closed) {
  const t = f.tags;
  return !closed.has(f.id) && !['no','private','staff','permit'].includes(t.access) &&
    t.locked !== 'yes' && t.indoor !== 'wall' && travelDirection(t,access) != null;
}

function indoorWay(f) {
  const t = f.tags;
  if (f.kind !== 'line' || t.highway === 'elevator' || f.landings || f.stratum?.street ||
      f.isle || f.transit?.kind === 'viaduct') return;
  if (!t.highway && t.indoor !== 'corridor') return;
  if (t.highway === 'steps' && (t.indoor === 'yes' || t.conveying)) return;
  const level = indoorLevel(f);
  if (!Number.isFinite(level)) return;
  if (t.highway && (f.stratum || !level)) return walkConnection(f);
  return walkConnection({ ...f, tags:{ highway:'corridor', ...t }, stratum:{ level } });
}

function passageCuts(a,b,level,{ walls,doors }) {
  const cuts = [];
  for (const d of doors) {
    if (d.level === level && !d.open && segDist2(d.p,a,b)<0.02**2) cuts.push(dist(a,d.p));
  }
  for (const wall of walls) {
    if (level !== wall.level) continue;
    const hit = intersection(a,b,wall.a,wall.b);
    if (hit && (wall.sealed || !doors.some(
      d => d.open && d.level === level && sameLanding(d.p,hit.p)))) cuts.push(dist(a,hit.p));
  }
  return cuts;
}

// A wall can only be crossed through an open door on the same floor.
// A public room may have a surveyed target inside. Its perimeter is
// still a wall, so even a path inside a concave room must stay inside.
function doorwaySurvey(features, access, closed) {
  const walls = new Grid(24), doors = new Grid(24), spacers = [], rooms = [];
  const boundaries = { walls:[],doors:[],privateRooms:[] };
  for (const f of features) {
    const t = f.tags, level = indoorLevel(f);
    if (!Number.isFinite(level)) continue;
    if (f.kind === 'point' && (t.door || t.indoor === 'door' || t.entrance || t.barrier === 'gate')) {
      const p = f.p[0], open = publicPassage(f,access,closed);
      const d = { p,level,open };
      doors.add(pad(f.box,0.02),d);
      boundaries.doors.push(d);
      spacers.push({ p:[p], stratum:{ level } });
    } else if (t.indoor === 'wall' || (f.kind === 'area' && t.indoor === 'room')) {
      const room = t.indoor === 'room';
      const sealed = room && (!['yes','permissive','designated'].includes(t.access) || !publicPassage(f,access,closed));
      if (room && !sealed) rooms.push(f);
      if (sealed) boundaries.privateRooms.push({ p:f.p,level });
      for (let i = f.kind === 'area' ? 0 : 1; i < f.p.length; i++) {
        const a = f.p.at(i-1), b = f.p[i];
        const wall = { a,b,level,sealed };
        walls.add(bounds([a,b]),wall);
        boundaries.walls.push(wall);
      }
    }
  }
  const interiors = [];
  for (const f of rooms) {
    const level = indoorLevel(f), target = f.focus || centroid(f.p);
    if (!contains(target,f.p)) continue;
    for (const door of doors.query(f.box)) {
      if (!door.open || level !== door.level ||
          !f.p.some((p,i)=>segDist2(door.p,f.p.at(i-1),p)<0.01**2)) continue;
      interiors.push(line(f.id,[door.p,target],{ ...f.tags,highway:'corridor' },{
        stratum:{ level },structure:f.structure
      }));
    }
  }
  // Leave both halves of a long passage usable even when the central
  // door is locked. End the centreline just short of each side.
  function passages(f) {
    const level = indoorLevel(f), out = [];
    let p = [f.p[0]];
    function split() {
      if (p.length >= 2) out.push({ ...f,p,box:bounds(p) });
      p = [];
    }
    for (let i = 1; i < f.p.length; i++) {
      const a = f.p[i-1], b = f.p[i], box = bounds([a,b]), span = dist(a,b);
      if (span < 0.01) continue;
      const cuts = passageCuts(a,b,level,{ walls:walls.query(box),doors:doors.query(box) });
      let previous = 0;
      for (const at of cuts.sort((x,y)=>x-y)) {
        if (at-0.05 > previous+0.01) p.push(lerp(a,b,(at-0.05)/span));
        split();
        previous = at+0.05;
        if (previous < span-0.01) p.push(lerp(a,b,previous/span));
      }
      if (previous < span-0.01) p.push(b);
    }
    split();
    return out;
  }
  return { spacers,interiors,passages,boundaries };
}


// Lift landings can coincide in plan. Stair flights require a complete
// centreline between the two surveyed doors, including any winders.
function floorConnections(features, access, closed) {
  const links = [], seen = new Set();
  function connect(f, kind, from, to, path) {
    if (!validLanding(from) || !validLanding(to) || from.level === to.level ||
        !sameLanding(from.p,path[0]) || !sameLanding(to.p,path.at(-1))) return;
    const id = f.id + '/floor/' + from.level + '/' + to.level;
    if (seen.has(id) || closed.has(id)) return;
    const rise = Math.round(Math.abs(to.y - from.y)*1e6)/1e6;
    if (rise < 0.1) return;
    const t = f.tags, steps = +t.step_count;
    const metres = Math.hypot(length(path), rise);
    const seconds = kind === 'lift' ? 12 + rise/2 : kind === 'stairs' ?
      Math.max(metres/0.9, steps/1.6) : metres/0.6;
    const direction = kind === 'escalator' ?
      (t.conveying === 'forward' ? 1 : t.conveying === 'backward' ? -1 : 0) : 0;
    links.push({ id, role:kind, fixture:f.id, code:t.ref || '', name:t.name || '', from, to, p:path,
      metres, seconds, direction, ...(kind==='stairs' && { steps }) });
    seen.add(id);
  }
  for (const f of features) {
    if (!f.landings || !publicPassage(f,access,closed)) continue;
    const t = f.tags, stops = f.landings;
    if (t.highway === 'elevator' && f.kind === 'point') {
      if (access === 'wheelchair' && t.wheelchair !== 'yes') continue;
      for (const [i, a] of stops.entries()) for (const b of stops.slice(i+1))
        if (validLanding(a) && validLanding(b)) connect(f,'lift',a,b,[a.p,b.p]);
    } else if (t.highway === 'steps' && f.kind === 'line' && stops.length === 2) {
      if (access === 'wheelchair') continue;
      const moving = ['forward','backward','reversible','yes'].includes(t.conveying);
      if (!moving && (!Number.isInteger(+t.step_count) || +t.step_count < 1)) continue;
      connect(f,moving ? 'escalator' : 'stairs',stops[0],stops[1],f.p);
    }
  }
  return links;
}

// Derive the same public stops that the 3D lift controls consume. The
// centre of a street shaft is a solid object. Use its surveyed doorway,
// and require a complete transfer to each served concourse or platform.
function publicSurveys(features, access, closed) {
  const byId = new Map(features.map(f=>[f.id,f]));
  const out = features.filter(f=>f.transit?.kind !== 'access');
  const open = f => f && publicPassage(f,access,closed);
  for (const f of features) {
    if (f.transit?.kind === 'lift') {
      const { levels,code,station } = f.transit;
      const shaft = f.p[0], porch = levels.find(l=>!l.level);
      const way = byId.get(station+'/access/'+code);
      const landings = [];
      if (!open(f) || !open(byId.get(station)) || !validLanding(porch)) continue;
      if (open(way) && way.transit?.kind === 'access' && sameLanding(way.p.at(-1),shaft) &&
          sameLanding(way.p[0],way.structure.a)) {
        // Split off the apron. A busy road can forbid a direct crossing
        // while the passenger standing at the lift can still board.
        const centre = add(way.p[0],sub(porch.p,shaft));
        const edge = lerp(porch.p,centre,0.45/dist(porch.p,centre));
        out.push(line(way.id,[centre,edge,porch.p],way.tags));
        landings.push({ ...porch,label:'Street' });
      }
      for (const to of levels) {
        if (!to.level || !validLanding(to)) continue;
        const section = byId.get(f.id+'/'+to.level);
        if (!open(section) || section.transit?.kind !== 'transfer' ||
            !sameLanding(section.p[0],shaft) || !sameLanding(section.p.at(-1),to.p) ||
            section.structure.end !== to.y) continue;
        if (to.level > 0 && !open(byId.get(station+'/deck'))) continue;
        landings.push({ ...to,label:to.level < 0 ? 'Arcade' : 'Platform' });
      }
      if (landings.length >= 2) out.push({ ...f,landings });
    }
    if (f.viewing && f.arrival && f.design) {
      const { lift,deck,base,elevation } = f.viewing;
      const bottom = byId.get(lift+'/0'), top = byId.get(lift+'/1'), floor = byId.get(deck);
      if (!open(f) || !open(bottom) || !open(top) || !open(floor) ||
          bottom.lift !== lift || top.lift !== lift || floor.lift !== lift ||
          !sameLanding(bottom.p[0],f.arrival) || !sameLanding(top.p[0],f.arrival) ||
          floor.structure?.start !== elevation) continue;
      const { centre,axis } = f.design;
      const here = (x,y) => add(add(centre,axis,x),normal(axis),y);
      // The central signal mast, lift walls and perimeter rails are
      // solid. The public gallery runs inside all four parapets.
      const lobby = here(10,4);
      const ring = [lobby,here(10,10),here(-10,10),here(-10,-10),here(10,-10),lobby];
      if (![f.arrival,...ring].every(p=>contains(p,floor.p))) continue;
      const tags = { highway:'corridor',indoor:'corridor',level:'1',wheelchair:'yes' };
      const surface = { stratum:{ level:1 },structure:floor.structure };
      out.push(line(deck+'/lobby',[f.arrival,lobby],tags,surface),line(deck+'/gallery',ring,tags,surface));
      out.push(point(lift,f.arrival,{ ...bottom.tags,name:f.tags.name,level:'0;1' },{
        landings:[{ level:0,p:f.arrival,y:base,label:'Plaza' },{ level:1,p:f.arrival,y:elevation,label:'Deck' }]
      }));
    }
  }
  return out;
}

// Keep this graph ordinary serialisable data. Snapping can only select
// a horizontal edge on the requested floor, never the middle of a lift.
export function indoorGraph(features, { mode = 'walk', groundAt, closed = [] } = {}) {
  mode = streetMode(mode);
  if (mode !== 'walk' && mode !== 'wheelchair') throw new RangeError('A pedestrian mode is required');
  closed = new Set(closed);
  features = publicSurveys(features,mode,closed);
  const { spacers,interiors,passages,boundaries } = doorwaySurvey(features,mode,closed);
  const links = floorConnections(features,mode,closed);
  const ways = [], barriers = [];
  for (const f of features) {
    if (f.kind === 'point') {
      if (f.tags.barrier === 'kerb') spacers.push(f);
      if (!f.tags.entrance && !f.tags.door && f.tags.barrier !== 'gate') barriers.push(f);
      continue;
    }
    const way = indoorWay(f);
    if (!way) continue;
    if (publicPassage(way,mode,closed)) ways.push(way);
    else if (travelDirection(way.tags,mode) == null) barriers.push(way);
  }
  for (const link of links) for (const stop of [link.from,link.to])
    spacers.push({ p:[stop.p],stratum:{ level:stop.level } });
  const paths = nodeLines([...ways,...interiors],{ spacers }).lines.flatMap(passages);
  const graph = roadGraph([...paths,...barriers],{ mode,noded:true,groundAt });
  graph.mode = mode;
  graph.boundaries = boundaries;
  graph.indoor = Object.create(null);
  graph.factors = Object.create(null);
  const nodes = new Map(graph.nodes.map(n=>[floorKey(n.level ?? 0,n.p),n.id]));
  for (const link of links) {
    const { id,from,to,metres,seconds,direction } = link;
    const a = nodes.get(floorKey(from.level,from.p)), b = nodes.get(floorKey(to.level,to.p));
    if (a == null || b == null || a === b) continue;
    graph.indoor[id] = link;
    // Use the same walking-time scale as the horizontal pathfinder,
    // retaining straight-line distance as a lower bound for its heuristic.
    graph.factors[id] = Math.max(dist(from.p,to.p),seconds*passageSpeed(mode))/metres;
    graph.edges.push({ a,b,metres,seconds,oneway:direction !== 0,way:id,level:'transfer' });
    if (direction >= 0) graph.nodes[a].next.push([b,metres,id]);
    if (direction <= 0) graph.nodes[b].next.push([a,metres,id]);
  }
  return graph;
}

export function indoorRoute(graph, start, end, { startLevel = 0, endLevel = 0, maxSnap = 4 } = {}) {
  if (!graph.indoor) throw new TypeError('Expected an indoor graph');
  if (![startLevel,endLevel].every(Number.isFinite)) throw new RangeError('Expected finite floor numbers');
  const trip = pathfind(graph,start,end,{ startLevel,endLevel,maxSnap });
  if (!trip) return null;
  // Selecting a point just behind a closed door cannot borrow the path
  // in front of it, even if it is inside the normal map snap distance.
  for (const [point,snap,level] of [[start,trip.p[0],startLevel],[end,trip.p.at(-1),endLevel]]) {
    if (passageCuts(point,snap,level,graph.boundaries).length ||
        graph.boundaries.privateRooms.some(r=>r.level === level && contains(point,r.p))) return null;
  }
  const legs = [], p = [trip.p[0]];
  const passage = (role,level,q) => {
    const walk = { role,mode:graph.mode,level,p:[q],metres:0,seconds:0,ways:[] };
    legs.push(walk);
    return walk;
  };
  const trace = q => { if (dist2(p.at(-1),q) > 1e-10) p.push(q); };
  let walk = passage('approach',startLevel,p[0]);
  for (const section of trip.sections) {
    const { way,b,metres } = section, link = graph.indoor[way];
    if (link) {
      const transfer = link.from.level === walk.level ? link : {
        ...link, from:link.to,to:link.from,p:link.p.slice().reverse()
      };
      if (transfer.from.level !== walk.level) return null;
      legs.push(transfer);
      transfer.p.forEach(trace);
      walk = passage('passage',transfer.to.level,transfer.to.p);
    } else {
      if (walk.ways.at(-1) !== way) walk.ways.push(way);
      walk.p.push(b);
      trace(b);
      walk.metres += metres;
      walk.seconds = walk.metres/passageSpeed(graph.mode);
    }
  }
  if (walk.level !== endLevel) return null;
  if (legs.length > 1) walk.role = 'exit';
  return { mode:'indoor',access:graph.mode,startLevel,endLevel,legs,p,ways:trip.ways,
    metres:trip.metres,seconds:legs.reduce((sum,leg)=>sum+leg.seconds,0),snap:trip.snap };
}

// Local detailed surveys include doors, rooms and kerbs that are
// deliberately absent from the regional roads-only query.
export function planIndoor(world,start,end,{ mode = 'walk', buffer = 96, closed, ...options } = {}) {
  if (![start,end].every(p=>Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)))
    throw new TypeError('Two finite points are required');
  if (!Number.isFinite(buffer) || buffer <= 0 || buffer > 300)
    throw new RangeError('Expected an indoor search buffer of up to 300 metres');
  if (dist(start,end) > 1200) return null;
  const features = world.query(pad(bounds([start,end]),buffer),18);
  const graph = indoorGraph(features,{ mode,closed,groundAt:world.groundAt?.bind(world) });
  return indoorRoute(graph,start,end,options);
}
