// Look up a whole field only when someone inspects it. The visible tile can
// contain a single stand or just the far end of a runway.
let airRequest = 0,
  airportTrip = null,
  airportPoint = null;
function fieldName(a) {
  if (a.status === 'disused') return 'Disused airfield';
  const role = r => a.roles.includes(r);
  switch (a.type) {
    case 'seaplane':
      return 'Seaplane base';
    case 'heliport':
      return role('medical') ? 'Medical heliport' : role('rescue') ? 'Rescue heliport' : 'Heliport';
    case 'cargo':
      return 'Cargo airport';
    case 'international':
      return role('hub') ? 'International hub' : 'International airport';
    case 'regional':
      return 'Regional airport';
    case 'airstrip':
      if (role('agricultural')) return 'Farm airstrip';
      if (role('remote')) return 'Community airstrip';
      if (role('business')) return 'Business airfield';
      if (role('flying_club')) return 'Flying club';
      return a.access === 'private' ? 'Private airstrip' : 'Airstrip';
    default:
      return word(a.type);
  }
}
function airTitle(f) {
  const t = f.tags;
  if (t.name) return t.name;
  const kind = t.aeroway || t['disused:aeroway'];
  if (!kind) return null;
  const title = kind === 'parking_position' ? 'Stand' : word(kind);
  return [t['disused:aeroway'] ? 'Former ' + title.toLowerCase() : title, t.ref].filter(Boolean).join(' ');
}

function inspectAirport(f) {
  const box = $('airfield');
  box.hidden = true;
  box.replaceChildren();
  if (!f.airportId && !f.aviation) return false;
  airRequest = ++id;
  worker.postMessage({
    cmd: 'airport',
    id: airRequest,
    seed: state.seed,
    field: f.airportId || f.id,
    bounds: pad(f.box, 60)
  });
  return true;
}

// A small plan of the actual site, oriented along the longest runway.
// North remains marked so the site can be related to the main map.
function flightPlan(site, strips, hall) {
  const a = site.aviation,
    water = a.surface === 'water',
    closed = a.status === 'disused';
  const canvas = el('canvas', 'air-plan');
  canvas.width = 840;
  canvas.height = 315;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', 'Site plan of ' + site.name);
  const ctx = canvas.getContext('2d');
  ctx.scale(3, 3);
  ctx.fillStyle = water ? '#c8e9ef' : '#eef4ee';
  ctx.fillRect(0, 0, 280, 105);
  const outline = site.zone.p;
  const long = strips[0]?.p || outline;
  let axis = unit(sub(long.at(-1), long[0]));
  if (!strips.length) {
    let span = 0;
    for (const [i, p] of outline.entries()) {
      const q = outline.at(i - 1);
      if (dist(q, p) > span) {
        span = dist(q, p);
        axis = unit(sub(p, q));
      }
    }
  }
  if (axis[0] < 0) axis = [-axis[0], -axis[1]];
  const side = normal(axis);
  const local = p => [dot(sub(p, site.p), axis), dot(sub(p, site.p), side)];
  const [x, y, x2, y2] = bounds(outline.map(local));
  const scale = Math.min(238 / Math.max(1, x2 - x), 86 / Math.max(1, y2 - y));
  function project(p) {
    const [u, v] = local(p);
    return [134 + (u - (x + x2) / 2) * scale, 52 + (v - (y + y2) / 2) * scale];
  }
  function draw(ps, fill, color, width) {
    ctx.beginPath();
    ps.forEach((p, i) => (i ? ctx.lineTo(...project(p)) : ctx.moveTo(...project(p))));
    if (fill) {
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (color) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.stroke();
    }
  }
  draw(outline, water ? '#b0dbe5' : closed ? '#e0e3d2' : '#d2e3cf', water ? '#76b9c7' : '#abc5ae', 0.7);
  for (const f of site.features) {
    const t = f.tags;
    if (t.aeroway === 'apron' || t.amenity === 'parking') draw(f.p, '#c0cecb');
  }
  for (const f of site.roads) {
    if (!f.tags.highway) continue;
    draw(f.p, null, f.tags.highway === 'footway' ? '#429b89' : '#fff', 0.9);
  }
  for (const f of site.features) {
    const t = f.tags,
      k = t.aeroway || t['disused:aeroway'];
    if (k === 'runway' || k === 'taxiway') {
      const major = k === 'runway',
        width = Math.max(major ? 2 : 0.8, scale * Number(t.width || 6));
      if (water || closed) ctx.setLineDash(water ? [4, 2] : [3, 1]);
      draw(
        f.p,
        null,
        closed
          ? '#999d88'
          : water
            ? '#3683a4'
            : !major
              ? '#889b9c'
              : fieldSurfaces[t.surface]
                ? '#6f9055'
                : '#415f69',
        width
      );
      ctx.setLineDash([]);
    }
    if (t.building || k === 'helipad')
      draw(f.p, k === 'terminal' || k === 'helipad' ? '#117d68' : '#658489', '#fff', 0.35);
  }
  if (a.terminals.length > 1) {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 8px sans-serif';
    for (const t of a.terminals) {
      const [x, y] = project(t.arrival.walk);
      ctx.beginPath();
      ctx.arc(x, y, 7, 0, 2 * Math.PI);
      ctx.fillStyle = t === hall ? '#a9530a' : '#136652';
      ctx.fill();
      ctx.strokeStyle = 'white';
      ctx.lineWidth = 1.3;
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.fillText('T' + t.ref, x, y + 0.3);
    }
    ctx.textBaseline = 'alphabetic';
  } else if (a.arrival.walk) {
    ctx.beginPath();
    ctx.arc(...project(a.arrival.walk), 3.25, 0, 2 * Math.PI);
    ctx.fillStyle = '#e69c35';
    ctx.fill();
    ctx.strokeStyle = 'white';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }
  ctx.translate(265, 23);
  ctx.fillStyle = '#435e59';
  ctx.font = 'bold 8px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('N', 0, -9);
  ctx.rotate(-Math.atan2(axis[1], axis[0]));
  ctx.beginPath();
  ctx.moveTo(0, -7);
  ctx.lineTo(3.5, 5);
  ctx.lineTo(0, 3);
  ctx.lineTo(-3.5, 5);
  ctx.fill();
  return canvas;
}

