import {
  add,
  sub,
  unit,
  normal,
  dist,
  dist2,
  length,
  lerp,
  area,
  centroid,
  contains,
  segDist2,
  intersection,
  bounds,
  pad,
  hits,
  overlaps,
  hash,
  roll,
  point,
  polygon,
  line,
  rectangle,
  random
} from './math.js';
import { land } from './terrain.js';
import { insetRing, booleanRings } from './geometry.js';
import { plotRadius, simplePlot } from './landmarks.js';
import { languages, placePhrase } from './languages.js';
import { placeName } from './names.js';
import { floorFinish } from './grade.js';
import { roadGraph, pathfind } from './path.js';

const universityNames = [
  'Université de @',
  'Universität @',
  '@ University',
  'Universidad de @',
  '@ universitet',
  '@ University',
  '@大学',
  '@大学',
  '@ विश्वविद्यालय',
  'جامعة @',
  '@ বিশ্ববিদ্যালয়',
  'Universidade de @',
  'Universitas @',
  'جامعہ @',
  'Университет @',
  '@ Üniversitesi',
  'Università di @'
];

// Cast each campus avenue out to the enclosing streets. The frontage must
// still belong to the actual street, away from its ends and from bridges.
function universityGates(face, c, u, v, scale) {
  const at = (x, y) => add(add(c, u, x * scale), v, y * scale);
  const gates = [];
  const { ps, roads } = face;
  function outlet(kind, x, y, a, b) {
    const start = at(x, y),
      end = at(a, b);
    let first;
    for (let i = 0; i < ps.length; i++) {
      const hit = intersection(start, end, ps[i], ps[(i + 1) % ps.length]);
      if (hit && (!first || hit.t < first.t)) first = { ...hit, i };
    }
    if (!first) return;
    const { p, i } = first,
      f = roads[i];
    if (Math.min(dist(p, ps[i]), dist(p, ps[(i + 1) % ps.length])) < 11 || dist(p, start) > 208) return;
    if (
      !['primary', 'secondary', 'tertiary', 'residential', 'living_street', 'unclassified'].includes(
        f.tags.highway
      )
    )
      return;
    if (f.tags.access === 'private' || f.tags.tunnel || f.tags.bridge || f.bank) return;
    if (!f.p.some((q, j) => j && !f.works?.[j] && segDist2(p, f.p[j - 1], q) < 0.05 ** 2)) return;
    gates.push({ kind, p, start, street: f.id, name: f.tags.name });
  }
  outlet('main', 0, -91, 0, -820);
  outlet('court', -149, -49, -820, -49);
  outlet('sports', 149, -49, 820, -49);
  outlet('garden', 83, 99, 83, 820);
  return gates;
}

