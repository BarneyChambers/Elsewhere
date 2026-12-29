// A-REG.K01 revision 7. Read-only regional reservations.
//
// REVIEW INDEX
// 1. countyFunctions, briefs, requiredRoles and districtBriefs define the
//    five functions, 28 role IDs and their construction obligations.
// 2. checkBorders and checkList validate the exchange. compileRegions at
//    the end documents the fields and checks saved and native identity.
// 3. obstacleSurvey reads buildings and public ways across tile seams.
//    survey, surfaceFor and approach check plots and six-metre paths.
// 4. grid ranks connected candidates. expansionRings retains every hole.
//    reserve separates datum membership from plot capacity. Its connected
//    search and reserveNode handle the 18 m exterior. accessRoute retains
//    the surveyed path from the datum or a public way to the return plot.
// 5. usableGround checks native elevations. gateway and allocate reserve
//    scarce roles first. lookup and compileRegions bind the final addresses.
// 6. The host exercise's requests and inspect cover ordinary, narrow,
//    excluded, deck-only and 18 m exteriors in opposite tile orders.
//    compact checks zero capacity. failed, retry and rollback cover replay.
//    Physical traversal and downstream construction remain separate checks.
import { hash, roll } from '../../math.js';
import { chunkSize, World } from '../../world.js';
import { site, pitches } from '../../network.js';
import { coastalPlaces } from '../../coast.js';

function draw01(seed, domain, role, key) {
  return roll(hash(JSON.stringify([seed, domain, role, key])), 0);
}

export const countyFunctions = Object.freeze([
  'coastal chain', 'wetlands and resort shore', 'bay metropolis',
  'farm, industrial and lake', 'upland and forest'
]);
const briefs = {
  DS01: [0, 'island air and rescue gateway', ['coast','island','apron','security','public'], 'Two floats and the public flight office face shelter. An enclosed crew route must never cross the passenger queue.'],
  DS02: [0, 'causeway shoals', ['island','coast','cliffs','radar'], 'Fit two low sections, a turning inlet and a distinct public turnout outside the dish yard.'],
  DS03: [0, 'island service harbour', ['island','coast','boats','work','housing'], 'Fit a direct dry transfer from the inhabited quay to a workshop and wet dock. A submerged edge accepts the flooded building recipe.'],
  DS04: [1, 'flooded basin', ['marsh','fauna','shallow','freshwater'], 'Reserve two distinct shallow water cuts plus dry refuge and protected nests above the tour path.'],
  DS05: [0, 'inhabited shelf', ['coast','island','shore','housing'], 'Fit two raised residences, a public floating berth, disjoint villa slips and a continuous open foreshore.'],
  DS06: [1, 'mangrove gateway', ['marsh','fauna','shore','boats'], 'Land the education loop, a public return, a working protected channel and a clearly marked emergency refuge.'],
  DS07: [1, 'coastal reserve', ['coast','resort','nature','sport'], 'Separate public beacon trail, noise-controlled social venue, sport grounds and municipal contact.'],
  DS08: [1, 'wetland edge', ['marsh','road','boats','rural'], 'Mark the depth change, provide signed turn and dry transfer, keep habitat edge out of service paths.'],
  DS09: [2, 'market gardens', ['city','market','housing','sport'], 'Connect market, human-powered path, pop-up pitch and animal retreat with separate travel envelopes.'],
  DS10: [2, 'airport exchange', ['city','apron','transit','commerce'], 'Grade separate platforms, terminal and airside route. Preserve an isolated training strip.'],
  DS11: [2, 'commercial core', ['city','metro','trade','civic','housing'], 'Reach a bilingual grocery street, elevated station, public office counter, bank, workshops and housing from one sheltered promenade.'],
  DS12: [2, 'bay islands', ['island','coast','boats','conservation'], 'Select three distinct bay landings with housing, separate public ferry and tender berths, conservation loop and two private edges.'],
  DS13: [2, 'freight harbour', ['coast','city','boats','freight'], 'Reserve separate road and sea flows for roll-on queue, liner, public foot arrivals and freight vehicles.'],
  DS14: [2, 'urban transfer', ['city','metro','transit','housing'], 'Pair a bus layover loop, reachable metro gates, foot shortcuts, public garage, specialist storefronts and commuter homes.'],
  DS15: [2, 'barrier resort', ['coast','city','resort','sand'], 'Form two parallel walkable public strips, six facades, raised patrol stations, pier and a continuous dry retreat.'],
  DS16: [1, 'spring park', ['freshwater','spring','rural','fauna'], 'Tie the fresh source, state park, marked turnoff and enclosed independent attraction to separate paths.'],
  DS17: [1, 'motor resort', ['coast','sand','sport','road','housing'], 'Fit an inactive fair and active public businesses above an accessible beach, with separated motorsport and normal circulation.'],
  DS18: [1, 'old resort island', ['island','coast','leisure','housing'], 'Arrange original closed hotels and theatre site with public route to alternative working venues and independent exits.'],
  DS19: [1, 'exposed rock and pit', ['rock','sport','rural','freight'], 'Separate active recreation, permanent quarry cliffs, recovery points and clear public spectator positions.'],
  DS20: [3, 'working fields', ['farm','work','civic','housing','freight'], 'Connect homes, public food and transit, planted rows and processing. Grade-separate loading access.'],
  DS21: [3, 'canal garden town', ['freshwater','shore','civic','housing'], 'Place a numbered cemetery, public garden and stepped navigation basin along a dry visitor network.'],
  DS22: [3, 'recreation centre', ['city','sport','leisure','trade'], 'Use a service ring outside playable ground. Separate tournament, retail, indoor practice and shaded public routes.'],
  DS23: [3, 'lakeshore farmland', ['lake','freshwater','farm','shore','boats'], 'Connect two ramp settlements, island landing, agricultural edge and designated visitor grove without a private shortcut.'],
  DS24: [4, 'high forest reserve', ['upland','woodland','nature','sport'], 'Choose a summit approach, protected trail, two viewpoints, technical cycle descent and sheltered observation nodes.'],
  DS25: [4, 'timber village', ['upland','woodland','farm','housing'], 'Place sawmill, farm estate, independent village storefronts and traditional housing around paths clear of freight access.'],
  DS26: [4, 'heritage slope', ['upland','rock','historic','nature'], 'Provide a public geology walk, isolated preserved excavation with return, relics and separate operating yard.'],
  DS27: [4, 'reservoir park', ['upland','lake','freshwater','shore','leisure'], 'Verify dam, connected walk, working shore and public event bowl with no audience path through plant.'],
  DS28: [4, 'forest processing town', ['woodland','work','freight','lake','shore'], 'Join mill and freight offices to a lakeshore residential route. Give the public square a second independent way out.']
};
export const requiredRoles = Object.freeze(Object.keys(briefs));
export const districtBriefs = Object.freeze(Object.fromEntries(requiredRoles.map(role => {
  const [group, label, tags, rule] = briefs[role];
  return [role, Object.freeze({ county: countyFunctions[group], role: label, tags: Object.freeze(tags), rule })];
})));
const surfaces = ['ground', 'terrace', 'deck'];
const fields = ['county', 'functions', 'terrain', 'language', 'settlements', 'borders', 'coverage'];
const bound = 16777216;
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const text = (value, limit) => typeof value === 'string' && value.length > 0 &&
  value.length <= limit && value.trim() === value && !/[\r\n]/u.test(value);
