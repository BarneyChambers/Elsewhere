// A census of visible forms at fixed controls and a separate sample of
// complete sites. Counts diagnostics, not a test for a universal target.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { World, GENERATOR_ID } from '../src/index.js';
import { area, random, centerBox, dist, inside, dot, sub, segDist2 } from '../src/math.js';
import { coastalPlaces, waterfront } from '../src/coast.js';

function count(h, k) {
  h[k] = (h[k] || 0) + 1;
}
function summarize(series) {
  const a = series.slice().sort((a, b) => a - b),
    half = Math.floor(a.length / 2);
  return {
    min: a[0],
    median: (a[half] + a[Math.ceil(a.length / 2) - 1]) / 2,
    max: a.at(-1),
    sum: a.reduce((n, v) => n + v, 0)
  };
}
function commerce(rows) {
  const mix = rows.map(items => new Set(items).size);
  return {
    windows: mix.length,
    tenants: summarize(rows.map(v => v.length)),
    types: summarize(mix),
    counts: mix.reduce((h, v) => {
      count(h, v);
      return h;
    }, {}),
    catalogue: [...new Set(rows.flat())].sort()
  };
}
function service(f) {
  return f.tags.amenity || f.tags.shop || f.tags.tourism;
}
function buildingForm(f) {
  if (f.holes?.length) return 'courtyard';
  // Remove collinear door vertices. A rotated rectangle is still a rectangle.
  const p = f.p.filter((q, i, a) => segDist2(q, a.at(i - 1), a[(i + 1) % a.length]) > 0.05 ** 2);
  if (p.length < 4) return 'other';
  const sign = Math.sign(area(p)),
    corners = [];
  for (let i = 0; i < p.length; i++) {
    const a = sub(p[i], p.at(i - 1)),
      b = sub(p[(i + 1) % p.length], p[i]);
    if (Math.abs(dot(a, b)) > 0.001 * Math.hypot(...a) * Math.hypot(...b)) return 'other';
    if ((a[0] * b[1] - a[1] * b[0]) * sign < 0) corners.push(i);
  }
  if (p.length === 4) return 'rectangle';
  if (p.length === 6) return 'L';
  if (p.length === 8 && corners.length === 2) {
    const d = corners[1] - corners[0];
    return d === 1 || d === 7 ? 'U' : 'T';
  }
  return 'other';
}
function controls() {
  const samples = JSON.parse(readFileSync(new URL('control-sites.json', import.meta.url), 'utf8'));
  const buildings = {},
    farmyards = {},
    parkPaths = {},
    worshipRatios = {},
    urban = [];
  let prior,
    w,
    seen,
    footprints = 0,
    straightHubs = 0,
    multiplePaths = 0;
  for (const { seed, p, r, category } of samples) {
    if (prior !== seed) {
      prior = seed;
      w = new World(seed);
      seen = new Set();
    }
    const box = centerBox(p, r),
      fs = w.query(box, 18),
      ids = new Set(fs.map(f => f.id)),
      tenants = [];
    const walks = new Map();
    for (const f of fs) {
      const m = f.id.match(/^(.*)\/walk\d+$/);
      if (m) {
        if (!walks.has(m[1])) walks.set(m[1], []);
        walks.get(m[1]).push(f);
      }
    }
    for (const f of fs) {
      const { id, tags: t, box: b } = f;
      if (b[0] < box[0] || b[1] < box[1] || b[2] > box[2] || b[3] > box[3] || seen.has(id)) continue;
      seen.add(id);
      if (t.building) {
        footprints++;
        const k = t.house === 'terraced' ? 'terraced' : t.building;
        count((buildings[k] ??= {}), buildingForm(f));
        if (t.amenity === 'place_of_worship') {
          const longest = Math.max(...f.p.map((q, i, a) => dist(q, a.at(i - 1))));
          count(worshipRatios, (longest ** 2 / Math.abs(area(f.p))).toFixed(2));
        }
      }
      if (id.endsWith('/business')) tenants.push(service(f));
      if (t.landuse === 'farmyard')
        count(farmyards, ['house', 'barn', 'shed', 'store'].filter(k => ids.has(id + '/' + k)).join('+'));
      if (t.leisure === 'park' && id.endsWith('/use')) {
        const paths = walks.get(id.slice(0, -4)) || [];
        count(parkPaths, paths.length);
        if (paths.length >= 2) {
          multiplePaths++;
          if (paths.every(g => g.p.length === 2 && dist(g.p[1], paths[0].p[1]) < 0.01)) straightHubs++;
        }
      }
    }
    if (category === 'urban') urban.push(tenants);
  }
  return {
    windows: samples.length,
    seeds: new Set(samples.map(s => s.seed)).size,
    footprints,
    buildings,
    worshipRatios,
    parkPaths,
    multiplePaths,
    straightHubs,
    farmyards,
    urban: commerce(urban)
  };
}

