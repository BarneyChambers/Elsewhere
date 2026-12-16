// Draw the whole facility in its own coordinate system. Use complete
// features even when only the seaward end of a quay is in the viewport.
function facilityPlan(outline, origin, u, v, background) {
  const canvas = $('elevation');
  canvas.width = 1200;
  canvas.height = 600;
  const ctx = canvas.getContext('2d');
  ctx.scale(2, 2);
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, 600, 300);
  ctx.lineJoin = 'round';
  const local = p => {
    const r = sub(p, origin);
    return [dot(r, u), dot(r, v)];
  };
  const [left, top, right, bottom] = bounds(outline.map(local));
  const scale = Math.min(543 / (right - left), 199 / (bottom - top));
  const at = p => {
    const [x, y] = local(p);
    return [300 + (x - (left + right) / 2) * scale, 143 + (y - (bottom + top) / 2) * scale];
  };
  const path = (ps, fill, stroke, width = 1) => {
    ctx.beginPath();
    ctx.moveTo(...at(ps[0]));
    for (const p of ps.slice(1)) ctx.lineTo(...at(p));
    if (fill) {
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.lineWidth = width;
      ctx.strokeStyle = stroke;
      ctx.stroke();
    }
  };
  const badge = (p, label, color, below = 0) => {
    const [x, y] = at(p);
    ctx.font = 'bold 19px "Noto Sans", sans-serif';
    ctx.textAlign = 'center';
    const w = ctx.measureText(label).width + 15;
    ctx.fillStyle = color;
    ctx.fillRect(x - w / 2, y + below - 14, w, 28);
    ctx.fillStyle = '#fffceb';
    ctx.fillText(label, x, y + below + 7);
  };
  return { canvas, ctx, at, path, badge };
}

function facilityLinks(f, group, title, facts, tour = 'infrastructure') {
  const table = $('architectural-facts');
  table.replaceChildren();
  for (const [key, value] of facts) {
    const item = el('div');
    item.append(el('small', null, key), el('b', null, String(value)));
    table.append(item);
  }
  const list = $('station-stops');
  list.hidden = false;
  list.setAttribute('aria-label', title);
  const destinations =
    tour === 'isles' ? lookupWorld.islandDestinations() : tour === 'heritage'
      ? lookupWorld.heritageDestinations(f.p[0])
      : lookupWorld.infrastructureDestinations(f.p[0]);
  for (const site of destinations.filter(a => a.feature[group] && (group === 'isle' ? a.feature.isle.site === f.isle.site : a.feature[group].id === f[group].id))) {
    const button = el('button', 'facility-link');
    button.append(el('span', null, site.name), el('small', null, site.description));
    if (site.feature.id === f.id) button.setAttribute('aria-current', 'location');
    button.onclick = () => {
      if (visitRelatedPlace(site.feature.id)) return;
      tourKind = tour;
      tourRows = destinations;
      $('search').value = '';
      visitTourPlace(site);
    };
    list.append(button);
  }
  return list;
}

