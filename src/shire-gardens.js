import {
  add, area, bounds, centerBox, contains, dist, dist2, dot, hash, hits, intersection, lerp,
  line, normal, pad, point, polygon, rectangle, ringsIntersect, roll, segDist2, sub, unit, Grid
} from './math.js';
import { shireKey, isShire } from './shires.js';

// Keep gates, garden walls and planting on the same legal plot as the
// cottage. The survey has already taken out neighbours, shared easements,
// railways, river banks, verges and the full width of the road.
function shireBoundary(id, a, b, height, hedge, extra) {
  const tags = hedge ? { barrier: 'hedge', genus: 'Crataegus' } :
    { barrier: 'wall', wall: 'dry_stone', material: 'limestone' };
  return line(id, [a, b], { ...tags, [shireKey]: 'english', height: height.toFixed(2) },
    { detail: 16, shire: { kind: 'boundary', ...extra } });
}

export function shireGardens(sites, out) {
  const byId = new Map(out.map(f => [f.id, f]));
  for (const { id, u, origin, plot, test, leftWall, rightWall } of sites) {
    const home = byId.get(id), access = byId.get(id + '/access');
    if (!home || home.split || !access || access.p.length !== 2) continue;
    const v = normal(u), s = hash(id);
    const q = (x, y) => add(add(origin, u, x), v, y);
    const half = dist(plot[0], plot[1]) * 0.5;
    const front = dot(sub(origin, plot[0]), v), end = dot(sub(plot[2], origin), v);
    const rear = dot(sub(test[2], origin), v);
    const tenant = byId.get(id + '/business');
    if (tenant) {
      const shop = tenant.tags.shop, inn = tenant.tags.amenity === 'pub';
      if (front >= 0.73) {
        const w = half - 0.11;
        out.push(polygon(id + '/forecourt', [q(-w, -front), q(w, -front), q(w, 0), q(-w, 0)],
          { 'area:highway': 'footway', surface: 'paving_stones', access: 'customers', [shireKey]: 'english' },
          { detail: 16, shire: { kind: 'forecourt', u } }));
      }
      // Street furniture belongs to the fully surveyed forecourt. Keep
      // the central approach clear even when the path arrives at an angle.
      const streetItem = (kind, x, z, radius, tags) => {
        const p = q(x, -z);
        if (front < z + radius || half < Math.abs(x) + radius || segDist2(p, ...access.p) < (radius + 1.12) ** 2) return;
        out.push(point(id + '/' + kind, p, { ...tags, [shireKey]: 'english' },
          { detail: 17, shire: { kind, u, trade: shop || tenant.tags.amenity } }));
      };
      if (inn) streetItem('callbox', half - 0.99, 1.55, 0.92,
        { amenity: 'telephone', booth: 'yes', 'booth:type': 'K6', colour: 'red' });
      if (shop === 'convenience') streetItem('pillar', half - 0.53, 0.81, 0.41,
        { amenity: 'post_box', post_box: 'pillar', colour: 'red' });
      if (inn || tenant.tags.amenity === 'cafe' || shop === 'bakery') streetItem('board', -2.2, 1.09, 0.52,
        { advertising: 'board', support: 'ground', operator: tenant.tags.name });
      continue;
    }
    // The same gap admits the swinging door, its visitors and the
    // vehicle on a drive. A diagonal easement can need a wider opening.
    const drive = access.tags.highway === 'service';
    const hedge = roll(s, 1) < 0.48;
    const rise = (hedge ? 0.91 : 0.61) + roll(s, 2) * 0.31;
    const margin = hedge ? 0.43 : 0.26;
    const z = -front + margin;
    if (front > 2.42 && half > 2.92) {
      const a = q(-half, z), b = q(half, z);
      const hit = intersection(a, b, ...access.p);
      const axis = unit(sub(access.p[1], access.p[0]));
      const gap = (drive ? 2.05 : 1.47) / Math.max(0.1, Math.abs(dot(axis, v)));
      if (hit && Math.abs(dot(axis, v)) > 0.81) {
        for (const side of [-1, 1]) {
          const at = (hit.t - 0.5) * 2 * half + side * gap;
          if (Math.abs(at) > half - margin - 1.37) continue;
          const from = q(side * (half - margin), z), to = q(at, z);
          const bicycle = !hedge && !drive && side === -1 && front > 2.8 &&
            dist(from, to) >= 3.45 && roll(s, 39) < 0.347;
          out.push(shireBoundary(id + '/gate' + side, from, to, rise, hedge,
            { gate: true, inward: v, ...(bicycle && { bicycle: true }) }));
          // A strip left behind the wall belongs to the household; a
          // usable path remains between the roses and the front porch.
          if (!bicycle && !drive && front > 3.28 && Math.abs(at) > 1.11 && half - Math.abs(at) > 2.04) {
            const centre = lerp(from, to, 0.5);
            const shape = rectangle(add(centre, v, 0.76), u, dist(from, to) - 0.47, 0.81);
            out.push(polygon(id + '/border' + side, shape,
              { landuse: 'flowerbed', [shireKey]: 'english' }, { detail: 17, shire: { kind: 'border' } }));
          }
        }
      }
    }
    if (end - rear < 3.01 || half < 2.7) continue;
    const garden = [q(-half + 0.3, rear + 0.39), q(half - 0.3, rear + 0.39),
      q(half - 0.3, end - 0.31), q(-half + 0.3, end - 0.31)];
    const vegetables = end - rear > 5.3 && roll(s, 4) < 0.58;
    out.push(polygon(id + '/kitchen-garden', garden, {
      leisure: 'garden', access: 'private', 'garden:type': vegetables ? 'kitchen' : 'residential',
      [shireKey]: 'english'
    }, { detail: 16, shire: { kind: vegetables ? 'vegetables' : 'garden' } }));
    if (end - rear >= 4.59 && !vegetables) {
      const p = q((roll(s, 11) - 0.5) * half, 0.54 * end + 0.46 * rear);
      out.push(point(id + '/apple', p, { natural: 'tree', leaf_type: 'broadleaved',
        genus: 'Malus', height: '4.8', [shireKey]: 'english' }, { detail: 16, shire: { kind: 'tree' } }));
    }
    // A useful garden is a small enclosure. Return the hedge down the
    // sides, with a 1.85 m way out past the back stile. A party boundary
    // belongs to the home on its left. Never double two parallel bushes.
    const hand = roll(s, 6) < 0.5 ? -1 : 1, width = half - 0.435, back = end - 0.443;
    const height = 0.951 + roll(s, 8) * 0.483, live = roll(s, 9) < 0.739;
    if (roll(s, 5) < 0.948) {
      out.push(shireBoundary(id + '/croft', q(hand * width, back), q(-hand * (width - 1.85), back),
        height, live));
    }
    for (const side of [-1, 1]) {
      if (side < 0 && leftWall) continue;
      const shared = side > 0 && rightWall;
      const wide = width - 0.5 * dist(test[0], test[1]) > 1.85;
      const start = !wide || shared ? rear + 0.55 : 0.26;
      if (back - start < 1.89) continue;
      const from = q(side * width, start), to = q(side * width, back);
      out.push(shireBoundary(id + '/return' + side, from, to, height * 0.943, live || roll(s, 51 + side) < 0.51));
    }
    if (vegetables && half > 6.94 && end - rear > 8.1) {
      out.push(point(id + '/apple', q(hand * (half - 2.84), rear + 4.27), { natural: 'tree',
        leaf_type: 'broadleaved', genus: 'Malus', height: '5.7', [shireKey]: 'english' },
        { detail: 16, shire: { kind: 'tree' } }));
    }
  }
}

