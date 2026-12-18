import { key, dist, dist2, pad, bounds, nearest } from './math.js';
import { levelAt, motorwayConflict, nodeLines, walkConnection } from './topology.js';
import { accessibleGrade, cycleSpeed, pathBarriers, streetMode, travelDirection } from './travel-modes.js';
import { structureAt } from './grade.js';
import { destinationAccess, postedSpeed } from './traffic-rules.js';
import { drivingBook } from './roadbook.js';

export class Heap {
  constructor() {
    this.items = [];
  }
  put(node, score) {
    const heap = this.items,
      item = [node, score];
    let i = heap.length;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (heap[parent][1] <= score) break;
      heap[i] = heap[parent];
      i = parent;
    }
    heap[i] = item;
  }
  pop() {
    const a = this.items,
      out = a[0],
      tail = a.pop();
    if (!a.length) return out[0];
    let i = 0;
    for (;;) {
      const l = 2 * i + 1,
        r = l + 1;
      if (l >= a.length) break;
      const j = r < a.length && a[r][1] < a[l][1] ? r : l;
      if (a[j][1] >= tail[1]) break;
      a[i] = a[j];
      i = j;
    }
    a[i] = tail;
    return out[0];
  }
}
export function roadGraph(features, options = {}) {
  return routingGraph(features,options,false);
}
function routingGraph(features, { mode = 'drive', noded = false, groundAt, avoidTolls = false }, deferGrade) {
  mode = streetMode(mode);
  const accessible = mode === 'wheelchair', cycle = mode === 'cycle', walk = mode === 'walk' || accessible;
  const barriers = pathBarriers(features,mode), platforms = [];
  const factors = cycle ? Object.create(null) : null;
  const usable = features.filter(f => {
    const t = f.tags;
    if (f.kind !== 'line' || !t.highway) return false;
    if (accessible && (f.boarding || f.roadAnchor)) platforms.push(f.p.at(f.boardingEnd ? -1 : 0));
    return travelDirection(t,mode,avoidTolls) != null;
  });
  if ((walk || cycle) && !noded) for (const [i, f] of usable.entries()) usable[i] = walkConnection(f);
  const spacers = (walk || cycle) && !noded ? features.filter(f => f.kind === 'point' && f.tags.barrier === 'kerb') : [];
  const ways = noded ? usable : nodeLines(usable,{ spacers }).lines;
  const nodes = [],
    lookup = new Map(),
    edges = [],
    controlled = new Map(),
    fastEdges = [], localEdges = [];
  let slips = false;
  function idOf(p, f) {
    const level = levelAt(f, p);
    const k = key(p, 100) + (level ? '/' + level : '');
    if (lookup.has(k)) return lookup.get(k);
    const id = nodes.length;
    lookup.set(k, id);
    nodes.push({ id, p, next: [], ...(level && { level }) });
    return id;
  }
  for (const f of ways) {
    const kind = f.tags.highway,
      motorway = kind === 'motorway' || kind === 'motorway_link';
    if (motorway) controlled.set(f.id, kind);
    if (kind === 'motorway_link') slips = true;
    const dir = walk ? 0 : travelDirection(f.tags,mode,avoidTolls);
    const speed = accessible ? 3.6 : walk ? 4.8 : cycle ? cycleSpeed(f.tags) : postedSpeed(f.tags,dir < 0) || 30;
    const reverse = walk || cycle || dir ? speed : postedSpeed(f.tags,true) || 30;
    const limited = mode === 'drive' && destinationAccess(f.tags);
    if (cycle) factors[f.id] = 18 / speed;
    for (let i = 1; i < f.p.length; i++) {
      const from = f.p[i-1], to = f.p[i];
      if (barriers?.(f,from,to) || (accessible && !deferGrade && !accessibleGrade(f,from,to,groundAt))) continue;
      const a = idOf(f.p[dir < 0 ? i : i - 1], f),
        b = idOf(f.p[dir < 0 ? i - 1 : i], f);
      if (a === b) continue;
      const horizontal = dist(nodes[a].p, nodes[b].p);
      const len =
        f.structure && (f.stratum || f.structure.path || ((accessible || cycle) && (f.tags.bridge || f.tags.tunnel)))
          ? Math.hypot(horizontal, structureAt(f.structure, nodes[b].p) - structureAt(f.structure, nodes[a].p))
          : horizontal;
      const one = dir !== 0;
      edges.push({ a, b, metres: len, seconds: (len * 3.6) / speed, oneway: one, way: f.id });
      if (limited) localEdges.push(edges.at(-1));
      if (reverse !== speed) edges.at(-1).reverseSeconds = len * 3.6 / reverse;
      if (f.stratum) edges.at(-1).level = f.stratum.level;
      if (walk && (f.boarding || f.roadAnchor)) {
        // Mainline walks were surveyed from the town towards the train.
        // Urban platforms and bus links start at the boarding point.
        if (f.boardingEnd && i === f.p.length-1) edges.at(-1).boardingEnd = true;
        else if (!f.boardingEnd && i === 1) edges.at(-1).boarding = true;
      }
      if (motorway) fastEdges.push(edges.at(-1));
      if (accessible && deferGrade) {
        // A city-wide search can span thousands of unrelated streets.
        // Sample an edge only when snapping or actually reaching it.
        // The public graph above remains a fully checked plain data set.
        let pass;
        const check = () => pass ??= accessibleGrade(f,from,to,groundAt);
        edges.at(-1).grade = check;
        nodes[a].next.push([b,len,f.id,undefined,check]);
        nodes[b].next.push([a,len,f.id,undefined,check]);
      } else {
        nodes[a].next.push([b, len, f.id]);
        if (!one) nodes[b].next.push(reverse === speed ? [a, len, f.id] : reverseLeg(edges.at(-1),a,len));
      }
    }
  }
  const graph = { nodes, edges };
  if (localEdges.length) graph.localWays = localRoadGroups(localEdges);
  if (cycle || accessible) graph.mode = mode;
  if (cycle) graph.factors = factors;
  if (platforms.length) graph.platforms = platforms;
  if (slips) graph.turns = motorwayTurns(nodes, controlled, fastEdges);
  return graph;
}