function inspectUniversity(f) {
  const site = lookupWorld.universityAt(f.p[0]);
  if (!site || site.id !== f.campus.id) return;
  const { c, u, v, buildings, grounds, courts, paths, gates } = site;
  const selected = buildings.find(g => g.id === f.id || g.id === f.entranceFor);
  const role = f.campus.kind;
  $('picked').textContent = selected?.tags.name || f.tags.name || site.name;
  $('kind').textContent = selected
    ? site.name +
      ' · Building ' +
      selected.tags.ref +
      (selected.campus.clock
        ? ' · Clock tower ' + (selected.campus.clock.top - selected.structure.start).toFixed(1) + ' m'
        : '')
    : role === 'campus'
      ? 'University campus · ' + gates.length + ' entrances'
      : site.name + ' · ' + categoryLabel(role);
  const summary = [
    ['Grounds', site.zone.campus.hectares.toFixed(1) + ' ha'],
    ['Buildings', buildings.length],
    ['Gates', gates.length]
  ];
  if (role === 'circuit') summary[0] = ['Circuit', measure(length(site.track.p))];
  if (role === 'arcade') summary[0] = ['Bays', f.campus.canopy.piers.length - 1];
  if (selected)
    summary.splice(
      0,
      3,
      ['Building', selected.tags.ref],
      ['Floors', selected.tags['building:levels']],
      ['On foot', '']
    );
  const list = facilityLinks(f, 'campus', site.name, summary);
  function draw(gate) {
    const route = campusWalk(site, selected, gate);
    const extent = [...buildings, ...grounds, ...courts].flatMap(b => b.p);
    if (role === 'circuit') extent.push(...site.ring);
    if (route) extent.push(...route.p);
    const { canvas, ctx, at, path } = facilityPlan(extent, c, u, v, '#d8e7cc');
    path(site.ring, '#edf0d5', '#95ac87', 1.7);
    for (const a of site.gardens) path(a.p, '#c9dfb2');
    for (const a of courts) path(a.p, '#a5c985', f.id === a.id ? '#b24f2a' : '#84a16e', 2);
    for (const a of grounds) {
      path(a.p, '#72ad90', f.id === a.id ? '#b24f2a' : '#fffceb', 2);
      path([lerp(a.p[0], a.p[3], 0.5), lerp(a.p[1], a.p[2], 0.5)], null, '#fffceb', 1.2);
    }
    for (const a of paths) {
      const arcade = a.campus.kind === 'arcade';
      path(a.p, null, arcade ? '#236563' : '#aba187', arcade ? 7 : 4.2);
      path(a.p, null, '#fffff5', arcade ? 3.4 : 2.9);
      if (a === site.track && role === 'circuit') path(a.p, null, '#b74420', 4.5);
    }
    for (const a of site.parts)
      if (a.campus.kind === 'tree') {
        ctx.beginPath();
        ctx.arc(...at(a.p[0]), 3.1, 0, Math.PI * 2);
        ctx.fillStyle = '#62885e';
        ctx.fill();
      }
    if (route) {
      path(route.p, null, '#fff7df', 9);
      path(route.p, null, '#c95225', 5);
      ctx.beginPath();
      ctx.arc(...at(route.p[0]), 7, 0, Math.PI * 2);
      ctx.fillStyle = '#c95225';
      ctx.fill();
      $('architectural-facts').lastElementChild.querySelector('b').textContent = measure(route.metres);
    }
    for (const a of buildings) {
      const active = a.id === selected?.id;
      const col = active ? '#b74420' : a.campus.role === 'residence' ? '#665786' : '#204d5a';
      const [x, y] = at(a.campus.centre);
      path(a.p, col, '#fff9e5', 1.6);
      ctx.beginPath();
      ctx.arc(x, y, active ? 14 : 11.8, 0, Math.PI * 2);
      ctx.fillStyle = col;
      ctx.fill();
      ctx.font = 'bold 18px "Noto Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fffefa';
      ctx.fillText(a.tags.ref, x, y + 6);
    }
    const label = route
      ? gate.feature.tags.name + '  →  ' + selected.tags.ref + '   ·   ' + measure(route.metres)
      : 'University Gate   ↓';
    ctx.font = '600 19px "Noto Sans", sans-serif';
    ctx.textAlign = 'center';
    const width = ctx.measureText(label).width + 26;
    ctx.fillStyle = '#f9faef';
    ctx.fillRect(300 - width / 2, 3, width, 30);
    ctx.fillStyle = route ? '#a93e1c' : '#194653';
    ctx.fillText(label, 300, 25);
    canvas.setAttribute(
      'aria-label',
      site.name +
        '. ' +
        (route
          ? label + '. ' + selected.tags.name
          : 'The main gate is at the top. The residence halls are on the left and the playing fields on the right.')
    );
  }
  draw(gates[0]);
  if (selected) {
    const row = el('label', 'campus-origin', 'Walk from'),
      select = el('select');
    for (const g of gates) {
      const item = el('option', null, g.feature.tags.name);
      item.value = g.kind;
      select.append(item);
    }
    select.onchange = () => {
      const gate = gates[select.selectedIndex];
      if (!gate) return;
      draw(gate);
      if (tourLink?.feature === f.id) {
        tourLink.gate = gate.kind === 'main' ? null : gate.kind;
        writeLink();
      }
    };
    row.append(select);
    list.prepend(row);
    $('architectural-facts').lastElementChild.setAttribute('aria-live', 'polite');
  }
}

