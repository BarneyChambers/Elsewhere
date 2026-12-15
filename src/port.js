import {
  add,
  sub,
  unit,
  normal,
  dot,
  dist,
  lerp,
  contains,
  rectangle,
  intersection,
  random,
  hash,
  clamp,
  centerBox,
  line,
  polygon,
  point,
  bounds,
  hits
} from './math.js';
import { floorFinish, quayDatum } from './grade.js';
import { transport } from './network.js';

// The harbour already owns the pier polygons, the loading lanes and the
// crane centres. Fit the cargo to each surveyed deck, including its clipped
// landward edge. The deck is a structure above water, not a change in tide.
export const cargoPalette = ['#a64935', '#216476', '#36807d', '#b97535', '#81928d', '#733c36', '#2d507b'];

function portInside(ps, outline) {
  return ps.every(
    (p, i) => contains(p, outline) && !outline.some((q, j) => intersection(ps.at(i - 1), p, outline.at(j - 1), q))
  );
}

function berthSurvey(deck, water) {
  const parts = water.filter(f => f.quay === deck.id);
  const drive = parts.find(f => f.tags.highway && !f.id.endsWith('/loading'));
  if (!drive) return;
  const [, root] = drive.p,
    tip = drive.p.at(-1);
  const u = unit(sub(tip, root)),
    v = normal(u);
  const cranes = parts.filter(f => f.tags.man_made === 'crane');
  const sign = cranes.length && dot(sub(cranes[0].p[0], root), v) < 0 ? -1 : 1;
  const across = v.map(q => q * sign);
  const axis = p => dot(sub(p, root), u),
    side = p => dot(sub(p, root), across);
  const at = (x, y = 0) => add(add(root, u, x), across, y);
  const half = Math.min(Math.max(...deck.p.map(side)), -Math.min(...deck.p.map(side)));
  const span = dist(root, tip);
  const loading = parts.find(f => f.id.endsWith('/loading'));
  const lane = loading ? Math.max(...loading.p.map(side)) : half - 27;
  if (half < 51 || span < 230 || !portInside(rectangle(at(span * 0.61), u, span * 0.66, half * 1.76), deck.p))
    return;
  const code = (deck.id.includes('quay-1/') ? 'A' : 'B') + (1 + Number(deck.id.split('/').at(-1)));
  return { deck, code, drive, root, u, across, at, axis, side, cranes, parts, span, half, lane, loading };
}

