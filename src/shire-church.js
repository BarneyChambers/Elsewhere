import {
  add, contains, cross, dist, dist2, dot, gridHash, intersection, line, normal, point, polygon,
  rectangle, ringsIntersect, roll, segDist2, sub, unit
} from './math.js';

// The church is already on a dry plot. The slightly smaller grass outline
// need not be convex or even contain all four corners of the nave. Require
// both this boundary and the road, water and rail reservations from civic().
function parishSite(grounds, fits) {
  return ps => ps.every(p => contains(p, grounds)) &&
    !grounds.some((a, i) => ps.some((p, j) => intersection(a, grounds.at(i - 1), p, ps.at(j - 1)))) &&
    fits(ps);
}

// Grow each side separately so a narrow frontage need not shorten the
// burial ground behind the chancel. The largest trial is about 60 x 47 m.
function parishClose(s, q, w, h, available) {
  const limits = [w / 2, w / 2, h / 2, h / 2];
  const room = limits.map((a, i) => a + (i < 2 ? 8 : 11) + roll(s, i + 32) * 6);
  const ring = margin => {
    const [l, r, f, b] = limits;
    return [q(-l - margin, -f - margin), q(r + margin, -f - margin),
      q(r + margin, b + margin), q(-l - margin, b + margin)];
  };
  if (!available(ring(0.57))) return;
  for (const step of [3.6, 1.2, 0.4]) {
    for (let pass = 0; pass < 5; pass++) {
      let grown = false;
      for (let j = 0; j < 4; j++) {
        const i = (j + (s & 3)) % 4;
        if (limits[i] + step > room[i]) continue;
        limits[i] += step;
        if (available(ring(0.57))) grown = true;
        else limits[i] -= step;
      }
      if (!grown) break;
    }
  }
  if (Math.min(limits[0] - w / 2, limits[1] - w / 2, limits[2] - h / 2, limits[3] - h / 2) < 2.3)
    return;
  return ring(0);
}

// The lychgate straddles the existing footway. On an oblique approach,
// widen the opening by the sweep of the walk through the shelter. Short
// corners and shallow angles keep an open lawn.
function parishBoundary(block, ring, entry, hall, available, out) {
  const { door, gate } = entry;
  const walk = unit(sub(door, gate));
  const sides = ring.map((a, i) => [a, ring[(i + 1) % 4]]);
  const i = sides.findIndex(([a, b]) => intersection(a, b, door, gate));
  if (i < 0) return;
  const [a, b] = sides[i];
  const p = intersection(a, b, door, gate).p;
  const axis = unit(sub(b, a));
  const sine = Math.abs(cross(axis, walk));
  if (sine < 0.73 || dist(p, door) < 2.9) return;
  const { id, s } = block;
  for (const covered of [true, false]) {
    if (covered && sine < 0.9) continue;
    const half = (1.63 + (covered ? 0.96 : 0.34) * Math.abs(dot(axis, walk))) / sine;
    if (Math.min(dist(a, p), dist(p, b)) < half + 0.87) continue;
    const recess = rectangle(p, axis, 2 * half + 1.01, covered ? 2.68 : 0.86);
    if (!available(recess) || ringsIntersect(recess, hall)) continue;
    const posts = [add(p, axis, -half), add(p, axis, half)];
    const pieces = sides.slice();
    pieces.splice(i, 1, [a, posts[0]], [posts[1], b]);
    // A path near a corner can also graze a return wall.
    if (pieces.some(([l, r]) => Math.min(segDist2(l, gate, door), segDist2(r, gate, door),
      segDist2(door, l, r), segDist2(gate, l, r)) < 1.48 ** 2)) continue;
    const width = 2 * half - (covered ? 0.46 : 0.59);
    const tags = {
      barrier: 'gate', access: 'yes', foot: 'yes', motor_vehicle: 'no', width: width.toFixed(2),
      material: covered ? 'wood' : 'stone'
    };
    if (covered) {
      tags['gate:type'] = 'lychgate';
      tags['roof:material'] = 'stone';
    }
    out.push(point(id + '/lychgate', p, tags, { detail: 16, posts, parish: { kind: 'gate', covered } }));
    for (const [j, edge] of pieces.entries()) {
      // Keep the stones on the two sides of the gate at the same height.
      const side = j > i ? j - 1 : j;
      const hedge = side !== i && (i + 2 === side || side + 2 === i || roll(s, side + 26) < 0.44);
      const height = (hedge ? 1.24 : 0.79) + 0.21 * roll(s, side + 21);
      const tags = hedge
        ? { barrier: 'hedge', genus: 'Crataegus' }
        : { barrier: 'wall', wall: 'dry_stone', material: 'limestone' };
      tags.height = height.toFixed(2);
      out.push(line(id + '/close/' + j, edge, tags, { detail: 16, parish: { kind: 'wall' } }));
    }
    return { ring, p };
  }
}

