import { add, bounds, dist, key, lerp, normal, rectangle, sub, unit } from './math.js';
import { Heap, roadGraph } from './path.js';
import { clearOfCorridors, corridorIndex, rightOfWay } from './blocks.js';
import { shoreMarginAt } from './geography.js';
import { passHeight } from './relief.js';
import { sheets } from './terrain.js';
import { booleanRings, ringExterior } from './geometry.js';

const lane = { highway: 'service', service: 'alley', surface: 'paving_stones', maxspeed: '10' };

// Only ordinary subdivision cuts. A reserved verge, station walk, landing
// or pier has its own access contract even where its ends meet two roads.
function passage(f) {
  const t = f.tags;
  return (
    f.kind === 'line' && !f.reserved && f.tier === 3 && /\/(s|walk)(?:_shore\d+)?$/.test(f.id) &&
    t.highway === 'footway' && t.surface === 'paving_stones' &&
    Object.keys(t).every(k => k === 'highway' || k === 'surface')
  );
}

function clearLane(w, a, b, obstacles) {
  const width = rightOfWay({ tags: lane }),
    len = dist(a, b),
    u = unit(sub(b, a)),
    v = normal(u),
    strip = rectangle(lerp(a, b, 0.5), u, len, 2 * width),
    box = bounds(strip);
  if (!clearOfCorridors(strip, box, obstacles)) return false;
  const n = Math.ceil(len / 4);
  let last;
  for (let i = 0; i <= n; i++) {
    const p = lerp(a, b, i / n);
    if (shoreMarginAt(w, p) < 0.00033 || shoreMarginAt(w, add(p, v, width)) <= 0 ||
        shoreMarginAt(w, add(p, v, -width)) <= 0) return false;
    const h = passHeight(w, p, true, true);
    if (h < 0 || (i && Math.abs(h - last) * n > len * 0.15)) return false;
    last = h;
  }
  const water = sheets(w, box, 14, 'sea');
  return !water.length || !booleanRings([strip], water.map(ringExterior), 'intersect').length;
}

// Charge only for opening new pavement and trace back from real streets.
// Look for physical gaps here. balanceStreetEnds checks the direction of
// one-way streets on the resulting network before it opens to traffic.
function neededLinks({ nodes, edges }, cuts, targets, quays, start, blocked) {
  const adjacent = nodes.map(() => []),
    distance = nodes.map(() => Infinity),
    back = [],
    queue = new Heap();
  for (const e of edges) {
    if (blocked.has(e) || quays.has(e.way)) continue;
    adjacent[e.a].push(e);
    adjacent[e.b].push(e);
  }
  distance[start] = 0;
  queue.put(start, 0);
  while (queue.items.length) {
    const i = queue.pop();
    for (const e of adjacent[i]) {
      const j = e.a === i ? e.b : e.a;
      const d = distance[i] + (cuts.has(e.way) ? e.metres : 0);
      if (d >= distance[j]) continue;
      distance[j] = d;
      back[j] = e;
      queue.put(j, d);
    }
  }
  const used = new Set();
  for (const { a, way } of edges) {
    if (!targets.has(way) || !back[a] || distance[a] === 0) continue;
    let i = a;
    while (back[i] && !used.has(back[i])) {
      const e = back[i];
      used.add(e);
      i = e.a === i ? e.b : e.a;
    }
  }
  return used;
}

// The trial graph splits a cut at every junction. Keep the original path
// past the last street, including foot traffic continuing to a landing.
function sections(f, edges, nodes, used) {
  if (!edges?.some(e => used.has(e))) return [f];
  const parts = [];
  for (const e of edges) {
    const open = used.has(e);
    let part = parts.at(-1);
    if (!part || (part.tags.highway === 'service') !== open) {
      const id = parts.length ? f.id + '/part' + parts.length : f.id;
      part = { ...f, id, p: [nodes[e.a].p], tags: open ? { ...lane } : f.tags };
      parts.push(part);
    }
    part.p.push(nodes[e.b].p);
  }
  for (const part of parts) part.box = bounds(part.p);
  return parts;
}

// Shore clipping can leave a street reachable only through a pedestrian
// passage. Restore service before lot setbacks and turning heads are set.
export function connectHarbourStreets(w, roads, retained, waters) {
  const cuts = new Map(roads.plan.filter(passage).map(f => [f.id, []]));
  const quays = new Set(roads.shore
    .filter(f => f.tags.highway === 'tertiary' && f.id.includes('/waterfront/promenade'))
    .map(f => f.id));
  if (!cuts.size && !quays.size) return;
  const targets = new Set(roads.plan.filter(f => !cuts.has(f.id)).map(f => f.id));
  const trial = roads.plan.map(f => cuts.has(f.id) ? { ...f, tags: lane } : f);
  const graph = roadGraph([...trial, ...retained]), { nodes, edges } = graph;
  const root = edges.find(e => e.way.includes('/harbour/'));
  if (!root) return;
  const contacts = new Set();
  for (const e of edges) {
    if (cuts.has(e.way)) cuts.get(e.way).push(e);
    else if (!quays.has(e.way)) contacts.add(e.a).add(e.b);
  }
  // A separate seafront with only walking links can stay a named promenade.
  for (const e of edges) if (contacts.has(e.a) || contacts.has(e.b)) quays.delete(e.way);

  // Survey only the selected sections. On a blocked verge, retry the
  // search without that section before opening any part of the route.
  const blocked = new Set(), safe = new Set();
  let obstacles, used;
  for (;;) {
    used = neededLinks(graph, cuts, targets, quays, root.a, blocked);
    const before = blocked.size;
    for (const e of used) {
      if (!cuts.has(e.way) || safe.has(e)) continue;
      obstacles ??= corridorIndex([
        ...waters, ...retained.filter(f => f.tags.railway === 'rail' && !f.tags.bridge && !f.tags.tunnel)
      ], bounds(nodes.map(n => n.p)));
      if (clearLane(w, nodes[e.a].p, nodes[e.b].p, obstacles)) safe.add(e);
      else blocked.add(e);
    }
    if (blocked.size === before) break;
  }
  const through = new Set();
  for (const e of used) if (cuts.has(e.way)) {
    through.add(key(nodes[e.a].p, 100)).add(key(nodes[e.b].p, 100));
  }
  if (through.size) {
    roads.plan = roads.plan.flatMap(f => {
      if (f.turningHead && through.has(key(f.turningHead, 100))) {
        f = { ...f };
        delete f.turningHead;
      }
      return sections(f, cuts.get(f.id), nodes, used);
    });
  }
  // The waterfront cache also feeds other planning passes. Change only
  // the final plan and its local approaches, never the cached originals.
  if (!quays.size) return;
  roads.shore = roads.shore.map(f => {
    if (!quays.has(f.id)) return f;
    const tags = { highway: 'footway', name: f.tags.name, surface: f.tags.surface };
    const walk = { ...f, tags };
    const j = retained.indexOf(f);
    if (j !== -1) retained[j] = walk;
    return walk;
  });
}
