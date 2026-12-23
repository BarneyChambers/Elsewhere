import { add, segDist2, centerBox, clamp, dist, dot, hits, key, lerp, normal, pad, sub, unit } from './math.js';
import { levelAt, motorwayConflict, nodeLines } from './topology.js';
import { approaches, direction, driveDirection, destinationAccess, postedSpeed, roadWidth } from './traffic-rules.js';
import { vergeSurvey } from './street-parking.js';
import { structureAt } from './grade.js';

// One polygon-free record per centreline segment, safe to transfer out of
// either world worker. The owner of an exact boundary is its east/south tile.
function clippedLane(a, b, box) {
  let lo = 0,
    hi = 1;
  for (let i = 0; i < 2; i++) {
    const d = b[i] - a[i];
    if (Math.abs(d) < 1e-9) {
      if (a[i] < box[i] || a[i] >= box[i + 2]) return;
      continue;
    }
    const x = (box[i] - a[i]) / d,
      y = (box[i + 2] - a[i]) / d;
    lo = Math.max(lo, Math.min(x, y));
    hi = Math.min(hi, Math.max(x, y));
    if (lo >= hi) return;
  }
  const start = lo === 0 ? a : lerp(a, b, lo),
    end = hi === 1 ? b : lerp(a, b, hi);
  if (dist(start, end) < 0.005) return;
  return [start, end];
}
const roadRanks = {
  motorway: 6,
  trunk: 5,
  primary: 4,
  secondary: 3,
  tertiary: 2,
  motorway_link: 2,
  residential: 1,
  unclassified: 1,
  living_street: 1
};
const roadDefaults = {
  motorway: 110,
  trunk: 90,
  primary: 60,
  secondary: 50,
  tertiary: 40,
  motorway_link: 55,
  living_street: 15
};
const controlledRoad = h => (h === 'motorway' || h === 'motorway_link' ? h : null);
const laneKey = (p, level, walk) => (walk ? 'w' : 'r') + key(p, 100) + (level ? '/' + level : '');

function inboundAt(arms, u) {
  return arms?.find(a => dot(a.u, u) < -0.98)?.timing;
}

// An offset pavement sometimes ends inside a different road at a fork.
// A through path can cross that road. A walker turning around here needs
// the distance to its kerb, even if that lies on the previous clipped edge.
function kerbDistance(roads, a, b) {
  const box = centerBox(b, 10),
    u = unit(sub(a, b));
  let clearance = 0;
  for (const f of roads) {
    if (!hits(f.box, box) || f.tags.bridge || f.tags.tunnel || +f.tags.layer) continue;
    const half = (roadWidth(f.tags) || 6.2) / 2 + 0.52;
    for (let i = 1; i < f.p.length; i++) {
      const p = f.p[i - 1],
        q = f.p[i];
      if (segDist2(b, p, q) >= half * half) continue;
      while (clearance < 18 && segDist2(add(b, u, clearance), p, q) < half * half) clearance += 0.25;
    }
  }
  return clearance;
}

