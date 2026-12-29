// Reuse Places, the world worker, the feature inspector, the editable
// route cursor and the ordinary shareable map hash. No showcase geometry.
let geoRequest = 0,
  geoFamily = '',
  geoChoice = '',
  geoComparison = '',
  geoResults = null;
const chartColors = {
  sand: '#d79d47',
  gravel: '#a69579',
  siltstone: '#b98263',
  till: '#978877',
  limestone: '#b8b8a5',
  basalt: '#676872',
  ice: '#98cddf',
  peat: '#665446',
  granite: '#a8887a',
  sandstone: '#bb7549',
  shale: '#87828b',
  clay: '#b18251',
  obsidian: '#494552'
};
function openGeomorphology() {
  if (active !== 'places') panel('places');
  forgetTourLink();
  placeMode = 'geomorphology';
  landmarkRows = tourRows = null;
  $('search').value = '';
  refreshPlaces();
  $('places').scrollTop = 0;
}
function formationSearch(model) {
  geoChoice = model;
  geoResults = 'pending';
  worker.postMessage({
    cmd: 'formationSearch',
    seed: state.seed,
    id: ++geoRequest,
    model,
    origin: [state.x, state.y],
    compare: viewSeed(geoComparison)
  });
  refreshPlaces();
  $('places').scrollTop = 0;
}
function receiveFormation(q) {
  if (q.id !== geoRequest) return;
  geoResults = q.payload || [];
  if (active === 'places' && placeMode === 'geomorphology') refreshPlaces();
}

function browseGeomorphology(list, query) {
  $('search').placeholder = 'Formation, material or process';
  const head = el('div', 'geo-heading');
  const heading = el('h3', null, 'Geomorphology');
  const choose = el('select');
  choose.setAttribute('aria-label', 'Formation family');
  const headings = new Map(Object.values(formationModels).map(m => [m.family, m.heading]));
  for (const [id, label] of [['', 'All families'], ...headings]) choose.add(new Option(label, id));
  choose.value = geoFamily;
  choose.onchange = () => {
    geoFamily = choose.value;
    geoRequest++;
    geoChoice = '';
    geoResults = null;
    refreshPlaces();
  };
  head.append(heading, choose);
  list.append(head);
  const match = m =>
    (!geoFamily || m.family === geoFamily) &&
    (!query ||
      searchText(
        [m.name, m.id, m.material, m.heading, ...m.processes, ...m.associates, ...m.prerequisites].join(' ')
      ).includes(query));
  const matches = Object.values(formationModels).filter(match);
  const model = matches.find(m => m.id === geoChoice);
  if (model) {
    const panel = el('div', 'geo-study');
    panel.append(
      el('small', 'eyebrow', model.heading),
      el('h3', null, word(model.name)),
      el('p', null, model.description),
      el('p', 'geo-constraints', model.prerequisites.join(' · '))
    );
    const compare = el('div', 'geo-compare'),
      seed = el('input'),
      go = el('button', 'small', 'Compare');
    seed.type = 'text';
    seed.placeholder = 'Second seed';
    seed.dir = 'auto';
    seed.translate = false;
    seed.spellcheck = false;
    seed.value = geoComparison;
    seed.setAttribute('aria-label', 'Comparison seed');
    // Validate the complete identifier before Compare. Native maxlength
    // and single-line paste can otherwise select a different world.
    const rejectSeed = message => {
      seed.setCustomValidity(message);
      seed.reportValidity();
      seed.setCustomValidity('');
    };
    seed.onpaste = e => {
      if (!/[\r\n]/.test(e.clipboardData?.getData('text/plain') || '')) return;
      e.preventDefault();
      rejectSeed('Use one line for a comparison seed.');
    };
    seed.oninput = () => (geoComparison = viewSeed(seed.value));
    seed.onkeydown = e => {
      if (e.key === 'Enter') {
        e.preventDefault();
        go.click();
      }
    };
    go.onclick = () => {
      if (seed.value && !viewSeed(seed.value)) {
        rejectSeed('Use a seed of 1–80 UTF-16 units with no line breaks or outer spaces.');
        return;
      }
      geoComparison = seed.value;
      formationSearch(model.id);
    };
    compare.append(seed, go);
    panel.append(compare);
    list.append(panel);
    if (geoResults === 'pending') list.append(el('p', 'geo-caption', 'Surveying terrain…'));
    else if (!geoResults?.length)
      list.append(el('p', 'geo-caption', 'No matching survey found in this search. Try a second seed.'));
    else
      for (const match of geoResults) {
        const btn = el('button', 'geo-result'),
          canvas = el('canvas');
        const title = el('strong', null, match.seed);
        title.dir = 'auto';
        const label = el('span');
        label.append(
          title,
          el('small', null, match.p.join(', ') + ' m'),
          el('small', null, word(match.rock) + ' · ' + match.relief + ' m relief')
        );
        canvas.width = 204;
        canvas.height = 96;
        chartProfile(canvas, match.rows, -1, true);
        btn.append(canvas, label);
        btn.onclick = () => visitFormation(match.seed, match.id);
        list.append(btn);
      }
  }
  if (!matches.length) list.append(el('p', 'geo-caption', 'No surveyed formation matches these filters.'));
  let last;
  for (const m of matches) {
    if (m.heading !== last) list.append(el('div', 'eyebrow', m.heading));
    last = m.heading;
    const row = el('button', 'place geo-model'),
      mark = el('i'),
      desc = el('span');
    row.dataset.formation = m.id;
    mark.innerHTML = iconSVG('terrain', 17);
    mark.style.color = chartColors[m.material] || '#81674d';
    row.setAttribute('aria-pressed', String(geoChoice === m.id));
    desc.append(el('strong', null, word(m.name)), el('small', null, m.processes.join(' · ')));
    row.append(mark, desc);
    row.onclick = () => formationSearch(m.id);
    list.append(row);
  }
}