const identifier = value => text(value, 96) && /^[A-Za-z0-9_.:/-]+$/u.test(value);
const same = (a, b) => a[0] === b[0] && a[1] === b[1];
const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

function onSegment(a, b, p) {
  return cross(a, b, p) === 0 && p[0] >= Math.min(a[0], b[0]) && p[0] <= Math.max(a[0], b[0]) &&
    p[1] >= Math.min(a[1], b[1]) && p[1] <= Math.max(a[1], b[1]);
}

function intersects(a, b, c, d) {
  if (onSegment(a, b, c) || onSegment(a, b, d) || onSegment(c, d, a) || onSegment(c, d, b)) return true;
  return Math.sign(cross(a, b, c)) * Math.sign(cross(a, b, d)) < 0 &&
    Math.sign(cross(c, d, a)) * Math.sign(cross(c, d, b)) < 0;
}

function inside(ring, point) {
  let result = false;
  for (let i = 1; i < ring.length; i++) {
    const a = ring[i - 1], b = ring[i];
    if (onSegment(a, b, point)) return false;
    if ((a[1] > point[1]) !== (b[1] > point[1]) &&
        (cross(a, b, point) > 0) === (b[1] > a[1])) result = !result;
  }
  return result;
}

function checkBorders(rings) {
  if (!Array.isArray(rings) || !rings.length || rings.length > 8) return ['invalid_ring', 'input.borders'];
  const edges = [];
  for (let i = 0; i < rings.length; i++) {
    const ring = rings[i], field = `input.borders[${i}]`;
    if (!Array.isArray(ring) || ring.length < 4 || ring.length > 129) return ['invalid_ring', field];
    for (let j = 0; j < ring.length; j++) {
      const p = ring[j];
      if (!Array.isArray(p) || p.length !== 2) return ['invalid_point', `${field}[${j}]`];
      for (let k = 0; k < 2; k++) {
        if (!Number.isSafeInteger(p[k]) || Math.abs(p[k]) > bound) return ['invalid_coordinate', `${field}[${j}][${k}]`];
      }
    }
    const last = ring.length - 1;
    if (!same(ring[0], ring[last])) return ['open_ring', `${field}[${last}]`];
    for (let j = 0; j < last; j++) {
      const a = ring[j], b = ring[j + 1], c = ring[(j + 2) % last];
      if (same(a, b) || onSegment(a, b, c) || onSegment(b, c, a)) return ['invalid_ring', `${field}[${j}]`];
      for (const edge of edges) {
        if (edge.ring === i && (edge.index === j - 1 || (j === last - 1 && edge.index === 0))) continue;
        if (intersects(a, b, edge.a, edge.b)) return ['crossing_border', `${field}[${j}]`];
      }
      edges.push({ ring: i, index: j, a, b });
    }
    if (i && !inside(rings[0], ring[0])) return ['outside_border', field];
    for (let j = 1; j < i; j++) {
      if (inside(rings[j], ring[0]) || inside(ring, rings[j][0])) return ['nested_hole', field];
    }
  }
  return null;
}

