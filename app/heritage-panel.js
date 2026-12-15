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