// The ends of a cottage row continue into low banks, field gates and
// mature standards. Work in each actual road bearing. On a narrow corner
// the bank can stop short, leaving room for the next turn or a house.
export function shireMargins(block, sites, setback, fits, out, corridors) {
  const { ps, roads, id, s } = block;
  if (block.A < 975) return;
  const occupied = new Grid(28);
  const reserve = p => {
    const box = bounds(p);
    occupied.add(box, { p, box });
  };
  for (const site of sites) reserve(site.plot);
  for (const f of out) if (f.kind === 'line' && f.id.endsWith('/access')) {
    for (let i = 1; i < f.p.length; i++) {
      const a = f.p[i - 1], b = f.p[i];
      reserve(rectangle(lerp(a, b, 0.5), unit(sub(b, a)), dist(a, b) + 1, f.tags.highway === 'service' ? 4.1 : 2.8));
    }
  }
  const free = p => {
    const box = bounds(p);
    return fits(p, box) && !occupied.test(box, f => hits(f.box, box) && ringsIntersect(f.p, p));
  };
  let hasGate = false;
  for (let i = 0; i < ps.length; i++) {
    const a = ps[i], b = ps[(i + 1) % ps.length], road = roads[i];
    const run = dist(a, b);
    if (run < 16 || road?.tags.railway || road?.reserved || road?.tags.waterway) continue;
    const u = unit(sub(b, a)), v = normal(u);
    const along = road?.tags.highway;
    // The opposite side of a private drive stays open. A shared field
    // boundary without a road needs a single, inward-set return.
    if (!along && (a[0] > b[0] || a[0] === b[0] && a[1] > b[1]) ||
        along && ['motorway', 'motorway_link', 'service'].includes(along)) continue;
    const gap = along ? Math.max(0, setback(road) - (block.roadOffset || 0)) : 0;
    const lineAt = gap + 1.576 + roll(s, i + 871) * 0.76;
    const pointAt = (x, offset = 0) => add(add(a, u, x), v, lineAt + offset);
    const n = Math.ceil(run / 5.32), pitch = run / n;
    const safe = (start, end, depth = 2) =>
      rectangle(pointAt((start + end) * 0.5), u, end - start + 0.92, depth);
    const seed = hash(id + '/bank' + i), live = roll(seed, 41) > 0.192;
    const h = (live ? 1.25 : 0.84) + roll(seed, 42) * 0.377;
    let start;
    function span(lo, hi, suffix) {
      if (hi - lo < 3) return;
      out.push(shireBoundary(id + '/bank' + i + '-' + suffix, pointAt(lo), pointAt(hi), h, live, { field: true }));
      reserve(safe(lo, hi, 1.68));
    }
    for (let j = 0; j <= n; j++) {
      const x = j * pitch, empty = j < n && free(safe(x, x + pitch));
      if (start !== undefined && !empty) {
        const lo = start * pitch + 0.31, hi = x - 0.31, len = hi - lo;
        if (len >= 9.28) {
          const key = seed + j * 211;
          const opening = len >= 28 && (!hasGate || len > 76);
          const axis = lo + (0.32 + roll(key, 5) * 0.36) * len;
          if (opening) {
            const g = pointAt(axis), toe = rectangle(pointAt(axis - 1.88, 2), u, 0.93, 4.863);
            if (along && !hasGate && free(toe)) {
              const posts = [pointAt(axis - 1.88), pointAt(axis + 1.88)];
              out.push(point(id + '/fieldgate', g, { barrier: 'gate', gate: 'farm', material: 'wood',
                access: 'agricultural', width: '3.55', [shireKey]: 'english' },
              { detail: 16, posts, shire: { kind: 'farmgate', u } }));
              hasGate = true;
              reserve(toe);
            }
            span(lo, axis - 1.88, start + 'a');
            span(axis + 1.88, hi, start + 'b');
          } else span(lo, hi, start);
          // Place a broadleaf behind the bank, clear of openings, roofs
          // and the swept width of the footpath.
          if (len > 13 && roll(key, 6) > 0.227) {
            const offset = opening ? lo + 0.173 * len : axis;
            const p = pointAt(offset, 4.17), room = rectangle(p, u, 5.61, 5.61);
            if (free(room)) {
              out.push(point(id + '/standard' + i + '-' + start, p, { natural: 'tree', genus: 'Quercus',
                leaf_type: 'broadleaved', height: String(10 + key % 8), [shireKey]: 'english' },
              { detail: 16, shire: { kind: 'tree' } }));
              reserve(room);
            }
          }
        }
        start = undefined;
      }
      if (empty && start === undefined) start = j;
    }
  }
  // The main plot survey has already set aside every doorstep, apple
  // tree and gate. Use the remaining ground above each flood channel.
  if (corridors?.banks?.length) shireWillows(block, corridors, out, free);
}

