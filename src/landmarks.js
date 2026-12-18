import {
  add,
  area,
  bounds,
  centroid,
  contains,
  dist,
  dist2,
  dot,
  hash,
  hits,
  intersection,
  line,
  nearest,
  normal,
  overlaps,
  pad,
  point,
  polygon,
  random,
  roll,
  segDist2,
  sub,
  TAU,
  unit
} from './math.js';
import { languages, placePhrase } from './languages.js';
import { placeName } from './names.js';
import { land, sheets } from './terrain.js';

// New monuments have names, construction dates and dimensional variation of
// their own. The street frontage and plot are chosen by the settlement plan.
export const landmarkKinds = ['palace', 'observation_tower', 'residence', 'museum', 'opera_house', 'monument'];
const landmarkWords = [
  'Palais de @|Tour @|Résidence de @|Musée de @|Opéra de @|Monument de @',
  'Schloss @|Aussichtsturm @|Residenz @|Museum @|Opernhaus @|Denkmal @',
  '@ Palace|@ Tower|@ House|@ Museum|@ Opera House|@ Memorial',
  'Palacio de @|Torre de @|Residencia de @|Museo de @|Ópera de @|Monumento de @',
  '@ slott|@ utsiktstorn|Residenset @|@ museum|@ opera|@ minnesmärke',
  '@ Palace|@ Tower|@ House|@ Museum|@ Opera House|@ Memorial',
  '@宮殿|@展望塔|@公邸|@博物館|@歌劇場|@記念碑',
  '@宫|@观光塔|@官邸|@博物馆|@歌剧院|@纪念碑',
  '@ महल|@ मीनार|@ भवन|@ संग्रहालय|@ नाट्यशाला|@ स्मारक',
  'قصر @|برج @|دار @|متحف @|دار أوبرا @|نصب @ التذكاري',
  '@ প্রাসাদ|@ মিনার|@ ভবন|@ জাদুঘর|@ অপেরা|@ স্মৃতিস্তম্ভ',
  'Palácio de @|Torre de @|Residência de @|Museu de @|Ópera de @|Monumento de @',
  'Istana @|Menara @|Wisma @|Museum @|Gedung Opera @|Monumen @',
  'محل @|برج @|ایوان @|عجائب گھر @|اوپیرا ہاؤس @|یادگار @',
  'Дворец «@»|Башня «@»|Резиденция «@»|Музей «@»|Оперный театр «@»|Мемориал «@»',
  '@ Sarayı|@ Kulesi|@ Köşkü|@ Müzesi|@ Operası|@ Anıtı',
  'Palazzo di @|Torre di @|Residenza di @|Museo di @|Teatro di @|Monumento di @'
].map(row => row.split('|'));

export function landmarkProgramme(t, homeSeed) {
  if (!t.metro && (t.t !== 0 || t.population < 55000)) return [];
  const r = random(hash('monuments', t.s));
  if (!t.metro) {
    if (r() > (t.prominent ? 0.31 : 0.019)) return [];
    return [r.pick(['museum', 'museum', 'monument', 'monument', 'opera_house', 'palace', 'observation_tower'])];
  }
  // A guaranteed introduction to all six families across two distant cities.
  // Further cities can be a former seat of power, a trading port or neither.
  if (t.id === 'p0/0/0') return ['palace', 'residence', r.pick(['museum', 'opera_house', 'monument'])];
  if (t.form === 'bay') {
    const other = landmarkProgramme({ metro: true, id: 'p0/0/0', s: homeSeed ?? t.s })[2];
    return ['observation_tower', ...['museum', 'opera_house', 'monument'].filter(k => k !== other)];
  }
  const kinds = landmarkKinds.filter(k => k !== 'residence' || r() < 0.23),
    out = [];
  for (let n = r.int(1, 4); n > 0; n--) out.push(...kinds.splice(r.int(0, kinds.length - 1), 1));
  return out;
}