export function streetPatch(features, box) {
  const lanes = [],
    controls = new Map(),
    roads = [],
    paths = [],
    signals = [];
  const near = pad(box, 9);
  let residents = 0,
    survey;
  for (const f of features) {
    const t = f.tags,
      h = t.highway;
    if (!hits(f.box, near)) continue;
    if (t.building && f.kind === 'area') {
      const x = (f.box[0] + f.box[2]) / 2,
        y = (f.box[1] + f.box[3]) / 2;
      if (
        x >= box[0] &&
        y >= box[1] &&
        x < box[2] &&
        y < box[3] &&
        !['garage', 'garages', 'shed', 'hut', 'roof', 'barn'].includes(t.building)
      ) {
        residents +=
          clamp(((f.box[2] - f.box[0]) * (f.box[3] - f.box[1])) / 110, 0.5, 7) *
          clamp(Number(t['building:levels']) || 1, 1, 14);
      }
    }
    if (h === 'traffic_signals' && f.kind === 'point') signals.push(f);
    if (f.kind !== 'line' || !h || ['private', 'customers', 'no', 'destination'].includes(t.access)) continue;
    // Only the public loops at a terminal distributor carry through
    // traffic. Service yards and car-park aisles remain off the network.
    if (driveDirection(t) != null && !destinationAccess(t) &&
        (roadRanks[h] || (h==='service' && f.rotary?.kind==='feeder'))) roads.push(f);
    else if ((h === 'pedestrian' || h === 'footway') && t.foot !== 'no' && !f.boarding) paths.push(f);
  }
  for (const node of signals) {
    const arms = approaches(node, roads);
    for (const p of node.controls || node.p) {
      controls.set(key(p, 100), { id: node.id, arms: arms.filter(a => a.origin === p) });
    }
  }
  function build(lines, walk) {
    if (!lines.length) return;
    for (const f of nodeLines(lines, { limit: box }).lines) {
      const t = f.tags,
        h = t.highway,
        one = walk ? 0 : driveDirection(t);
      const kph = walk ? 5 : clamp(postedSpeed(t,one < 0) || roadDefaults[h] || 30, 5, 140);
      const reverseKph = walk || one ? kph : clamp(postedSpeed(t,true) || roadDefaults[h] || 30, 5, 140);
      const width = walk ? 1.7 : roadWidth(t) || 6.2;
      // A ban in one direction does not move the paint. Only a true
      // single-lane one-way street runs down the geometric centre.
      const single = direction(t) && !(+t.lanes > 1);
      const divided = +t.lanes >= 4 || (+t.lanes === 3 && (t['lanes:forward'] || t['lanes:backward']));
      const offset = walk || single ? 0 : width < 5 ? 0.58 : width * (divided ? 0.32 : 0.235);
      for (let j = 1; j < f.p.length; j++) {
        const pair = clippedLane(f.p[j - 1], f.p[j], box);
        if (!pair) continue;
        const [a, b] = pair,
          la = levelAt(f, a),
          lb = levelAt(f, b);
        const line = { a, b, way: f.id, h, kph, width, offset, one };
        // Number exits on the whole plan. A sector split within a curved
        // segment must never count as an extra turn.
        if (f.circle) {
          line.circle = f.circle.arms.length;
          line.exit = f.circle.arms.findIndex(arm => key(arm.join, 100) === key(b, 100));
        }
        if (kph !== reverseKph) line.reverseKph = reverseKph;
        if (t.name || t.ref) line.name = t.name || t.ref;
        if (walk) line.walk = true;
        if (walk && t.footway === 'sidewalk' && !t.bridge && !t.tunnel && !+t.layer) {
          line.walkStart = kerbDistance(roads, b, a);
          line.walkEnd = kerbDistance(roads, a, b);
        }
        if (t.bridge || t.tunnel) line.deck = t.bridge ? 1 : -1;
        if (la || lb) {
          line.la = la;
          line.lb = lb;
        }
        if (f.structure && (f.stratum || f.structure.path)) {
          line.ya = structureAt(f.structure, a);
          line.yb = structureAt(f.structure, b);
        }
        if (!walk && controls.size) {
          const ca = !la && controls.get(key(a, 100)),
            cb = !lb && controls.get(key(b, 100));
          if (ca) {
            line.start = ca.id;
            line.reverse = inboundAt(ca.arms, unit(sub(a, b)));
          }
          if (cb) {
            line.end = cb.id;
            line.forward = inboundAt(cb.arms, unit(sub(b, a)));
          }
        }
        if (!walk && !line.deck && width >= 5.5 && width < 12 && kph <= 60 && !f.isle && !f.rotary && dist(a, b) > 30) {
          survey ??= vergeSurvey(features, box);
          if (one >= 0) line.fwdBays = survey(line, false);
          if (one <= 0) line.revBays = survey(line, true);
        }
        lanes.push(line);
      }
    }
  }
  build(roads, false);
  build(paths, true);
  return { box, lanes, residents };
}