function visitFormation(seed, id) {
  if (seed !== state.seed) {
    geoResults = null;
    loadSeed(seed, false);
  }
  const s = lookupWorld.formation(id);
  if (!s) {
    notify('Survey unavailable in this generator revision');
    return;
  }
  geoChoice = s.model;
  const zoom = clamp(Math.log2((100000 * Math.min(550, map.clientWidth * 0.82)) / (2.6 * s.radius)), 12.6, 18.4);
  jumpTo(...s.p, zoom);
  inspectFeature(formationMarker(s), openGeomorphology, s.p);
  tourLink = { tour: 'geomorphology', feature: s.id };
  writeLink();
}

function chartProfile(canvas, rows, index, mini = false) {
  const ctx = canvas.getContext('2d');
  const width = canvas.width,
    height = canvas.height;
  const xpad = mini ? 0 : 54,
    top = mini ? 6 : 58,
    bottom = height - (mini ? 4 : 61);
  const bottomBed = rows.find(t => t.beds)?.beds;
  const depth = bottomBed ? (bottomBed[1].z - bottomBed[0].z) * 2.1 : 0;
  const low = Math.min(...rows.map(q => Math.min(q.floor, q.previous ?? q.floor))) - depth,
    high = Math.max(...rows.map(q => Math.max(q.top, q.waterLevel ?? q.top, q.previous ?? q.top)));
  const scale = (bottom - top) / (high - low || 1);
  const x = i => xpad + ((width - 2 * xpad) * i) / (rows.length - 1),
    y = v => top + (high - v) * scale * 0.88;
  ctx.fillStyle = '#f4f3ea';
  ctx.fillRect(0, 0, width, height);
  if (!mini) {
    ctx.font = '500 22px system-ui';
    ctx.fillStyle = '#456260';
    ctx.textAlign = 'left';
    ctx.fillText('A', xpad, 33);
    ctx.textAlign = 'right';
    ctx.fillText('B', width - xpad, 33);
    ctx.textAlign = 'center';
    ctx.fillText(high.toFixed(1) + ' m', width / 2, 33);
    for (let j = 0; j <= 4; j++) {
      ctx.fillStyle = '#b7c6bd91';
      ctx.fillRect(xpad, y(mix(low, high, j / 4)), width - xpad * 2, 2);
    }
  }
  for (let i = 1; i < rows.length; i++) {
    const a = rows[i - 1],
      b = rows[i];
    const x0 = x(i - 1),
      x1 = x(i);
    const strip = (za, zb, ya, yb, fill) => {
      ctx.beginPath();
      ctx.moveTo(x0, za);
      ctx.lineTo(x1 + 0.5, zb);
      ctx.lineTo(x1 + 0.5, yb);
      ctx.lineTo(x0, ya);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
    };
    const pigment = chartColors[b.material] || '#a78e68';
    strip(y(a.floor), y(b.floor), bottom, bottom, pigment);
    if (a.previous != null && b.previous != null) {
      strip(y(a.previous), y(b.previous), y(a.top), y(b.top), a.change + b.change < 0 ? '#c168555c' : '#477d65da');
      strip(y(a.previous) - 0.9, y(b.previous) - 0.9, y(a.previous) + 0.9, y(b.previous) + 0.9, '#974834');
    }
    if (a.beds && b.beds) {
      let l = low,
        r = low;
      const limitA = a.floor - a.fill,
        limitB = b.floor - b.fill;
      for (let n = 0; n < a.beds.length; n++) {
        const roofA = clamp(a.beds[n].z, low, Math.max(low, limitA));
        const roofB = clamp(b.beds[n].z, low, Math.max(low, limitB));
        if (roofA > l || roofB > r) {
          const ink = chartColors[a.beds[Math.max(0, n - 1)].rock] || pigment;
          strip(y(roofA), y(roofB), y(l), y(r), ink);
          if (n === 9 && roofA < limitA && roofB < limitB) {
            strip(y(roofA) - 2, y(roofB) - 2, y(roofA) + 2, y(roofB) + 2, '#b64132');
          }
        }
        l = roofA;
        r = roofB;
      }
      if (a.fill || b.fill)
        strip(y(a.floor), y(b.floor), y(Math.max(low, limitA)), y(Math.max(low, limitB)), '#d5b47a');
    }
    if (a.ceiling != null && b.ceiling != null) strip(y(a.top), y(b.top), y(a.ceiling), y(b.ceiling), pigment);
    if (a.waterLevel != null && b.waterLevel != null)
      strip(y(a.waterLevel), y(b.waterLevel), y(a.floor), y(b.floor), '#63b9cc');
  }
  ctx.strokeStyle = '#3b554b';
  ctx.lineWidth = mini ? 2.4 : 3.4;
  ctx.beginPath();
  for (const [i, q] of rows.entries()) ctx.lineTo(x(i), y(q.top));
  ctx.stroke();
  if (mini) return;
  const sel = rows[index];
  ctx.fillStyle = '#2a4944';
  ctx.fillText(
    measure(rows.reduce((len, r, i) => len + (i ? dist(rows[i - 1].p, r.p) : 0), 0)) +
      '  ·  ' +
      low.toFixed(1) +
      '–' +
      high.toFixed(1) +
      ' m',
    width * 0.5,
    height - 20
  );
  ctx.fillRect(x(index) - 1.4, top - 8, 2.8, bottom - top + 14);
  ctx.beginPath();
  ctx.arc(x(index), y(sel.inside ? sel.floor : sel.top), 10, 0, TAU);
  ctx.fillStyle = '#fff';
  ctx.fill();
  ctx.stroke();
}