function checkList(input, name, codes, complete) {
  const list = input[name], path = 'input.' + name;
  if (!Array.isArray(list) || list.length > 64) return ['invalid_list', path];
  for (let i = 0; i < list.length; i++) {
    const value = list[i], field = `${path}[${i}]`;
    if (codes ? !codes.includes(value) : !identifier(value)) return [codes ? 'unknown_code' : 'invalid_id', field];
    if (list.indexOf(value) !== i) return ['duplicate_value', field];
  }
  if (complete && list.length !== codes.length) {
    return [name === 'coverage' ? 'missing_required_role' : 'missing_function', path];
  }
  if (!list.length || (!codes && list.length > requiredRoles.length)) return ['invalid_count', path];
  return null;
}

function containsBox(rings, x, z, w, h) {
  const p = [x, z];
  if (!inside(rings[0], p) || rings.some((ring, i) => i > 0 && inside(ring, p))) return false;
  const box = [[x - w, z - h], [x + w, z - h], [x + w, z + h], [x - w, z + h]];
  for (const ring of rings) {
    for (let i = 1; i < ring.length; i++) {
      const a = ring[i - 1];
      if (Math.abs(a[0] - x) <= w && Math.abs(a[1] - z) <= h) return false;
      for (let j = 0; j < 4; j++) {
        if (intersects(a, ring[i], box[j], box[(j + 1) % 4])) return false;
      }
    }
  }
  return true;
}

// Preserve opaque local keys. Native place roots must identify a real
// settlement in this county, not a distant town or a child feature.
function localSettlement(world, id, borders) {
  const grid = /^p([012])\/(-?\d+)\/(-?\d+)$/.exec(id);
  let town;
  if (grid) {
    const t = +grid[1], i = +grid[2], j = +grid[3];
    // One grid pitch covers both candidate jitter and the coastal shift.
    if (Math.max(Math.abs(i), Math.abs(j)) > bound / pitches[t] + 1 ||
        String(i) !== grid[2] || String(j) !== grid[3]) return false;
    town = site(world, t, i, j);
  } else if (id === 'bay' || /^cape\/\d+$/.test(id)) {
    town = coastalPlaces(world).find(item => item.id === id);
  } else {
    return !/^(?:p[012]|cape|bay)\//.test(id);
  }
  return town?.id === id && containsBox(borders, ...town.p, 0, 0);
}

function expansionRings(borders) {
  const exterior = [[-bound, -bound], [bound, -bound], [bound, bound], [-bound, bound], [-bound, -bound]];
  return [exterior, ...borders.slice(1)];
}