// Preserve references to surviving edges as the camera moves. A driver can
// reserve a turn across a sector seam and invalidate just that turn on unload.
function updateJunction(node) {
  const links = new Set();
  for (const edge of node.links) links.add(node === edge.from ? edge.to : edge.from);
  node.junction = links.size > 2;
  if (!node.junction) return;
  // At a skew crossing the adjacent inbound lane can stay inside the
  // turning arc long after its centreline has left the junction.
  for (const e of node.links) {
    if (e.to !== node) continue;
    let clearance = 7.5;
    for (const other of node.next) {
      if (other.to === e.from) continue;
      const cosine = -dot(e.u, other.u);
      if (cosine <= 0.2) continue;
      const cotangent = Math.sqrt((1 + cosine) / Math.max(0.0001, 1 - cosine));
      clearance = Math.max(clearance, Math.min(18, 2.8 + (e.offset + 1.65) * cotangent));
    }
    e.clearance = clearance;
  }
}
export class StreetNetwork {
  constructor() {
    this.nodes = new Map();
    this.edges = new Map();
    this.patches = new Map();
    this.version = 0;
  }
  attach(id, patch) {
    this.detach(id);
    const owned = { box: patch.box, residents: patch.residents, edges: [] };
    this.patches.set(id, owned);
    const get = (p, level, walk) => {
      const id = laneKey(p, level, walk);
      let n = this.nodes.get(id);
      if (!n) {
        n = { id, p, next: [], links: new Set() };
        this.nodes.set(id, n);
      }
      return n;
    };
    for (const lane of patch.lanes) {
      const a = get(lane.a, lane.la, lane.walk),
        b = get(lane.b, lane.lb, lane.walk);
      if (a === b) {
        if (!a.links.size) this.nodes.delete(a.id);
        continue;
      }
      const insert = (from, to, rev) => {
        // A geometric overlap in the same direction needs only one lane.
        const id = lane.way + '@' + from.id + '>' + to.id;
        if (this.edges.has(id)) return;
        const u = unit(sub(to.p, from.p));
        const edge = {
          id,
          from,
          to,
          way: lane.way,
          name: lane.name,
          h: lane.h,
          u,
          n: normal(u),
          len: dist(from.p, to.p),
          limit: (rev ? lane.reverseKph ?? lane.kph : lane.kph) / 3.6,
          offset: lane.offset,
          width: lane.width,
          priority: roadRanks[lane.h] || 0,
          walk: !!lane.walk,
          walkStart: rev ? lane.walkEnd : lane.walkStart,
          walkEnd: rev ? lane.walkStart : lane.walkEnd,
          deck: lane.deck,
          one: !!lane.one,
          control: rev ? lane.start : lane.end,
          signal: rev ? lane.reverse : lane.forward,
          bays: (rev ? lane.revBays : lane.fwdBays) || [],
          ya: rev ? lane.yb : lane.ya,
          yb: rev ? lane.ya : lane.yb
        };
        if (lane.circle) {
          edge.circle = lane.circle;
          edge.exit = lane.exit;
        }
        from.next.push(edge);
        from.links.add(edge);
        to.links.add(edge);
        updateJunction(from);
        updateJunction(to);
        this.edges.set(id, edge);
        owned.edges.push(edge);
      };
      if (lane.one >= 0) insert(a, b, false);
      if (lane.one <= 0) insert(b, a, true);
    }
    this.version++;
  }
  detach(id) {
    const patch = this.patches.get(id);
    if (!patch) return;
    for (const edge of patch.edges) {
      this.edges.delete(edge.id);
      const next = edge.from.next;
      next.splice(next.indexOf(edge), 1);
      for (const node of [edge.from, edge.to]) {
        node.links.delete(edge);
        if (!node.links.size) this.nodes.delete(node.id);
        else updateJunction(node);
      }
    }
    this.patches.delete(id);
    this.version++;
  }
  turns(edge) {
    return edge.to.next
      .filter(
        e =>
          e.to !== edge.from &&
          dot(e.u, edge.u) > -0.92 &&
          !motorwayConflict(edge.from.p, edge.to.p, e.to.p, controlledRoad(edge.h), controlledRoad(e.h))
      )
      .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  }
}

// The embedded atlas uses the same 128 m worker boundaries as the game.
// Reuse overlapping tiles on a pan so a car already turning stays on track.
export const trafficTileSize = 128;
export function streetTiles(world, focus, previous = []) {
  const stride = trafficTileSize,
    [x, y] = focus.map(n => Math.floor(n / stride + 0.5));
  const box = centerBox([x * stride, y * stride], stride * 2.5 + 48);
  const features = world.query(box, 19);
  const patches = [];
  for (let i = x - 2; i <= x + 2; i++)
    for (let j = y - 2; j <= y + 2; j++) {
      const id = i + ':' + j;
      const area = centerBox([i * stride, j * stride], stride / 2);
      const clip = pad(area, 48);
      patches.push({
        id,
        patch: previous.includes(id)
          ? null
          : streetPatch(
              features.filter(f => hits(clip, f.box)),
              area
            )
      });
    }
  return patches;
}
