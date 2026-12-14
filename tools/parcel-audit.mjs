// Verify returned title geometry against actual, separately generated
// buildings, access segments and street records. Never depend on a label.
import { readFileSync } from 'node:fs';
import { World } from '../src/index.js';
import { area, centerBox, pad, segDist2, hits, contains, ringsIntersect, Grid } from '../src/math.js';
import { drawSites } from './settlement-audit.mjs';
import { sharesPartyWall } from './parcel-contact.mjs';
const [count = '10', series = '11'] = process.argv.slice(2);
if (!/^\d+$/.test(count) || Number(count) > 500 || !/^\d+$/.test(series) || !Number.isSafeInteger(+series))
  throw Error('Use node tools/parcel-audit.mjs [fresh seed count] [series]');
const records = [],
  issues = [];
const inOrOn = (q, ring) => contains(q, ring) || ring.some((a, i) => segDist2(q, a, ring.at(i - 1)) < 0.001 ** 2);
function inspect(w, category, p, r) {
  const b = centerBox(p, Math.min(r, 350)),
    fs = w.query(pad(b, 225), 19),
    by = new Map(fs.map(f => [f.id, f]));
  const plots = w.parcelsIn(b),
    used = new Grid(55),
    ids = new Set();
  const counts = {
    plots: plots.length,
    holdings: new Set(plots.map(f => f.holdingId)).size,
    addresses: 0,
    businesses: 0,
    access: 0,
    street: 0,
    collisions: 0,
    outside: 0
  };
  for (const f of plots) {
    const home = by.get(f.buildingId),
      door = by.get(f.entranceId),
      walk = by.get(f.accessId),
      street = by.get(f.streetId);
    const flag = (reason, extra) => issues.push({ seed: w.seed, id: f.id, p: f.p[0], reason, extra });
    if (ids.has(f.id)) flag('duplicate title');
    ids.add(f.id);
    if (!home?.tags.building) {
      flag('building missing');
      continue;
    }
    if (!home.p.every(q => inOrOn(q, f.p))) {
      counts.outside++;
      flag('outside');
    }
    if (
      f.area <= 0 ||
      Math.abs(Math.abs(area(f.p)) - f.area) > 0.001 ||
      !(f.coverage > 0 && f.coverage <= 1.000001) ||
      Math.abs(f.floorArea - f.footprint * f.levels) > 0.01
    )
      flag('invalid metrics');
    if (f.address) counts.addresses++;
    for (const id of f.tenantIds) {
      counts.businesses++;
      const tenant = by.get(id);
      if (!tenant || !inOrOn(tenant.p[0], home.p)) flag('outside tenant', id);
    }
    if (walk && door) {
      counts.access++;
      const q = walk.p[0];
      if (
        !street?.tags.highway ||
        street.tags.bridge ||
        street.tags.tunnel ||
        !street.p.some((z, i) => i && segDist2(q, street.p[i - 1], z) < 0.012 ** 2)
      )
        flag('no street', f.streetId);
      else counts.street++;
    } else if (f.accessId || f.entranceId) flag('no walk', f.streetId);
    for (const g of used.query(f.box))
      if (hits(f.box, g.box) && ringsIntersect(f.p, g.p) && !sharesPartyWall(f, g, by)) {
        counts.collisions++;
        flag('collision', g.id);
      }
    used.add(f.box, f);
  }
  const row = { seed: w.seed, category, p, r: Math.min(r, 350), counts };
  records.push(row);
  return row;
}
let w;
for (const { seed, category, p, r } of JSON.parse(
  readFileSync(new URL('control-sites.json', import.meta.url), 'utf8')
)) {
  if (w?.seed !== seed) w = new World(seed);
  inspect(w, category, p, r);
}
const fixed = records.length;
for (let n = 0; n < +count; n++) drawSites(n, +series, inspect);
const summary = rows => {
  const counts = {};
  for (const row of rows) for (const [k, v] of Object.entries(row.counts)) counts[k] = (counts[k] || 0) + v;
  return {
    sites: rows.length,
    seeds: new Set(rows.map(r => r.seed)).size,
    counts
  };
};
console.log(
  JSON.stringify({
    generatorId: w.generatorId,
    series: +series,
    combined: summary(records),
    fixed: summary(records.slice(0, fixed)),
    extra: summary(records.slice(fixed)),
    issues,
    records
  })
);