// Fit the selected geometry in the unobstructed portion of the map. The
// inspector docks below the map on phones and to the right on desktop.
function focusAirport(box, zoom = 17.05) {
  const [left, top, right, bottom] = box;
  const w = map.clientWidth,
    h = map.clientHeight;
  const narrow = matchMedia('(max-width: 710px)').matches;
  const inset = narrow ? 0 : 350,
    dock = narrow ? h * 0.45 + 12 : 0;
  const fieldWidth = Math.max(150, w - inset - 108);
  const fieldHeight = Math.max(112, h - dock - 74);
  const scale = Math.max(0.01, (right - left) / fieldWidth, (bottom - top) / fieldHeight);
  const z = clamp(Math.log2(100000 / scale) - 0.14, 10, zoom);
  const m = metersPerPixel(z);
  focusMap((left + right) / 2 + (inset / 2 - 18) * m, (top + bottom) / 2 + (dock / 2) * m, z);
}
function visitAirportPoint(p) {
  airportPoint = p;
  focusAirport([...p, ...p], 18.65);
  requestPaint();
}

function airportAccess(arrival, from = null) {
  setRoute(true);
  travelMode = 'walk';
  airportTrip = { arrival, from };
  routeSnap = 0.25;
  waypoints = [from?.walk || arrival.gate, arrival.walk];
  $('reset-route').hidden = false;
  updateRoute();
}
function fitAirportTrip(points) {
  const [x, y, x2, y2] = bounds(points);
  const m = Math.max(
    (x2 - x) / Math.max(154, map.clientWidth - 154),
    (y2 - y) / Math.max(124, map.clientHeight - 260),
    0.3
  );
  const z = clamp(Math.log2(100000 / m) - 0.15, 10, 17.5);
  focusMap((x + x2) / 2, (y + y2) / 2 - 36 * metersPerPixel(z), z);
}
function showAirport(site) {
  const section = $('airfield');
  if (!site?.aviation) {
    $('inspect').classList.remove('has-facts');
    $('tag-group').open = true;
    return;
  }
  const a = site.aviation,
    c = a.context,
    terminal = picked.tags.aeroway === 'terminal',
    pair = a.terminals.length > 1,
    hall =
      a.terminals.find(
        t => t.id === picked.terminalId || picked.id === t.id || picked.id.startsWith(t.id + '/')
      ) || a.terminals[0],
    arrival = pair ? hall.arrival : a.arrival;
  const summary = fieldName(a);
  if (terminal) $('picked').textContent = site.name;
  $('centre').textContent = 'Show whole airport';
  $('centre').onclick = () => {
    airportPoint = null;
    focusAirport(site.zone.box);
    requestPaint();
  };
  const label = el('div', 'air-caption');
  label.append(el('span', null, picked.id === site.id || terminal ? summary : site.name), el('b', null, a.code));
  const strips = site.features.filter(f => f.tags.aeroway === 'runway').sort((a, b) => length(b.p) - length(a.p));
  section.replaceChildren(label, flightPlan(site, strips, hall));
  if (pair) {
    const choices = el('div', 'air-terminals');
    choices.setAttribute('role', 'group');
    choices.setAttribute('aria-label', 'Passenger terminals');
    for (const t of a.terminals) {
      const button = el('button', null, 'T' + t.ref + ' · ' + t.gates + (t.gates === 1 ? ' gate' : ' gates'));
      button.setAttribute('aria-pressed', String(t === hall));
      button.title = t.name;
      button.onclick = () => {
        const f = site.features.find(f => f.id === t.id);
        const back = $('return-results').onclick;
        inspectFeature(f, back);
        focusAirport(site.zone.box);
      };
      choices.append(button);
    }
    section.append(choices);
  }
  const list = el('dl', 'air-data');
  const row = (key, value) => list.append(el('dt', null, key), el('dd', null, value));
  const details = [word(a.status), a.access === 'closed' ? null : word(a.access) + ' access'];
  row('Status', details.filter(Boolean).join(' · '));
  if (strips.length) {
    const group = Object.entries(
      strips.reduce((m, f) => {
        const n = Math.round(length(f.p)).toLocaleString('en-GB') + ' m';
        m[n] = (m[n] || 0) + 1;
        return m;
      }, {})
    ).map(([n, k]) => (k === 1 ? n : k + ' × ' + n));
    row(strips.length === 1 ? 'Runway' : 'Runways', group.join(' · '));
  }
  if (a.pads) row('Helipads', String(a.pads));
  if (a.status !== 'disused') {
    const surface = word(a.surface);
    row(
      'Surface',
      strips.length > 1
        ? surface + ' · ' + a.configuration.replaceAll('_', ' ').replace('open v', 'open V')
        : surface
    );
    if (pair) {
      row(
        'Terminal ' + hall.ref,
        word(hall.concourse) + ' · ' + hall.gates + (hall.gates === 1 ? ' gate' : ' gates')
      );
    } else if (a.terminal !== 'none') {
      const layout = a.terminal === 'midfield' ? 'Midfield ' + a.concourse.replaceAll('_', ' ') : word(a.terminal);
      row('Terminal', layout + ' · ' + a.gates + (a.gates === 1 ? ' gate' : ' gates'));
    }
  }
  if (hall?.bridges || hall?.transfers) {
    const routes = [];
    if (hall.bridges) routes.push(hall.bridges + (hall.bridges === 1 ? ' jet bridge' : ' jet bridges'));
    if (hall.transfers) routes.push(hall.transfers + (hall.transfers === 1 ? ' apron transfer' : ' apron transfers'));
    row('Controlled boarding', routes.join(' · '));
  }
  const parts = [];
  for (const [n, text] of [
    [a.stands, 'stand'],
    [a.hangars, 'hangar'],
    [a.warehouses, 'warehouse']
  ])
    if (n) parts.push(n + ' ' + text + (n > 1 ? 's' : ''));
  if (parts.length) row('On site', parts.join(' · '));
  row('Ownership', word(a.ownership));
  if (a.hours && a.status !== 'disused')
    row(
      'Operations',
      [word(a.hours), a.control && a.control !== 'none' ? a.control.replaceAll('_', '-') : null]
        .filter(Boolean)
        .join(' · ')
    );
  row('Locality', c.pierTown || c.city);
  if (arrival.platforms.length && a.access === 'public') {
    const links = el('dd', 'air-platforms');
    for (const platform of arrival.platforms) {
      const ref = site.features.find(f => f.id === platform.id)?.tags.local_ref;
      const stop = el('button', 'air-platform', ref ? 'Stop ' + ref : 'Bus stop');
      stop.onclick = () => visitAirportPoint(platform.p);
      stop.title = 'Show the boarding point on the map';
      links.append(stop);
    }
    list.append(el('dt', null, 'Ground access'), links);
  }
  section.append(list);
  if (a.access === 'public' && a.status !== 'disused' && arrival.walk) {
    const visit = el(
      'button',
      'small wide',
      a.type === 'seaplane'
        ? 'Visit the pier'
        : pair
          ? 'Visit T' + hall.ref + ' entrance'
          : a.terminal !== 'none'
            ? 'Visit terminal entrance'
            : 'Visit public entrance'
    );
    visit.id = 'air-visit';
    visit.onclick = () => visitAirportPoint(arrival.walk);
    section.append(visit);
    if (arrival.drive && arrival.gate && a.terminal !== 'none') {
      const access = el('button', 'small wide', 'Route from airport gate');
      access.id = 'air-route';
      access.onclick = () => airportAccess(arrival);
      section.append(access);
      if (pair) {
        const other = a.terminals.find(t => t !== hall);
        const transfer = el('button', 'small wide', 'Route from T' + hall.ref + ' to T' + other.ref);
        transfer.id = 'air-transfer';
        transfer.onclick = () => airportAccess(other.arrival, arrival);
        section.append(transfer);
      }
    }
  }
  section.hidden = false;
}
