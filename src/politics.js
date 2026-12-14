// Political geography lives in the same reversible frame as languages.
// Borders remain independent of biomes and the local building style.
import {
  TAU,
  sub,
  dot,
  lerp,
  dir,
  dist,
  dist2,
  segDist2,
  gridHash,
  roll,
  hashInt,
  centroid,
  bounds,
  pad,
  hits,
  inside,
  contains,
  eachCell,
  point,
  line
} from './math.js';
import {
  languages,
  languageAt,
  placePhrase,
  languageFrame,
  eachLanguageShape,
  languageShape,
  bisectRegion
} from './languages.js';
import { countryName } from './country-names.js';
import { placeName } from './names.js';
import { continentalField, shoreMarginAt, coastalWater } from './geography.js';
import { pitches, site } from './network.js';
import { coastalPlaces } from './coast.js';

// Sample broad channels away from the two named waters at the origin.
// Each planning cell owns a single inset anchor, so names keep their
// spacing even when two neighbouring sheets are requested independently.
const seaPitch = 1420000;
const seaReach = 660000;
const seaNames = {
  fr: 'Mer de @',
  de: '@see',
  en: '@ Sea',
  es: 'Mar de @',
  sv: '@havet',
  ja: '@海',
  zh: '@海',
  hi: '@ सागर',
  ar: 'بحر @',
  bn: '@ সাগর',
  pt: 'Mar de @',
  id: 'Laut @',
  ur: 'بحیرۂ @',
  ru: 'Море @',
  tr: '@ Denizi',
  it: 'Mare di @'
};
const seaBearings = Array.from({ length: 12 }, (_, i) => dir((TAU * i) / 12));
function namedChannel(w, i, j) {
  return w.seaLabels.get(i + '/' + j, () => {
    const s = gridHash(w.s + 6609, i, j);
    for (let trial = 0; trial < 9; trial++) {
      const p = [
        (i + 0.22 + 0.56 * roll(s, trial * 2)) * seaPitch,
        (j + 0.22 + 0.56 * roll(s, trial * 2 + 1)) * seaPitch
      ];
      if (
        continentalField(w, ...p) > -0.09 ||
        dist2(p, w.earth.ocean.p) < 2100000 ** 2 ||
        dist2(p, w.earth.cape.at(-447000, w.earth.cape.len * 0.6)) < 1040000 ** 2
      )
        continue;
      // Avoid narrow inlets, isolated lakes and open stretches that have
      // no nearby coast to draw a local name from. Look along each bearing
      // for a wide passage and use the nearest sampled shore as the root.
      const at = (d, r) => [p[0] + r * d[0], p[1] + r * d[1]];
      if (seaBearings.some(d => continentalField(w, ...at(d, 154000)) >= 0)) continue;
      let nearest,
        reach = Infinity;
      const passages = [];
      for (const d of seaBearings) {
        let r = 206000;
        for (; r <= 1190000; r += 56000) {
          const q = at(d, r);
          if (continentalField(w, ...q) < 0) continue;
          if (r < reach) {
            nearest = q;
            reach = r;
          }
          break;
        }
        if (r > seaReach) passages.push(d);
      }
      if (!nearest || !passages.some(a => passages.some(b => dot(a, b) < -0.45))) continue;
      const language = languageAt(w, nearest),
        code = languages[language].code;
      const root = placeName(language, hashInt(s + 733));
      const name = placePhrase(language, seaNames[code], root);
      return point('regional-sea/' + i + '/' + j, p, { place: 'sea', name, ['name:' + code]: name });
    }
    return null;
  });
}

export function regionalSeas(w, box) {
  const out = [];
  eachCell(box, seaPitch, (i, j) => {
    const f = namedChannel(w, i, j);
    if (f && inside(f.p[0], box)) out.push(f);
  });
  return out;
}

// Sample outwards from the fixed label. Extending a pan along this ray
// must not move any previous probes. Ignore scattered islets, but stop
// beyond a broad headland or a substantial band of island landmass.
function sameSea(w, anchor, p, length) {
  let dry = 0,
    total = 0;
  for (let d = 1000; d < length; ) {
    const field = continentalField(w, ...lerp(anchor, p, d / length));
    if (field < 0) {
      dry = 0;
      d += field < -0.035 ? 4000 : 1000;
      continue;
    }
    d += 1000;
    dry += 1000;
    total += 1000;
    if (dry >= 8000 || total >= 24000) return false;
  }
  return true;
}