// A campus takes a real branch of the city's subdivision before lots are
// assigned. Prefer streets near a station and districts with gentle grades.
// A site's perpendicular clearance is measured in units of its two axes.
export function reserveUniversity(w, t, districts, model, wet, water, visit) {
  const candidates = districts
    .map(d => ({ d, A: area(d.face.ps), r: dist(t.p, d.c) }))
    .filter(({ d, A, r }) => !d.reserved && A > 80000 && A < 7800000 && r < 16100)
    .sort((a, b) => a.r - b.r || a.A - b.A);
  const plots = [];
  const basins = water.filter(f => f.tags.natural === 'water');
  for (const { d, r } of candidates.slice(0, 108)) {
    if (plots.length >= 36 && r > 8400) break;
    visit(d, (face, base, A) => {
      if (A < 80000 || A >= 195000) return;
      const { ps, roads } = face,
        c = centroid(ps),
        radius = dist(c, t.p);
      if (radius < 2400 || radius > 17100 || !contains(c, ps) || !simplePlot(ps)) return;
      if (
        roads.some(
          f =>
            f.tags.railway ||
            !f.tags.highway ||
            f.tags.highway.startsWith('motorway') ||
            f.tags.highway === 'trunk'
        )
      )
        return;
      const box = bounds(ps);
      if (
        wet.test(
          pad(box, 125),
          g => segDist2(c, g.a, g.b) < (Math.sqrt(A) * 0.83 + (g.f.width || 2) / 2 + 12) ** 2
        )
      )
        return;
      if (basins.some(f => hits(f.box, box) && overlaps(ps, f.p))) return;
      if (land(w, ...c) < 0.012 || ps.some(p => land(w, ...p) < 0.005)) return;
      const nearest = Math.min(...model.stops.map(f => dist(c, f.p[0])));
      if (nearest < 320 || model.buffers.some(f => contains(f.p[0], ps))) return;
      let best;
      for (let i = 0; i < ps.length; i++) {
        const a = ps[i],
          b = ps[(i + 1) % ps.length];
        if (dist2(a, b) < 52 ** 2) continue;
        const u = unit(sub(b, a)),
          v = normal(u);
        const margin = plotRadius(
          ps,
          c,
          u.map(x => x / 174),
          v.map(x => x / 122)
        );
        if (margin < 0.87) continue;
        const scale = Math.min(1.25, margin);
        const gates = universityGates(face, c, u, v, scale);
        if (gates[0]?.kind !== 'main' || gates.length < 2 || new Set(gates.map(g => g.street)).size < 2) continue;
        const score =
          radius * 0.38 +
          Math.min(nearest, 3300) * 0.45 +
          Math.abs(scale - 1.09) * 1720 -
          gates.length * 264 +
          dist(gates[0].p, c) * 1.68 +
          A * 0.0012 +
          roll(hash(base, t.s), 101) * 430;
        if (!best || score < best.score) best = { d, base, ps, c, u, v, scale, gates, score };
      }
      if (best) plots.push(best);
    });
  }
  plots.sort((a, b) => a.score - b.score);
  for (const plot of plots) {
    const { ps, d, c, u, v, scale, gates } = plot;
    const ring = insetRing(ps, 10);
    if (
      !ring ||
      !contains(c, ring) ||
      plotRadius(
        ring,
        c,
        u.map(x => x / 154),
        v.map(x => x / 104)
      ) < scale
    )
      continue;
    let low = Infinity,
      high = -Infinity,
      steep = false;
    for (let x = -150; x <= 150; x += 50)
      for (let y = -100; y <= 100; y += 40) {
        const p = add(add(c, u, scale * x), v, scale * y),
          h = w.groundAt(...p);
        if (
          !h ||
          Math.abs(h - w.groundAt(...add(p, u, 12))) > 0.77 ||
          Math.abs(h - w.groundAt(...add(p, v, 12))) > 0.77
        )
          steep = true;
        low = Math.min(h, low);
        high = Math.max(h, high);
      }
    if (
      steep ||
      high - low > 13 ||
      gates.some(g => Math.abs(w.groundAt(...g.p) - w.groundAt(...g.start)) > 0.059 * dist(g.p, g.start))
    )
      continue;
    (d.reserved ??= new Set()).add(plot.base);
    return universityPlan(w, t, plot, ring);
  }
  return null;
}

// A running circuit follows the real street setback. Include its crossings
// on both ways so even a small extract has the same walkable junctions.
function universityCircuit(ring, gates, c, u, v, scale) {
  const track = insetRing(ring, 6);
  if (
    !track ||
    plotRadius(
      track,
      c,
      u.map(x => x / 151),
      v.map(x => x / 100)
    ) < scale
  )
    return;
  const points = [],
    joins = new Map();
  for (let i = 0; i < track.length; i++) {
    const a = track[i],
      b = track[(i + 1) % track.length];
    points.push(a);
    const cuts = [];
    for (const gate of gates) {
      const hit = intersection(a, b, gate.p, gate.start);
      if (!hit) continue;
      if (joins.has(gate) || dist(hit.p, gate.start) < 0.5) return;
      joins.set(gate, hit.p);
      cuts.push(hit);
    }
    for (const hit of cuts.sort((a, b) => a.t - b.t)) points.push(hit.p);
  }
  if (joins.size !== gates.length) return;
  for (const [g, p] of joins) g.crossing = p;
  points.push(points[0]);
  return points;
}

// The pillars must clear the full running path on oblique approaches.
// On a very short connection prefer an open entrance to a blocked path.
function universityGate(g, circuit, ring, scale) {
  const d = dist(g.p, g.start),
    u = unit(sub(g.start, g.p)),
    v = normal(u),
    main = g.kind === 'main',
    offset = Math.min(14, d * 0.56);
  const span = (main ? 8 : 4.7) * scale + (main ? 2.7 : 2);
  const safe = p =>
    contains(p, ring) && !circuit?.some((q, i) => i && segDist2(p, circuit[i - 1], q) < (1.8 * scale + 1.21) ** 2);
  for (let step = 0; step <= d * 2; step++) {
    const x = offset + (step % 2 ? 1 : -1) * Math.ceil(step / 2);
    if (x < 7 || x > d - 3.5) continue;
    const p = add(g.p, u, x);
    if (safe(p) && safe(add(p, v, -span / 2)) && safe(add(p, v, span / 2))) return { p, u, span };
  }
  return { p: add(g.p, u, offset), u, span: 0 };
}