// A branch enters the rail shed and descends through a sealed box beneath
// the quay. Pick an actual intermediate mainline vertex. The final tangent
// follows that rail, with enough distance for the climb out of the bore.
function freightBore(w, t, m, survey, portal, tags, id, meta) {
  const { u, at, half } = survey;
  const start = at(portal, -half + 11);
  const candidates = [];
  // A short metropolitan branch may end before it has enough climb.
  // A regional through line can offer a longer, gentler approach.
  const mainlines = transport(w, centerBox(t.p, 15600), 2).filter(
    f => f.tags.railway === 'rail' && (f.from === t.id || f.to === t.id)
  );
  for (const track of [...m.network, ...mainlines]) {
    if (track.tags.railway !== 'rail' || track.tags.tunnel || track.tags.bridge) continue;
    for (let i = 1; i < track.p.length - 1; i++) {
      if (track.works?.[i] || track.works?.[i + 1]) continue;
      const end = track.p[i],
        d = dist(start, end);
      if (d < 3600 || d > 13800 || dist(end, t.p) > 14600) continue;
      const axis = unit(sub(end, start)),
        inland = -dot(axis, u);
      if (inland < 0.6) continue;
      const v = unit(sub(track.p[i + 1], track.p[i - 1]));
      const approach = dot(v, axis);
      const top = w.groundAt(...end);
      if (top < 13 || (top + 10) / (d - 480) > 0.031) continue;
      const score =
        d + 2600 * (1 - inland) + 1950 * (1 - Math.abs(approach)) + (track.tags.usage === 'main' ? 1400 : 0);
      candidates.push({ end, d, top, v, approach, score, track });
    }
  }
  candidates.sort((a, b) => a.score - b.score);
  for (const { end, d, top, v, approach, track } of candidates.slice(0, 32)) {
    const a = add(start, u, -d * 0.32),
      b = add(end, v, (approach < 0 ? 1 : -1) * d * 0.26);
    const path = [start],
      chain = [0],
      n = Math.ceil(d / 105);
    for (let i = 1; i <= n; i++) {
      const k = i / n;
      const l = lerp(a, b, k);
      const p = i === n ? end : lerp(lerp(lerp(start, a, k), l, k), lerp(l, lerp(b, end, k), k), k);
      chain.push(chain.at(-1) + dist(path.at(-1), p));
      path.push(p);
    }
    const total = chain.at(-1);
    const heights = chain.map(s => Math.max(-8.5, quayDatum - 0.032 * s, top - 0.032 * (total - s)));
    if (path.some((p, i) => i && chain[i] > 420 && total - chain[i] > 410 && heights[i] > w.groundAt(...p) - 4))
      continue;
    const branch = line(
      id + '/bore',
      path,
      {
        ...tags,
        railway: 'rail',
        service: 'spur',
        tunnel: 'yes',
        layer: '-3',
        name: t.name + ' Freight Link'
      },
      {
        ...meta('bore', 13, { metres: total, connection: track.id, line: track.tags.name }),
        structure: { start: quayDatum, path, heights },
        stratum: { level: -3, street: [start, end] }
      }
    );
    const turnout = point(
      id + '/switch',
      end,
      { railway: 'switch' },
      {
        ...meta('junction', 16, { connection: track.id }),
        structure: { start: top }
      }
    );
    return [branch, turnout];
  }
  return [];
}

// Generate the individual stacks from their compact yard plan in both
// clients. A clipped export keeps the original origin and compass bearing.
export function cargoStacks(f) {
  const { centre, u, rows, cols, cells } = f.port;
  const v = normal(u);
  const out = [];
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      const k = j * cols + i,
        cell = cells[k];
      if (!cell) continue;
      const p = add(add(centre, u, (i - (cols - 1) / 2) * 12.75), v, (j - (rows - 1) / 2) * 2.94);
      out.push({ p, u, tiers: cell >> 3, paint: cell & 7, index: k });
    }
  return out;
}

function mooring(w, m, q) {
  if (!q.cranes.length || q.span < 385) return;
  const { u, at, span, half, cranes, axis } = q;
  const len = Math.min(248, span * 0.48);
  const s = clamp(axis(cranes[Math.floor(cranes.length / 2)].p[0]), len / 2 + 128, span - len / 2);
  const p = at(s, half + 21);
  const hull = [
    [-0.5, -14],
    [-0.48, -17],
    [0.32, -17],
    [0.44, -12],
    [0.5, 0],
    [0.44, 12],
    [0.32, 17],
    [-0.48, 17],
    [-0.5, 14]
  ].map(([x, y]) => at(s + x * len, half + 21 + y));
  const box = bounds(hull);
  for (const f of m.water) {
    if (!hits(box, f.box)) continue;
    if (
      f.p.some(pt => contains(pt, hull)) ||
      (f.kind === 'area' && contains(p, f.p)) ||
      f.p.some((a, i) => i && hull.some((b, j) => intersection(f.p[i - 1], a, hull.at(j - 1), b)))
    )
      return;
  }
  for (let i = -5; i <= 5; i++)
    for (const y of [half + 2, half + 21, half + 40]) if (!w.terrainAt(...at(s + (i * len) / 10, y)).ocean) return;
  return { p, hull, len, s };
}

