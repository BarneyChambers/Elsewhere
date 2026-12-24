import {
  add, area, bounds, centerBox, contains, dist, dist2, dot, hash, hits, intersection, lerp,
  line, normal, pad, point, polygon, rectangle, roll, segDist2, sub, unit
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
  for (const { id, u, origin, plot, test } of sites) {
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
    const hedge = roll(s, 1) < 0.35;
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
          out.push(shireBoundary(id + '/gate' + side, from, to, rise, hedge, { gate: true, inward: v }));
          // A strip left behind the wall belongs to the household; a
          // usable path remains between the roses and the front porch.
          if (!drive && front > 3.28 && Math.abs(at) > 1.11 && half - Math.abs(at) > 2.04) {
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
    if (end - rear >= 5.8 && !vegetables) {
      const p = q((roll(s, 11) - 0.5) * half, 0.54 * end + 0.46 * rear);
      out.push(point(id + '/apple', p, { natural: 'tree', leaf_type: 'broadleaved',
        genus: 'Malus', height: '4.8', [shireKey]: 'english' }, { detail: 16, shire: { kind: 'tree' } }));
    }
    if (roll(s, 5) < 0.89) {
      // A break for the stile rather than a sealed off back yard.
      const hand = roll(s, 6) < 0.5 ? -1 : 1;
      out.push(shireBoundary(id + '/croft', q(hand * (half - 0.39), end - 0.41),
        q(-hand * (half - 2.23), end - 0.41), 0.93 + roll(s, 8) * 0.45, roll(s, 9) < 0.71));
    }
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
  const pasture = f.tags.landuse !== 'orchard' && roll(hash(f.id), 2) < 0.69;
  const tags = { ...f.tags, [shireKey]: 'english' };
  if (pasture) {
    tags.landuse = 'meadow';
    tags.meadow = 'pasture';
  }
  return { ...f, tags };
}

export function shireHedges(fields, towns, clear, box) {
  const out = [];
  for (const f of fields) {
    if (f.surface !== 'field' || !isShire(f) || Math.abs(area(f.p)) < 2300) continue;
    const s = hash(f.id);
    const near = towns.filter(t => hits(f.box, centerBox(t.p, t.r * 1.46 + 8)));
    for (let i = 0; i < f.p.length; i++) {
      if (roll(s, i + 20) < 0.27) continue;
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
          if (hedge && span > 32 && roll(tree, 3) < 0.179) {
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
