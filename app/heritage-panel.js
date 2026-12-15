// Front elevation of the ascent, looking towards the gateway. The route
// comes from the same survey as the steps. Widen the horizontal scale to
// leave room for the two terraces and the side court in the small panel.
function inspectAbbey(f) {
  const site = lookupWorld.monastery(f.p[0]);
  if (!site || f.abbey.id !== site.id) return;
  const { c, u, foot, summit, ledge, flightsDown, steps, count, distance } = site;
  const k = f.abbey.kind;
  const canvas = $('elevation');
  canvas.width = 1200;
  canvas.height = 600;
  const ctx = canvas.getContext('2d');
  ctx.scale(2, 2);
  const ink = '#333c36',
    sienna = '#a84529',
    sky = '#e8ede4',
    rock = '#c0b8a3';
  const y = h => 245 - ((h - foot) / (summit - foot)) * 160;
  const x = p => 220 + dot(sub(p, c), u) * 4.5;
  const level = h => h.toFixed(1) + ' m';
  const text = (s, a, b, color = ink, align = 'center', size = 18) => {
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.font = '600 ' + size + 'px "Noto Sans", sans-serif';
    ctx.fillText(s, a, b);
  };
  function draw(ps, fill, stroke, w = 1.3) {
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
      ctx.lineWidth = w;
      ctx.stroke();
    }
  }
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 600, 300);
  ctx.lineJoin = 'round';
  const low = y(ledge);
  draw(
    [
      [0, 265],
      [66, 246],
      [84, 184],
      [109, 148],
      [99, 85],
      [345, 85],
      [369, 118],
      [380, 186],
      [433, 254],
      [486, low],
      [549, low],
      [566, 207],
      [600, 245],
      [600, 300],
      [0, 300]
    ],
    rock
  );
  draw(
    [
      [100, 86],
      [110, 157],
      [82, 211],
      [66, 246],
      [96, 247],
      [113, 214],
      [129, 101]
    ],
    '#9b9b87'
  );
  draw(
    [
      [345, 85],
      [322, 166],
      [340, 212],
      [392, 243],
      [381, 191],
      [368, 119]
    ],
    '#a39d89'
  );
  draw(
    [
      [486, low],
      [510, low],
      [484, 201],
      [518, 228],
      [463, 247]
    ],
    '#a39d89'
  );
  function house(cx, base, w, h, selected) {
    const b = base - h;
    ctx.fillStyle = selected ? '#edca95' : '#fbf3dc';
    ctx.fillRect(cx - w / 2, b, w, h);
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1.4;
    ctx.strokeRect(cx - w / 2, b, w, h);
    draw(
      [
        [cx - w * 0.58, b],
        [cx, b - 11],
        [cx + w * 0.58, b]
      ],
      sienna,
      ink
    );
    ctx.fillStyle = ink;
    ctx.fillRect(cx - 3, base - 10, 6, 10);
    for (const d of [-1, 1]) ctx.fillRect(cx + d * w * 0.28 - 2, b + 4, 4, 6);
  }
  house(129, 85, 25, 37, k === 'belfry');
  house(184, 85, 67, 22, k === 'church' || k === 'dormitory');
  house(268, 85, 73, 20, k === 'refectory' || k === 'library');
  house(516, low, 47, 21, k === 'cell');
  draw(
    [
      [344, 85],
      [439, low],
      [489, low]
    ],
    null,
    ink,
    3
  );
  draw(
    [
      [440, low - 4],
      [486, low - 4]
    ],
    null,
    sienna,
    2
  );
  const trace = [];
  for (const step of flightsDown) {
    const [a, b] = step.p;
    const [high, base] = step.structure.heights;
    trace.push(
      ...site.landings[step.abbey.index].p.slice(0, -1).map(p => [x(p), y(high)]),
      [x(a), y(high)],
      [x(b), y(base)]
    );
  }
  draw(trace, null, '#fff7e1', 7);
  draw(trace, null, sienna, 3.3);
  for (const [cx, h] of trace) {
    ctx.fillStyle = ink;
    ctx.fillRect(cx - 2.25, h - 2.25, 4.5, 4.5);
  }
  if (k === 'flight') {
    const a = site.flightsDown[f.abbey.index];
    draw(
      a.p.map((p, i) => [x(p), y(a.structure.heights[i])]),
      null,
      '#126564',
      6
    );
  }
  text('Cloister', 220, 32);
  text('Hermitage', 515, 37);
  text(level(summit), 11, 81, ink, 'left', 17);
  text(level(ledge), 521, low + 24, ink, 'center', 16);
  text(count + ' flights', 466, 170);
  text(steps + ' steps', 466, 194, sienna);
  text(level(foot), 11, 244, ink, 'left', 17);
  text('Pilgrim Way', 220, 278);
  text('Front elevation', 579, 278, ink, 'right', 15);
  const facts = [
    ['Ascent', level(site.rise)],
    ['To gate bridge', Math.round(distance) + ' m'],
    ['Stone steps', steps.toLocaleString('en-GB')]
  ];
  if (f.tags.building) facts.push(['Floor', level(f.structure.start)], ['Storeys', f.tags['building:levels']]);
  if (f.abbey.steps)
    facts.push(
      ['This flight', f.abbey.steps + ' steps'],
      ['Drop', level(f.structure.heights[0] - f.structure.heights[1])]
    );
  if (k === 'bridge') facts.push(['Span', level(length(f.p))]);
  $('picked').textContent = f.tags.name || word(k);
  $('kind').textContent = 'Cliff monastery · ' + site.name;
  canvas.setAttribute(
    'aria-label',
    site.name + ' rises from ' + level(foot) + ' to ' + level(summit) + ' in ' + count + ' flights.'
  );
  facilityLinks(f, 'abbey', 'Visit the monastery', facts, 'heritage');
}