function inspectFreight(f) {
  const port = lookupWorld.containerPort();
  if (!port) return;
  const active = f.port;
  const { root, u, across } = port.main.deck.port;
  const { canvas, ctx, at, path, badge } = facilityPlan(
    port.terminals.flatMap(a => a.deck.p),
    root,
    across,
    u,
    '#b5dee2'
  );
  const front = port.terminals.map(a => at(a.drive.p[0])).sort((a, b) => a[0] - b[0]);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, front[0][1]);
  for (const [x, y] of front) ctx.lineTo(x, y);
  ctx.lineTo(600, front.at(-1)[1]);
  ctx.lineTo(600, 0);
  ctx.fillStyle = '#98b897';
  ctx.fill();
  const ink = '#15495a',
    accent = '#a43c22';
  for (const a of port.terminals) {
    const selected = active.deck === a.deck.id;
    path(a.deck.p, selected ? '#ffe8ae' : '#f9f1d8', selected ? accent : ink, selected ? 3 : 1.6);
    path(a.drive.p, null, '#868175', 1.5);
    for (const crane of a.cranes) {
      const p = crane.p[0],
        v = crane.port.across;
      path([add(p, v, -32), add(p, v, 58)], null, '#e98d1f', 3.5);
      path([add(p, u, -10), add(p, u, 10)], null, '#7c4315', 2.6);
    }
  }
  for (const g of port.yards) path(g.p, cargoPalette[hash(g.id) % cargoPalette.length]);
  if (port.ship) path(port.ship.p, '#0f5260', '#fffceb', 1);
  if (port.rail) {
    path(port.rail.link.p, null, ink, 1.8);
    ctx.setLineDash([4, 4]);
    path(port.rail.bore.p, null, ink, 1.8);
    ctx.setLineDash([]);
  }
  for (const a of port.terminals)
    badge(a.berth.p[0], a.deck.port.code, active.deck === a.deck.id ? accent : ink, 23);
  const kind = active.kind;
  const title = {
    port: 'Container port',
    crane: 'Ship-to-shore crane',
    stack: 'Container stacks',
    deck: 'Freight quay',
    lane: 'Loading lane',
    access: 'Quay approach',
    walk: 'Customs footpath',
    siding: 'Rail siding',
    junction: 'Freight junction',
    berth: 'Container berth',
    door: 'Entrance',
    office: 'Customs office',
    warehouse: 'Transit shed',
    shed: 'Rail transfer shed',
    ship: 'Container ship',
    bore: 'Freight tunnel'
  }[kind];
  $('picked').textContent = f.tags.name || port.name + ' · ' + active.code;
  $('kind').textContent = title + (active.code ? ' · Berth ' + active.code : ' · Sea freight');
  const quay = port.terminals.find(a => a.deck.id === active.deck);
  const count = active.count ?? quay?.count ?? port.count;
  const facts = [
    ['Containers', count.toLocaleString('en-GB')],
    ['Cranes', (quay ? [quay] : port.terminals).reduce((n, a) => n + a.cranes.length, 0)],
    quay ? ['Quay length', measure(quay.deck.port.span)] : ['Berths', port.terminals.length]
  ];
  if (kind === 'ship')
    facts.splice(0, 3, ['On board', count], ['Berth', active.code], ['Ship length', measure(active.metres)]);
  if (kind === 'stack')
    facts.splice(1, 2, ['Rows', active.rows], ['Height', Number(f.tags.height).toFixed(1) + ' m']);
  if (kind === 'bore')
    facts.splice(
      0,
      3,
      ['Spur', measure(active.metres)],
      ['Lowest rail', Math.min(...f.structure.heights).toFixed(1) + ' m'],
      ['Grade limit', '3.2%']
    );
  canvas.setAttribute(
    'aria-label',
    port.name +
      ' seen from above. ' +
      port.terminals.map(a => a.deck.port.code + ' holds ' + a.count + ' containers').join('. ') +
      '.'
  );
  facilityLinks(f, 'port', port.name, facts);
}

