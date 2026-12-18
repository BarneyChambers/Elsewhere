// Exercise the public profile, terrain and basin APIs together in the same
// 78 by 34 km windows. Count only geometry inside the frame. A channel that
// leaves the frame is tested against the next full reach, not a clipped end.
import { readFileSync } from 'node:fs';
import { World, GENERATOR_ID, clipFeatures } from '../src/index.js';
import { centerBox, dist2, length, bounds, Grid, hits, intersection, inside, lerp } from '../src/math.js';
import { forestControls } from './wilderness-audit.mjs';

const original = process.argv[2] === '--original';
const fixture = original
  ? JSON.parse(readFileSync(new URL('../docs/headwater-controls.json', import.meta.url), 'utf8'))
  : null;
if (original && (
  fixture.source !== 'c807555382845c133d730617b3af2c8c5eba8dd2' ||
  fixture.generator !== 'c9c5a9238ece5c415eea8e40efb2995e0a477660afdbccd85a9df50fa1a5f244' ||
  fixture.frames.length !== 106 ||
  fixture.frames.some(([seed,x,y]) => typeof seed !== 'string' || ![x,y].every(Number.isFinite))
)) throw new Error('Incomplete reference survey');
const count = original ? fixture.frames.length - forestControls.length : Number(process.argv[2] || 0);
if (!Number.isSafeInteger(count) || count < 0 || count > 1000) throw Error('Expected 0 to 1000 new worlds');
const crossings = new Set(), terminals = new Set();
const report = {
  ...(original && { reference: fixture.source }),
  generator: GENERATOR_ID,
  worlds: count,
  missed: [],
  frames: 0,
  empty: 0,
  channels: 0,
  joins: 0,
  falls: 0,
  km: 0,
  samples: 0,
  traces: 0,
  laterals: 0,
  spillRoutes: 0,
  crossings: 0,
  individualLakes: 0,
  distinctReceivers: 0,
  issues: {},
  outlets: {},
  errors: 0,
  examples: []
};
const check = (ok, issue, seed, feature, p) => {
  if (ok) return;
  report.errors++;
  report.issues[issue] = (report.issues[issue] || 0) + 1;
  if (report.issues[issue] <= 5) report.examples.push({ issue, seed, id: feature.id, p });
};
function inspect(w, p) {
  const b = centerBox(p, 39000, 17000),
    seed = w.seed;
  const all = w.riversIn(b, 12).filter(f => f.kind === 'line');
  const brooks = all.filter(f => f.id.startsWith('brook/'));
  const clipped = clipFeatures(brooks, b);
  const present = new Set(clipped.map(f => f.id.split('#')[0]));
  report.frames++;
  if (!clipped.length) report.empty++;
  for (const f of clipped) report.km += length(f.p) / 1000;
  const grid = new Grid(270);
  for (const f of all) {
    const brook = f.id.startsWith('brook/');
    for (let i = 1; i < f.p.length; i++) {
      const a = f.p[i - 1],
        q = f.p[i],
        box = bounds([a, q]);
      if (!hits(b, box)) continue;
      for (const other of grid.query(box)) {
        if (!brook && !other.brook) continue;
        const hit = intersection(a, q, other.a, other.q);
        if (!hit || !inside(hit.p, b)) continue;
        check(
          (hit.t < 1e-5 || hit.t > 1 - 1e-5) && (hit.u < 1e-5 || hit.u > 1 - 1e-5),
          'crossing',
          seed,
          f,
          hit.p
        );
      }
      grid.add(box, { a, q, brook });
    }
  }
  const visible = new Map(w.riversIn(b, 11).map(f => [f.id, f]));
  for (const f of brooks) {
    if (!present.has(f.id)) continue;
    report.channels++;
    const r = w.riverProfile(f.id),
      end = r.points.at(-1),
      next = w.riverProfile(f.drainsTo)?.points[f.joinIndex];
    check(next && dist2(next.p, end.p) < 1e-8 && next.elevation === end.elevation, 'join', seed, f, end.p);
    report.joins++;
    if (f.detail <= 11 && inside(end.p, b)) {
      const following = visible.get(f.drainsTo)?.p[f.joinIndex];
      check(following && dist2(following, end.p) < 1e-8, 'hidden continuation', seed, f, end.p);
    }
    const step = r.points.filter(q => q.waterfall);
    if (step.length && inside(step[0].p, b)) {
      report.falls++;
      const lip = step[0].p;
      const point = w.query(centerBox(lip, 6), 12).find(x => x.id === step[0].waterfall);
      check(
        point &&
          step.length === 2 &&
          dist2(point.p[0], lip) < 1e-8 &&
          Math.abs(Number(point.tags.height) - (step[0].elevation - step[1].elevation)) < 0.01,
        'waterfall',
        seed,
        f,
        lip
      );
    }
    for (let i = 1; i < r.points.length; i++) {
      const a = r.points[i - 1],
        q = r.points[i];
      check(a.elevation >= q.elevation, 'uphill', seed, f, q.p);
      const n = Math.ceil((q.metres - a.metres) / 100);
      for (let k = 0; k < n; k++) {
        const at = lerp(a.p, q.p, k / n);
        if (!inside(at, b)) continue;
        const level = a.elevation + (q.elevation - a.elevation) * (k / n);
        const terrain = w.terrainAt(...at),
          channel = w.watercourseAt(...at);
        check(terrain.water === 'stream' && Math.abs(terrain.elevation - level) < 0.501, 'ground', seed, f, at);
        check(
          channel && channel.bankDistance <= 0 && Math.abs(level - channel.elevation) < 0.01,
          'water level',
          seed,
          f,
          at
        );
        report.samples++;
      }
    }
    if (!step.length && report.channels % 7 !== 1) continue;
    const route = w.traceRiver(f.id, { spacing: 175 });
    const at = step[0]?.p || r.points[1].p;
    check(route.complete && route.sections.some(s => s.id === f.id), 'trace', seed, f, at);
    check(w.contextAt(...at).basin?.id === route.basinId, 'basin', seed, f, at);
    check(
      route.points.every(
        (q, i, pts) => !i || (q.metres > pts[i - 1].metres && q.elevation <= pts[i - 1].elevation + 0.001)
      ),
      'profile',
      seed,
      f,
      at
    );
    if (route.sections.some(s => s.spill)) report.spillRoutes++;
    if (route.basinId) terminals.add(w.seed + '/' + route.basinId);
    check(new Set(route.sections.map(s => s.id)).size === route.sections.length, 'loop', seed, f, at);
    for (const [i, s] of route.sections.entries()) {
      if (s.spill) {
        report.crossings++;
        const key = w.seed + '/' + s.spill.lake;
        if (!crossings.has(key)) {
          crossings.add(key);
          const {p,elevation,lake} = s.spill;
          const match = route.points.find(q => q.spill === lake);
          check(match && dist2(match.p,p) < 1e-8 && Math.abs(match.elevation - elevation) < 0.001,
            'missing outlet sample', seed, s, p);
          const profile = w.riverProfile(s.id), rim = profile.points[s.spill.index];
          check(rim && dist2(rim.p,p) < 1e-8 && profile.points.slice(0,s.spill.index)
            .every(q => Math.abs(q.elevation - elevation) < 0.001), 'pool level', seed, s, p);
          const channel = w.watercourseAt(...p);
          check(channel && channel.bankDistance < 0.01 && Math.abs(channel.elevation - elevation) < 0.01,
            'outlet contact', seed, s, p);
        }
      }
      if (i) {
        const prior = route.sections[i - 1];
        check(
          dist2(prior.to, s.from) < 1e-8 && Math.abs(prior.endLevel - s.startLevel) < 0.001,
          'trace join',
          seed,
          s,
          s.from
        );
      }
      report.laterals += s.laterals?.length || 0;
    }
    report.traces++;
    report.outlets[route.outlet] = (report.outlets[route.outlet] || 0) + 1;
  }
}
if (original) {
  for (const [seed, x, y] of fixture.frames) inspect(new World(seed), [x, y]);
} else {
  for (const [, seed, x, y] of forestControls) inspect(new World(seed), [x, y]);
  for (let i = 0; i < count; i++) {
    const w = new World('RangeAudit-' + i),
      view = w.wildernessDestinations()[0];
    if (!view) report.missed.push(w.seed);
    else inspect(w, view.p);
  }
}
report.individualLakes = crossings.size;
report.distinctReceivers = terminals.size;
report.km = Number(report.km.toFixed(2));
console.log(JSON.stringify(report, null, 2));
if (report.errors) process.exitCode = 1;