// Order public civic grounds for a bounded native surface survey. Prefer the
// open plaza of a monument, then nearer venues. Private estates are excluded.
// These are search areas only; a surveyed public way must still lead to the plots.
export function publicRegionSites(world) {
  const { home } = world;
  const kinds = ['monument', 'palace', 'museum', 'opera_house', 'observation_tower'];
  const distance = site => Math.hypot(site.p[0] - home.p[0], site.p[1] - home.p[1]);
  return world.landmarkSites(home).filter(site => kinds.includes(site.type))
    .sort((a, b) => Number(b.type === 'monument') - Number(a.type === 'monument') ||
      distance(a) - distance(b) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

// Read both owners of a seam. Closed building envelopes exclude courtyards.
const publicWays = ['residential', 'living_street', 'pedestrian', 'footway', 'path',
  'unclassified', 'tertiary', 'secondary', 'primary', 'service', 'cycleway', 'road'];
function obstacleSurvey(world, access) {
  // A loaded game survey can only remove ground candidates. Keep the original
  // building, public-way, hole and service-role checks for every surviving plot.
  const limits = access?.bounds;
  let invalidAccess = false;
  const zoom = 17, size = chunkSize(zoom);
  const tiles = Object.create(null);
  let invalid = false, rejected = 0;
  function read(i, j) {
    const key = i + ',' + j;
    if (Object.hasOwn(tiles, key)) return tiles[key];
    const tile = world.chunk(i, j, zoom);
    const boxes = [], roads = [];
    if (!Array.isArray(tile?.features)) invalid = true;
    else for (const f of tile.features) {
      const tags = f?.tags;
      if (!tags || tags.bridge || tags.tunnel || Number(tags.layer)) continue;
      if (f.kind !== 'area' && publicWays.includes(tags.highway) &&
          !['private', 'no', 'customers', 'destination'].includes(tags.access) &&
          !['private', 'no'].includes(tags.foot) && tags.service !== 'driveway' &&
          typeof f.id === 'string' && Array.isArray(f.p) && f.p.length >= 2) roads.push(f);
      // Keep the atlas-only allocation unchanged. Physical access also
      // excludes restricted parcels even when they have no mapped building.
      const restricted = access && (['private', 'no', 'customers', 'destination'].includes(tags.access) ||
        ['private', 'no'].includes(tags.foot));
      if (f.kind !== 'area' || (!restricted && (!tags.building || Number(tags.min_height)))) continue;
      if (!Array.isArray(f.p) || f.p.length < 3) {
        invalid = true;
        break;
      }
      let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
      for (const point of f.p) {
        if (!Array.isArray(point) || !Number.isFinite(point[0]) || !Number.isFinite(point[1])) {
          invalid = true;
          break;
        }
        l = Math.min(l, point[0]);
        t = Math.min(t, point[1]);
        r = Math.max(r, point[0]);
        b = Math.max(b, point[1]);
      }
      boxes.push([l, t, r, b]);
    }
    tiles[key] = { boxes, roads };
    return tiles[key];
  }
  function clear(x, z, w, h) {
    if (invalid || invalidAccess) return false;
    const l = x - w, t = z - h, r = x + w, b = z + h;
    if (limits && (l <= limits[0] || t <= limits[1] || r >= limits[2] || b >= limits[3])) return false;
    for (let i = Math.floor((l - 1) / size); i <= Math.floor((r + 1) / size); i++) {
      for (let j = Math.floor((t - 1) / size); j <= Math.floor((b + 1) / size); j++) {
        const { boxes } = read(i, j);
        if (invalid) return false;
        if (boxes.some(box => box[0] <= r && box[2] >= l && box[1] <= b && box[3] >= t)) {
          rejected++;
          return false;
        }
      }
    }
    if (access) {
      let allowed;
      try { allowed = access.clear(x, z, w, h); }
      catch { invalidAccess = true; return false; }
      if (allowed !== true) {
        if (allowed !== false) invalidAccess = true;
        rejected++;
        return false;
      }
    }
    return true;
  }
  function entrances(origin, radius) {
    const [x, z] = origin, points = Object.create(null);
    // Keep one neighbouring tile for public ways spanning a window edge.
    const left = Math.max(x - radius, limits ? limits[0] - size : -Infinity);
    const right = Math.min(x + radius, limits ? limits[2] + size : Infinity);
    const top = Math.max(z - radius, limits ? limits[1] - size : -Infinity);
    const bottom = Math.min(z + radius, limits ? limits[3] + size : Infinity);
    for (let i = Math.floor(left / size); i <= Math.floor(right / size); i++) {
      for (let j = Math.floor(top / size); j <= Math.floor(bottom / size); j++) {
        for (const road of read(i, j).roads) {
          for (let k = 1; k < road.p.length; k++) {
            const a = road.p[k - 1], b = road.p[k];
            if (!Array.isArray(a) || !Array.isArray(b) ||
                ![a[0], a[1], b[0], b[1]].every(Number.isFinite)) continue;
            const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz);
            if (!length) continue;
            const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (length * length)));
            for (const offset of [0, -8, 8, -16, 16, -32, 32]) {
              const u = Math.max(0, Math.min(1, t + offset / length));
              const p = [Math.round(a[0] + dx * u) || 0, Math.round(a[1] + dz * u) || 0];
              const distance = Math.hypot(p[0] - x, p[1] - z);
              if (distance > radius || p.some(n => Math.abs(n) + 3 >= bound)) continue;
              if (limits && (p[0] <= limits[0] || p[0] >= limits[2] ||
                  p[1] <= limits[1] || p[1] >= limits[3])) continue;
              const key = p.join(',');
              if (!points[key] || road.id < points[key].road) points[key] = { p, distance, road: road.id, radius };
            }
          }
        }
      }
    }
    return Object.values(points).sort((a, b) => a.distance - b.distance ||
      a.p[0] - b.p[0] || a.p[1] - b.p[1] || (a.road < b.road ? -1 : a.road > b.road ? 1 : 0));
  }
  return { clear, entrances, invalidAccess: () => invalidAccess,
    failed: () => invalid || invalidAccess, rejected: () => rejected };
}

function survey(sample, x, z, radius) {
  let clearance = Infinity;
  for (const dx of [-radius, 0, radius]) {
    for (const dz of [-radius, 0, radius]) clearance = Math.min(clearance, sample(x + dx, z + dz));
  }
  return clearance;
}

function surfaceFor(clearance, allowed) {
  if (!Number.isFinite(clearance)) return null;
  if (clearance >= 8 && allowed.includes('ground')) return 'ground';
  if (clearance > 0 && allowed.includes('terrace')) return 'terrace';
  return allowed.includes('deck') ? 'deck' : null;
}

// Survey the centre and both edges at intervals of at most four metres.
function linkMinimum(sample, a, x, z) {
  const dx = x - a[0], dz = z - a[1];
  let margin = Infinity;
  const steps = Math.max(1, Math.ceil((Math.abs(dx) + Math.abs(dz)) / 4));
  for (let i = 0; i <= steps; i++) {
    for (const offset of [-3, 0, 3]) {
      const sx = a[0] + dx * i / steps + (dz ? offset : 0);
      const sz = a[1] + dz * i / steps + (dx ? offset : 0);
      const value = sample(sx, sz);
      if (!Number.isFinite(value)) return null;
      margin = Math.min(margin, value);
    }
  }
  return margin;
}

function approach(sample, rings, obstacles, a, x, z) {
  const dx = x - a[0], dz = z - a[1];
  if (dx && dz) return null;
  const box = [a[0] + dx / 2, a[1] + dz / 2, Math.abs(dx) / 2 + 3, Math.abs(dz) / 2 + 3];
  if (!containsBox(rings, ...box) || !obstacles.clear(...box)) return null;
  return linkMinimum(sample, a, x, z);
}

function rank(a, b) {
  return surfaces.indexOf(a.surface) - surfaces.indexOf(b.surface) || a.depth - b.depth ||
    b.margin - a.margin || a.order - b.order || a.x - b.x || a.z - b.z || a.parent - b.parent;
}