// Keep the viewer's location readout on the same side of a peninsula
// as the label. Leave unnamed water descriptive instead of borrowing a
// name across the intervening land.
export function seaLabelAt(w, p) {
  if (continentalField(w, ...p) >= 0 || coastalWater(w, ...p) !== 'ocean') return null;
  if (dist2(p, w.earth.ocean.p) < 1450000 ** 2) return w.oceanName;
  const cape = w.earth.cape.at(-447000, w.earth.cape.len * 0.6);
  if (dist2(p, cape) < 388000 ** 2) return w.straitName;
  const radius = 1000000;
  const candidates = regionalSeas(w, pad(bounds([p]), radius));
  candidates.sort((a, b) => dist2(a.p[0], p) - dist2(b.p[0], p));
  for (const f of candidates) {
    const q = f.p[0],
      length = dist(p, q);
    if (length > radius) continue;
    if (sameSea(w, q, p, length)) return f.tags.name;
  }
  return null;
}

// Split a convex parent with interior sites. Only one child owns a shared
// edge. The parent retains all outer edges, even when siblings meet them.
function districtPartition(w, parent, sites) {
  const edges = [],
    { unwarp } = languageFrame(w);
  const areas = sites.map((item, index) => {
    let ring = parent.ring;
    for (const q of sites) if (q !== item) ring = bisectRegion(ring, item.p, q.p);
    const centre = centroid(ring);
    const outline = [];
    for (let k = 0; k < ring.length; k++) {
      const a = ring[k],
        b = ring[(k + 1) % ring.length],
        mid = lerp(a, b, 0.5);
      const r = dist(mid, item.p);
      for (let j = index + 1; j < sites.length; j++) {
        if (Math.abs(dist(mid, sites[j].p) - r) > 0.005) continue;
        edges.push({ a, b, left: index, right: j });
        break;
      }
      const steps = Math.max(1, Math.ceil(dist(a, b) / 21800));
      for (let j = 0; j < steps; j++) outline.push(unwarp(lerp(a, b, j / steps)));
    }
    const box = pad(bounds(outline), 49000);
    return { ...item, index, ring, centre, box, focus: unwarp(centre) };
  });
  return { areas, edges };
}
function nations(w, owner) {
  return w.countries.get(owner.id, () => {
    const { i, j, l, ring } = owner;
    const seed = gridHash(w.s + 1271, i, j),
      x = roll(seed, 2);
    const n = x < 0.35 ? 1 : x < 0.7 ? 2 : x < 0.91 ? 3 : 4;
    const centre = centroid(ring),
      angle = roll(seed, 3) * TAU;
    const sites = [];
    for (let k = 0; k < n; k++) {
      const u = dir(angle + (TAU * (k + roll(seed, 11 + k) * 0.35)) / n);
      let far = -Infinity,
        target;
      for (const q of ring) {
        const d = dot(sub(q, centre), u);
        if (d > far) {
          far = d;
          target = q;
        }
      }
      const p = n === 1 ? centre : lerp(centre, target, 0.31 + 0.38 * roll(seed, 21 + k));
      sites.push({
        p,
        l,
        id: 'country/' + owner.id + '/' + k,
        seed: hashInt(seed + 31 * k),
        name: countryName(languages[l].code, w.s, i, j, k)
      });
    }
    return districtPartition(w, owner, sites);
  });
}
function provincesFor(w, nation) {
  return w.provinces.get(nation.id, () => {
    const sites = [],
      pitch = 202000,
      box = pad(bounds(nation.ring), pitch);
    eachCell(box, pitch, (i, j) => {
      const seed = gridHash(w.s + 193, i, j);
      const p = [(i + 0.12 + 0.76 * roll(seed, 0)) * pitch, (j + 0.12 + 0.76 * roll(seed, 1)) * pitch];
      if (!contains(p, nation.ring)) return;
      sites.push({ p, seed, id: 'province/' + i + '/' + j, l: nation.l, name: placeName(nation.l, seed) });
    });
    if (!sites.length)
      sites.push({
        p: nation.centre,
        l: nation.l,
        id: 'province/' + nation.id,
        seed: nation.seed,
        name: nation.name
      });
    return districtPartition(w, nation, sites);
  });
}
function districtAt(set, local) {
  let best = Infinity,
    result;
  for (const area of set.areas) {
    const d = dist2(area.p, local);
    if (d < best) {
      best = d;
      result = area;
    }
  }
  return result;
}
function nationAt(w, p) {
  const owner = languageAt(w, p, true);
  return districtAt(nations(w, owner), languageFrame(w).warp(p));
}