// Distance from an origin to a polygon edge in the local L-infinity norm.
// A minimum occurs at an endpoint or on one of the two diagonals of the
// square. Checking all edges keeps even a concave setback clear.
export function plotRadius(ps, c, u, v) {
  let radius = Infinity;
  let prev = sub(ps.at(-1), c),
    x = dot(prev, u),
    y = dot(prev, v);
  for (const p of ps) {
    const d = sub(p, c),
      a = dot(d, u),
      b = dot(d, v);
    radius = Math.min(radius, Math.max(Math.abs(a), Math.abs(b)));
    for (const sign of [1, -1]) {
      const l = x + sign * y,
        r = a + sign * b;
      if (l * r < 0) radius = Math.min(radius, Math.abs(x + ((a - x) * l) / (l - r)));
    }
    x = a;
    y = b;
  }
  return radius;
}
const streetGrade = {
  primary: 1.02,
  secondary: 1.12,
  tertiary: 1.13,
  residential: 1,
  living_street: 0.96,
  unclassified: 0.96
};
function plotFront(face, c) {
  const { ps, roads } = face;
  let best;
  for (let i = 0; i < ps.length; i++) {
    const grade = streetGrade[roads[i].tags.highway];
    if (!grade || roads[i].tags.bridge) continue;
    const a = ps[i],
      b = ps[(i + 1) % ps.length],
      q = nearest(c, a, b);
    if (dist2(q, a) < 100 || dist2(q, b) < 100) continue;
    const u = unit(sub(b, a)),
      v = normal(u);
    if (dot(sub(c, q), v) < 60) continue;
    const radius = plotRadius(ps, c, u, v) - 14;
    if (radius < 52 || dist(q, c) > radius * 1.82) continue;
    const merit = radius * grade - 0.174 * (dist(q, c) - radius);
    if (best && best.merit >= merit) continue;
    if (ps.some((p, j) => j !== i && intersection(c, q, p, ps[(j + 1) % ps.length]))) continue;
    best = { q, u, v, radius, merit, road: roads[i] };
  }
  return best;
}
export function simplePlot(ps) {
  if (area(ps) <= 0 || ps.length > 48) return false;
  for (let i = 0; i < ps.length; i++) {
    if (dist2(ps[i], ps[(i + 1) % ps.length]) < 0.01) return false;
    for (let j = i + 2; j < ps.length; j++) {
      if (!i && j === ps.length - 1) continue;
      if (intersection(ps[i], ps[(i + 1) % ps.length], ps[j], ps[(j + 1) % ps.length])) return false;
    }
  }
  return true;
}

// Candidate cuts are the actual recursive sides used by the neighbourhood.
// Only a selected branch is reserved. The rest of that district can still
// receive all its regular blocks, service drives and pedestrians.
export function reserveLandmarks(w, t, districts, wet, waterAreas, visit) {
  const kinds = landmarkProgramme(t, t.form === 'bay' ? w.home.s : undefined);
  if (!kinds.length) return [];
  const reach = t.metro ? 10000 : t.r * 0.69;
  const ranked = [];
  for (const d of districts) {
    const A = area(d.face.ps),
      radius = dist(d.c, t.p);
    if (A < 27700 || A > 9700000 || radius > reach) continue;
    ranked.push({
      d,
      cost: radius * (0.79 + roll(hash(d.id, t.s), 319) * 0.42) + Math.max(A - 2200000, 0) * 0.00046
    });
  }
  ranked.sort((a, b) => a.cost - b.cost);
  const plots = [];
  for (const { d } of ranked.slice(0, 56)) {
    visit(d, (face, base, A) => {
      if (A < 27700 || A > 159000) return;
      const { ps } = face,
        c = centroid(ps);
      if (!contains(c, ps) || !simplePlot(ps) || dist2(c, t.p) > reach ** 2 || dist2(c, t.p) < 310 ** 2) return;
      if (
        face.roads.some(
          f =>
            f.tags.railway ||
            f.tags.highway?.startsWith('motorway') ||
            f.tags.highway === 'trunk' ||
            !f.tags.highway
        )
      )
        return;
      const front = plotFront(face, c);
      if (!front || front.radius ** 2 * 4 < A * 0.28) return;
      const box = bounds(ps);
      // A long local cut may be removed by a channel elsewhere in this
      // ward. Exclude it even if the plot itself sits comfortably inland.
      const edge = front.road;
      if (
        edge.id.startsWith(d.id) &&
        wet.test(
          pad(edge.box, 100),
          g =>
            g.f.width > 10 &&
            edge.p.some(
              (p, i) =>
                segDist2(p, g.a, g.b) < (g.f.widths[g.i] * 0.5 + 4) ** 2 ||
                (i && intersection(edge.p[i - 1], p, g.a, g.b))
            )
        )
      )
        return;
      if (wet.test(pad(box, 124), g => segDist2(c, g.a, g.b) < (Math.sqrt(A) * 0.85 + g.f.width / 2 + 12) ** 2))
        return;
      if (waterAreas.some(f => hits(box, f.box) && overlaps(ps, f.p))) return;
      if (land(w, ...c) < 0.008 || ps.some(p => land(w, ...p) < 0.005)) return;
      if (
        (t.coast || t.form === 'bay') &&
        sheets(w, pad(box, 35), 14, 'sea').some(f => hits(box, f.box) && overlaps(ps, f.p))
      )
        return;
      plots.push({ d, face, base, A, c, box, ...front });
    });
    if (
      plots.length >= kinds.length * 10 &&
      plots.filter(p => p.radius > 82).length >= kinds.length * 2 &&
      new Set(plots.map(p => p.d.id)).size >= kinds.length + 1
    )
      break;
  }
  const sites = [];
  for (const kind of kinds) {
    const wanted = {
      palace: 124,
      observation_tower: 112,
      residence: 105,
      museum: 98,
      opera_house: 89,
      monument: 85
    }[kind];
    let best,
      cost = Infinity;
    for (const plot of plots) {
      if (plot.d.reserved?.has(plot.base)) continue;
      const nearest = sites.reduce((d, s) => Math.min(d, dist(s.p, plot.c)), Infinity);
      const quality =
        Math.max(0, wanted - plot.radius) * 3 +
        (plot.d.reserved ? 240 : 0) +
        Math.abs(plot.radius - wanted) * 0.45 -
        0.32 * plot.merit;
      const score =
        quality +
        dist(t.p, plot.c) * 0.012 +
        Math.max(0, 1550 - nearest) * 0.18 +
        28 * roll(hash(plot.base + kind, t.s), 5);
      if (score < cost) {
        best = plot;
        cost = score;
      }
    }
    if (!best) continue;
    (best.d.reserved ??= new Set()).add(best.base);
    sites.push(drawEstate(w, t, best, kind));
  }
  return sites;
}