function inspectHydro(f) {
  const site = lookupWorld.damsIn(centerBox(f.p[0], 1)).find(s => s.id === f.hydro.id);
  if (!site) return;
  const { high, low, crest, head, rows, metres, parts, dam, surface } = site;
  const profile = lookupWorld.riverProfile(site.source);
  const canvas = $('elevation');
  canvas.width = 1200;
  canvas.height = 600;
  const ctx = canvas.getContext('2d');
  ctx.scale(2, 2);
  ctx.lineJoin = 'round';
  ctx.fillStyle = '#f2efe3';
  ctx.fillRect(0, 0, 600, 300);
  // Longitudinal section along the actual reach, with the original
  // valley profile under the reservoir. Both axes use measured distances.
  const datum = profile.points[site.k].metres;
  const X = m => 28 + ((m - datum + metres) * 355) / metres;
  const Y = h => 102 + ((high - h) * 109) / head;
  const ink = '#103f4d',
    water = '#318397',
    stone = '#76837c',
    accent = '#ac4c28';
  const path = (ps, fill, stroke, width = 1.5) => {
    ctx.beginPath();
    ctx.moveTo(...ps[0]);
    for (const p of ps.slice(1)) ctx.lineTo(...p);
    if (fill) {
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = width;
      ctx.stroke();
    }
  };
  const label = (text, x, y, align = 'left', size = 19, color = ink) => {
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.font = '600 ' + size + 'px "Noto Sans", sans-serif';
    ctx.fillText(text, x, y);
  };
  const bed = rows.map((r, i) => [X(profile.points[site.k - i].metres), Y(r.level)]).reverse();
  const tail = profile.points
    .slice(site.k + 1)
    .map(p => [X(p.metres), Y(p.elevation)])
    .filter(p => p[0] <= 602);
  const waterline = [[28, Y(high)], [383, Y(high)], ...tail];
  path(
    [
      ...waterline,
      ...waterline
        .slice()
        .reverse()
        .map(([x, y]) => [x, y + 10])
    ],
    '#7dc3ce'
  );
  path([[28, 102], [383, 102], ...bed.slice().reverse()], '#7dc3ce');
  path([...bed, ...tail, [602, 300], [28, 300]], '#d6d1b3', stone);
  path(waterline, null, water, 3);
  const top = Y(crest);
  path(
    [
      [377, top],
      [390, top],
      [406, 215],
      [375, 215]
    ],
    '#aeb3ab',
    ink,
    2
  );
  ctx.fillStyle = ink;
  ctx.fillRect(370, top - 3, 29, 6);
  path(
    [
      [366, 104],
      [390, 111],
      [404, 184],
      [410, 206],
      [420, 211]
    ],
    null,
    '#5098af',
    6
  );
  path(
    [
      [192, 105],
      [192, 211],
      [366, 211]
    ],
    null,
    accent,
    2
  );
  for (const [y, d] of [
    [105, 1],
    [211, -1]
  ])
    path(
      [
        [186, y + 8 * d],
        [192, y],
        [198, y + 8 * d]
      ],
      null,
      accent,
      2
    );
  label(head.toFixed(1) + ' m', 178, 166, 'right', 22, accent);
  label('head', 178, 189, 'right', 18, accent);
  label('Reservoir', 28, 48);
  label(high.toFixed(1) + ' m', 28, 87, 'left', 24, water);
  label('Crest', 414, 46);
  label(crest.toFixed(1) + ' m', 414, 74, 'left', 21);
  label('Tail water', 424, 164);
  label(low.toFixed(1) + ' m', 424, 193, 'left', 23, water);
  ctx.fillStyle = ink;
  ctx.fillRect(0, 253, 600, 47);
  label((metres / 1000).toFixed(2) + ' km impounded', 23, 284, 'left', 18, '#fbf9e8');
  label((surface / 10000).toFixed(1) + ' ha', 577, 284, 'right', 18, '#fbf9e8');
  canvas.setAttribute(
    'aria-label',
    dam.tags.name +
      ' holds the reservoir at ' +
      high.toFixed(1) +
      ' metres, ' +
      head.toFixed(1) +
      ' metres above the river downstream.'
  );
  const kind = f.hydro.kind;
  const pipes = parts.filter(q => q.hydro.kind === 'penstock').length;
  $('picked').textContent =
    f.tags.name ||
    (kind === 'penstock'
      ? 'Penstock ' + f.tags.ref
      : kind === 'door'
        ? 'Turbine hall entrance'
        : 'Station approach');
  $('kind').textContent = 'Hydroelectric power · ' + (profile.name || 'Upland river');
  const facts =
    kind === 'pool'
      ? [
          ['Surface', (surface / 10000).toFixed(1) + ' ha'],
          ['Length', measure(metres)],
          ['Water level', high.toFixed(1) + ' m']
        ]
      : kind === 'approach' || kind === 'crest' || kind === 'dam'
        ? [
            ['Crest length', measure(site.left + site.right)],
            ['Road grade', (site.approach.hydro.grade * 100).toFixed(1) + '%'],
            ['Head', head.toFixed(1) + ' m']
          ]
        : [
            ['Penstocks', pipes],
            ['Hall floor', site.hall.structure.start.toFixed(1) + ' m'],
            ['Head', head.toFixed(1) + ' m']
          ];
  facilityLinks(f, 'hydro', dam.tags.name, facts);
}