// Include all child junctions as exact vertices on the parent edge. A
// province or country ending between sample stations then touches its parent
// precisely, even where the shared deformation bends the line sharply.
function districtKnots(a, b, sets) {
  const deltas = [],
    u = sub(b, a),
    d2 = dist2(a, b);
  for (const parts of sets)
    for (const edge of parts.edges)
      for (const p of [edge.a, edge.b]) {
        if (segDist2(p, a, b) > 0.001 ** 2) continue;
        const t = dot(sub(p, a), u) / d2;
        if (t > 1e-9 && t < 1 - 1e-9) deltas.push(t);
      }
  return deltas;
}

// A completely dry run is returned as one way. Coast crossings use the same
// scalar field as the town placement and the sea mesh, with the last dry
// point retained so a boundary is never extended into open ocean.
function coastPieces(w, ps, id, level, step) {
  const out = [];
  let path = [],
    start = ps[0],
    value = shoreMarginAt(w, start),
    station = 0;
  // Keep all original junctions and dry endpoints. The extra collinear
  // samples used to locate a shore are only needed during clipping.
  function finishSpan() {
    if (path.length > station + 2) {
      const end = path.at(-1);
      if (shoreMarginAt(w, lerp(path[station], end, 0.5)) > 0) {
        path.length = station + 1;
        path.push(end);
      }
    }
    station = Math.max(0, path.length - 1);
  }
  function close() {
    finishSpan();
    station = 0;
    if (path.length > 1)
      out.push(
        line(
          id + '/' + out.length,
          path,
          { boundary: 'administrative', admin_level: level },
          { surface: 'border' }
        )
      );
    path = [];
  }
  function append(p) {
    if (!path.length || dist2(path.at(-1), p) > 0.01) path.push(p);
  }
  if (value > 0) append(start);
  function trace(a, h, b, v) {
    const d2 = dist2(a, b);
    if (d2 < 0.001) {
      if (h > 0 !== v > 0) {
        if (h > 0) close();
        else append(b);
      } else if (h > 0) append(b);
      return;
    }
    const mid = lerp(a, b, 0.5),
      m = shoreMarginAt(w, mid);
    const allDry = h > 0 && v > 0 && m > 0,
      allWet = h <= 0 && v <= 0 && m <= 0;
    if (allDry || allWet) {
      const shore = Math.min(Math.abs(h), Math.abs(m), Math.abs(v));
      if (
        shore > 0.07 ||
        d2 < Math.max(45, step * 0.11) ** 2 ||
        (shore > 0.019 && d2 < Math.max(190, step * 0.31) ** 2)
      ) {
        if (allDry) append(b);
        return;
      }
    }
    trace(a, h, mid, m);
    trace(mid, m, b, v);
  }
  for (let i = 1; i < ps.length; i++) {
    const p = ps[i],
      h = shoreMarginAt(w, p);
    trace(start, value, p, h);
    finishSpan();
    start = p;
    value = h;
  }
  close();
  return out;
}