function equipTerminal(w, t, m, q, port, rail) {
  const { deck, code, drive, at, u, across, half, span, parts, cranes, loading, lane, axis, side } = q;
  const name = t.name + ' · ' + code,
    id = deck.id + '/freight';
  let count = 0;
  const meta = (kind, detail = 15, data = {}) => ({
    port: { kind, code, deck: deck.id, ...data },
    detail,
    structure: { start: quayDatum }
  });
  const emit = f => port.features.push(f);
  const local = (suffix, kind, x, d, dx, dy, tags, data = {}, detail = 15) => {
    const centre = at(x, d),
      ps = rectangle(centre, u, dx, dy);
    if (!portInside(rectangle(centre, u, dx + 2, dy + 2), deck.p)) return;
    const f = polygon(id + '/' + suffix, ps, tags, meta(kind, detail, { centre, u, dx, dy, ...data }));
    emit(f);
    return f;
  };
  const access = { access: 'private', surface: 'concrete', width: '7.6' };
  const terminal = {
    ...deck,
    tags: { ...deck.tags, name, industrial: 'port', access: 'private' },
    ...meta('deck', 12, { name, root: q.root, u, across, span, half })
  };
  port.replacements.set(deck.id, terminal);
  for (const f of parts) {
    const crane = f.tags.man_made === 'crane';
    const kind = crane ? 'crane' : f === drive ? 'access' : 'lane';
    const data = crane ? { u, across, reach: half - side(f.p[0]), lane: side(f.p[0]) - lane } : {};
    const updated = { ...f, ...meta(kind, f.detail || 12, data) };
    if (f.tags.highway) updated.tags = { ...f.tags, width: f === drive ? '9' : '7.6' };
    if (f === drive) {
      const a = f.p[0];
      updated.structure = { start: w.groundAt(...a), end: quayDatum, a, b: q.root };
    }
    port.replacements.set(f.id, updated);
  }
  const grade = rail ? Math.min(334, Math.floor(span * 0.44)) : 0;
  const railSide = -half + 11;
  let link;
  if (rail && grade >= 199) {
    const tags = { access: 'private', gauge: '1435', railway: 'rail', service: 'siding', usage: 'industrial' };
    const branch = freightBore(w, t, m, q, grade, tags, id, meta);
    if (branch.length) {
      const x1 = grade + 48,
        x2 = span - 78;
      link = line(
        id + '/rail',
        [at(grade, railSide), at(x1, railSide), at(x2, railSide), at(span - 8, railSide)],
        tags,
        meta('siding', 13, { u })
      );
      const passing = line(
        id + '/loop',
        [link.p[1], at(x1 + 45, railSide + 5.3), at(x2 - 45, railSide + 5.3), link.p[2]],
        { ...tags, service: 'yard' },
        meta('siding', 14, { u })
      );
      const hall = local(
        'shed',
        'shed',
        grade + 10,
        railSide,
        30,
        12,
        { man_made: 'goods_shed', name: name + ' Rail Transfer', height: '10', access: 'private' },
        {},
        14
      );
      if (hall) {
        for (const f of [...branch, link, passing]) emit(f);
        port.rail = { link, passing, hall, bore: branch[0], turnout: branch[1] };
      } else link = null;
    }
  }
  // Customs stays on the public side of the gate. Its path shares a
  // vertex with the promenade and ends at an actual entrance.
  const officeX = clamp(
    Math.ceil(Math.max(...deck.p.filter(p => axis(p) < span * 0.5 && side(p) < 0).map(axis), 0) + 19),
    64,
    130
  );
  const office = local(
    'customs',
    'office',
    officeX,
    -18,
    20,
    12,
    {
      building: 'office',
      office: 'customs',
      amenity: 'customs',
      name: name + ' Customs',
      'building:levels': '2',
      height: '7.2',
      material: 'brick'
    },
    {},
    14
  );
  if (office) {
    const door = at(officeX, -12),
      gate = at(officeX, -7);
    office.structure.start += floorFinish;
    emit(
      point(
        office.id + '/door',
        door,
        { entrance: 'main', access: 'customers' },
        {
          ...meta('door', 17),
          entranceFor: office.id,
          structure: office.structure
        }
      )
    );
    emit(
      line(
        id + '/walk',
        [drive.p[0], q.root, at(officeX - 18, -7), gate, door],
        {
          highway: 'footway',
          width: '2.6',
          surface: 'paved',
          access: 'customers'
        },
        { ...meta('walk', 14), structure: port.replacements.get(drive.id).structure }
      )
    );
  }
  const storeX = officeX + 51;
  const warehouse = local(
    'transit',
    'warehouse',
    storeX,
    -23,
    51,
    23,
    {
      building: 'warehouse',
      industrial: 'warehouse',
      name: name + ' Transit Shed',
      height: '9',
      'building:levels': '1',
      material: 'metal',
      access: 'private'
    },
    {},
    14
  );
  if (warehouse) {
    warehouse.structure.start += floorFinish;
    emit(
      point(
        warehouse.id + '/door',
        at(storeX, -11.5),
        { entrance: 'service', access: 'private' },
        {
          ...meta('door', 17),
          entranceFor: warehouse.id,
          structure: warehouse.structure
        }
      )
    );
  }
  const r = random(hash(id, w.s));
  const nextLane = link ? railSide + 16 : -half + 12;
  const start = Math.max(storeX + 42, 177),
    end = span - 20;
  if (
    end > start + 75 &&
    portInside(rectangle(at((start + end) / 2, nextLane * 0.5), u, end - start + 8, -nextLane + 8), deck.p)
  ) {
    emit(
      line(
        id + '/circulation',
        [
          at(start),
          at(start, nextLane + 9),
          at(start + 9, nextLane),
          at(end - 9, nextLane),
          at(end, nextLane + 9),
          at(end)
        ],
        { ...access, highway: 'service', oneway: 'yes' },
        meta('lane', 14)
      )
    );
  }
  const stock = (x, d, cols, rows) => {
    const cells = Array.from({ length: cols * rows }, () =>
      r() < 0.09 ? 0 : (r.int(1, 4) << 3) + r.int(0, cargoPalette.length - 1)
    );
    const boxes = cells.reduce((s, n) => s + (n >> 3), 0);
    if (!boxes) return;
    const n = port.yards.length + 1;
    const f = local(
      'stack' + n,
      'stack',
      x,
      d,
      12.75 * cols,
      2.94 * rows,
      {
        ...access,
        industrial: 'container_yard',
        landuse: 'industrial',
        name: code + ' / ' + String(n).padStart(2, '0'),
        cargo: 'container',
        height: (2.6 * Math.max(...cells.map(n => n >> 3))).toFixed(1),
        'container:count': String(boxes)
      },
      { rows, cols, cells, count: boxes },
      15
    );
    if (f) {
      count += boxes;
      port.yards.push(f);
    }
  };
  for (let x = start + 42; x <= end - 39; x += 68) {
    for (let d = -16; d > nextLane + 12; d -= 13.8) stock(x, d, 4, 3);
  }
  const from = loading ? axis(loading.p[0]) + 39 : 103;
  const until = loading?.p.length > 2 ? axis(loading.p.at(-1)) - 39 : span - 35;
  for (let x = from; x <= until; x += 68) {
    for (let d = 15; d < lane - 11; d += 13.8) stock(x, d, 4, 3);
  }
  const ship = port.ship ? null : mooring(w, m, q);
  if (ship) {
    // Keep the ship's manifest separate from the stock counted ashore.
    const rows = 9,
      cols = Math.floor((ship.len * 0.6) / 12.75);
    const cells = Array.from(
      { length: rows * cols },
      () => (r.int(2, 5) << 3) + r.int(0, cargoPalette.length - 1)
    );
    const aboard = cells.reduce((n, cell) => n + (cell >> 3), 0);
    const vessel = polygon(
      id + '/ship',
      ship.hull,
      {
        man_made: 'vessel',
        ship: 'container',
        name: t.name + ' Trader',
        'container:count': String(aboard),
        access: 'private',
        length: String(Math.round(ship.len))
      },
      {
        ...meta('ship', 13, { u, across, centre: ship.p, metres: ship.len, rows, cols, cells, count: aboard }),
        structure: { start: 5.8 }
      }
    );
    port.ship = vessel;
    emit(vessel);
  }
  const berth = point(
    id + '/berth',
    at(span - 13, 0),
    {
      seamark: 'berth',
      ref: code,
      man_made: 'mooring',
      name: name + ' Container Berth',
      cargo: 'container',
      access: 'private'
    },
    meta('berth', 13, { count, cranes: cranes.length, u })
  );
  emit(berth);
  terminal.port.count = count;
  terminal.port.cranes = cranes.length;
  port.terminals.push({
    deck: terminal,
    drive: port.replacements.get(drive.id),
    berth,
    office,
    warehouse,
    count,
    cranes: cranes.map(f => port.replacements.get(f.id))
  });
  port.count += count;
}