function inspectLowland(f) {
  const site = lookupWorld.lowlands();
  if (!site || site.id !== f.polder.id) return;
  const { field, sump, crest, quay, drains, plots, dyke, town, bridges, canals, frontages, stops, waterbus } =
    site;
  const a = f.polder,
    k = a.kind;
  const city = [
    'quarter',
    'town',
    'canal',
    'towpath',
    'isle',
    'wharf',
    'canalhouse',
    'bridge',
    'street',
    'market',
    'landing',
    'stop',
    'waterbus',
    'boat',
    'gangway',
    'quay',
    'beacon',
    'garden'
  ].includes(k);
  const ink = '#184956',
    water = '#216e92',
    accent = '#ad482a';
  const level = n => n.toFixed(2) + ' m';
  let facts;
  $('picked').textContent =
    f.tags.name ||
    (f.tags['addr:street']
      ? f.tags['addr:housenumber'] + ' ' + f.tags['addr:street']
      : k === 'crop'
        ? f.tags.ref + ' · ' + word(f.tags.crop)
        : word(k));
  if (city) {
    const { canvas, ctx, path, at, badge } = facilityPlan(town.p, site.c, site.u, site.v, '#eae6ce');
    for (const g of frontages) path(g.p, g.id === f.id ? accent : '#c5b392');
    for (const g of canals) path(g.p, null, '#85c5d0', g === site.sea ? 18 : 13);
    for (const g of bridges) path(g.p, null, g.id === f.id ? accent : '#a08b69', g.id === f.id ? 5.1 : 3.6);
    ctx.setLineDash([6, 3]);
    path(waterbus.p, null, water, 3.2);
    ctx.setLineDash([]);
    for (const stop of stops) {
      const selected = stop.index === a.index || stop.stop.id === f.id;
      const [x, y] = at(stop.berth);
      ctx.beginPath();
      ctx.arc(x, y, 7.2, 0, 2 * Math.PI);
      ctx.fillStyle = selected ? accent : water;
      ctx.fill();
      ctx.lineWidth = 2.6;
      ctx.strokeStyle = '#fffef5';
      ctx.stroke();
      badge(stop.berth, 'W1 · ' + (stop.index + 1), selected ? accent : ink, stop.index < 2 ? -25 : 25);
    }
    if (a.centre && !['isle', 'landing', 'bridge'].includes(k)) {
      ctx.beginPath();
      ctx.arc(...at(a.centre), 5.5, 0, 2 * Math.PI);
      ctx.fillStyle = accent;
      ctx.fill();
    }
    ctx.fillStyle = ink;
    ctx.fillRect(0, 255, 600, 45);
    ctx.font = 'bold 18px "Noto Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fffced';
    ctx.fillText(
      'W1  ·  ' + measure(waterbus.polder.metres) + ' circuit  ·  ' + stops.length + ' landings',
      300,
      284
    );
    $('kind').textContent =
      town.tags.name + ' · ' + (k === 'stop' ? 'W1 waterbus' : k === 'waterbus' ? 'Passenger service' : word(k));
    canvas.setAttribute(
      'aria-label',
      'W1 serves ' + stops.map(q => q.stop.tags.name).join(', ') + ' before returning to the first stop.'
    );
    facts = [
      ['Canals', canals.length],
      ['Bridges', bridges.length],
      ['Quay level', level(quay)]
    ];
    const stop = stops.find(g => [g.stop.id, g.pier.id, g.access.id].includes(f.id));
    if (stop) {
      const next = stops[(stop.index + 1) % stops.length];
      const distance = next.metres - stop.metres + (next.index === 0 ? waterbus.polder.metres : 0);
      facts = [
        ['Stop', 'W1 · ' + (stop.index + 1)],
        ['Next landing', next.stop.tags.name],
        ['By boat', measure(distance)]
      ];
    } else if (k === 'bridge') {
      facts = [
        ['Deck', level(f.structure.heights[1])],
        ['Clearance', level(a.clearance)],
        ['Span', measure(a.span * 2)]
      ];
    } else if (f.tags.building) {
      facts = [
        ['Quay', level(quay)],
        ['Floor', level(f.structure.start)],
        ['Storeys', f.tags['building:levels']]
      ];
    }
  } else {
    // Section through the main drain, lift, culvert, crest and tidal cut.
    const canvas = $('elevation');
    canvas.width = 1200;
    canvas.height = 600;
    const ctx = canvas.getContext('2d');
    ctx.scale(2, 2);
    const y = h => 158 - h * 12.6;
    const label = (text, x, row, size = 19, color = ink, align = 'center') => {
      ctx.fillStyle = color;
      ctx.font = '600 ' + size + 'px "Noto Sans", sans-serif';
      ctx.textAlign = align;
      ctx.fillText(text, x, row);
    };
    ctx.fillStyle = '#e9efe6';
    ctx.fillRect(0, 0, 600, 300);
    ctx.strokeStyle = water;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.moveTo(0, 158);
    ctx.lineTo(600, 158);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#d2c092';
    ctx.beginPath();
    ctx.moveTo(0, 300);
    const fy = y(field),
      low = y(sump),
      top = y(crest);
    for (const [x, z] of [
      [0, fy],
      [154, fy],
      [161, low],
      [222, low],
      [228, fy],
      [291, fy],
      [365, top],
      [391, top],
      [449, y(quay)],
      [474, y(quay)],
      [474, 158],
      [600, 158],
      [600, 300]
    ])
      ctx.lineTo(x, z);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#639266';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(0, fy);
    ctx.lineTo(154, fy);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(290, fy);
    ctx.lineTo(365, top);
    ctx.lineTo(391, top);
    ctx.lineTo(449, y(quay));
    ctx.stroke();
    ctx.fillStyle = '#71b1c9';
    ctx.fillRect(156, low - 8, 69, 10);
    ctx.fillRect(474, 158, 126, 144);
    ctx.fillStyle = '#af613f';
    ctx.fillRect(225, fy - 47, 66, 48);
    ctx.fillStyle = ink;
    ctx.fillRect(218, fy - 54, 80, 8);
    ctx.beginPath();
    ctx.moveTo(179, low - 3);
    ctx.lineTo(257, low - 3);
    ctx.lineTo(257, fy - 15);
    ctx.lineTo(493, fy - 15);
    ctx.lineTo(493, 157);
    ctx.strokeStyle = water;
    ctx.lineWidth = 7;
    ctx.stroke();
    ctx.fillStyle = ink;
    ctx.fillRect(249, fy - 24, 16, 19);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(257, fy - 15, 5, 0, 2 * Math.PI);
    ctx.fill();
    label('Fields', 72, fy - 39);
    label(level(field), 72, fy - 13, 20, accent);
    label('Pump', 257, fy - 66);
    label('Dyke', 380, top - 37);
    label(level(crest), 380, top - 12, 20, ink);
    label('Sea', 541, 123);
    label('0 m', 541, 148, 19, water);
    label('Drain', 184, low + 23, 17, ink);
    ctx.fillStyle = ink;
    ctx.fillRect(0, 266, 600, 34);
    const flow = lookupWorld.drainageRoute(f.id);
    label(
      flow
        ? measure(flow.metres) + ' to sea  ·  ' + level(-sump) + ' lift'
        : drains.length - 1 + ' ditches  ·  ' + level(-sump) + ' lift to the canal',
      300,
      289,
      18,
      '#fffdec'
    );
    canvas.setAttribute(
      'aria-label',
      'Water in the main drain is ' +
        level(-sump) +
        ' below sea level. The pump lifts it to the ship canal under the dyke.'
    );
    $('kind').textContent = site.name + ' · Reclaimed land';
    facts = [
      ['Field level', level(field)],
      ['Main drain', level(sump)],
      ['Pump lift', level(-sump)]
    ];
    if (k === 'crop')
      facts = [
        ['Area', a.hectares.toFixed(1) + ' ha'],
        ['Drain', f.tags.ref],
        ['Field level', level(field)]
      ];
    if (k === 'dyke' || k === 'polder')
      facts = [
        ['Ring road', measure(dyke.polder.metres)],
        ['Crest', level(crest)],
        ['Fields', plots.length]
      ];
  }
  facilityLinks(f, 'polder', site.name + ' · Polder and harbour', facts);
}