// Pollard the sunny banks in groups with open views between them.
// Addresses follow the original stream survey, so moving the query
// edge or adding a house cannot move the other willows along a reach.
function shireWillows(block, corridors, out, free) {
  const box = bounds(block.ps), trunks = [], hedges = [], candidates = [];
  const visit = pad(box, 9);
  for (const g of corridors.query(visit)) {
    const f = g.f;
    if (!f || !hits(visit, g.buffer) || !(f.tags.waterway === 'river' || f.tags.waterway === 'stream') ||
        f.tags.tunnel || f.tags.covered || !(g.w >= 3 && g.w <= 42)) continue;
    const run = dist(g.a, g.b);
    if (run < 1) continue;
    const count = Math.ceil(run / 12), u = unit(sub(g.b, g.a)), v = normal(u);
    const key = hash(f.id + '/' + g.a.join('/') + '/' + g.b.join('/'), block.s);
    for (const sign of [-1, 1]) for (let j = 0; j < count; j++) {
      const n = hash((sign * (j + 1)).toString(), key);
      if (roll(n, 1) > 0.645 * Math.min(1, run / 8)) continue;
      const toe = lerp(g.a, g.b, (j + 0.16 + roll(n, 2) * 0.68) / count);
      const p = add(toe, v, sign * (g.w + 2.56 + roll(n, 3) * 1.92));
      if (!contains(p, block.ps)) continue;
      const root = rectangle(p, u, 5.62, 4.29);
      if (!free(root)) continue;
      candidates.push({ n, p, toWater: [-sign * v[0], -sign * v[1]] });
    }
  }
  if (!candidates.length) return;
  for (const f of out) {
    if (f.tags.natural === 'tree') trunks.push(f.p[0]);
    if (f.shire?.kind === 'boundary') hedges.push(f.p);
  }
  candidates.sort((a, b) => a.n - b.n);
  for (const { n, p, toWater } of candidates) {
    if (trunks.some(q => dist2(p, q) < 9.25 ** 2) ||
        hedges.some(([a, b]) => segDist2(p, a, b) < 1.75 ** 2)) continue;
    trunks.push(p);
    out.push(point(block.id + '/willow/' + n.toString(36), p, {
      natural: 'tree', genus: 'Salix', leaf_type: 'broadleaved',
      height: String(6 + Math.floor(roll(n, 4) * 5)), [shireKey]: 'english'
    }, { detail: 16, shire: { kind: 'tree', toWater } }));
  }
}