// Local +v is the main avenue, from the street to the Senate building.
// The two covered walks and both residential doors share their junctions
// with the open paths. Cars stop at the edge of the pedestrian precinct.
function universityPlan(w, t, plot, ring) {
  const { c, u, v, scale, gates, base } = plot;
  const id = t.id + '/university',
    seed = hash(id, t.s),
    r = random(seed);
  const name = placePhrase(t.l, universityNames[t.l], t.name);
  const at = (x, y) => add(add(c, u, x * scale), v, y * scale);
  const parts = [],
    buildings = [],
    paths = [],
    courts = [],
    grounds = [];
  const campus = { id, town: t.id, name };
  const meta = (kind, detail, info = {}) => ({ site: id, detail, campus: { ...campus, kind, ...info } });
  const emit = f => {
    parts.push(f);
    return f;
  };
  const zone = emit(
    polygon(
      id,
      ring,
      {
        amenity: 'university',
        name,
        ['name:' + languages[t.l].code]: name,
        operator: name,
        access: 'yes',
        landuse: 'education'
      },
      {
        ...meta('campus', 11, { hectares: area(ring) / 10000, gates: gates.length, u, v, centre: c }),
        surface: 'university',
        focus: c
      }
    )
  );
  const region = (key, kind, x, y, dx, dy, tags, surface, detail = 14) => {
    const centre = at(x, y);
    return emit(
      polygon(id + '/' + key, rectangle(centre, u, dx * scale, dy * scale), tags, {
        ...meta(kind, detail, { centre, u, v, dx: dx * scale, dy: dy * scale }),
        surface
      })
    );
  };
  const walk = (key, ps, width = 3, kind = 'walk', tags = {}, detail = 14) => {
    const drive = kind === 'drive';
    const path = emit(
      line(
        id + '/path/' + key,
        ps,
        {
          highway: drive ? 'service' : 'footway',
          surface: drive ? 'asphalt' : 'paving_stones',
          width: (width * scale).toFixed(2),
          lit: 'yes',
          ...tags
        },
        meta(kind, detail)
      )
    );
    paths.push(path);
    return path;
  };
  const path = (key, points, ...args) =>
    walk(
      key,
      points.map(p => at(...p)),
      ...args
    );
  const college = (key, title, role, x, y, dx, dy, levels, from, to, tags = {}) => {
    const centre = at(x, y),
      door = at(...to),
      start = at(...from),
      code = String.fromCharCode(65 + buildings.length);
    const grade = w.groundAt(...door) + floorFinish;
    const height = 3.18 * levels + 0.24;
    const f = emit(
      polygon(
        id + '/' + key,
        rectangle(centre, u, dx * scale, dy * scale),
        {
          building: 'university',
          'building:levels': String(levels),
          height: height.toFixed(2),
          name: title,
          ref: code,
          operator: name,
          'building:material': 'brick',
          ...tags
        },
        {
          ...meta('building', 13, { role, centre, door, code, u, v, dx: dx * scale, dy: dy * scale }),
          structure: { start: grade }
        }
      )
    );
    buildings.push(f);
    emit(
      point(
        f.id + '/door',
        door,
        { entrance: 'main', ref: code },
        {
          ...meta('door', 16, { code, role }),
          entranceFor: f.id,
          structure: f.structure
        }
      )
    );
    walk(key, [start, door], role === 'senate' ? 8 : 3.4, 'entrance');
    return f;
  };

  const circuit = universityCircuit(ring, gates, c, u, v, scale);
  const gateTitles = {
    main: 'University Gate',
    garden: 'Garden Gate',
    sports: 'Pavilion Gate',
    court: 'College Gate'
  };
  for (const g of gates) {
    const main = g.kind === 'main';
    const { p: gate, u: axis, span } = universityGate(g, circuit, ring, scale);
    const through = [g.p, gate, g.start];
    if (g.crossing) {
      through.push(g.crossing);
      through.sort((a, b) => dist2(a, g.p) - dist2(b, g.p));
    }
    if (main) through.push(at(0, -77));
    walk(
      'gate-' + g.kind,
      through,
      main ? 8 : 4.7,
      main ? 'drive' : 'approach',
      main ? { name: t.name + ' University Approach', service: 'driveway', foot: 'yes' } : {},
      13
    );
    g.feature = emit(
      point(
        id + '/gate/' + g.kind,
        gate,
        { entrance: 'yes', name: gateTitles[g.kind], access: 'yes' },
        {
          ...meta('gate', 14, { street: g.name, streetId: g.street, u: axis, main, span })
        }
      )
    );
  }
  emit(point(id + '/drop-off', at(0, -77), { highway: 'turning_circle', diameter: '17' }, meta('turn', 15)));
  region('plaza', 'square', 0, -72, 31, 41, { 'area:highway': 'pedestrian', surface: 'paving_stones' }, 'paving');
  const quad = region(
    'quad',
    'quad',
    0,
    0,
    84,
    99,
    { leisure: 'garden', name: 'The Great Quad', 'garden:style': 'formal' },
    'lawn',
    13
  );
  const court = region('court', 'quad', -119, 0, 66, 87, { leisure: 'garden', name: 'College Court' }, 'lawn', 13);
  courts.push(quad, court);
  path(
    'walk',
    [
      [0, -77],
      [0, -49],
      [0, 0],
      [0, 49]
    ],
    7,
    'avenue',
    { name: 'College Walk' },
    13
  );
  path(
    'promenade',
    [-149, -119, -83, -49, -40, 0, 40, 49, 83, 119, 149].map(x => [x, -49]),
    5,
    'avenue',
    { name: 'University Promenade' },
    13
  );
  path(
    'gardens',
    [-149, -119, -83, -49, -40, 0, 40, 49, 83].map(x => [x, 49]),
    4.6,
    'avenue',
    { name: 'The Gardens' }
  );
  path(
    'quad',
    [
      [-40, 0],
      [0, 0],
      [40, 0]
    ],
    4.5
  );
  for (const sign of [-1, 1]) {
    const x = sign * 40;
    const arcade = path(
      'arcade' + sign,
      [
        [x, -49],
        [x, 0],
        [x, 49]
      ],
      4.1,
      'arcade',
      { covered: 'arcade', name: (sign < 0 ? 'Library' : 'Science') + ' Arcade' }
    );
    // Put each crossing in the middle of an arch. Both sides of the roof
    // use this survey, even when they fall in different streamed sectors.
    const piers = [];
    for (let i = 0; i < 18; i++) {
      const p = lerp(arcade.p[0], arcade.p[2], (i + 0.5) / 18);
      piers.push({ p, eaves: w.groundAt(...p) + 4.55 });
    }
    arcade.campus.canopy = { piers, rise: 0.83, width: 4.9 * scale };
  }
  for (const x of [-149, -83, 83])
    path(
      'side' + x,
      [
        [x, -49],
        [x, 0],
        [x, 49]
      ],
      3.5
    );
  path(
    'court',
    [
      [-149, 0],
      [-119, 0],
      [-83, 0]
    ],
    4
  );
  path(
    'east',
    [
      [83, 49],
      [83, 99],
      [108, 99],
      [136, 99]
    ],
    3
  );
  path(
    'field',
    [
      [83, 0],
      [92.5, 0]
    ],
    3.4
  );
  for (const x of [108, 136])
    path(
      'tennis' + x,
      [
        [x, 99],
        [x, 98]
      ],
      2.6
    );

  const variant = r.int(0, 2);
  const senate = college('senate', 'Senate House', 'senate', 0, 77, 48, 22, 3, [0, 49], [0, 66], {
    office: 'educational_institution',
    'building:material': 'stone',
    'roof:shape': 'flat'
  });
  const roof = senate.structure.start + Number(senate.tags.height);
  senate.campus.clock = { base: roof, top: roof + 19.56 * scale };
  college('library', 'University Library', 'library', -61, 0, 20, 54, 4, [-40, 0], [-51, 0], {
    amenity: 'library',
    access: 'yes'
  });
  college(
    'science',
    ['Earth Sciences', 'Natural Sciences', 'Applied Mathematics'][variant],
    'science',
    61,
    0,
    20,
    54,
    4,
    [40, 0],
    [51, 0],
    { 'building:material': 'glass' }
  );
  college(
    'arts',
    ['School of Music', 'School of Art', 'Faculty of Languages'][variant],
    'arts',
    -49,
    -77,
    40,
    20,
    3,
    [-49, -49],
    [-49, -67]
  );
  college(
    'engineering',
    ['Civil Engineering', 'School of Computing', 'Faculty of Engineering'][variant],
    'engineering',
    49,
    -77,
    40,
    20,
    3,
    [49, -49],
    [49, -67],
    { 'building:material': 'concrete' }
  );
  college('theatre', 'Lecture Theatre', 'theatre', -49, 77, 32, 21, 2, [-49, 49], [-49, 66.5]);
  college('research', 'Research Centre', 'research', 49, 77, 32, 21, 4, [49, 49], [49, 66.5], {
    'building:material': 'glass'
  });
  for (const side of [-1, 1]) {
    const hall = placeName(t.l, hash(id + '/hall/' + side, t.s));
    college(
      'hall' + side,
      hall + ' Hall',
      'residence',
      -119,
      side * 27,
      45,
      16,
      r.int(3, 5),
      [-119, 0],
      [-119, side * 19],
      {
        building: 'dormitory',
        residential: 'student_accommodation'
      }
    );
  }
  college('union', 'Students’ Union', 'union', -119, -77, 48, 21, 2, [-119, -49], [-119, -66.5], {
    amenity: 'community_centre'
  });
  college('dining', 'College Dining Hall', 'dining', -119, 77, 48, 18, 2, [-119, 49], [-119, 68], {
    amenity: 'restaurant'
  });
  college('pavilion', 'Sports Pavilion', 'pavilion', 119, -77, 51, 24, 2, [119, -49], [119, -65], {
    leisure: 'sports_centre'
  });
  grounds.push(
    region(
      'pitch',
      'pitch',
      120,
      16,
      55,
      94,
      { leisure: 'pitch', sport: 'soccer', surface: 'grass', name: 'University Field' },
      'pitch',
      13
    )
  );
  for (const x of [108, 136])
    grounds.push(
      region(
        'tennis-' + x,
        'pitch',
        x,
        84,
        14,
        28,
        { leisure: 'pitch', sport: 'tennis', surface: 'acrylic', name: 'Tennis Court ' + (x === 108 ? '1' : '2') },
        'pitch'
      )
    );

  const track =
    circuit &&
    walk('circuit', circuit, 3.6, 'circuit', {
      name: 'University Circuit',
      sport: 'running',
      surface: 'compacted',
      distance: (length(circuit) / 1000).toFixed(3)
    });
  let seq = 0;
  const tree = (p, height) =>
    emit(
      point(
        id + '/tree/' + seq++,
        p,
        { natural: 'tree', leaf_type: 'broadleaved', height: String(height) },
        meta('tree', 16)
      )
    );
  const seat = (x, y, side) =>
    emit(
      point(
        id + '/seat/' + seq++,
        at(x, y),
        { amenity: 'bench', backrest: 'yes' },
        meta('seat', 17, { u, v, side })
      )
    );
  for (const sign of [-1, 1]) {
    for (const y of [-34, -17, 17, 34]) tree(at(sign * 30, y), r.int(7, 11));
    for (const y of [-11, 11]) tree(at(-119 + sign * 20, y), r.int(7, 10));
    for (const side of [-1, 1]) {
      region(
        'bed' + sign + '/' + side,
        'bed',
        sign * 16,
        side * 36,
        16,
        3,
        { landuse: 'flowerbed' },
        'flowers',
        15
      );
      seat(sign * 18, side * 5.1, -side);
      seat(-119 + sign * 13, side * 4, -side);
    }
    for (const x of [-144, -130, -109, -92, -62, -31, -14, 14, 31, 62, 94, 108, 132, 145])
      if (sign < 0 || x < 83) tree(at(x, sign * 55), r.int(7, 13));
  }
  // Continue the avenue out to the actual boundary. Keep all stems
  // inside the real setback, including where a frontage is oblique.
  for (const gate of gates) {
    const axis = unit(sub(gate.p, gate.start)),
      d = dist(gate.p, gate.start);
    for (let k = 11; k < d - 24; k += 13)
      for (const sign of [-1, 1]) {
        const p = add(add(gate.start, axis, k), normal(axis), sign * (gate.kind === 'main' ? 8.4 : 6.2));
        if (contains(p, ring) && !circuit?.some((q, i) => i && segDist2(p, circuit[i - 1], q) < 4 ** 2))
          tree(p, r.int(7, 13));
      }
  }
  const gardens = [];
  const green = insetRing(ring, 15);
  if (green) {
    const clear = [[rectangle(c, u, 318 * scale, 211 * scale)]];
    for (const g of gates) {
      const axis = unit(sub(g.p, g.start));
      clear.push([rectangle(lerp(g.p, g.start, 0.5), axis, dist(g.p, g.start) + 3, 22)]);
    }
    for (const [outline, ...holes] of booleanRings([green], clear, 'difference')) {
      if (area(outline) < 900) continue;
      const yard = emit(
        polygon(
          id + '/grove/' + gardens.length,
          outline,
          { leisure: 'garden', 'garden:type': 'botanical' },
          { ...meta('grove', 14), surface: 'estate', ...(holes.length && { holes }) }
        )
      );
      gardens.push(yard);
      const [a, b, x, z] = yard.box;
      for (let i = a + 4; i < x; i += 17)
        for (let j = b + 4; j < z; j += 17) {
          const p = [i + r(-4, 4), j + r(-4, 4)];
          if (r() > 0.68 || !contains(p, outline) || holes.some(h => contains(p, h))) continue;
          tree(p, r.int(7, 16));
        }
    }
  }
  return {
    id,
    name,
    zone,
    c,
    u,
    v,
    scale,
    gates,
    base,
    ring,
    box: bounds(plot.ps),
    parts,
    buildings,
    paths,
    courts,
    gardens,
    track,
    grounds
  };
}