// Rejected edges leave their targets available to other parents.
function grid(sample, input, root, seed, pitch, allowAnnex, obstacles) {
  const { terrain, borders } = input;
  const extended = expansionRings(borders);
  let extending = !containsBox(borders, ...root, 10, 10);
  let rings = extending ? extended : borders;
  if ((extending && (!allowAnnex || !containsBox(extended, ...root, 10, 10))) ||
      !obstacles.clear(...root, 10, 10)) return { cells: [], annex: [] };
  const rootSurface = surfaceFor(survey(sample, ...root, 10), terrain);
  if (!rootSurface) return { cells: [], annex: [] };
  const cells = [[...root, -1, rootSurface]];
  const claimed = Object.create(null);
  claimed[root.join(',')] = true;
  const queue = [], depths = [0], annex = extending ? [0] : [];
  let surveyed = Object.create(null);
  function expand(parent) {
    const a = cells[parent];
    for (const [dx, dz] of [[pitch, 0], [-pitch, 0], [0, pitch], [0, -pitch]]) {
      const x = a[0] + dx, z = a[1] + dz, key = x + ',' + z;
      if (claimed[key]) continue;
      if (!Object.hasOwn(surveyed, key)) {
        let site = null;
        if (containsBox(rings, x, z, 10, 10) && obstacles.clear(x, z, 10, 10)) {
          site = survey(sample, x, z, 10);
        }
        surveyed[key] = site;
      }
      const site = surveyed[key];
      if (site === null) continue;
      const path = approach(sample, rings, obstacles, a, x, z);
      if (path === null) continue;
      const margin = Math.min(site, path), surface = surfaceFor(margin, terrain);
      if (!surface) continue;
      const order = draw01(seed, 'REG.cell', 'public', key);
      queue.push({ x, z, key, depth: depths[parent] + 1, parent, margin, surface, order });
    }
  }
  expand(0);
  while (cells.length <= requiredRoles.length) {
    if (!queue.length) {
      if (!allowAnnex || extending) break;
      extending = true;
      rings = extended;
      surveyed = Object.create(null);
      for (let i = 0; i < cells.length; i++) expand(i);
      if (!queue.length) break;
    }
    queue.sort(rank);
    const next = queue.shift();
    if (claimed[next.key]) continue;
    claimed[next.key] = true;
    if (extending && !containsBox(borders, next.x, next.z, 10, 10)) annex.push(cells.length);
    cells.push([next.x, next.z, next.parent, next.surface]);
    depths.push(next.depth);
    if (cells.length <= requiredRoles.length) expand(cells.length - 1);
  }
  return { cells, annex };
}

// Coalesce only surveyed collinear edges with the same surface.
function accessRoute(nodes, index, entry) {
  const chain = [];
  for (let i = index; i >= 0; i = nodes[i].parent) chain.push(nodes[i]);
  chain.reverse();
  const path = [chain[0].p], materials = [];
  for (let i = 1; i < chain.length; i++) {
    const { p, surface } = chain[i];
    const a = path.at(-2), b = path.at(-1);
    if (a && materials.at(-1) === surface &&
        ((a[0] === b[0] && b[0] === p[0]) || (a[1] === b[1] && b[1] === p[1]))) {
      path[path.length - 1] = p;
    } else {
      path.push(p);
      materials.push(surface);
    }
  }
  return { road: entry.road, radius: entry.radius, path, surfaces: materials };
}

function reserve(sample, input, origin, seed, obstacles) {
  // Membership locates the county. Zero initial plot capacity still permits
  // a six-metre entrance and an expansion in the same procedural world.
  if (!inside(input.borders[0], origin)) return null;
  const fitsDatum = containsBox(input.borders, ...origin, 10, 10);
  const initial = grid(sample, input, origin, seed, 32, false, obstacles);
  const direct = { road: null, radius: 0, path: [origin], surfaces: [] };
  if (initial.cells.length > requiredRoles.length) return { cells: initial.cells, access: direct };
  const tried = Object.create(null);
  function compact(root) {
    const key = root.join(',');
    if (tried[key]) return null;
    tried[key] = true;
    const result = grid(sample, input, root, seed, 24, true, obstacles);
    if (result.cells.length <= requiredRoles.length) return null;
    return { cells: result.cells, pitch: 24,
      expansion: { originalCapacity: initial.cells.length, annex: result.annex } };
  }
  if (fitsDatum) {
    const local = compact(origin);
    if (local) return { ...local, access: direct };
  }
  if (obstacles.failed()) return null;
  const rings = expansionRings(input.borders);
  const directions = [[4, 0], [-4, 0], [0, 4], [0, -4]].map(([dx, dz]) => ({
    dx, dz, order: draw01(seed, 'REG.return', 'public', [dx, dz])
  })).sort((a, b) => a.order - b.order || a.dx - b.dx || a.dz - b.dz);
  const checkedEntries = Object.create(null);
  function connected(entry, reach) {
    const start = entry.p;
    if (!containsBox(rings, ...start, 3, 3) || !obstacles.clear(...start, 3, 3) ||
        !surfaceFor(survey(sample, ...start, 3), input.terrain)) return null;
    const nodes = [{ p: start, parent: -1 }];
    const seen = Object.create(null);
    seen[start.join(',')] = true;
    function reserveNode(i) {
      const p = nodes[i].p;
      if (!fitsDatum && (i === 0 || same(p, origin))) return null;
      const result = compact(p);
      return result ? { ...result, access: accessRoute(nodes, i, entry) } : null;
    }
    for (let i = 0; i < nodes.length; i++) {
      if (obstacles.failed()) return null;
      const { p } = nodes[i];
      if ((p[0] - start[0]) % 12 === 0 && (p[1] - start[1]) % 12 === 0) {
        const result = reserveNode(i);
        if (result) return result;
      }
      for (const { dx, dz } of directions) {
        const x = p[0] + dx, z = p[1] + dz, key = x + ',' + z;
        if (seen[key] || Math.max(Math.abs(x - start[0]), Math.abs(z - start[1])) > reach) continue;
        const margin = approach(sample, rings, obstacles, p, x, z);
        if (margin === null) continue;
        const surface = surfaceFor(margin, input.terrain);
        if (!surface) continue;
        seen[key] = true;
        nodes.push({ p: [x, z], parent: i, surface });
      }
    }
    // Try every remaining grid phase reached through the opening.
    for (let i = 0; i < nodes.length; i++) {
      const result = reserveNode(i);
      if (result) return result;
      if (obstacles.failed()) return null;
    }
    return null;
  }
  const fromDatum = connected({ p: origin, road: null, radius: 0 }, 192);
  if (fromDatum || obstacles.failed()) return fromDatum;
  // An occupied datum requires a public entrance with its own surveyed route.
  for (let radius = 96; radius <= 3072; radius *= 2) {
    const entrances = obstacles.entrances(origin, radius);
    if (obstacles.failed()) return null;
    for (const entry of entrances) {
      const key = entry.p.join(',');
      if (checkedEntries[key]) continue;
      checkedEntries[key] = true;
      const result = connected(entry, 96);
      if (result || obstacles.failed()) return result;
    }
  }
  return null;
}