// An open green with one footpath ending just short of the pump. A
// mapped landmark and a mature oak provide directions even in a hamlet.
export function shireGreen(b, town, ring, sides, clear, roadAt, out) {
  const { c, id, s } = b;
  const clearPoint = (p, r) => contains(p, ring) &&
    ring.every((q, j) => segDist2(p, q, ring.at(j - 1)) > r * r) && clear(rectangle(p, b.axis, 2 * r, 2 * r));
  if (!clearPoint(c, 2.9)) return;
  // Recheck the split at-grade street. The block edge could have
  // become a bridge between subdivision and the final river survey.
  let gate, goal, u;
  for (const side of sides) {
    const p = lerp(side.a, side.b, 0.5), v = unit(sub(c, p));
    if (dist(c, p) < 10) continue;
    const end = add(c, v, -1.48);
    const street = roadAt(p, end);
    if (!street || street.tags.foot === 'no' || ['no', 'private', 'customers'].includes(street.tags.access)) continue;
    if (!clear([add(p, v, 8), end]) || b.ps.some((a, j) =>
      intersection(a, b.ps.at(j - 1), end, lerp(end, p, 0.99)))) continue;
    gate = p;
    goal = end;
    u = normal(v);
    break;
  }
  if (!gate) return;
  const v = unit(sub(c, gate));
  out.push(line(id + '/walk', [gate, goal],
    { highway: 'footway', surface: 'fine_gravel', [shireKey]: 'english' }, { detail: 16 }));
  out.push(point(id + '/pump', c, {
    man_made: 'water_well', pump: 'manual', name: town.name + ' Village Pump',
    drinking_water: 'no', [shireKey]: 'english'
  }, { detail: 16, shire: { kind: 'pump', u } }));
  for (const side of [-1, 1]) {
    const p = add(c, u, side * (6.4 + roll(s, 612 + side) * 3.8));
    if (!clearPoint(p, 4.1)) continue;
    out.push(point(id + '/oak' + side, p, {
      natural: 'tree', leaf_type: 'broadleaved', genus: 'Quercus', height: side === 1 ? '16' : '13', [shireKey]: 'english'
    }, { detail: 16, shire: { kind: 'tree' } }));
    const seat = add(p, u, -side * 2.94);
    if (clearPoint(seat, 1.6)) out.push(point(id + '/seat' + side, seat,
      { amenity: 'bench', material: 'wood', backrest: 'yes', [shireKey]: 'english' },
      { detail: 17, shire: { kind: 'seat', u: side < 0 ? v : [-v[0], -v[1]] } }));
  }
}