// A customer driveway can have several connected branches. A driver
// may reach a destination on one of them without cutting across a
// different private forecourt to reach the next public road.
function localRoadGroups(edges) {
  const parent = new Map(), groups = Object.create(null);
  function root(i) {
    let head = i;
    while (parent.has(head)) head = parent.get(head);
    if (head !== i) parent.set(i,head);
    return head;
  }
  for (const {a,b} of edges) {
    const start = root(a), end = root(b);
    if (start !== end) parent.set(start,end);
  }
  for (const {a,way} of edges) groups[way] = root(a);
  return groups;
}

// The optional sixth arc value is already timed for this direction.
// Retain the compact three-value rows everywhere both limits agree.
function reverseLeg(edge,to,metres,opposite) {
  const leg = [to,metres,edge.way,opposite];
  if (edge.reverseSeconds != null) leg.push(null,edge.reverseSeconds * metres / edge.metres);
  return leg;
}
// The live graph indexes each junction and incoming approach with Maps.
// JSON would silently drop those entries and allow prohibited slip turns.
export function toStreets({ features, bounds, seed, version, generatorId }) {
  const { nodes, edges, turns, localWays } = roadGraph(features, { noded: true });
  const file = { units: 'm', seed, bounds, version, generatorId, nodes, edges };
  if (localWays) file.localWays = localWays;
  if (turns) {
    file.turns = {
      states: turns.states,
      arrivals: Object.fromEntries(Array.from(turns.arrivals, ([at, paths]) => [at, Object.fromEntries(paths)])),
      ways: Object.fromEntries(turns.ways)
    };
  }
  return file;
}
// A physical junction can be approached from either side. Only split
// the search states that have prohibited onward movements. Include the
// adjoining motorway vertices so reversing there cannot bypass the rule.
function motorwayTurns(nodes, controlled, edges) {
  const states = [],
    arrivals = new Map();
  function approach(a, b, way) {
    const from = controlled.get(way),
      node = nodes[b];
    if (from !== 'motorway' && !node.next.some(e => controlled.get(e[2]) === 'motorway')) return;
    const blocked = [];
    for (const [to, , ref] of node.next) {
      if (motorwayConflict(nodes[a].p, node.p, nodes[to].p, from, controlled.get(ref))) blocked.push(to);
    }
    if (!blocked.length) return;
    if (!arrivals.has(b)) arrivals.set(b, new Map());
    arrivals.get(b).set(a, nodes.length + states.length);
    states.push({ at: b, blocked });
  }
  for (const e of edges) {
    approach(e.a, e.b, e.way);
    if (!e.oneway) approach(e.b, e.a, e.way);
  }
  return { states, arrivals, ways: controlled };
}
// Split only the chosen graph segments in a local overlay. The cached graph
// is left intact for other queries and two points on one road stay distinct.
function snapCandidates(graph, p, limit, level) {
  const candidates = [];
  for (const e of graph.edges) {
    if ((e.level ?? 0) !== level) continue;
    const a = graph.nodes[e.a].p,
      b = graph.nodes[e.b].p;
    if (
      Math.max(a[0], b[0]) < p[0] - limit ||
      Math.min(a[0], b[0]) > p[0] + limit ||
      Math.max(a[1], b[1]) < p[1] - limit ||
      Math.min(a[1], b[1]) > p[1] + limit
    )
      continue;
    const q = nearest(p, a, b),
      d = dist2(p, q);
    if (d > limit * limit || (e.grade && !e.grade())) continue;
    // Partial legs on a steep stair or graded road need the same slope
    // correction as a complete edge, even on the ground level.
    const along = dist(a, q),
      plan = dist(a, b);
    const at = plan === e.metres ? along : (along * e.metres) / (plan || 1);
    candidates.push({ e, p: q, d: Math.sqrt(d), at });
    limit = Math.min(limit, Math.sqrt(d) + 28);
  }
  candidates.sort((a, b) => a.d - b.d);
  // A selected passenger pad is an exact walking entrance. A nearby
  // shop driveway is never a substitute when that entrance is isolated.
  const boarding = candidates.find(c => c.d <= 0.05 &&
    ((c.e.boarding && c.at <= 0.05) || (c.e.boardingEnd && c.e.metres - c.at <= 0.05)));
  if (boarding) return [boarding];
  // A platform removed by a gradient or access check cannot borrow a
  // convenient street several metres away, even with a generous map snap.
  if (graph.platforms?.some(q => dist2(q,p) < 0.05**2)) return [];
  // An exact click on a one-way street, track or pavement cannot
  // borrow an adjacent road to evade the signed direction.
  const first = candidates[0];
  if (!first) return [];
  if (graph.indoor || ((graph.mode || first.e.oneway) && first.d <= 0.05))
    limit = Math.min(limit,first.d + 0.02);
  // A neighbouring slip can lie within the normal fallback distance.
  // Never snap an on-carriageway endpoint onto it to evade a turn ban.
  const ways = graph.turns?.ways;
  if (first.d < 1 && ways && (ways instanceof Map ? ways.has(first.e.way) : Object.hasOwn(ways, first.e.way)))
    limit = Math.min(limit, first.d + 0.02);
  const groups = graph.localWays;
  // At a shared entrance the public road wins the tie. Adding the
  // driveway first to the query must never grant drive-through access.
  const local = groups && !candidates.some(c => c.d <= first.d + 0.02 && !Object.hasOwn(groups,c.e.way))
    ? groups[first.e.way] : undefined;
  return candidates.filter(c => c.d <= limit &&
    (!groups || !Object.hasOwn(groups,c.e.way) || groups[c.e.way] === local)).slice(0, 5);
}
function routeBetween(graph, start, end, record) {
  const { nodes, turns } = graph,
    n = nodes.length + (turns?.states.length ?? 0),
    source = n,
    target = n + 1;
  const first = start.e,
    last = end.e;
  const arcs = [],
    incoming = new Map();
  const cost = (e, d) => Math.max(0, e.metres - d);
  // A partial first or last edge still has a direction. At a zero-length
  // snap on the junction itself there is no approach to constrain.
  arcs.push([first.b, cost(first, start.at), first.way, first.a]);
  if (!first.oneway || start.at < 0.0001) arcs.push(reverseLeg(first,first.a,start.at,first.b));
  incoming.set(last.a, [target, end.at, last.way, last.b]);
  if (!last.oneway || cost(last, end.at) < 0.0001)
    incoming.set(last.b, reverseLeg(last,target,cost(last,end.at),last.a));
  if (first === last && (!first.oneway || start.at <= end.at))
    arcs.push(start.at > end.at ? reverseLeg(first,target,start.at-end.at) : [target,end.at-start.at,first.way]);
  const vertex = i => (i < nodes.length ? i : turns.states[i - nodes.length].at);
  const at = i => (i === source ? start.p : i === target ? end.p : nodes[vertex(i)].p);
  const best = new Float64Array(n + 2).fill(Infinity),
    parent = new Int32Array(n + 2).fill(-1);
  // Normalise bicycle time to metres at the fastest speed. A straight
  // line is still a lower bound. Keep the actual length for partial legs.
  const travelled = graph.factors ? new Float64Array(n+2) : best;
  const closed = new Uint8Array(n + 2),
    open = new Heap(),
    way = [];
  let reverseTime;
  const groups = graph.localWays;
  function visit(a, [b, len, id, opposite, check, seconds]) {
    if (groups && Object.hasOwn(groups,id) && groups[id] !== groups[first.way] && groups[id] !== groups[last.way]) return;
    if (turns && len > 0.0001) {
      if (
        a >= nodes.length &&
        a !== source &&
        turns.states[a - nodes.length].blocked.includes(b === target ? opposite : b)
      )
        return;
      if (b !== target) {
        const from = a === source ? opposite : vertex(a);
        const arrivals = turns.arrivals;
        const state = arrivals instanceof Map ? arrivals.get(b)?.get(from) : arrivals[b]?.[from];
        b = state ?? b;
      }
    }
    const next = best[a] + len * (graph.factors?.[id] ?? 1);
    if (closed[b] || best[b] <= next || (check && !check())) return;
    parent[b] = a;
    if (seconds != null) (reverseTime ??= new Map()).set(b,seconds);
    else reverseTime?.delete(b);
    if (len > 0.0001) way[b] = id;
    else way[b] = null;
    best[b] = next;
    if (graph.factors) travelled[b] = travelled[a] + len;
    open.put(b, next + dist(at(b), end.p));
  }
  best[source] = 0;
  open.put(source, dist(start.p, end.p));
  while (open.items.length) {
    const a = open.pop();
    if (closed[a]) continue;
    closed[a] = 1;
    if (a === target) {
      const path = [],
        ways = [],
        sections = graph.indoor || record ? [] : null,
        distances = new Map();
      let seconds = 0;
      for (let i = a; i !== -1; i = parent[i]) {
        const q = at(i);
        if (!path.length || dist2(q, path.at(-1)) > 1e-10) path.push(q);
        if (way[i]) {
          if (way[i] !== ways.at(-1)) ways.push(way[i]);
          if (reverseTime?.has(i)) seconds += reverseTime.get(i);
          else distances.set(way[i], (distances.get(way[i]) || 0) + travelled[i] - travelled[parent[i]]);
          // Retain both ends of a vertical lift even when the ordinary
          // map trace correctly collapses their identical coordinates.
          if (sections) sections.push({ way: way[i], a: at(parent[i]), b: q, metres: travelled[i] - travelled[parent[i]] });
        }
      }
      // A snap can begin or end mid-edge. Charge only the distance
      // actually traversed, at the speed of that direction and mode.
      for (const e of graph.edges) {
        if (!distances.size) break;
        if (!distances.has(e.way)) continue;
        seconds += (distances.get(e.way) * e.seconds) / e.metres;
        distances.delete(e.way);
      }
      return { p: path.reverse(), ways: ways.reverse(), metres: travelled[a], seconds, snap: [start.d, end.d],
        ...(sections && { sections: sections.reverse() }) };
    }
    const v = a === source ? a : vertex(a);
    if (incoming.has(v)) visit(a, incoming.get(v));
    for (const edge of a === source ? arcs : nodes[v].next) visit(a, edge);
  }
  return null;
}
export function pathfind(graph, start, end, { maxSnap = 650, startLevel = 0, endLevel = 0, sections = false } = {}) {
  if (![start, end].every(p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)))
    throw new TypeError('Two finite points are required');
  if (!Number.isFinite(maxSnap) || maxSnap < 0) throw new RangeError('Expected a finite snap distance in metres');
  const a = snapCandidates(graph, start, maxSnap, startLevel),
    b = snapCandidates(graph, end, maxSnap, endLevel);
  const options = [];
  for (const x of a) for (const y of b) options.push([x, y, x.d + y.d]);
  // Try a secondary street only if the nearest one is disconnected.
  for (const [x, y] of options.sort((l, r) => l[2] - r[2]).slice(0, 8)) {
    const found = routeBetween(graph, x, y, sections);
    if (found) return found;
  }
  return null;
}
export function route(
  world,
  start,
  end,
  { mode = 'drive', buffer = 1300, maxSnap = 650, startLevel = 0, endLevel = 0, avoidTolls = false, roadbook = false } = {}
) {
  if (!Number.isFinite(buffer) || buffer <= 0) throw new RangeError('Expected a positive search buffer');
  mode = streetMode(mode);
  const groundAt = mode === 'wheelchair' && world.groundAt ? world.groundAt.bind(world) : undefined;
  const activeTravel = mode === 'wheelchair' || mode === 'cycle';
  const sections = mode === 'drive' && roadbook;
  for (const margin of [buffer, Math.min(4200, buffer * 2.35)]) {
    const b = pad(bounds([start, end]), margin);
    const features = world.query(b, 13, {
      roadsOnly: true, accessPoints: [start, end], walkAccess: mode !== 'drive', activeTravel
    });
    const graph = routingGraph(features,{mode,groundAt,avoidTolls},true);
    const result = pathfind(graph, start, end, { maxSnap, startLevel, endLevel, sections });
    if (result && sections) {
      result.roadbook = drivingBook(world,features,result.sections);
      delete result.sections;
    }
    if (result) return result;
    if (margin >= 4200) break;
  }
  return null;
}