export function workingPort(w, t, m) {
  if (!t?.metro || !t.port || !t.coast) return null;
  if (m.workingPort !== undefined) return m.workingPort;
  const docks = m.water
    .filter(f => f.kind === 'area' && f.tags.man_made === 'pier')
    .map(f => berthSurvey(f, m.water))
    .filter(Boolean);
  if (!docks.length) return (m.workingPort = null);
  // Longer piers with active gantries get first choice of the rail spur.
  const score = q => q.span + (q.cranes.length ? 250 : 0);
  docks.sort((a, b) => score(b) - score(a) || a.code.localeCompare(b.code));
  const port = {
    id: t.id + '/freight',
    name: t.name + ' Container Port',
    features: [],
    terminals: [],
    replacements: new Map(),
    yards: [],
    count: 0
  };
  for (const q of docks) equipTerminal(w, t, m, q, port, !port.rail);
  const main =
    port.terminals.find(a => a.office && a.cranes.length) ||
    port.terminals.find(a => a.office) ||
    port.terminals[0];
  port.main = main;
  port.water = m.water.map(f => port.replacements.get(f.id) || f);
  port.box = bounds(port.terminals.flatMap(a => a.deck.p));
  port.entry = point(
    port.id,
    main.drive.p[0],
    { industrial: 'port', man_made: 'works', name: port.name, cargo: 'container' },
    {
      detail: 11,
      port: { kind: 'port', count: port.count, berths: port.terminals.length },
      structure: { start: main.drive.structure.start }
    }
  );
  port.features.push(port.entry);
  return (m.workingPort = port);
}

