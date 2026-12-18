// Check a complete sample of reaches within a window. A surrounding halo
// supplies destinations outside that window, so genuine edge outlets count.
import { World } from '../src/index.js';
import { centerBox, dist2, intersection, inside, pad } from '../src/math.js';
import { segments } from '../src/topology.js';
import { continentalField } from '../src/geography.js';
import { pathToFileURL } from 'node:url';

function crossingCount(lines, selfOnly) {
  const index = segments(lines, selfOnly ? 128 : 388);
  let count = 0;
  for (const s of index.all) {
    for (const t of index.grid.query(s.box)) {
      const f = s.f,
        g = t.f;
      if (f === g) {
        if (t.i <= s.i + 1) continue;
        if (selfOnly && s.i === 1 && t.i === f.p.length - 1) continue;
      } else if (selfOnly || f.id < g.id) continue;
      const hit = intersection(s.a, s.b, t.a, t.b);
      if (!hit) continue;
      if (f !== g && [f.p.at(-1), g.p.at(-1), f.p[0], g.p[0]].some(p => dist2(hit.p, p) < 0.001)) continue;
      count++;
    }
  }
  return count;
}
export function auditDrainage(w, b, zoom = 12) {
  const model = w.riversIn(pad(b, 54000), zoom);
  const byId = new Map(model.map(f => [f.id, f]));
  const channels = model.filter(f => f.tags.waterway && inside(f.p[0], b));
  // A tide can reverse. Its channel has a marine datum, not an uphill
  // or downhill drainage edge. Check the water on both creeks and inlet.
  const tidal = channels.filter(f => f.tags.waterway === 'tidal_channel');
  const streams = channels.filter(f => f.tags.waterway !== 'tidal_channel');
  const banks = model
    .filter(f => f.tags.water === 'river' && inside(f.p[0], b))
    .map(f => ({ ...f, p: [...f.p, f.p[0]] }));
  const stats = {
    reaches: streams.length,
    joins: 0,
    lakes: 0,
    mouths: 0,
    sinks: 0,
    braids: 0,
    tidal: tidal.length,
    dryTides: 0,
    missing: 0,
    loops: 0,
    inSea: 0,
    crossings: 0,
    invalidBanks: 0,
    uphill: 0,
    levelMismatch: 0
  };
  for (const f of tidal) {
    const start = f.waterscape?.part === 'inlet' ? 1 : 0;
    if (f.p.slice(start).some(p => w.terrainAt(...p).water !== 'sea')) stats.dryTides++;
  }
  for (const f of streams) {
    const end = f.p.at(-1),
      next = byId.get(f.drainsTo),
      profile = w.riverProfile(f.id);
    if (!profile) {
      stats.missing++;
      continue;
    }
    const sink = f.karst && f.drainsTo.endsWith('/sink');
    const receiving = next?.tags.waterway ? w.riverProfile(next.id) : null;
    const join = receiving?.points[profile.joinIndex ?? 0];
    if (profile.splitIndex != null) {
      const split = receiving?.points[profile.splitIndex];
      if (!split || profile.splitIndex >= profile.joinIndex || dist2(split.p, f.p[0]) > 1e-6) stats.missing++;
      else if (split.elevation !== profile.points[0].elevation) stats.levelMismatch++;
      else stats.braids++;
    }
    if (!f.drainsTo) {
      if (continentalField(w, ...end) > 1e-7) stats.missing++;
      else stats.mouths++;
    } else if (join && dist2(join.p, end) < 1e-6) stats.joins++;
    else if (sink && w.watercourseAt(...end)?.id === f.id) stats.sinks++;
    else if (next?.surface === 'basin' && dist2(next.centre, end) < 1e-6) stats.lakes++;
    else stats.missing++;
    const last = profile.points.at(-1).elevation;
    if (
      profile.points.some(
        (p, i, a) => !Number.isFinite(p.elevation) || p.elevation < 0 || (i && p.elevation > a[i - 1].elevation)
      )
    )
      stats.uphill++;
    const target = sink ? w.watercourseAt(...end)?.elevation
      : next?.surface === 'basin' ? w.watercourseAt(...next.centre)?.elevation : join?.elevation ?? 0;
    if (last !== target) stats.levelMismatch++;
    const ids = new Set();
    let node = f;
    while (node && !ids.has(node.id)) {
      ids.add(node.id);
      node = byId.get(node.drainsTo);
    }
    if (node) stats.loops++;
    // Estuarine reaches intentionally enter tidal water. Their entire
    // course must still be a surveyed river, clear of the new islands.
    if (f.delta?.kind === 'branch') {
      if (f.p.slice(1, -1).some(p => continentalField(w, ...p) >= 0 || w.terrainAt(...p).water !== 'river'))
        stats.inSea++;
    } else if (f.p.slice(0, -1).some(p => continentalField(w, ...p) < 0)) stats.inSea++;
  }
  stats.crossings = crossingCount(streams, false);
  for (const bank of banks) if (crossingCount([bank], true)) stats.invalidBanks++;
  return stats;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const count = Number(process.argv[2] || 32),
    radius = Number(process.argv[3] || 152000);
  const totals = {},
    failures = [];
  for (let i = 0; i < count; i++) {
    const seed = 'Delta-' + i,
      w = new World(seed);
    const result = auditDrainage(w, centerBox([0, 0], radius));
    if (
      result.loops ||
      result.missing ||
      result.inSea ||
      result.dryTides ||
      result.crossings ||
      result.invalidBanks ||
      result.uphill ||
      result.levelMismatch
    )
      failures.push({ seed, ...result });
    for (const [k, v] of Object.entries(result)) totals[k] = (totals[k] || 0) + v;
  }
  console.log(JSON.stringify({ count, radius, totals, failures }, null, 2));
  if (failures.length) process.exitCode = 1;
}