// Join an existing public walk to a street behind a large garden. Work
// from the main entrance outwards, so an isolated service yard or a path
// inside a closed court can never attract a second entrance.
function gardenApproach(plot, main, parts) {
  const { face, c, q, v, u } = plot;
  const paths = parts.filter(f => f.tags.highway === 'footway' && !f.tags.access);
  const reachable = [q];
  for (const p of reachable) {
    for (let i = paths.length - 1; i >= 0; i--)
      if (paths[i].p.some(x => dist2(p, x) < 1e-6)) {
        reachable.push(...paths[i].p);
        paths.splice(i, 1);
      }
  }
  const obstacles = [
    main,
    ...parts.filter(
      f =>
        f.tags.landuse === 'flowerbed' || f.tags.natural === 'water' || f.tags.barrier || f.tags.natural === 'tree'
    )
  ];
  const candidates = [];
  for (let i = 0; i < face.ps.length; i++) {
    const a = face.ps[i],
      b = face.ps[(i + 1) % face.ps.length],
      road = face.roads[i],
      tags = road.tags;
    if (
      !streetGrade[tags.highway] ||
      tags.bridge ||
      tags.tunnel ||
      tags.access === 'private' ||
      tags.foot === 'no' ||
      road === plot.road
    )
      continue;
    for (const end of reachable) {
      if (dot(sub(end, c), v) < plot.radius * 0.3) continue;
      const start = nearest(end, a, b);
      const run = dist(start, end);
      if (
        run < 17 ||
        run > 170 ||
        Math.min(dist(a, start), dist(b, start)) < 12 ||
        dot(sub(start, end), v) < run * 0.52
      )
        continue;
      candidates.push({ start, end, i, score: run + 0.8 * Math.abs(dot(sub(end, c), u)) });
    }
  }
  for (const { start, end, i } of candidates.sort((a, b) => a.score - b.score)) {
    if (face.ps.some((p, j) => j !== i && intersection(start, end, p, face.ps[(j + 1) % face.ps.length])))
      continue;
    if (
      obstacles.some(f =>
        f.p.some((p, j) => {
          if (f.kind === 'point') return segDist2(p, start, end) < 3 ** 2;
          if (!j && f.kind !== 'area') return false;
          const a = f.p.at(j - 1);
          return (
            intersection(start, end, a, p) ||
            Math.min(segDist2(p, start, end), segDist2(start, a, p), segDist2(end, a, p)) < 2 ** 2
          );
        })
      )
    )
      continue;
    const gate = add(start, unit(sub(end, start)), 10);
    parts.push(
      line(
        main.id + '/garden-walk',
        [start, gate, end],
        { highway: 'footway', surface: 'paving_stones', width: '2.6' },
        { site: main.id, detail: 14 }
      ),
      point(
        main.id + '/garden-gate',
        gate,
        { barrier: 'entrance', foot: 'yes', width: '2.6' },
        { site: main.id, detail: 16 }
      )
    );
    return;
  }
}

