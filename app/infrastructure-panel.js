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

function facilityLinks(f, group, title, facts) {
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
  const destinations = lookupWorld.infrastructureDestinations(f.p[0]);
  for (const site of destinations.filter(a => a.feature[group] && a.feature[group].id === f[group].id)) {
    const button = el('button', 'facility-link');
    button.append(el('span', null, site.name), el('small', null, site.description));
    if (site.feature.id === f.id) button.setAttribute('aria-current', 'location');
    button.onclick = () => {
      if (visitRelatedPlace(site.feature.id)) return;
      tourKind = 'infrastructure';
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