const terrainNeeds = ['coast', 'island', 'cliffs', 'shore', 'marsh', 'freshwater', 'shallow',
  'sand', 'spring', 'rock', 'farm', 'lake', 'upland', 'woodland'];
const wetAccess = ['coast', 'island', 'shore', 'marsh', 'freshwater', 'shallow', 'lake', 'boats'];
function gateway(world, sample, cell, index) {
  const [x, z] = cell;
  const features = [], key = x + ',' + z;
  const land = world.terrainAt(x, z), habitat = world.habitatAt(x, z), y = world.groundAt(x, z);
  if (!record(land) || !record(habitat) || !Number.isFinite(land.elevation) || !Number.isFinite(y)) return null;
  const cover = [land.biome, land.cover, habitat.natural, habitat.biome, habitat.water];
  for (const name of cover) if (terrainNeeds.includes(name)) features.push(name);
  if (cover.some(v => v === 'forest' || v === 'wood')) features.push('woodland');
  if (cover.includes('wetland')) features.push('marsh');
  if (habitat.island) features.push('island');
  if (habitat.cultivation > 0) features.push('farm');
  if (cover.includes('lake') || habitat.water === 'river' || habitat.water === 'pond') features.push('freshwater');
  const points = [[x - 10, z], [x + 10, z], [x, z - 10], [x, z + 10]].map(([a, b]) => sample(a, b));
  if (Math.min(...points) <= 0 && Math.max(...points) > 0) features.push('coast', 'shore');
  return { index, key, y, features };
}

function allocate(world, sample, cells, seed) {
  const sites = cells.slice(1).map((cell, i) => gateway(world, sample, cell, i + 1));
  if (sites.some(site => !site)) return null;
  const queue = requiredRoles.map(role => {
    const tags = districtBriefs[role].tags;
    const needs = tags.filter(tag => terrainNeeds.includes(tag));
    const candidates = sites.map(site => ({
      site, missing: needs.filter(tag => !site.features.includes(tag)),
      score: draw01(seed, 'REG.gateway', role, site.key)
    }));
    candidates.sort((a, b) => a.missing.length - b.missing.length || a.score - b.score ||
      (a.site.key < b.site.key ? -1 : a.site.key > b.site.key ? 1 : 0));
    const count = candidates.filter(c => c.missing.length === 0).length;
    return { role, count, candidates, wet: tags.some(tag => wetAccess.includes(tag)) };
  });
  queue.sort((a, b) => a.count - b.count || Number(b.wet) - Number(a.wet) ||
    (a.role < b.role ? -1 : a.role > b.role ? 1 : 0));
  const claimed = [], order = [], extensions = [];
  for (const { role, candidates } of queue) {
    const candidate = candidates.find(c => !claimed.includes(c.site.index));
    if (!candidate) return null;
    const { site, missing } = candidate;
    claimed.push(site.index);
    if (missing.length) extensions.push([role, site.index, missing]);
    order.push([role, districtBriefs[role].county, site.index, site.y]);
  }
  return { order, extensions };
}

function lookup(source, role) {
  const requested = source.bindings.find(row => row.role === role);
  if (!requested) return null;
  const physical = source.bindings.find(row => row.role === (requested.aliasOf ?? role));
  return physical ? { ...physical, role } : null;
}

function usableGround(world, reservation) {
  const { cells, access } = reservation;
  const ground = (x, z) => world.groundAt(x, z);
  for (const [x, z, parent] of cells) {
    if (!Number.isFinite(world.terrainAt(x, z)?.elevation) || !Number.isFinite(ground(x, z))) return false;
    if (parent >= 0 && linkMinimum(ground, cells[parent], x, z) === null) return false;
  }
  if (!Number.isFinite(ground(...access.path[0]))) return false;
  for (let i = 1; i < access.path.length; i++) {
    if (linkMinimum(ground, access.path[i - 1], ...access.path[i]) === null) return false;
  }
  return true;
}