export function politicalMap(w, b, z) {
  const out = [],
    { unwarp } = languageFrame(w),
    subregions = z >= 7;
  const step = z < 5 ? 9300 : z < 6 ? 5230 : z < 7 ? 2850 : z < 8 ? 1620 : z < 10 ? 760 : z < 12 ? 315 : 113;
  function edge(id, a, q, level, getKnots) {
    const length = dist(a, q);
    if (length < 1) return;
    const key = step + '/' + id + '/';
    const chunks = w.frontiers.get(key, () => {
      const parts = Math.ceil(length / Math.max(84000, step * 53));
      return Array.from({ length: parts }, (_, j) => {
        const t = j / parts,
          u = (j + 1) / parts,
          steps = Math.max(1, Math.ceil(length / (parts * 21800)));
        const outline = Array.from({ length: steps + 1 }, (_, k) => unwarp(lerp(a, q, (j + k / steps) / parts)));
        return { t, u, box: pad(bounds(outline), 122000), id: key + j };
      });
    });
    let knots;
    const count = Math.max(1, Math.ceil(length / (step * chunks.length)));
    for (const chunk of chunks) {
      if (!chunk.box || !hits(chunk.box, b)) continue;
      if (!chunk.pieces) {
        const { t, u } = chunk,
          stations = [];
        for (let k = 0; k <= count; k++) stations.push(t + ((u - t) * k) / count);
        if (getKnots) {
          knots ??= getKnots();
          for (const v of knots) if (v > t && v < u) stations.push(v);
          stations.sort((a, b) => a - b);
        }
        const ps = stations.map(r => unwarp(lerp(a, q, r)).map(v => Math.round(v * 100) / 100));
        chunk.pieces = coastPieces(w, ps, chunk.id, level, step);
        if (!chunk.pieces.length) {
          chunk.box = null;
          continue;
        }
        chunk.box = bounds(ps);
      }
      for (const f of chunk.pieces) if (hits(f.box, b)) out.push(f);
    }
  }
  eachLanguageShape(w, b, (owner, close) => {
    const group = nations(w, owner);
    for (let k = 0; k < owner.ring.length; k++) {
      const a = owner.ring[k],
        q = owner.ring[(k + 1) % owner.ring.length],
        other = owner.opposite[k];
      if (owner.id > other.id || !hits(bounds([a, q]), close)) continue;
      edge('nation/' + owner.id + '~' + other.id, a, q, '2', () => {
        const adjacent = nations(w, languageShape(w, other.i, other.j)),
          sets = [group, adjacent];
        if (subregions)
          for (const set of [group, adjacent])
            for (const region of set.areas)
              if (hits(bounds(region.ring), pad(bounds([a, q]), 1))) sets.push(provincesFor(w, region));
        return districtKnots(a, q, sets);
      });
    }
    for (const { a, b: q, left, right } of group.edges) {
      const children = () => [provincesFor(w, group.areas[left]), provincesFor(w, group.areas[right])];
      edge(
        'division/' + owner.id + '/' + left + '~' + right,
        a,
        q,
        '2',
        subregions ? () => districtKnots(a, q, children()) : null
      );
    }
    for (const area of group.areas) {
      if (!hits(area.box, b)) continue;
      if (z < 8) {
        const c = summaryOf(w, area);
        if (c) {
          if (inside(c.p, b))
            out.push(
              point(
                c.id,
                c.p,
                { place: 'country', name: c.name, ['name:' + c.language]: c.name },
                { capital: c.capital, labelSites: area.labelSites }
              )
            );
          if (z < 6 && inside(c.capital.p, b)) {
            const t = area.seat;
            out.push(
              point(
                t.id,
                t.p,
                { ...t.tags, capital: 'yes' },
                { region: t.k, countryId: c.id, countryName: c.name }
              )
            );
          }
        }
      }
      if (!subregions) continue;
      const provinces = provincesFor(w, area);
      for (const { a, b: q, left, right } of provinces.edges) edge(area.id + '/' + left + '~' + right, a, q, '4');
      if (z < 9 && provinces.areas.length > 1)
        for (const province of provinces.areas) {
          if (!hits(province.box, b)) continue;
          const capital = seatOf(w, province);
          if (!capital) continue;
          const p = labelOf(w, province, capital, false);
          if (inside(p, b))
            out.push(point(province.id, p, { place: 'state', name: province.name }, { countryId: area.id }));
        }
    }
  });
  return out;
}

