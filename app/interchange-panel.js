// Architectural sections are drawn in the inspector, never baked into
// the map. The route strip also works when the next stop is off-screen.
function inspectInterchange(f) {
  const data = f.transit,
    kind = data.kind,
    deck = kind === 'viaduct',
    line = kind === 'guideway',
    underground = kind === 'arcade' || kind === 'cross',
    stops = data.stops || [];
  const canvas = $('elevation'),
    ctx = canvas.getContext('2d');
  canvas.width = 1200;
  canvas.height = 600;
  ctx.scale(2, 2);
  const ink = '#304957',
    steel = '#69848c',
    blue = '#077471',
    light = '#ebfbf9',
    gold = '#eca74d',
    purple = '#7c6298';
  const block = (x, y, w, h, c) => {
    ctx.fillStyle = c;
    ctx.fillRect(x, y, w, h);
  };
  const stroke = (ps, c, w) => {
    ctx.beginPath();
    ctx.strokeStyle = c;
    ctx.lineWidth = w;
    for (const [i, p] of ps.entries()) i ? ctx.lineTo(...p) : ctx.moveTo(...p);
    ctx.stroke();
  };
  const text = (x, y, s, c = ink) => {
    ctx.font = '600 19px "Noto Sans", sans-serif';
    ctx.fillStyle = c;
    ctx.textAlign = 'center';
    ctx.fillText(s, x, y);
  };
  const sky = ctx.createLinearGradient(0, 0, 0, 210);
  sky.addColorStop(0, '#cbe8ed');
  sky.addColorStop(1, '#fff6d9');
  block(0, 0, 600, 300, sky);
  const skyline = [58, 88, 67, 114, 84, 60, 85, 53, 78, 131, 88, 112, 67];
  const road = deck ? 235 : line ? 235 : 179;
  for (const [i, h] of skyline.entries()) {
    block(i * 48, road - h, 46, h, '#bed4cd');
    for (let k = 0; k < h - 14; k += 18) block(i * 48 + 7, road - h + 7 + k, 30, 7, '#dce6d6');
  }
  block(0, road, 600, 300 - road, '#c2b29a');
  block(0, road - 5, 600, 11, ink);
  const car = (x, y, c) => {
    block(x, y - 17, 66, 12, c);
    block(x + 15, y - 29, 35, 13, c);
    block(x + 19, y - 25, 26, 8, light);
    for (const a of [12, 51]) block(x + a - 5, y - 9, 11, 10, ink);
  };
  const cab = (x, y) => {
    block(x + 15, y - 12, 9, 15, ink);
    block(x + 139, y - 12, 9, 15, ink);
    block(x, y, 164, 45, blue);
    block(x, y + 36, 164, 6, gold);
    for (let i = 0; i < 6; i++) block(x + 7 + 26 * i, y + 7, 20, 19, light);
    for (const n of [1, 4]) block(x + 7 + 26 * n, y + 27, 20, 15, '#92cac4');
  };
  const facts = [];
  let title;
  if (deck) {
    const { ramp, raise, metres } = data;
    const left = 28 + (544 * ramp) / metres,
      right = 600 - left,
      top = road - raise * 15;
    for (let x = left + 12; x < right; x += 66) block(x - 5, top, 10, road - top, steel);
    const axis = [
      [28, road],
      [left, top],
      [right, top],
      [572, road]
    ];
    stroke(axis, ink, 15);
    stroke(axis, '#df9247', 6);
    car(206, top - 6, blue);
    car(332, road - 4, '#b66845');
    text(300, 78, 'U1   →   ' + measure(metres));
    text(300, 277, data.roadName);
    title = 'Upper through lane · one way';
    facts.push(['Rise', raise.toFixed(2) + ' m'], ['Each ramp', ramp + ' m'], ['Length', measure(metres)]);
  } else if (line) {
    for (let x = 45; x < 600; x += 145) {
      block(x, 66, 10, road - 66, steel);
      block(x - 14, 66, 38, 8, ink);
    }
    block(0, 58, 600, 12, ink);
    cab(214, 79);
    car(80, road - 5, '#9c5b3c');
    car(430, road - 5, blue);
    text(300, 276, 'S1   ·   ' + measure(data.metres));
    title = 'Suspended monorail · S1';
    facts.push(['Stops', stops.length], ['Length', measure(data.metres)], ['Tracks', '1']);
  } else {
    const { ground, platform, concourse } = data,
      upper = road - (platform - ground) * 12,
      low = concourse == null ? road : road + (ground - concourse) * 12;
    // The running surface hangs 3.85 m below the guideway.
    block(0, upper - 58, 600, 11, ink);
    cab(111, upper - 46);
    block(277, upper, 265, 11, ink);
    block(277, upper - 4, 265, 4, gold);
    block(295, upper - 39, 245, 6, blue);
    block(314, upper - 33, 4, 33, steel);
    car(154, road - 6, '#b35b30');
    if (concourse != null) {
      block(53, low - 48, 489, 56, ink);
      block(54, low - 42, 484, 42, '#fff1c7');
      for (let i = 0; i < 6; i++) block(68 + 53 * i, low - 39, 46, 8, purple);
      text(202, low - 7, 'Arcade', purple);
    }
    block(405, upper - 40, 55, low - upper + 41, steel);
    block(412, upper - 36, 41, low - upper + 33, '#e5efec');
    const liftY = underground ? low : kind === 'lift' ? road : upper;
    block(415, liftY - 32, 35, 31, purple);
    block(430, liftY - 26, 4, 24, '#efdfb9');
    text(350, upper - 10, 'S1', blue);
    text(358, road - 13, 'Street');
    text(500, road - 13, 'Lift');
    title = underground
      ? 'Underground arcade · four street lifts'
      : kind === 'lift'
        ? 'Lift ' + data.code + ' · ' + f.tags.level
        : 'S1 · Suspended monorail';
    const metres = y => y.toFixed(1) + ' m';
    facts.push(['Street', metres(ground)], ['Platform', metres(platform)]);
    if (concourse != null) facts.push(['Arcade', metres(concourse)]);
  }
  canvas.setAttribute('aria-label', title + '. ' + facts.map(([a, b]) => a + ' ' + b).join(', '));
  $('picked').textContent = data.name || f.tags.name;
  $('kind').textContent = title;
  const table = $('architectural-facts');
  table.replaceChildren();
  for (const [key, value] of facts) {
    const item = el('div');
    item.append(el('small', null, key), el('b', null, String(value)));
    table.append(item);
  }
  const list = $('station-stops');
  if (stops.length) {
    list.hidden = false;
    for (const s of stops) {
      const button = el('button');
      button.append(el('span', null, s.name), el('small', null, measure(s.at - stops[0].at)));
      if (s.id === data.station) button.setAttribute('aria-current', 'location');
      button.onclick = () => {
        if (!visitRelatedPlace(s.id)) jumpTo(...s.entry, 18.8);
      };
      list.append(button);
    }
  }
}
