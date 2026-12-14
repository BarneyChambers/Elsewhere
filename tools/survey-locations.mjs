import { createHash } from 'node:crypto';
import { createWorld, metersPerPixel } from '../src/world.js';
import { site, transport } from '../src/network.js';
import { metroLayout } from '../src/metro.js';
import { coastalPlaces } from '../src/coast.js';
import { centerBox, along, length, add } from '../src/math.js';

// Each slot still gets its own seed and random offset. No rendered image is
// ever rejected. Survey uncurated sites by drawing coordinates first and
// testing just the requested class of settlement. Record all fallbacks.
function sampleArea({ w, round, i, random, choose, d, b, dest }) {
  // Test the water side of a waterfront. The random camera itself may
  // legitimately look inland, and enclosed lakes can also have harbours.
  const offshore = coast => {
    if (!coast) return;
    const p = add(coast.shore, coast.u, 40);
    return w.terrainAt(...p).ocean ? p : undefined;
  };
  const remote = (tier, coastal = false) => {
    for (let n = 0; n < (coastal ? 950 : 90); n++) {
      const radius = tier === 2 ? 5000 : tier === 1 ? 1400 : 410;
      const draw = () => Math.round((2 * random() - 1) * radius);
      const a = site(w, tier, draw(), draw());
      const sea = coastal && offshore(a?.coast);
      if (!a || (coastal && !sea)) continue;
      return {
        name: a.name,
        type: a.form,
        id: a.id,
        p: coastal ? a.coast.shore : a.p,
        sea,
        region: w.region(...a.p),
        draws: n + 1
      };
    }
  };
  const x = () => Math.round(4.8e7 * (random() - 0.5));
  switch (i) {
    case 0: {
      const p = [x(), x()];
      const randomRegion = { name: w.countryAt(...p)?.name || w.terrainAt(...p).name, type: 'untargeted', p };
      return [randomRegion, 4.03, 5.85, 520000, 'world'];
    }
    case 1: {
      if (round % 3 === 0) {
        const region = choose(w.countriesIn(centerBox([x(), x()], 3150000)));
        if (region) return [{ ...region.capital, type: 'regional capital' }, 6.5, 8.98, 52300, 'capital'];
      }
      return [
        b([
          'alpine',
          'upland',
          'taiga',
          'desert',
          'savanna',
          'rainforest',
          'tundra',
          'grass',
          'steppe',
          'wetland'
        ]),
        7.15,
        9.81,
        43800,
        'biome'
      ];
    }
    case 2:
      return [choose([dest[0], d('bay')]), 9.82, 12.05, 13300, 'metro'];
    case 3:
      return [remote(2), 12.63, 14.92, 1470, 'village'];
    case 4:
      return [remote(round % 2 === 0 ? 1 : 0), 13.19, 15.82, 1230, 'town'];
    case 5: {
      const port = () => {
        const place = d('port');
        if (!place) return;
        const sea = offshore(coastalPlaces(w).find(t => t.coast?.shore === place.p)?.coast);
        if (sea) return { ...place, sea };
      };
      const shore = round % 2 === 0 ? port() || remote(0, true) : remote(0, true) || port();
      return [shore, 12.55, 15.87, 466, 'coast'];
    }
    case 6: {
      if (round % 4 === 2) {
        const s = choose(metroLayout(w, w.home).stops);
        if (s)
          return [{ id: s.id, p: s.p[0], name: s.tags.name, type: s.tags.railway }, 15.23, 17.83, 150, 'station'];
      }
      if (round % 4 === 3) {
        const lanes = [w.home.p, w.earth.bay.p].flatMap(p =>
          transport(w, centerBox(p, 26000), 0).flatMap(f => f.junctions || [])
        );
        const s = choose(lanes);
        if (s)
          return [
            { id: s.id, p: s.p[0], name: 'Exit ' + s.tags.ref, type: 'motorway junction' },
            13.46,
            15.25,
            222,
            'interchange'
          ];
      }
      if (round % 4 === 0) {
        const river = choose(
          w.riversIn(centerBox([0, 0], 63000), 14).filter(f => f.tags.waterway === 'river' && length(f.p) > 1600)
        );
        if (river)
          return [
            {
              id: river.id,
              p: along(river.p, (0.1 + random() * 0.8) * length(river.p)),
              name: river.tags.name || 'River reach',
              type: 'river'
            },
            12.76,
            15.74,
            260,
            'river'
          ];
      }
      return [choose(w.startingFacilities().filter(t => t.terminal)), 13.7, 15.6, 365, 'airport'];
    }
    case 7:
      return [
        choose(w.neighbourhoods(...(random() < 0.5 ? d('bay') || dest[0] : dest[0]).p)),
        15.64,
        17.32,
        410,
        'ward'
      ];
    case 8: {
      if (round % 3 === 0) {
        const c = remote(0) || dest[0],
          s = choose(w.nearby(c.p, 'cafe', { radius: 2100, limit: 18 }));
        if (s) return [{ name: s.name, type: 'cafe', p: s.p, id: s.feature.id }, 16.7, 18.6, 122, 'shopping'];
      }
      return [choose(w.landmarks()), 15.93, 18.1, 159, 'landmark'];
    }
    case 9:
      return [round % 2 === 0 ? remote(0) : choose([dest[0], d('bay')]), 17.06, 18.95, 427, 'street'];
  }
}

