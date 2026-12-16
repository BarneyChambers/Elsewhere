// Validate each generated residential lot against its visible footprint,
// wall, covering, door and any commercial tenant. Neighbouring buildings
// can use later construction methods within the same region.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { World, architectureAt } from '../src/index.js';
import { fabricDefects } from '../src/fabric.js';
import { contains, centerBox, segDist2, area, intersection, dist2 } from '../src/math.js';
import { displayQuery, visibleBuildings } from '../src/display.js';

const homes = new Set(['house', 'detached', 'semidetached_house', 'apartments']);
const walls = new Set(['wood', 'brick', 'plaster', 'stone', 'concrete']);
const pitched = new Set(['gabled', 'half-hipped', 'hipped', 'pyramidal']);
const cover = new Set(['slate', 'metal', 'roof_tiles']);

function simple(ring, orientation = 1) {
  if (ring.length < 3 || !(orientation * area(ring) > 0.01)) return false;
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    const p = ring[i],
      q = ring[(i + 1) % n];
    if (!p.every(Number.isFinite) || dist2(p, q) < 0.0001) return false;
    for (let j = i + 2; j < n; j++) {
      if (!i && j === n - 1) continue;
      if (intersection(p, q, ring[j], ring[(j + 1) % n], -1e-8)) return false;
    }
  }
  return true;
}
export function defects(home, door, business) {
  const failures = [];
  const t = home.tags,
    roof = t['roof:shape'],
    material = t['roof:material'],
    wall = t['building:material'];
  if (t['elsewhere:fabric']) {
    failures.push(...fabricDefects(t, home.holes));
  } else if (home.split && t['building:split_level'] === 'yes') {
    if (roof !== 'skillion' || !['metal', 'roof_tiles'].includes(material)) failures.push('cover');
    if (!walls.has(wall)) failures.push('walls');
  } else {
    if (
      !walls.has(wall) ||
      (wall === 'concrete' && (t.building !== 'apartments' || roof !== 'flat' || +t['building:levels'] < 4))
    )
      failures.push('walls');
    if (roof === 'flat' ? material !== 'concrete' : !pitched.has(roof) || !cover.has(material))
      failures.push('cover');
  }
  const { p, holes = [] } = home;
  if (
    !simple(p) ||
    holes.some(
      r =>
        !simple(r, -1) ||
        r.some(
          (a, i) =>
            !contains(a, p) ||
            p.some((b, j) => intersection(a, r[(i + 1) % r.length], b, p[(j + 1) % p.length], -1e-8))
        )
    )
  )
    failures.push('geometry');
  if (door && !p.some((a, i) => segDist2(door.p[0], a, p[(i + 1) % p.length]) < 1e-6)) failures.push('door');
  if (business && (!contains(business.p[0], p) || holes.some(r => contains(business.p[0], r))))
    failures.push('tenant');
  return failures;
}
function samples(extra, set) {
  const fixed = JSON.parse(readFileSync(new URL('control-sites.json', import.meta.url), 'utf8'));
  return [
    ...fixed.filter(p => ['village', 'coast', 'urban'].includes(p.category)),
    ...Array.from({ length: extra }, (_, n) => {
      const id = createHash('sha256')
        .update('Homes|' + set + '|' + n)
        .digest('hex');
      return {
        seed: 'Homes-' + id.slice(0, 10),
        p: [parseInt(id.slice(10, 13), 16) - 2048, parseInt(id.slice(13, 16), 16) - 2048],
        category: 'fresh',
        r: 480
      };
    })
  ];
}
export function auditHousing(extra = 24, set = 1) {
  const totals = { sites: 0, empty: 0, homes: 0, doors: 0, tenants: 0, holes: 0, exceptions: 0 };
  const byRegion = {},
    examples = [],
    types = {},
    sources = {};
  for (const { seed, p, category, r } of samples(extra, set)) {
    const world = new World(seed),
      box = centerBox(p, Math.min(480, r));
    const features = world.query(box, 18);
    const scene = new Map(features.map(f => [f.id, f]));
    const packed = displayQuery(world, box, 15);
    const displayed = new Map(
      [...visibleBuildings(packed.houses), ...packed.fs].filter(f => f.tags.building).map(f => [f.id, f])
    );
    const region = architectureAt(world, ...p);
    const tally = (byRegion[region] ??= { sites: 0, homes: 0, doors: 0, tenants: 0 });
    const source = (sources[category] ??= { sites: 0, homes: 0, doors: 0, tenants: 0 });
    const count = k => {
      totals[k]++;
      tally[k]++;
      source[k]++;
    };
    count('sites');
    const prior = totals.homes;
    for (const f of features) {
      if (!f.id.includes('/lot') || !homes.has(f.tags.building)) continue;
      count('homes');
      types[f.tags.building] = (types[f.tags.building] || 0) + 1;
      const door = scene.get(f.id + '/door'),
        tenant = scene.get(f.id + '/business');
      if (door) count('doors');
      if (tenant) count('tenants');
      if (f.holes?.length) totals.holes++;
      const errors = defects(f, door, tenant),
        v = displayed.get(f.id);
      if (
        !v ||
        JSON.stringify(v.p) !== JSON.stringify(f.p) ||
        JSON.stringify(v.holes) !== JSON.stringify(f.holes) ||
        Object.keys(f.tags).some(k => v.tags[k] !== f.tags[k])
      )
        errors.push('display');
      if (!errors.length) continue;
      totals.exceptions++;
      if (examples.length < 20) examples.push({ seed, p, id: f.id, errors });
    }
    if (totals.homes === prior) totals.empty++;
  }
  return { set, totals, types, sources, byRegion, examples };
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const extra = +(process.argv[2] ?? 24),
    set = +(process.argv[3] ?? 1);
  if (![extra, set].every(n => Number.isSafeInteger(n) && n >= 0))
    throw Error('Use non-negative counts and set numbers');
  const result = auditHousing(extra, set);
  console.log(JSON.stringify(result, null, 2));
  if (result.totals.exceptions) process.exitCode = 1;
}
