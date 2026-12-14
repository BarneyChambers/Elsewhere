// Repeatable sampling across climates. Counts describe physical inter-settlement
// links. They do not prove global connectivity or guarantee a route to every door.
import { World, route } from '../src/index.js';
import { transport } from '../src/network.js';
import { centerBox, dist, inside, pad, lerp } from '../src/math.js';
import { continentalField } from '../src/geography.js';

const checkTrips = process.argv.includes('--routes');
const samples = ['taiga', 'forest', 'grass', 'steppe', 'alpine', 'desert', 'rainforest'];
const rows = [];
for (const seed of ['Halcyon', 'barney', 'Orion', 'Vela', 'Oak']) {
  const w = new World(seed);
  const places = [
    ['home', [0, 0]],
    ['bay', w.earth.bay.p],
    ['cape', w.earth.head.p]
  ];
  for (const d of w.biomeDestinations()) if (samples.includes(d.biome)) places.push([d.biome, d.p]);
  for (const [region, center] of places) {
    const b = centerBox(center, 54000);
    const sites = w.placesIn(b).filter(t => !t.head);
    const roads = transport(w, pad(b, 2000)).filter(f => f.tags.highway && f.from);
    const connected = new Set(roads.flatMap(f => [f.from, f.to]));
    const isolated = sites.filter(t => !connected.has(t.id));
    const row = { seed, region, settlements: sites.length, isolated: isolated.length, roads: roads.length };
    if (checkTrips) {
      const network = transport(w, pad(b, 19000));
      const anchors = new Map(w.placesIn(pad(b, 19000)).map(t => [t.id, t]));
      let wet = 0,
        sampled = 0,
        trips = 0,
        found = 0;
      for (const f of network) {
        if (!f.ruralLink && !f.detour) continue;
        sampled++;
        let overWater = false;
        for (let i = 1; i < f.p.length; i++) {
          const a = f.p[i - 1],
            q = f.p[i],
            steps = Math.ceil(dist(a, q) / 60);
          for (let j = 0; j <= steps; j++) if (continentalField(w, ...lerp(a, q, j / steps)) < 0) overWater = true;
        }
        if (overWater) wet++;
        const a = anchors.get(f.from),
          c = anchors.get(f.to);
        if (trips >= 3 || !a || !c || !inside(a.p, b) || dist(a.p, c.p) > 28000) continue;
        trips++;
        if (route(w, a.p, c.p)) found++;
      }
      Object.assign(row, { sampled, wet, trips, found });
    }
    rows.push(row);
  }
}
const totals = {};
for (const row of rows)
  for (const [key, value] of Object.entries(row)) {
    if (typeof value === 'number') totals[key] = (totals[key] || 0) + value;
  }
console.log(JSON.stringify({ version: new World().version, windows: rows.length, totals, rows }, null, 2));