// Stable namespace for the first survey series. Generation is independent of clock time.
const hash = str => createHash('sha256').update(str).digest('hex');
export function drawCamera(round, i) {
  if (!Number.isSafeInteger(round) || round < 2 || !Number.isInteger(i) || i < 0 || i > 9)
    throw Error('Expected a round of 2 or higher and a camera index of 0 to 9');
  const token = 'Elsewhere hourly review 2026-12-14T03:45Z / ' + round + ' / ' + i;
  let tick = 0;
  const random = () => parseInt(hash(token + '/' + tick++).slice(0, 12), 16) / 2 ** 48;
  const choose = xs => {
    const candidates = xs.filter(Boolean);
    return candidates[Math.floor(random() * candidates.length)];
  };
  const seed = 'Survey-' + hash(token).slice(0, 8);
  const w = createWorld(seed),
    dest = w.destinations();
  const d = type => choose(dest.filter(t => t.type === type));
  const b = types => choose(w.biomeDestinations().filter(t => types.includes(t.biome)));
  const selected = sampleArea({ w, round, i, random, choose, d, b, dest });
  const [requested, lo, hi, r, category] = selected;
  const site = requested || d('town') || dest[0];
  if (!site?.p?.every(Number.isFinite)) throw Error('No usable location for ' + category);
  const a = random() * 2 * Math.PI,
    rad = Math.sqrt(random()) * r;
  const x = Math.round(site.p[0] + Math.cos(a) * rad),
    y = Math.round(site.p[1] + Math.sin(a) * rad);
  const z = +(lo + random() * (hi - lo)).toFixed(2);
  const slug = String(i + 1).padStart(2, '0') + '-' + category;
  const camera = '#seed=' + encodeURIComponent(seed) + '&x=' + x + '&y=' + y + '&z=' + z;
  const ground = w.terrainAt(x, y);
  return {
    slug,
    category,
    seed,
    name: site.name,
    type: site.layout || site.type || site.biome || site.kind,
    x,
    y,
    z,
    camera,
    mpp: metersPerPixel(z),
    terrain: ground.name,
    language: w.languageAt(x, y).code,
    site: {
      id: site.id,
      draws: site.draws,
      x: site.p[0],
      y: site.p[1],
      z: site.z,
      region: site.region,
      ...(site.sea ? { offshore: site.sea } : {})
    },
    fallback: requested ? null : 'No ' + category + ' destination, using ' + site.name,
    offsetMetres: Math.hypot(site.p[0] - x, site.p[1] - y),
    bearingRadians: a,
    maximumOffset: r,
    biome: ground.biome,
    elevation: ground.elevation,
    water: ground.ocean || !!ground.water || ground.biome === 'pond',
    ocean: ground.ocean
  };
}