// Work on the original field sides, before clipping. A viewport inside
// a long hedge must always receive the very same ends. Resolve crossing
// tracks against the complete farm reservations, including hidden drives.
export function shireField(f, villages, c) {
  if (!villages.some(t => dist2(t.p, c) <= (t.r + 820) ** 2) || !['meadow', 'farmland', 'orchard'].includes(f.tags.landuse))
    return f;
  const pasture = f.surface === 'common' || (f.tags.landuse !== 'orchard' && roll(hash(f.id), 2) < 0.74);
  const tags = { ...f.tags, [shireKey]: 'english' };
  if (pasture) {
    tags.landuse = 'meadow';
    tags.meadow = 'pasture';
  }
  return { ...f, tags, surface: 'field' };
}

// Work on the parent holdings, not the clipped pieces inside a map
// sheet. A divided field retains one owner of its common hedgerow. The
// public tracks still follow exactly the same outer corners.
export function shireFolds(f) {
  if (f.p.length !== 4 || f.tags.landuse === 'orchard') return [f];
  const result = [];
  function divide(id, p, fences, depth) {
    const s = hash(id), size = area(p);
    if (size < 17300 + roll(s, 21) * 16700 || depth >= 3) {
      const tags = { ...f.tags };
      if (tags.meadow === 'pasture' && roll(s, 3) < 0.27) tags.meadow = 'agricultural';
      if (tags.landuse === 'farmland') tags.crop = roll(s, 17) < 0.45 ? 'barley' : 'wheat';
      result.push(polygon(id, p, tags, { surface: 'field', fences }));
      return;
    }
    if (dist(p[0], p[1]) + dist(p[2], p[3]) < dist(p[1], p[2]) + dist(p[3], p[0])) {
      p = [p[1], p[2], p[3], p[0]];
      fences = [fences[1], fences[2], fences[3], fences[0]];
    }
    const t = 0.37 + roll(s, 5) * 0.26;
    const a = lerp(p[0], p[1], t), b = lerp(p[3], p[2], t + 0.18 * (roll(s, 6) - 0.5));
    const [front, right, back, left] = fences;
    const l = [p[0], a, b, p[3]], r = [a, p[1], p[2], b];
    if (Math.min(area(l), area(r)) < 3050) {
      result.push(polygon(id, p, f.tags, { surface: 'field', fences }));
      return;
    }
    divide(id + 'w', l, [front, true, back, left], depth + 1);
    divide(id + 'e', r, [front, right, back, false], depth + 1);
  }
  divide(f.id, f.p, [true, true, true, true], 0);
  return result;
}