function inspectFormation(f, selection) {
  const s = lookupWorld.formation(f.formation.id);
  if (!s) return;
  const m = formationModels[s.model],
    c = s.climate;
  $('picked').textContent = word(m.name);
  $('kind').textContent = m.heading + ' · ' + word(c.province);
  const nav = $('station-stops'),
    facts = $('architectural-facts'),
    canvas = $('elevation');
  facts.replaceChildren();
  nav.hidden = false;
  nav.setAttribute('aria-label', 'Formation profile and field observations');
  canvas.width = 1000;
  canvas.height = 460;
  canvas.setAttribute('aria-label', word(m.name) + ' · surveyed elevation and material profile');
  let across = !!s.structure,
    follow = !!s.volume && ['passage', 'portal', 'shaft'].includes(f.formation.part),
    rows;
  const slider = el('input'),
    range = el('div', 'canyon-range'),
    output = el('output', 'geo-caption');
  slider.type = 'range';
  slider.min = 0;
  slider.max = 160;
  slider.step = 1;
  slider.value = 80;
  slider.setAttribute('aria-label', 'Survey position from A to B');
  range.append(el('b', null, 'A'), slider, el('b', null, 'B'));
  const turn = el('button', 'facility-link'),
    zoom = el('button', 'facility-link'),
    browse = el('button', 'facility-link');
  const link = el('a', 'geo-open');
  link.target = '_blank';
  link.rel = 'noopener';
  link.textContent = 'Open this point in Elsewhere 3D';
  zoom.textContent = 'Centre on selected point';
  browse.textContent = 'Browse other formations';
  const where = el('p', 'geo-cat', m.prerequisites.join(' · '));
  const passage = el('button', 'facility-link');
  passage.onclick = () => {
    follow = !follow;
    section();
  };
  nav.append(range, output, turn);
  if (s.volume) nav.append(passage);
  if (s.basin) {
    const {level, stage, stages, bottom, loss, spill} = s.basin;
    const surface = level == null ? 'Dry floor' : 'Water at ' + level.toFixed(2) + ' m';
    nav.append(el('p','geo-note',surface + ' at ' + stage + ' stage. Bed ' + bottom.toFixed(2) +
      ' m. Seasonal range ' + stages.low.toFixed(2) + '–' + stages.high.toFixed(2) +
      ' m. The lowest sill is at ' + spill.elevation.toFixed(2) +
      ' m. This closed basin loses water by ' + loss + '.'));
  }
  if (s.slide) {
    const g = s.slide;
    nav.append(
      el(
        'p',
        'geo-note',
        'The thin red line reconstructs the earlier ground. Red marks removal and green marks deposition. About ' +
          Math.round(g.volume).toLocaleString('en-GB') +
          ' m³ moved ' +
          g.runout.toFixed(1) +
          ' m downhill on average. The centre of mass dropped ' +
          g.descent.toFixed(2) +
          ' m.' +
          (g.settlement ? ' Loose sediment settled over the fixed bed. The model grade is ' +
            g.settlement.grade.toFixed(2) + ' m/m.' +
            (g.settlement.front == null ? '' : ' The apron extends ' + Math.round(g.settlement.front) +
              ' m downhill from the survey centre.') : '')
      )
    );
  }
  if (s.structure)
    nav.append(
      el(
        'p',
        'geo-note',
        'The red line follows one displaced marker where it survives beneath the ground. Ochre shows later fill. Dashed lines on the map follow the breaks or hinges.'
      )
    );
  nav.append(zoom, el('p', 'geo-note', m.description + ' ' + m.change), where);
  if (window === window.parent) nav.append(link);
  else nav.append(el('p', 'geo-note', 'Centre on the selected point, then use Travel here or Play here.'));
  nav.append(browse);
  function paint() {
    const i = slider.valueAsNumber,
      q = rows[i];
    canyonCursor = q.p;
    chartProfile(canvas, rows, i);
    const measureAt = landformShape((x, y) => lookupWorld.groundAt(x, y), ...q.p);
    output.textContent = [
      q.top.toFixed(1) + (q.ceiling != null ? ' m surface' : ' m'),
      word(q.unit),
      word(q.material),
      q.beds ? 'marker ' + q.beds[9].z.toFixed(1) + ' m' : '',
      Math.abs(q.change) > 0.01
        ? (q.change > 0 ? 'deposited ' : 'removed ') + Math.abs(q.change).toFixed(2) + ' m'
        : '',
      q.fill > 0.2 ? 'sediment ' + q.fill.toFixed(1) + ' m' : '',
      (measureAt.slope * 100).toFixed(1) + '% slope',
      measureAt.shape,
      q.waterLevel != null ? 'water ' + q.waterLevel.toFixed(1) + ' m' : '',
      q.ceiling != null
        ? 'floor ' +
          q.floor.toFixed(1) +
          ' m · ceiling ' +
          q.ceiling.toFixed(1) +
          ' m · clearance ' +
          (q.ceiling - q.floor).toFixed(1) +
          ' m'
        : ''
    ]
      .filter(Boolean)
      .join(' · ');
    const params = viewParams({ seed: state.seed, x: q.p[0], y: q.p[1], z: state.z });
    params.set('formation', s.id);
    if (follow) {
      const before = rows[Math.max(0, i - 1)].p;
      const after = rows[Math.min(i + 3, rows.length - 1)].p;
      const yaw = (Math.atan2(after[0] - before[0], before[1] - after[1]) * 180) / Math.PI;
      params.set('alt', viewNumber(q.floor + 1.86));
      params.set('yaw', viewNumber(yaw));
      params.set('pitch', '3');
      params.set('level', '1');
    }
    link.href = '../Elsewhere-3D/dist/Elsewhere%203D.html?capture=off#' + params;
    requestPaint();
  }
  function section() {
    rows = follow
      ? lookupWorld.formationRoute(s.id)
      : lookupWorld.formationSection(s.id, { samples: 161, across });
    turn.hidden = follow;
    passage.textContent = follow ? 'Return to straight section' : 'Follow the passage floor';
    link.textContent = follow ? 'Enter the passage in Elsewhere 3D' : 'Open this point in Elsewhere 3D';
    slider.max = rows.length - 1;
    turn.textContent = across ? 'View along the axis' : 'View across the axis';
    if (follow) {
      slider.value = selection
        ? rows.reduce((best, r, i) => (dist(r.p, selection) < dist(rows[best].p, selection) ? i : best), 0)
        : 0;
      selection = null;
    } else if (selection) {
      const [u, v] = formLocal(s, ...selection);
      slider.value = clamp(Math.round(80 + 80 * (across ? v / s.b : u / s.a)), 0, 160);
      selection = null;
    } else slider.value = 80;
    facts.replaceChildren();
    const bearing = Math.round(((Math.atan2(s.axis[0], -s.axis[1]) * 180) / Math.PI + 360) % 360);
    for (const [label, value] of [
      ['Bedrock', word(s.rock)],
      ['Axis', bearing + '°'],
      ['Moisture', Math.round(100 * c.moisture) + '%']
    ]) {
      const item = el('div');
      item.append(el('small', null, label), el('b', null, value));
      facts.append(item);
    }
    paint();
  }
  turn.onclick = () => {
    across = !across;
    section();
  };
  zoom.onclick = () => focusMap(...canyonCursor, Math.max(16.4, state.z));
  browse.onclick = openGeomorphology;
  slider.oninput = paint;
  section();
}