// Validate before loading a physical scene. In particular, do not allocate
// or resolve any role until an actual candidate has passed the survey.
export function checkRegionRequest(state, input, context) {
  const refuse = (reason, field) => ({ ok: false, next: state, events: [], reason, receipt: { field } });
  if (!record(state)) return refuse('invalid_state', 'state');
  if (!record(context)) return refuse('invalid_context', 'context');
  const { seed, pair, world, coastalCeiling, resolveRole } = context;
  if (!text(seed, 80)) return refuse('invalid_seed', 'context.seed');
  if (!record(pair)) return refuse('invalid_pair', 'context.pair');
  for (const key of ['game', 'atlas', 'pin', 'generator']) {
    if (!text(pair[key], 128)) return refuse('invalid_pair', 'context.pair.' + key);
  }
  if (pair.pin !== pair.atlas) return refuse('version_conflict', 'context.pair.pin');
  const planKey = JSON.stringify([pair.generator, seed, 'world', 1]);
  if (state.planKey !== planKey) return refuse('version_conflict', 'state.planKey');
  if (Object.hasOwn(state, 'revision') && (!Number.isSafeInteger(state.revision) || state.revision < 0)) {
    return refuse('invalid_revision', 'state.revision');
  }
  if (!record(input)) return refuse('invalid_input', 'input');
  for (const name of fields) {
    if (!Object.hasOwn(input, name) || input[name] == null) return refuse('missing_field', 'input.' + name);
  }
  for (const name of Object.keys(input).sort()) {
    if (!fields.includes(name)) return refuse('unknown_field', 'input.' + name);
  }
  if (!identifier(input.county)) return refuse('invalid_id', 'input.county');
  if (!text(input.language, 64)) return refuse('unknown_code', 'input.language');
  const failure = checkList(input, 'functions', countyFunctions, true) ||
    checkList(input, 'terrain', surfaces, false) || checkList(input, 'settlements', null, false) ||
    checkBorders(input.borders) || checkList(input, 'coverage', requiredRoles, true);
  if (failure) return refuse(...failure);
  const methods = ['languageAt', 'region', 'terrainAt', 'habitatAt', 'groundAt', 'chunk'];
  if (!record(world) || methods.some(k => typeof world[k] !== 'function')) return refuse('invalid_world', 'context.world');
  if (world.seed !== seed) return refuse('version_conflict', 'context.world.seed');
  if (world.generatorId !== pair.generator) return refuse('version_conflict', 'context.pair.generator');
  if (typeof coastalCeiling !== 'function') return refuse('invalid_sampler', 'context.coastalCeiling');
  if (typeof resolveRole !== 'function') return refuse('invalid_resolver', 'context.resolveRole');
  const home = world.home;
  if (!home || !Array.isArray(home.p) || home.p.length !== 2 ||
      !Number.isFinite(home.p[0]) || !Number.isFinite(home.p[1])) return refuse('invalid_world', 'context.world.home.p');
  const origin = home.p.map(n => Math.round(n) || 0);
  if (origin.some(n => Math.abs(n) > bound)) return refuse('invalid_coordinate', 'context.world.home.p');
  const local = world.languageAt(...origin);
  if (!local || local.code !== input.language) return refuse('unknown_code', 'input.language');
  const language = local.code, region = world.region(...origin);
  if (typeof region !== 'string' || !region.length) return refuse('invalid_world', 'context.world.region');
  return { ok: true, planKey, origin, language, region };
}

/**
 * Read-only compilation. All seven fields are required and non-null.
 * county is an ASCII Id (1..96). functions is the unique countyFunctions set.
 * terrain permits ground, terrace and deck. All require native surveys.
 * language is the native code at the rounded home datum.
 * settlements contains 1..28 unique local Ids. borders has 1..8 simple closed
 * rings of 4..129 integer [x,z] metre points within +/-2^24. The exterior
 * contains the datum and may be smaller than a plot. Holes stay excluded.
 * coverage is the exact DS01 through DS28 set. extensions rows reserve
 * [role,cell,missing] for the builder to realise before tenant placement.
 * State carries planKey and optional nonnegative safe integer revision.
 * Saved data and prior transaction receipts remain opaque and unchanged.
 * Context supplies seed, pair, resolveRole, one native world from createWorld
 * and coastalCeiling. Saved survey data alone cannot grant clearance.
 * An optional accessSurvey supplies the same world, loaded [left,top,right,bottom]
 * bounds and clear(x,z,halfWidth,halfDepth). False rejects a candidate; missing
 * measurements refuse the request. This service cannot override atlas rejection.
 * origin is the datum. access.path links it or a public road point to the
 * return plot. access.road is null for the datum. access.radius is in metres.
 * access.surfaces has one surface per bidirectional connector segment.
 * Cells are [x,z,parent,surface] with 20 m square plots, 6 m bidirectional
 * edges, root parent -1 and default pitch 32 m. Repacked receipts include
 * pitch and expansion. originalCapacity counts initial connected plots,
 * including the return if available. annex lists plots beyond the exterior.
 * addresses rows hold [role,function,cell,settlement]. Bindings use slot 0,
 * level 0 and [x,y,z] metres with positive y up.
 */