// A work history above a section along the disused haul road. Use the
// actual bench survey, with vertical exaggeration to fit the narrow panel.
function inspectGhost(f) {
  const s = lookupWorld.ghostTown(f.p[0]);
  if (!s || f.ghost.id !== s.id) return;
  const selected = s.buildings.find(g => g.id === f.id || g.id === f.entranceFor);
  const a = selected?.ghost || f.ghost;
  const canvas = $('elevation');
  canvas.width = 1200;
  canvas.height = 600;
  const ctx = canvas.getContext('2d');
  ctx.scale(2, 2);
  const ink = '#283b36',
    rust = '#974728',
    gold = '#cd965c',
    moss = '#677657';
  const fmt = h => h.toFixed(1) + ' m';
  function text(t, x, y, size = 17, color = ink, align = 'center') {
    ctx.font = '600 ' + size + 'px "Noto Sans", sans-serif';
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.fillText(t, x, y);
  }
  function path(ps, fill, line, w = 1.5) {
    ctx.beginPath();
    ctx.moveTo(...ps[0]);
    for (const p of ps.slice(1)) ctx.lineTo(...p);
    if (fill) {
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (line) {
      ctx.strokeStyle = line;
      ctx.lineWidth = w;
      ctx.stroke();
    }
  }
  function rect(x, y, w, h, c) {
    ctx.fillStyle = c;
    ctx.fillRect(x, y, w, h);
  }
  ctx.fillStyle = '#ecebdd';
  ctx.fillRect(0, 0, 600, 300);
  rect(23, 53, 554, 2, '#aaa88f');
  for (const [i, year, what] of [
    [0, s.opened, 'Founded'],
    [1, s.closed, 'Works shut'],
    [2, s.empty, 'Last residents left']
  ]) {
    const x = [26, 295, 574][i],
      align = ['left', 'center', 'right'][i];
    text(year, x, 37, 25, i === 1 ? rust : ink, align);
    text(what, x, 79, 16, ink, align);
    ctx.beginPath();
    ctx.arc(x, 54, 4.6, 0, Math.PI * 2);
    ctx.fillStyle = i === 1 ? rust : ink;
    ctx.fill();
  }
  // Process shed, boiler chimney and open water tank at yard level.
  const y = 169;
  for (const x of [31, 61]) {
    rect(x, y - 31, 3, 31, moss);
  }
  path(
    [
      [32, y],
      [62, y - 29]
    ],
    null,
    moss,
    2
  );
  path(
    [
      [32, y - 29],
      [62, y]
    ],
    null,
    moss,
    2
  );
  rect(25, y - 51, 45, 22, '#45665e');
  path(
    [
      [21, y - 51],
      [47, y - 60],
      [74, y - 51]
    ],
    ink
  );
  path(
    [
      [112, y],
      [117, y - 67],
      [128, y - 67],
      [133, y]
    ],
    rust
  );
  rect(114, y - 66, 17, 5, '#6d4334');
  path(
    [
      [86, y],
      [86, y - 30],
      [109, y - 40],
      [109, y - 30],
      [132, y - 40],
      [132, y - 30],
      [156, y - 39],
      [156, y]
    ],
    '#ad7053'
  );
  for (let x = 94; x <= 150; x += 16) rect(x, y - 23, 9, 14, ink);
  const way = s.descent.p,
    levels = s.descent.structure.heights;
  let d = 0;
  const span = length(way);
  const line = way.map((p, i) => {
    if (i) d += dist(p, way[i - 1]);
    return [167 + (405 * d) / span, y + (87 * (s.floor - levels[i])) / s.depth];
  });
  path([[0, y], ...line, [600, 256], [600, 300], [0, 300]], '#d9b28c');
  for (let i = 0; i < 3; i++) {
    const h = y + 29 * (i + 1);
    const x = line[i * 2 + 2][0];
    rect(0, h, x, 300 - h, ['#ca9773', '#b8805d', '#9c6446'][i]);
  }
  path([[0, y], ...line, [600, 256]], null, ink, 3);
  for (let i = 1; i <= 5; i += 2) {
    const [x, z] = line[i];
    rect(x - 3, z - 3, 6, 6, gold);
    text('Bench ' + (1 + (i - 1) / 2), x + 34, z - 10, 15, rust);
  }
  text('Haul road', 574, 113, 18, ink, 'right');
  text(Math.round(span) + ' m', 574, 136, 17, rust, 'right');
  text(fmt(s.floor), 16, 192, 16, ink, 'left');
  rect(0, 258, 600, 42, '#855339');
  text('Bed  ' + fmt(s.floor - s.depth), 575, 285, 17, '#fff7e1', 'right');
  text('Drop  ' + fmt(s.depth), 16, 285, 18, '#fff7e1', 'left');
  canvas.setAttribute(
    'aria-label',
    s.name +
      ' was settled in ' +
      s.opened +
      ' and abandoned in ' +
      s.empty +
      '. Three quarry benches descend ' +
      fmt(s.depth) +
      ' below the works.'
  );
  const facts = [];
  if (selected) {
    facts.push(
      ['Original use', word(a.role)],
      ['Built', String(a.year)],
      ['Condition', { roofed: 'Roof intact', shell: 'Roofless shell', foundation: 'Foundations' }[a.condition]],
      ['Floor', fmt(selected.structure.start)]
    );
  }
  facts.push(
    ['Industry', s.clay ? 'Brickmaking' : word(s.rock) + ' cutting'],
    ['Closure', s.reason + ' · ' + s.closed],
    ['Population', '0 since ' + s.empty],
    ['Buildings', s.survivors.length + ' roofed · ' + s.ruins.length + ' ruins'],
    ['Turnoff', s.roadName],
    ['Lower bench', fmt(s.floor - s.depth)]
  );
  if (a.kind === 'tram' || a.kind === 'gantry') facts.push(['Gauge', s.tramway.tags.gauge + ' mm']);
  $('picked').textContent = selected?.tags.name || f.tags.name || word(a.kind);
  $('kind').textContent = 'Ghost town · ' + s.name;
  facilityLinks(f, 'ghost', 'Explore the abandoned town', facts, 'heritage');
}