const campusGraphs = new WeakMap();
export function campusWalk(site, building, gate = site?.gates[0]) {
  if (!gate || !building?.campus?.door || building.campus.id !== site.id) return null;
  if (!campusGraphs.has(site)) campusGraphs.set(site, roadGraph(site.paths, { mode: 'walk' }));
  return pathfind(campusGraphs.get(site), gate.feature.p[0], building.campus.door, { maxSnap: 0.05 });
}

export function universityDestinations(site) {
  if (!site) return [];
  const rows = [],
    { name, zone, c, gates, buildings, courts, grounds } = site;
  const row = (feature, description, p, z = 17.8, icon = 'building') =>
    rows.push({
      id: feature.id,
      group: name,
      name: feature.tags.name,
      description,
      p,
      feature,
      z,
      icon
    });
  row(
    zone,
    buildings.length + ' buildings · ' + gates.length + ' gates · ' + Math.round(zone.campus.hectares) + ' ha',
    c,
    16.1
  );
  for (const f of courts)
    row(
      f,
      f === courts[0] ? 'Covered walks to the library and labs' : 'Student residences',
      f.campus.centre,
      17.4,
      'terrain'
    );
  for (const f of buildings) {
    const { code, role, door, centre } = f.campus;
    const use =
      role === 'residence'
        ? 'Student residence'
        : role === 'senate'
          ? 'University administration'
          : role === 'library'
            ? 'Library and reading rooms'
            : role === 'union'
              ? 'Student centre'
              : role === 'dining'
                ? 'Dining hall'
                : role === 'pavilion'
                  ? 'Sports centre'
                  : 'Academic building';
    row(
      f,
      code + ' · ' + use + ' · ' + f.tags['building:levels'] + ' floors',
      add(door, unit(sub(door, centre)), 4.2)
    );
  }
  for (const f of grounds)
    row(f, f.tags.sport === 'tennis' ? 'Tennis' : 'Football', f.campus.centre, 17.6, 'terrain');
  for (const f of site.paths)
    if (f.campus.canopy) row(f, Math.round(length(f.p)) + ' m · Covered walk across the quad', f.p[1], 18, 'road');
  for (const g of gates) row(g.feature, g.name || 'Street entrance', g.feature.p[0], 18, 'road');
  if (site.track)
    row(
      site.track,
      (length(site.track.p) / 1000).toFixed(2) + ' km · Running path',
      gates[0].crossing,
      16.25,
      'road'
    );
  return rows;
}