// Local coordinates use 100 units from the site centre to the setback. -Y
// always faces the street. Distinct paths meet at shared real coordinates.
function drawEstate(w, t, plot, kind) {
  const { c, q, u, v, road } = plot,
    id = t.id + '/landmark/' + kind;
  const seed = hash(id, t.s),
    r = random(seed),
    index = landmarkKinds.indexOf(kind);
  const stem = kind === 'residence' || kind === 'museum' ? t.name : placeName(t.l, seed);
  const name = placePhrase(t.l, landmarkWords[t.l][index], stem);
  const scale = Math.min(plot.radius, kind === 'palace' ? 153 : kind === 'observation_tower' ? 122 : 138) / 100;
  const at = ([x, y]) => add(add(c, u, x * scale), v, y * scale);
  const props = { name, ['name:' + languages[t.l].code]: name };
  const parts = [];
  const generated = (detail = 15, surface) => ({ site: id, detail, ...(surface ? { surface } : {}) });
  const serial = key => id + '/' + key + '/' + parts.length;
  function shape(path, tags, surface, detail = 15) {
    const ps = path.map(at);
    if (area(ps) < 0) ps.reverse();
    parts.push(polygon(serial(surface), ps, tags, generated(detail, surface)));
  }
  const rect = (x, y, w, h) => [
    [x - w / 2, y - h / 2],
    [x + w / 2, y - h / 2],
    [x + w / 2, y + h / 2],
    [x - w / 2, y + h / 2]
  ];
  const ellipse = (x, y, a, b = a, n = 36) =>
    Array.from({ length: n }, (_, i) => [x + Math.sin((i * TAU) / n) * a, y - Math.cos((i * TAU) / n) * b]);
  function fountain(x, y, w, h = w) {
    shape(ellipse(x, y, w, h), { amenity: 'fountain', natural: 'water' }, 'pool', 15);
    if (w > 6)
      shape(ellipse(x, y, 1.55, 1.55, 12), { artwork_type: 'sculpture', tourism: 'artwork' }, 'stone', 17);
  }
  function pave(path) {
    shape(path, { 'area:highway': 'pedestrian', surface: 'paving_stones' }, 'paving', 14);
  }
  function lawn(path, flowers = false) {
    shape(path, flowers ? { landuse: 'flowerbed' } : { landuse: 'grass' }, flowers ? 'flowers' : 'lawn');
  }
  function tree(x, y) {
    parts.push(
      point(
        serial('tree'),
        at([x, y]),
        { natural: 'tree', leaf_type: 'broadleaved', height: String(r.int(6, 13)) },
        generated(16)
      )
    );
  }
  function hedge(path) {
    parts.push(line(serial('hedge'), path.map(at), { barrier: 'hedge', height: '1.2' }, generated(16)));
  }
  const priv = kind === 'residence';
  function avenue(path, width = 2.6, drive = false) {
    const ps = path.map(p => (p === null ? q : at(p)));
    const tags = drive ? { highway: 'service', service: 'driveway' } : { highway: 'footway' };
    tags.surface = drive ? 'paved' : 'paving_stones';
    tags.width = (width * scale).toFixed(1);
    if (priv) tags.access = 'private';
    parts.push(line(serial('path'), ps, tags, generated(14)));
    return parts.at(-1);
  }
  function ring(path, width, drive = false) {
    avenue(path.concat([path[0]]), width, drive);
  }
  let main, gardenDoor, towerSpan;
  function building(path, tags, focus, entry, holes = []) {
    const ps = path.map(at);
    if (area(ps) < 0) ps.reverse();
    main = polygon(id, ps, { ...props, ...tags }, { landmark: kind, focus: at(focus), detail: 11 });
    if (holes.length) main.holes = holes.map(h => h.map(at));
    parts.push(
      point(id + '/door', at(entry), { entrance: 'main', ...(priv ? { access: 'private' } : {}) }, generated(16))
    );
  }
  const two = [-1, 1];
  const grounds = {
    leisure: 'garden',
    'garden:type': 'ornamental',
    'garden:style': 'formal',
    access: priv ? 'private' : 'yes'
  };
  parts.push(polygon(id + '/grounds', plot.face.ps, grounds, generated(12, 'estate')));
  const classical = {
    'building:material': r.pick(['stone', 'brick', 'stone']),
    'roof:material': r.pick(['slate', 'copper', 'tiles'])
  };
  const year = (lo, hi) => String(r.int(lo, hi));
  if (kind === 'palace') {
    // Projecting corner pavilions flank a court. Some palace wings surround a
    // second, enclosed court. The rear parterre follows the central axis.
    const a = r(50, 67),
      opening = a - r(15, 20),
      tip = r(-49, -34),
      closed = r() > 0.46;
    const rear = closed ? 36 : 25,
      entry = closed ? -10 : -5;
    const east = [
      [12, entry],
      [12, entry + 4],
      [opening, entry + 4],
      [opening, tip + 9],
      [opening - 4, tip + 9],
      [opening - 4, tip],
      [a + 4, tip],
      [a + 4, tip + 12],
      [a, tip + 12],
      [a, rear - 10],
      [a + 4, rear - 10],
      [a + 4, rear + 4],
      [a - 14, rear + 4],
      [a - 14, rear],
      [13, rear],
      [13, rear + 4]
    ];
    const plan = east.concat(
      east
        .slice()
        .reverse()
        .map(([x, y]) => [-x, y])
    );
    pave(rect(0, -23, opening * 2 - 2, 61));
    const levels = r.int(2, 4);
    building(
      plan,
      {
        historic: 'castle',
        castle_type: 'palace',
        building: 'yes',
        tourism: 'attraction',
        ...classical,
        start_date: year(1530, 1887),
        height: String(9 + levels * 5),
        'building:levels': String(levels),
        'roof:shape': 'hipped'
      },
      [0, entry + 6],
      [0, entry],
      closed ? [rect(0, 13, opening * 1.65, 15)] : []
    );
    const poolY = -67;
    pave(ellipse(0, poolY, 26, 17));
    fountain(0, poolY, 11, 6);
    avenue([null, [0, -83]], 6);
    ring(ellipse(0, poolY, 23, 16), 5);
    avenue(
      [
        [0, -51],
        [0, entry]
      ],
      6
    );
    const approaches = [];
    for (const s of two) {
      const far = avenue(
        [
          [s * 23, poolY],
          [s * 83, poolY],
          [s * 83, 86],
          [s * 15, 86],
          [0, 86]
        ],
        3.5
      );
      const near = avenue([
        [s * 83, 49],
        [s * 54, 49],
        [s * 14, 49],
        [0, 49]
      ]);
      approaches.push({ s, near, far });
      for (const x of [30, 62]) {
        const parterre = rect(s * x, 67, 25, 27);
        hedge([...parterre, parterre[0]]);
        if (x === 30) {
          for (const a of two)
            for (const b of two)
              lawn(
                [
                  [s * x + a * 1.7, 67 + b * 1.7],
                  [s * x + a * 10, 67 + b * 1.7],
                  [s * x + a * 10, 67 + b * 11],
                  [s * x + a * 1.7, 67 + b * 8]
                ],
                true
              );
        } else lawn(ellipse(s * x, 67, 8, 9), true);
      }
      for (let y = -90; y <= 94; y += 12) tree(s * 92, y);
      for (let x = 33; x < 84; x += 12) {
        tree(s * x, -76);
        tree(s * x, -58);
      }
      for (let x = 11; x <= 86; x += 12) tree(s * x, 95);
    }
    if (r() > 0.42) {
      shape(rect(0, 67, 14, 25), { natural: 'water', water: 'pond' }, 'pool');
      // End the approaches at the actual corners instead of running
      // two overlapping paths across the near and far ends of the pool.
      for (const { s, near, far } of approaches) {
        near.p[near.p.length - 1] = at([s * 11.5, 49]);
        far.p[far.p.length - 1] = at([s * 11.5, 86]);
        near.box = bounds(near.p);
        far.box = bounds(far.p);
      }
      ring(rect(0, 67.5, 23, 37), 2.8);
    } else {
      fountain(0, 67, 7);
      ring(ellipse(0, 67, 12), 2.8);
      avenue([
        [0, 49],
        [0, 55]
      ]);
      avenue([
        [0, 79],
        [0, 86]
      ]);
    }
  } else if (kind === 'residence') {
    const width = r(24, 33),
      wings = r(51, 65),
      porch = r(9, 15),
      front = [0, -18],
      rear = [0, 22];
    const east = [
      [porch, -18],
      [porch, -12],
      [width, -12],
      [width, -3],
      [wings - 11, -3],
      [wings - 11, -10],
      [wings + 6, -10],
      [wings + 6, 13],
      [wings - 11, 13],
      [wings - 11, 4],
      [width, 4],
      [width, 14],
      [porch, 14]
    ];
    const rotunda = Array.from({ length: 11 }, (_, i) => {
      if (i === 5) return rear;
      const angle = ((i + 1) * Math.PI) / 12;
      return [porch * Math.cos(angle), 14 + 8 * Math.sin(angle)];
    });
    building(
      [
        front,
        ...east,
        ...rotunda,
        ...east
          .slice()
          .reverse()
          .map(([x, y]) => [-x, y])
      ],
      {
        building: 'mansion',
        office: 'government',
        government: 'executive',
        access: 'private',
        ...classical,
        'roof:shape': 'hipped',
        'building:levels': String(r.int(2, 3)),
        height: year(16, 22),
        start_date: year(1765, 1968)
      },
      [0, 0],
      front
    );
    gardenDoor = point(
      id + '/door/garden',
      at(rear),
      { entrance: 'secondary', access: 'private' },
      { ...generated(16), entranceFor: id }
    );
    pave(rect(0, -19, 37, 13));
    avenue([null, [0, -71]], 5, true);
    ring(ellipse(0, -48, 44, 23), 5.5, true);
    avenue([[0, -25], front], 5);
    lawn(ellipse(0, -48, 34, 15));
    fountain(0, -48, 8, 5);
    const garden = ellipse(0, 57, 46, 27);
    lawn(garden);
    ring(garden, 2.8);
    avenue([rear, [0, 30]]);
    for (const s of two) {
      avenue(
        [
          [s * 44, -48],
          [s * 69, -44],
          [s * 79, -22],
          [s * 80, 17],
          [s * 70, 41],
          [s * 46, 57]
        ],
        3
      );
      // The diagonal walk passes x = ±58 at y = 49. Leave room for the
      // five-unit bed radius and the full paving width after rotation.
      for (const y of [36, 58, 80]) lawn(ellipse(s * 58, y, 4, 5), true);
      for (let i = 0; i < 16; i++) tree(s * r(85, 97), -91 + i * 12);
      for (let x = 15; x < 91; x += 13) {
        tree(s * x, -86);
        tree(s * x, 91);
      }
      for (const x of [17, 28]) tree(s * x, -48);
    }
  } else if (kind === 'observation_tower') {
    // The named structure is a tower node. Four individual polygonal
    // pedestals leave an open plaza that can be crossed on foot.
    const height = r.int(153, 439),
      span = Math.max(26, Math.min(51, (height * 0.115) / scale));
    main = point(
      id,
      c,
      {
        ...props,
        man_made: 'tower',
        'tower:type': 'observation',
        'tower:construction': 'lattice',
        tourism: 'viewpoint',
        material: 'steel',
        height: String(height),
        start_date: year(1893, 2023)
      },
      { landmark: kind, focus: c, detail: 11 }
    );
    towerSpan = span * scale;
    const radius = span + 20;
    pave([
      [-radius, -radius + 10],
      [-radius + 10, -radius],
      [radius - 10, -radius],
      [radius, -radius + 10],
      [radius, radius - 10],
      [radius - 10, radius],
      [-radius + 10, radius],
      [-radius, radius - 10]
    ]);
    for (const a of two)
      for (const b of two) {
        const k = span * 0.29;
        const foot = [
          [-0.9, -0.42],
          [-0.42, -0.9],
          [0.88, -0.9],
          [1.08, 0.1],
          [1.08, 1.08],
          [0.1, 1.08],
          [-0.9, 0.88]
        ];
        shape(
          foot.map(([x, y]) => [a * (span + x * k), b * (span + y * k)]),
          { man_made: 'column', material: 'stone', height: '6', area: 'yes' },
          'stone',
          13
        );
        lawn(
          [
            [a * (radius + 5), b * Math.max(51, radius + 5)],
            [a * (radius + 5), b * 83],
            [a * 83, b * 83],
            [a * 83, b * Math.max(51, radius + 5)]
          ],
          true
        );
        for (let i = 0; i <= 6; i++) {
          tree(a * (12 + i * 12), b * 96);
          tree(a * 96, b * (12 + i * 12));
        }
      }
    avenue([null, [0, -88], [0, -radius], [0, 0], [0, radius], [0, 88]], 6);
    avenue(
      [
        [-88, 0],
        [0, 0],
        [88, 0]
      ],
      5
    );
    ring(rect(0, 0, 176, 176), 3.5);
    ring(ellipse(0, 0, span * 0.72), 3);
    for (const s of two) {
      const x = (radius + 88) / 2;
      for (const t of two) shape(rect(s * x, t * 28, 8, 38), { natural: 'water', water: 'pond' }, 'pool');
    }
  } else if (kind === 'museum') {
    const a = r(62, 75),
      inner = a * 0.61,
      y = r(27, 36);
    const half = [
      [16, -y - 7],
      [16, -y],
      [a - 17, -y],
      [a - 17, -y - 4],
      [a + 3, -y - 4],
      [a + 3, -y + 12],
      [a, -y + 12],
      [a, y - 9],
      [a + 3, y - 9],
      [a + 3, y + 5],
      [a - 17, y + 5],
      [a - 17, y],
      [17, y],
      [17, y + 5]
    ];
    const levels = r.int(2, 5);
    building(
      [
        ...half,
        ...half
          .slice()
          .reverse()
          .map(([x, y]) => [-x, y])
      ],
      {
        building: 'museum',
        tourism: 'museum',
        museum: r.pick(['art', 'history', 'science']),
        ...classical,
        start_date: year(1840, 2014),
        'building:levels': String(levels),
        height: String(7 + levels * 5),
        'roof:shape': 'gabled'
      },
      [0, 0],
      [0, -y - 7],
      two.map(s => rect(s * inner, 0, a * 0.49, y * 1.11))
    );
    pave(rect(0, -60, 108, 48));
    avenue([null, [0, -74], [0, -y - 7]], 7);
    for (const s of two) {
      const turn = [s * 31, -74];
      avenue([[0, -74], turn, [s * 85, -74], [s * 85, 68], [0, 68]], 4);
      fountain(s * 31, -58, 7);
      avenue([turn, [s * 31, -66]]);
      for (let i = 0; i < 11; i++) tree(s * 94, i * 15 - 78);
      for (let x = 10; x < 88; x += 12) {
        tree(s * x, 87);
        tree(s * x, 55);
      }
      lawn(ellipse(s * inner, 0, 9, 9), true);
    }
    avenue([
      [0, 68],
      [0, y + 5]
    ]);
  } else if (kind === 'opera_house') {
    const radius = r(35, 49),
      depth = r(37, 49);
    const arc = Array.from({ length: 23 }, (_, i) => [
      radius * Math.sin(((i - 11) * Math.PI) / 22),
      -depth * Math.cos(((i - 11) * Math.PI) / 22)
    ]);
    const hall = [
      [radius, 15],
      [28, 15],
      [28, 24],
      [40, 24],
      [40, 53],
      [22, 53],
      [22, 59],
      [-22, 59],
      [-22, 53],
      [-40, 53],
      [-40, 24],
      [-28, 24],
      [-28, 15],
      [-radius, 15]
    ];
    building(
      [...arc, ...hall],
      {
        building: 'theatre',
        amenity: 'theatre',
        'theatre:genre': 'opera',
        ...classical,
        height: year(26, 45),
        'building:levels': String(r.int(3, 6)),
        'roof:shape': 'dome',
        start_date: year(1840, 2008)
      },
      [0, 0],
      [0, -depth]
    );
    pave(ellipse(0, -37, 78, 51));
    avenue([null, [0, -69], [0, -depth]], 7);
    for (const s of two) {
      fountain(s * 54, -33, 7);
      avenue(
        [
          [0, -69],
          [s * 47, -61],
          [s * 72, -34],
          [s * 72, 53],
          [s * 62, 73],
          [0, 73]
        ],
        4.2
      );
      for (let j = -8; j <= 8; j++) tree(s * 88, j * 11);
      for (let i = 0; i < 5; i++) tree(s * (7 + i * 14), 88);
      lawn(rect(s * 55, 33, 15, 52), true);
    }
  } else {
    const a = r(11, 16),
      h = r.int(23, 82);
    pave(ellipse(0, 0, 43));
    for (let k = 26; k > 17; k -= 4)
      shape(ellipse(0, 0, k, k, 8), { area: 'yes', surface: 'stone', 'area:highway': 'steps' }, 'stone', 15);
    const plinth = ellipse(0, 0, a, a, 8).map(at);
    main = polygon(
      id,
      plinth,
      {
        ...props,
        historic: 'monument',
        material: r.pick(['stone', 'bronze', 'marble']),
        height: String(h),
        start_date: year(1750, 1996)
      },
      { landmark: kind, focus: c, detail: 11 }
    );
    ring(ellipse(0, 0, 35), 4);
    avenue([null, [0, -84], [0, -35]], 5);
    for (const s of two) {
      avenue(
        [
          [0, -84],
          [s * 84, -84],
          [s * 84, 84],
          [0, 84]
        ],
        3.2
      );
      avenue(
        [
          [s * 35, 0],
          [s * 84, 0]
        ],
        3
      );
      for (const t of two) {
        const bed = rect(s * 53, t * 53, 41, 41);
        hedge([...bed, bed[0]]);
        fountain(s * 53, t * 53, 9);
        for (let j = 1; j < 9; j++) {
          tree(s * 94, t * j * 11);
          tree(s * j * 11, t * 94);
        }
      }
    }
    avenue(
      [
        [0, 35],
        [0, 84]
      ],
      4
    );
  }
  // Irregular pieces of the plot outside the formal axes keep some mature
  // trees. Leave the entrance clear and avoid any branch over the pavement.
  const [x0, y0, x1, y1] = plot.box,
    treeSeed = random(seed + 712),
    groves = [];
  for (let j = 0; j < Math.floor(plot.A / 1950); j++) {
    const anchor = [treeSeed(x0, x1), treeSeed(y0, y1)];
    for (let n = 0; n < 6; n++) {
      const p = [anchor[0] + treeSeed(-21, 21), anchor[1] + treeSeed(-21, 21)];
      const rel = sub(p, c),
        x = dot(rel, u) / scale,
        y = dot(rel, v) / scale;
      if (Math.max(Math.abs(x), Math.abs(y)) < 105 || (y < 0 && Math.abs(x) < 13) || !contains(p, plot.face.ps))
        continue;
      if (
        plot.face.ps.some((a, i) => segDist2(p, a, plot.face.ps[(i + 1) % plot.face.ps.length]) < 150) ||
        groves.some(a => dist2(a, p) < 62)
      )
        continue;
      groves.push(p);
      tree(x, y);
    }
  }
  // Leave some frontages open. Work after the planting pass so the new
  // gate does not renumber paths or displace any existing trees.
  if (!priv && plot.A >= 45000) gardenApproach(plot, main, parts);
  if (priv && roll(seed, 712) < 0.65) {
    const drive = parts.find(f => f.tags.service === 'driveway');
    const axis = unit(sub(drive.p[1], q)),
      side = normal(axis);
    const setback = Math.min(dist(...drive.p) * 0.42, 17 + roll(seed, 713) * 6);
    const gate = add(q, axis, setback),
      half = Number(drive.tags.width) / 2 + 0.85;
    const posts = two.map(s => add(gate, side, s * half));
    const clear = (a, b) =>
      contains(a, plot.face.ps) &&
      contains(b, plot.face.ps) &&
      !plot.face.ps.some((p, i) => {
        const next = plot.face.ps[(i + 1) % plot.face.ps.length];
        return (
          intersection(a, b, p, next) ||
          Math.min(segDist2(a, p, next), segDist2(b, p, next), segDist2(p, a, b)) < 9 ** 2
        );
      }) &&
      !parts.some(f => f.tags.natural === 'tree' && segDist2(f.p[0], a, b) < 3.25 ** 2);
    if (setback >= 12 && clear(...posts)) {
      drive.p.splice(1, 0, gate);
      parts.push(
        point(
          id + '/gate',
          gate,
          { barrier: 'gate', access: 'private', width: (2 * half).toFixed(1) },
          { ...generated(16), posts }
        )
      );
      for (const [index, s] of two.entries()) {
        const a = posts[index];
        for (let width = 13 + roll(seed, 714) * 12; width >= 5; width -= 3) {
          const b = add(a, side, s * width);
          if (!clear(a, b)) continue;
          parts.push(
            line(id + '/front-hedge/' + index, [a, b], { barrier: 'hedge', height: '1.5' }, generated(16))
          );
          break;
        }
      }
    }
  }
  // Append after the numbered walks, plantings and gate to retain their IDs.
  if (gardenDoor) parts.push(gardenDoor);
  if (towerSpan) {
    // The shaft sits in one quadrant of the local cross. Its
    // dimensions are in metres, independent of the size of the estate.
    const here = (x, y) => add(add(c, u, x), v, y),
      arrival = here(6, 4),
      shaft = here(6, 6.6),
      height = Math.round(Number(main.tags.height) * 0.918 + 3),
      base = w.groundAt(...arrival),
      elevation = base + height,
      lift = id + '/lift',
      deck = id + '/deck',
      floor = rect(0, 0, 26, 26).map(([x, y]) => here(x, y)),
      upper = { stratum: { level: Math.round(elevation * 100) }, structure: { start: elevation } };
    main.arrival = arrival;
    main.viewing = { lift, deck, shaft, span: towerSpan, height, base, elevation, floor };
    main.tags['observation:height'] = String(height);
    const landing = { highway: 'elevator', wheelchair: 'yes', access: 'yes', ref: 'A' };
    parts.push(
      line(
        lift + '/walk',
        [here(6, 0), arrival],
        { highway: 'footway', width: '2.4', surface: 'paving_stones', wheelchair: 'yes' },
        generated(14)
      ),
      point(lift + '/0', arrival, { ...landing, level: '0', entrance: 'main' }, { ...generated(16), lift }),
      point(
        lift + '/1',
        arrival,
        { ...landing, level: '1', layer: '1', ele: elevation.toFixed(2) },
        { ...generated(17), lift, ...upper }
      ),
      polygon(
        deck,
        floor,
        { man_made: 'observation_deck', level: '1', layer: '1', access: 'yes', wheelchair: 'yes',
          ele: elevation.toFixed(2), min_height: String(height - 1), height: String(height), area: 'yes' },
        { ...generated(16), lift, ...upper }
      )
    );
  }
  // The survey point remains in the building. The visit ends at the
  // public street on both gated and ungated residential estates.
  if (priv) main.arrival = q.slice();
  main.city = t.name;
  main.design = { axis: u, centre: c, scale };
  return {
    id,
    name,
    type: kind,
    city: t.name,
    cityId: t.id,
    feature: main,
    p: main.focus,
    centre: c,
    front: q,
    road: road.id,
    box: plot.box,
    span: scale * 242,
    z: Math.max(16.8, Math.min(18.5, Math.log2(64000000 / (scale * 242)))),
    parts: [main, ...parts]
  };
}