export function portDestinations(port) {
  if (!port) return [];
  const { main, rail, entry, ship } = port;
  const rows = [];
  function row(feature, description, p, z = 16, icon = 'road') {
    if (!feature) return;
    rows.push({
      id: feature.id,
      group: 'Container port',
      name: feature.tags.name,
      description,
      p: p || feature.p[0],
      feature,
      z,
      icon
    });
  }
  row(
    entry,
    port.terminals.length + ' working berths · ' + port.count.toLocaleString('en-GB') + ' containers',
    null,
    14.35
  );
  if (main.office)
    row(
      main.office,
      'Public path to the customs office',
      add(main.office.port.centre, main.deck.port.across, 8),
      18.3,
      'building'
    );
  if (ship)
    row(
      ship,
      'Moored container ship · ' + ship.tags.length + ' m',
      add(ship.port.centre, ship.port.across, -30),
      16.9,
      'water'
    );
  if (rail)
    row(
      rail.bore,
      rail.bore.port.line + ' · ' + (rail.bore.port.metres / 1000).toFixed(1) + ' km freight spur',
      add(rail.hall.port.centre, port.replacements.get(rail.hall.port.deck).port.across, 10),
      16.7
    );
  for (const a of port.terminals)
    row(
      a.berth,
      a.count.toLocaleString('en-GB') + ' containers · ' + a.cranes.length + ' cranes',
      a.drive.p.at(-1),
      16.2
    );
  return rows;
}