export function shireHedges(fields, towns, clear, box) {
  const out = [];
  for (const f of fields) {
    if (f.surface !== 'field' || !isShire(f) || Math.abs(area(f.p)) < 2300) continue;
    const s = hash(f.id);
    const near = towns.filter(t => hits(f.box, centerBox(t.p, t.r * 1.46 + 8)));
    for (let i = 0; i < f.p.length; i++) {
      if (f.fences?.[i] === false || roll(s, i + 20) < 0.095) continue;
      const a = f.p[i], b = f.p[(i + 1) % f.p.length];
      const length = dist(a, b);
      if (length < 23 || !hits(pad(bounds([a, b]), 2), box)) continue;
      const u = unit(sub(b, a)), v = normal(u);
      const n = Math.ceil(length / 11), gap = Math.floor(roll(s, 101 + i) * n);
      let start, first;
      const hedge = roll(s, 44 + i) < 0.81;
      const height = (hedge ? 1.35 : 0.89) + roll(s, 83 + i) * 0.41;
      const station = j => lerp(a, b, j / n);
      const unclaimed = (p, q) => !near.some(t => segDist2(t.p, p, q) < (t.r * 1.46 + 8) ** 2) && clear([p, q]);
      // Dress some of the existing gaps. Require a full run of hedge on
      // either side, and a clear swing into the pasture. Keep track and
      // footpath gaps completely free, including the two gate posts.
      if (gap >= 2 && gap <= n - 3 && gap % 5 !== 1 && gap % 5 !== 3 && roll(s, i + 720) < 0.53) {
        const p = station(gap + 0.5), posts = [add(p, u, -1.88), add(p, u, 1.88)];
        const toe = add(posts[0], v, 3.88);
        if (contains(toe, f.p) && unclaimed(posts[0], toe) && [-2, -1, 0, 1, 2].every(j =>
            unclaimed(station(gap + j), station(gap + j + 1)))) {
          const id = f.id + '/paddock' + i;
          out.push(shireBoundary(id + '/left', station(gap), posts[0], height, hedge, { field: true }),
            shireBoundary(id + '/right', posts[1], station(gap + 1), height, hedge, { field: true }),
            point(id, p, { barrier: 'gate', gate: 'farm', material: 'wood', access: 'agricultural',
              width: '3.55', [shireKey]: 'english' }, { detail: 16, posts, shire: { kind: 'farmgate', u } }));
        }
      }
      for (let j = 0; j <= n; j++) {
        const p = station(j);
        const open = j < n && j !== gap && unclaimed(p, station(j + 1));
        // Fixed survey stations bound the influence of a driveway
        // further along the same field, outside the query's halo.
        if (start && (!open || j % 5 === 0)) {
          const span = dist(start, p);
          const id = f.id + '/fold' + i + '-' + first + '-' + j;
          if (span >= 15) out.push(shireBoundary(id, start, p, height, hedge, { field: true }));
          // Leave the centre of the paddock for stock. Old standards
          // break the skyline on the sheltered side of the boundary.
          const tree = hash(id, s);
          if (hedge && span > 29 && roll(tree, 3) < 0.39) {
            const root = lerp(start, p, 0.18 + roll(tree, 4) * 0.64);
            const trunk = add(root, v, 1.93);
            if (contains(trunk, f.p) && clear([root, add(root, v, 3.5)]))
              out.push(point(id + '/oak', trunk, { natural: 'tree', leaf_type: 'broadleaved',
                genus: 'Quercus', height: String(11 + tree % 7), [shireKey]: 'english' },
                { detail: 16, shire: { kind: 'tree' } }));
          }
          start = undefined;
        }
        if (open && !start) {
          start = p;
          first = j;
        }
      }
    }
  }
  return out;
}
