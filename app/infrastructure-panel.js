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
  const destinations = lookupWorld.infrastructureDestinations();
  for (const site of destinations.filter(a => a.feature[group])) {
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