export function compileRegions(state, input, context) {
  const checked = checkRegionRequest(state, input, context);
  if (!checked.ok) return checked;
  const { planKey, origin, language, region } = checked;
  const { seed, pair, world, coastalCeiling, resolveRole } = context;
  const refuse = (reason, field) => ({ ok: false, next: state, events: [], reason, receipt: { field } });
  const samples = Object.create(null);
  let invalidSample = false;
  function sampler(x, z) {
    if (invalidSample) return 0;
    const key = x + ',' + z;
    if (!Object.hasOwn(samples, key)) {
      let value;
      try { value = coastalCeiling(world, x, z); }
      catch { invalidSample = true; return 0; }
      if (!Number.isFinite(value)) invalidSample = true;
      samples[key] = Number.isFinite(value) ? value : 0;
    }
    return samples[key];
  }
  // Optional game-owned surface veto. Do not reinterpret missing scene data
  // as consent or change the allocation rules for existing atlas-only callers.
  let access;
  if (Object.hasOwn(context, 'accessSurvey')) {
    const bad = () => refuse('invalid_sampler', 'context.accessSurvey');
    try {
      const supplied = context.accessSurvey, box = supplied?.bounds;
      if (!record(supplied) || supplied.world !== world || typeof supplied.clear !== 'function' ||
          !Array.isArray(box) || box.length !== 4 || ![...box].every(Number.isSafeInteger) ||
          box[0] >= box[2] || box[1] >= box[3]) return bad();
      access = { bounds: [...box], clear: supplied.clear.bind(supplied) };
    } catch { return bad(); }
  }
  const obstacles = obstacleSurvey(world, access);
  // A loaded ground scene cannot certify a terrace or a future deck.
  // Constrain the search itself so a rejected surface cannot leak IDs.
  if (access && !input.terrain.includes('ground')) return refuse('insufficient_space', 'input.terrain');
  const demand = access ? { ...input, terrain: ['ground'] } : input;
  const reservation = reserve(sampler, demand, origin, seed, obstacles);
  if (invalidSample) return refuse('invalid_sample', 'context.coastalCeiling');
  if (obstacles.invalidAccess()) return refuse('invalid_sample', 'context.accessSurvey');
  if (obstacles.failed()) return refuse('invalid_sample', 'context.world.chunk');
  if (!reservation) return refuse('insufficient_space', 'input.borders');
  if (!usableGround(world, reservation)) return refuse('invalid_sample', 'context.world.groundAt');
  reservation.rejectedObstructions = obstacles.rejected();
  const { cells } = reservation;
  if (world instanceof World) {
    const bad = input.settlements.findIndex(id => !localSettlement(world, id, input.borders));
    if (bad !== -1) return refuse('invalid_settlement', 'input.settlements[' + bad + ']');
  }
  const settlements = [...input.settlements].sort();
  const allocation = allocate(world, sampler, cells, seed);
  if (invalidSample) return refuse('invalid_sample', 'context.coastalCeiling');
  if (!allocation) return refuse('invalid_sample', 'context.world.terrainAt');
  const { order, extensions } = allocation;
  const bindings = order.map(([role, , index, y]) => {
    const [x, z] = cells[index];
    return Object.freeze({ role, id: JSON.stringify([planKey, 'entity', role, 0]), slot: 0,
      siteId: input.county + '/' + x + '/' + z, at: Object.freeze([x, y, z]), level: 0 });
  });
  // The resolver must not be able to move the surveyed reference it is checked against.
  const plan = Object.freeze({ key: planKey, version: 1, seed, bindings: Object.freeze(bindings) });
  const addresses = [];
  for (let i = 0; i < bindings.length; i++) {
    const row = bindings[i];
    let result;
    try {
      result = resolveRole(state, { planKey, schema: 1, role: row.role, entity: row.id,
        level: row.level, slot: row.slot }, { pair, plan, lookup });
    } catch (error) {
      // Atlas callers signal interruptions by throwing. A loaded ground
      // survey must instead drop its provisional route before another attempt.
      if (!access) throw error;
      return refuse('invalid_resolver', 'context.resolveRole');
    }
    if (typeof result?.ok !== 'boolean' || !record(result.receipt) ||
        (!result.ok && (typeof result.reason !== 'string' || typeof result.receipt.field !== 'string')))
      return refuse('invalid_resolver', 'context.resolveRole');
    if (!result.ok) return refuse(result.reason, result.receipt.field);
    const destination = result.receipt;
    if (destination.planKey !== planKey || destination.role !== row.role || destination.entity !== row.id ||
        destination.schema !== 1 || destination.canonicalRole !== row.role ||
        destination.progressKey !== JSON.stringify([planKey, 'progress', row.role, 0]) ||
        destination.siteId !== row.siteId || destination.level !== 0 || destination.slot !== 0 ||
        !Array.isArray(destination.at) || destination.at.length !== 3 ||
        row.at.some((n, k) => !Object.hasOwn(destination.at, k) || !Number.isFinite(n) || destination.at[k] !== n))
      return refuse('binding_conflict', 'input.coverage');
    addresses.push([destination.role, order[i][1], order[i][2], settlements[i % settlements.length]]);
  }
  const receipt = { planKey, county: input.county, region, language,
    origin, ...reservation, addresses, extensions, level: 0, width: 6, returnCell: 0 };
  return { ok: true, next: state, events: [], reason: null, receipt };
}
