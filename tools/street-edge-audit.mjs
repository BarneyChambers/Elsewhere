// Targeted check for a street overrun at the edge of an inhabited block.
// Use the same tool on each revision and compare reachable IDs by seed.
import { createHash } from 'node:crypto';
import { World, roadGraph } from '../src/index.js';
import { site, transport, footprint } from '../src/network.js';
import { pad, dist2, dot, unit, sub, length, inside } from '../src/math.js';
import { rivers } from '../src/drainage.js';
function choose(series, n) {
  if (n === 0) return ['Halcyon', 0, 6, 1];
  const h = createHash('sha256')
      .update('edge:' + series + ':' + n)
      .digest(),
    seed = 'Edge-' + h.toString('hex').slice(0, 8),
    w = new World(seed),
    tier = n % 4 < 2 ? 0 : 1;
  for (let k = 0; k < 2500; k++) {
    const raw = createHash('sha256').update(h).update(String(k)).digest(),
      i = raw.readInt16LE() % 335,
      j = raw.readInt16LE(2) % 335;
    const t = site(w, tier, i, j);
    if (t && !t.metro && !!t.coast === !!(n % 2)) return [seed, tier, i, j];
  }
}
function inspect(loc) {
  const [seed, ...xy] = loc,
    w = new World(seed),
    t = site(w, ...xy),
    box = pad(footprint(w, t).box, 740),
    roads = transport(w, box, 2),
    water = rivers(w, box, 14);
  const town = w.townPlan(t, roads, water);
  const streetlist = town.plan.filter(f => f.tags.highway),
    ways = w
      .query(box, 13, { roadsOnly: true })
      .filter(f => f.tags.highway && f.kind === 'line' && !f.tags.access);
  const ids = new Set(streetlist.map(f => f.id)),
    by = new Map(ways.map(f => [f.id, f]));
  const { nodes } = roadGraph(ways),
    walkNodes = roadGraph(ways, { mode: 'walk' }).nodes;
  const sign = p => p.map(x => Math.round(x * 100)).join(','),
    walking = new Set(walkNodes.filter(n => n.next.length > 1).map(n => sign(n.p)));
  const edges = new Set(
    town.blocks.filter(g => g.kind === 'open' || g.kind === 'meadow').flatMap(g => g.roads.map(f => f.id))
  );
  const front = new Set(
    town.blocks.filter(g => g.kind !== 'open' && g.kind !== 'meadow').flatMap(g => g.roads.map(f => f.id))
  );
  let acute = 0,
    free = 0,
    links = 0,
    tips = 0;
  let defects = [];
  let origin = nodes.slice().sort((a, b) => dist2(a.p, t.p) - dist2(b.p, t.p))[0];
  const reachable = new Set(),
    seen = new Set(),
    todo = origin ? [origin.id] : [];
  for (let k of todo) {
    if (seen.has(k)) continue;
    seen.add(k);
    for (let [j, , id] of nodes[k].next) {
      reachable.add(id);
      if (!seen.has(j)) todo.push(j);
    }
  }
  for (const n of nodes) {
    if (!inside(n.p, box) || !n.next.some(e => ids.has(e[2]))) continue;
    if (n.next.length === 1) {
      const id = n.next[0][2];
      if (walking.has(sign(n.p))) links++;
      else if (edges.has(id) && !front.has(id) && length(by.get(id).p) > 30) {
        free++;
        defects.push([id, n.p]);
      }
      tips++;
    }
    if (
      n.next.length === 2 &&
      n.next[0][2] !== n.next[1][2] &&
      n.next.some(e => edges.has(e[2])) &&
      dot(...n.next.map(e => unit(sub(nodes[e[0]].p, n.p)))) > Math.cos((Math.PI * 35) / 180)
    ) {
      acute++;
      defects.push([n.next.map(e => e[2]).join(' vs '), n.p]);
    }
  }
  const active = [...front].filter(id => ids.has(id) && reachable.has(id));
  return {
    town: t.name,
    form: t.form,
    streets: streetlist.length,
    metres: Math.round(streetlist.reduce((s, f) => s + length(f.p), 0)),
    developed: active.length,
    acute,
    free,
    links,
    tips,
    defects,
    active
  };
}

const rows = [],
  quick = process.argv.includes('--quick'),
  details = process.argv.includes('--details');
for (const [series, count] of [
  [93, 40],
  [799, 56],
  [5896, 72]
]) {
  for (let n = series === 93 ? 0 : 1; n < (quick ? 4 : count); n++) {
    const loc = choose(series, n);
    if (!loc) throw Error('Missing sample ' + series + ' / ' + n);
    const result = inspect(loc);
    if (!details) delete result.active;
    rows.push({ loc, ...result });
  }
}
const totals = { towns: rows.length };
for (const k of ['streets', 'metres', 'developed', 'acute', 'free', 'links', 'tips'])
  totals[k] = rows.reduce((sum, r) => sum + r[k], 0);
console.log(JSON.stringify({ totals, rows }));
