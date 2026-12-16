import { add, bounds, centerBox, clamp, contains, dist, dot, line, normal, point, polygon, sub } from './math.js';
import { slopeSamples, findSites } from './network.js';
import { hillside } from './climbs.js';
import { floorFinish } from './grade.js';

// Use the land apportioned to this property, never the apparent empty space
// in a cropped map. In particular a neighbouring drive can end our garden.
export function hillsideHome(w, site, index, features) {
  const { id, origin, u, plot } = site;
  const home = index.get(id),
    door = index.get(id + '/door'),
    access = index.get(id + '/access');
  if (
    site.row ||
    !home ||
    !door ||
    !access ||
    index.has(id + '/business') ||
    home.p.length !== 4 ||
    home.holes ||
    +home.tags['building:levels'] > 2 ||
    !['house', 'detached', 'semidetached_house'].includes(home.tags.building)
  )
    return;
  const v = normal(u);
  const width = dist(home.p[0], home.p[1]);
  const depth = dot(sub(home.p[2], origin), v);
  const space = dot(sub(plot[2], origin), v) - depth;
  if (width < 7.2 || depth < 10 || space < 6.35 || Math.abs(dot(sub(home.p[3], origin), v) - depth) > 0.01) return;
  const q = (x, d) => add(add(origin, u, x), v, d);
  const back = q(0, depth);
  const rise = w.groundAt(...back) - w.groundAt(...origin);
  // Town grading has already softened the terrain. Use the original bank
  // to size the retaining works, but reject sites that now fall away.
  if (rise < 0.28 || rise > 2.85) return;
  const bank = w.terrainAt(...back).elevation - w.terrainAt(...origin).elevation;
  if (bank < 1 && rise < 0.7) return;
  const front = w.grade.floor(home, index) + floorFinish;
  const count = clamp(Math.round((rise * 0.78 + bank * 0.27) / 0.17), 7, 11);
  const rear = front + count * 0.17,
    garden = front + 18 * 0.17;
  const start = (depth - count * 0.29) * 0.5,
    end = depth - start;
  const span = Math.min(13, width - 0.8),
    side = span / 2;
  const endPlot = depth + Math.min(space - 0.32, 10.8);
  const foot = depth + 1.12,
    head = foot + (18 - count) * 0.29;
  if (endPlot < head + 2.1) return;
  // Avoid cutting a trench through the crest of a steep ridge.
  const ring = [q(-side, head), q(side, head), q(side, endPlot), q(-side, endPlot)];
  if (!ring.every(p => contains(p, plot) && w.groundAt(...p) < garden + 0.3)) return;
  const gardenId = id + '/terrace',
    rearEntranceId = id + '/rear/door';
  const split = {
    origin,
    u,
    width,
    depth,
    front,
    rear,
    garden,
    bank,
    rise,
    start,
    end,
    count,
    span,
    foot,
    head,
    endPlot,
    gardenId,
    rearEntranceId
  };
  const common = { propertyId: id, detail: 16 };
  const slope = (a, b, start, end) => ({ a: q(0, a), b: q(0, b), start, end });
  const steps = (suffix, a, b, low, high, n, indoor) =>
    line(
      id + suffix,
      [q(0, a), q(0, b)],
      {
        highway: 'steps',
        access: 'private',
        incline: 'up',
        step_count: String(n),
        width: '1.56',
        handrail: 'yes',
        ...(indoor ? { indoor: 'yes' } : { surface: 'paving_stones' })
      },
      { ...common, structure: slope(a, b, low, high) }
    );
  home.split = split;
  home.tags['building:split_level'] = 'yes';
  // The surveyed stair and its two roof plates supersede the single shell.
  delete home.tags['elsewhere:fabric'];
  delete home.tags['roof:height'];
  home.tags['roof:shape'] = 'skillion';
  if (home.tags['roof:material'] !== 'roof_tiles') home.tags['roof:material'] = 'metal';
  door.structure = { start: front };
  door.entranceFor = id;
  door.tags.level = '0';
  access.structure = { a: access.p[0], b: origin, start: w.groundAt(...access.p[0]), end: front };
  const platform = polygon(
    gardenId,
    ring,
    {
      leisure: 'garden',
      access: 'private',
      level: '1',
      layer: '1',
      garden_type: 'residential',
      location: 'raised'
    },
    { ...common, structure: { start: garden } }
  );
  const landing = (suffix, a, b, h) =>
    line(
      id + suffix,
      [q(0, a), q(0, b)],
      { highway: 'footway', access: 'private', surface: 'paving_stones', width: '1.56' },
      { ...common, structure: { start: h } }
    );
  features.push(
    steps('/inside-steps', start, end, front, rear, count, true),
    point(
      rearEntranceId,
      back,
      { entrance: 'secondary', access: 'private' },
      {
        ...common,
        detail: 18,
        entranceFor: id,
        structure: { start: rear }
      }
    ),
    landing('/rear-landing', depth, foot, rear),
    steps('/garden-steps', foot, head, rear, garden, 18 - count, false),
    landing('/garden-walk', head, (head + endPlot) * 0.5, garden),
    platform,
    line(
      gardenId + '/wall',
      [ring[1], ring[2], ring[3], ring[0]],
      { barrier: 'retaining_wall', material: 'stone' },
      { ...common, structure: { start: garden } }
    )
  );
  // A plot tree drawn before the retaining design would grow through the
  // upper lawn or the access stairs. Replace that planting on the terrace.
  const gardenBox = bounds([...ring, q(-side, depth), q(side, depth)]);
  for (let i = features.length - 1; i >= 0; i--) {
    const f = features[i];
    if (f.tags.natural !== 'tree') continue;
    const p = f.p[0];
    if (p[0] < gardenBox[0] || p[1] < gardenBox[1] || p[0] > gardenBox[2] || p[1] > gardenBox[3]) continue;
    const local = sub(p, origin),
      d = dot(local, v);
    if (d >= depth && d <= endPlot && Math.abs(dot(local, u)) <= side) features.splice(i, 1);
  }
}

// Only advertise addresses that the full block planner actually built.
// Limit sampling even on seeds with very little habitable highland.
export function hillsideHomes(w) {
  const samples = slopeSamples(w, 800, 230, 1770, 0.065, 950);
  const towns = [];
  for (const { p } of samples.slice(0, 18)) {
    for (const t of findSites(w, centerBox(p, 6400), 2)) {
      if (!t.t || t.r < 170 || t.r > 970) continue;
      const g = hillside(w, t)?.grade;
      if (g > 0.08 && g < 0.5) towns.push({ t, g });
    }
    if (towns.length > 14) break;
  }
  towns.sort((a, b) => Math.abs(a.g - 0.19) - Math.abs(b.g - 0.19));

  const rows = [];
  for (const { t } of towns.slice(0, 10)) {
    const homes = w.query(centerBox(t.p, Math.min(410, t.r * 0.97)), 19).filter(f => f.split);
    for (const f of homes) {
      if (rows.some(r => r.id === f.id)) continue;
      const { origin, u } = f.split;
      const address = [f.tags['addr:housenumber'], f.tags['addr:street']].filter(Boolean).join(' ');
      rows.push({
        id: f.id,
        name: address || t.name,
        feature: f,
        icon: 'tree',
        description: 'Split-level home · ' + (f.tags['addr:city'] || t.name),
        p: add(origin, normal(u), -2.8),
        z: 19
      });
      if (rows.length === 3) break;
    }
    if (rows.length >= 2) break;
  }
  return rows;
}