// Preserve each city's sample size and the total for each business type.
// Keep empty markets in the census. They have no shares to compare.
function compareMarkets(rows) {
  const hists = rows.map(r => r.length).filter(Boolean);
  if (hists.length < 2) return null;
  const labels = rows.flat(),
    catalogue = new Map([...new Set(labels)].map((k, i) => [k, i]));
  const pop = labels.map(k => catalogue.get(k)),
    results = { nonempty: hists.length };
  function measure(items) {
    let at = 0;
    const n = catalogue.size;
    const hs = hists.map(size => {
      const v = new Uint32Array(n);
      for (let i = 0; i < size; i++) v[items[at++]]++;
      return v;
    });
    let weighted = 0,
      jaccard = 0,
      pairs = 0,
      top1 = 0;
    for (let a = 0; a < hs.length; a++) {
      const h = hs[a];
      if (h[catalogue.get('restaurant')] === Math.max(...h)) top1++;
      for (let b = a + 1; b < hs.length; b++) {
        const g = hs[b];
        let s = 0,
          u = 0,
          overlap = 0;
        for (let j = 0; j < n; j++) {
          if (g[j] && h[j]) s++;
          if (g[j] || h[j]) u++;
          overlap += Math.min(h[j] / hists[a], g[j] / hists[b]);
        }
        weighted += overlap;
        jaccard += s / u;
        pairs++;
      }
    }
    return { pairs, meanOverlap: weighted / pairs, meanJaccard: jaccard / pairs, mostRestaurants: top1 };
  }
  results.observed = measure(pop);
  const trials = [],
    r = random(5413);
  for (let t = 0; t < 500; t++) {
    for (let i = pop.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      [pop[i], pop[j]] = [pop[j], pop[i]];
    }
    trials.push(measure(pop));
  }
  results.shuffled = {};
  for (const k of ['meanJaccard', 'meanOverlap', 'mostRestaurants']) {
    const sorted = trials.map(t => t[k]).sort((x, y) => x - y);
    results.shuffled[k] = { p05: sorted[24], p50: (sorted[249] + sorted[250]) / 2, p95: sorted[474] };
  }

  return results;
}

function fresh(n) {
  const urban = [],
    cuisines = {},
    marinas = {},
    aviation = {},
    restricted = {},
    landmarks = {},
    paired = {};
  for (let i = 0; i < n; i++) {
    const h = createHash('sha256')
      .update('variety/elsewhere/14/dec/26/' + i)
      .digest('hex');
    const w = new World('Variety-' + h.slice(0, 10));
    const box = centerBox([parseInt(h.slice(10, 13), 16) - 2048, parseInt(h.slice(13, 16), 16) - 2048], 480);
    const shops = w.query(box, 18).filter(f => f.id.endsWith('/business') && inside(f.p[0], box));
    urban.push(shops.map(service));
    for (const f of shops) if (f.tags.amenity === 'restaurant') count(cuisines, f.tags.cuisine || 'unknown');
    const towns = coastalPlaces(w).filter(t => t.port);
    for (const t of towns) {
      const parts = waterfront(w, t),
        total = (k, v) => parts.filter(f => f.tags[k] === v).length;
      if (!total('leisure', 'marina')) {
        count(marinas, 'no basin');
        continue;
      }
      const fingers = parts.filter(
        f => f.tags.man_made === 'pier' && f.kind === 'line' && f.tags.material === 'wood'
      ).length;
      count(
        marinas,
        [
          total('man_made', 'breakwater'),
          total('man_made', 'lighthouse'),
          total('amenity', 'ferry_terminal'),
          fingers
        ].join('/')
      );
    }
    const featured = [w.home, towns.find(t => t.metro)].filter(Boolean).flatMap(t => w.landmarkSites(t));
    count(
      paired,
      featured
        .map(s => s.type)
        .sort()
        .join('/')
    );
    for (const s of featured) {
      const signature = [
        s.feature.p.length,
        s.feature.holes?.length || 0,
        s.parts.filter(f => f.tags.highway).length,
        s.parts.filter(f => f.tags.amenity === 'fountain').length
      ].join('/');
      count((landmarks[s.type] ??= {}), signature);
    }
    for (const f of w.startingFacilities()) {
      const a = f.aviation;
      if (a) count(aviation, [a.type, a.configuration, a.concourse, a.terminals.length].join('/'));
      else if (f.kind === 'military') count(restricted, [f.features.length, f.roads.length].join('/'));
    }
  }
  return {
    seeds: n,
    urban: commerce(urban),
    mix: compareMarkets(urban),
    cuisines,
    marinas,
    paired,
    landmarks,
    aviation,
    restricted
  };
}
const n = Number(process.argv[2] || 32);
if (!Number.isSafeInteger(n) || n < 1 || n > 128) throw new RangeError('Expected 1 to 128 additional worlds');
console.log(JSON.stringify({ generator: GENERATOR_ID, controls: controls(), fresh: fresh(n) }, null, 2));