// Rank the known city candidates cheaply before asking the settlement engine
// to build one. Coastal fallback cities can move, so only the *actual* city
// position establishes eligibility. Empty ocean and ice have no invented seat.
function seatOf(w, area) {
  if (area.seat !== undefined) return area.seat;
  const { warp } = languageFrame(w),
    primary = [],
    secondary = [],
    other = [];
  const addSeat = t =>
    t && t.t === 0 && inside(t.p, area.box) && contains(warp(t.p), area.ring) && continentalField(w, ...t.p) > 0;
  const step = pitches[0],
    centre = area.focus,
    span = dist(centre, [area.box[0], area.box[1]]) || 1;
  if (inside([0, 0], area.box) && contains([0, 0], area.ring)) return (area.seat = site(w, 0, 0, 0));
  for (const t of coastalPlaces(w)) if (t.metro && addSeat(t)) return (area.seat = t);
  eachCell(pad(area.box, step), step, (i, j) => {
    const seed = gridHash(w.s, i, j),
      rank = roll(seed, 134);
    const x = (i - 0.393 + 0.786 * roll(seed, 1)) * step,
      y = (j - 0.393 + 0.786 * roll(seed, 2)) * step;
    if (!inside([x, y], area.box)) return;
    const score = rank + (0.039 * ((x - centre[0]) ** 2 + (y - centre[1]) ** 2)) / (span * span);
    (rank < 0.0034 ? primary : rank < 0.12 ? secondary : other).push({ i, j, x, y, score });
  });
  for (const group of [primary, secondary, other]) {
    if (group !== other) group.sort((a, b) => a.score - b.score);
    for (const { i, j, x, y } of group) {
      if (continentalField(w, x, y) < -0.046) continue;
      if (!contains(warp([x, y]), area.ring)) continue;
      const town = site(w, 0, i, j);
      if (addSeat(town)) return (area.seat = town);
    }
  }
  for (const t of coastalPlaces(w)) if (addSeat(t)) return (area.seat = t);
  return (area.seat = null);
}
// Pick a land anchor with breathing space on each side of the label. The
// relative weights apply equally to large countries and smaller provinces.
function labelOf(w, area, seat, national) {
  if (area.anchor) return area.anchor;
  const { unwarp } = languageFrame(w),
    { ring, centre } = area;
  let best = -Infinity,
    anchor = seat?.p;
  const gap = national ? 205000 : 34600;
  const choices = national ? [] : null;
  const consider = q => {
    const p = unwarp(q),
      shore = continentalField(w, ...p);
    if (shore < 0.01) return;
    let margin = Infinity;
    for (let j = 0; j < ring.length; j++)
      margin = Math.min(margin, segDist2(q, ring[j], ring[(j + 1) % ring.length]));
    const score =
      Math.sqrt(margin) -
      0.22 * dist(q, centre) +
      0.32 * gap * Math.min(1, shore * 7) +
      (seat ? Math.min(gap, dist(p, seat.p)) * 0.92 : 0);
    if (choices) choices.push({ p, score });
    if (score > best) {
      best = score;
      anchor = p;
    }
  };
  consider(centre);
  for (let j = 0; j < ring.length; j++) {
    const a = ring[j],
      b = ring[(j + 1) % ring.length];
    for (const ratio of [0.28, 0.55, 0.77]) {
      consider(lerp(centre, a, ratio));
      consider(lerp(centre, lerp(a, b, 0.5), ratio));
    }
  }
  if (choices) {
    // Reuse the inland candidates already surveyed in this country's
    // convex territory. The renderer can then check the actual text size.
    area.labelSites = choices
      .sort((a, b) => b.score - a.score)
      .filter(c => c.p !== anchor)
      .slice(0, 24)
      .map(c => c.p);
  }
  return (area.anchor = anchor);
}
function summaryOf(w, nation) {
  const capital = seatOf(w, nation);
  if (!capital) return null;
  return {
    id: nation.id,
    name: nation.name,
    p: labelOf(w, nation, capital, true),
    language: languages[nation.l].code,
    capital: { id: capital.id, name: capital.name, p: capital.p, population: capital.population }
  };
}
export function countryAt(w, p) {
  if (continentalField(w, ...p) <= 0) return null;
  return summaryOf(w, nationAt(w, p));
}
// Avoid generating another nation's complete capital and province list
// while evaluating a small candidate displacement in the atlas.
export function nationalLand(w, id, p) {
  return continentalField(w, ...p) > 0 && nationAt(w, p).id === id;
}
export function countriesIn(w, box) {
  const out = [];
  eachLanguageShape(w, box, owner => {
    for (const area of nations(w, owner).areas) {
      if (!hits(box, area.box)) continue;
      const c = summaryOf(w, area);
      if (c && (inside(c.p, box) || inside(c.capital.p, box))) out.push(c);
    }
  });
  return out;
}

export function civicPlace(w, town) {
  if (town.t !== 0) return town;
  const nation = nationAt(w, town.p);
  const country = seatOf(w, nation);
  const province = districtAt(provincesFor(w, nation), languageFrame(w).warp(town.p));
  const capital = country?.id === town.id ? 'yes' : seatOf(w, province)?.id === town.id ? '4' : null;
  const tags = capital ? { ...town.tags, capital } : town.tags;
  return { ...town, tags, countryId: nation.id, countryName: nation.name, provinceId: province.id };
}