// Use stable row/column keys. A path, projecting corner or stream that
// takes one grave out of a row cannot renumber any surviving monuments.
export function parishGrounds(block, { c, u, w, h, entry, fits, grounds = block.ps, detail = 19 }, out) {
  const { id, s } = block;
  const v = normal(u);
  const q = (x, z) => add(add(c, u, x), v, z);
  const available = parishSite(grounds, fits);
  const nave = rectangle(c, u, w + 3.04, h + 3.04);
  // Even a church without a mapped approach has a playable front door.
  const { gate, door } = entry || { door: q(0, -h / 2), gate: q(0, -h / 2 - 120) };
  const proposed = entry && parishClose(s, q, w, h, available);
  const close = proposed && parishBoundary(block, proposed, entry, nave, available, detail < 16 ? [] : out);
  if (close) {
    // Export the lychgate as a node on the actual walk. Compact views keep
    // that same line even before the gate symbol appears at street scale.
    const i = out.findIndex(f => f.id === id + '/walk0');
    if (i >= 0) out[i] = { ...out[i], p: [gate, close.p, door] };
  }
  if (detail < 16) return;
  const usable = close ? ps => ps.every(p => contains(p, close.ring)) : available;
  const trees = [];
  const corners = close?.ring || rectangle(c, u, w + 21, h + 24);
  for (let i = 0; i < 4; i++) {
    if (trees.length && roll(s, 91 + i) > 0.69) continue;
    const height = 6.8 + 2.55 * roll(s, 81 + i);
    const radius = height * 0.37;
    const corner = corners[i];
    const dx = i === 0 || i === 3 ? 1 : -1;
    const dz = i < 2 ? 1 : -1;
    for (const [x, z] of [[0, 0], [4, 0], [0, 4], [6, 2], [3, 5]]) {
      const p = add(add(corner, u, dx * (radius + 0.5 + x)), v, dz * (radius + 0.5 + z));
      if (segDist2(p, gate, door) < (radius + 1.35) ** 2 ||
        trees.some(a => dist2(p, a) < 7 ** 2)) continue;
      const crown = rectangle(p, u, 2 * radius, 2 * radius);
      if (ringsIntersect(nave, crown) || !usable(crown)) continue;
      trees.push(p);
      out.push(point(id + '/yew/' + i, p, {
        natural: 'tree', species: 'Taxus baccata', leaf_type: 'needleleaved',
        leaf_cycle: 'evergreen', height: height.toFixed(2)
      }, { detail: 16, parish: { kind: 'yew' } }));
      break;
    }
  }

  if (detail < 17) return;
  // In a pitched church the long axis points from tower to chancel. The
  // headstones face that way, even where the lane turns the church off east.
  const east = u[0] < 0 ? -1 : 1;
  const slots = Math.max(1, Math.floor((w / 2 + 1.2) / 3.36));
  const limit = 32 + Math.floor(roll(s, 78) * 17);
  let graves = 0;
  for (let rank = 0; rank < 5; rank++) {
    for (const side of [-1, 1]) {
      const row = (rank + 1) * side;
      for (let col = -slots; col <= slots; col++) {
        const seed = gridHash(s ^ 0x72d691, col, row);
        if (roll(seed, 1) > 0.81 - 0.07 * rank) continue;
        const cut = roll(seed, 2);
        const style = cut < 0.12 ? 'chest' : cut < 0.25 ? 'cross' : cut < 0.61 ? 'shoulder' : 'round';
        const chest = style === 'chest';
        const x = col * 3.36 + east * ((chest ? 0.7 : 0) + 0.22 * roll(seed, 3));
        const z = side * (h / 2 + 2.83 + rank * 2.29 + 0.24 * roll(seed, 4));
        const p = q(x, z);
        const turn = 0.13 * (roll(seed, 5) - 0.5);
        const across = unit([east * (u[1] + turn * u[0]), east * (-u[0] + turn * u[1])]);
        const width = (chest ? 0.85 : 0.63) + 0.19 * roll(seed, 6);
        const depth = chest ? 1.85 : 0.38 + 0.09 * roll(seed, 7);
        const height = ((style === 'cross' ? 1.18 : chest ? 0.59 : 0.74) + 0.44 * roll(seed, 8)).toFixed(2);
        const radius = Math.hypot(width, depth) / 2;
        if (segDist2(p, gate, door) < (radius + 1.48) ** 2 ||
          trees.some(a => dist2(p, a) < (radius + 1.25) ** 2) ||
          close && dist2(p, close.p) < (radius + 3.26) ** 2) continue;
        const plot = rectangle(p, across, width + 1.65, depth + 1.65);
        if (!usable(plot) || ringsIntersect(nave, plot)) continue;
        out.push(polygon(id + '/stone/' + row + '/' + col, rectangle(p, across, width, depth), {
          historic: 'tomb', tomb: chest ? 'chest' : 'tombstone', material: 'stone', height
        }, { detail: 17, site: id + '/main', surface: 'stone', parish: { kind: 'grave', style } }));
        if (++graves >= limit) return;
      }
    }
  }
}
