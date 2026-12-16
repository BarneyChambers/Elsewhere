// Section distances are signed ground metres. Resolve the sample within
// its real interval, including the very narrow benches on either wall.
function canyonSectionAt(a, offset) {
  const samples = a.section;
  const d = clamp(offset, samples[0][0], samples.at(-1)[0]);
  let i = 1;
  while (samples[i][0] < d) i++;
  const [x, h] = samples[i - 1],
    [end, next] = samples[i];
  return {
    d,
    height: mix(h, next, (d - x) / (end - x)),
    p: add(a.sectionOrigin, a.sectionAxis, d)
  };
}

function canyonEnds(a) {
  return [a.section[0], a.section.at(-1)].map(([d]) => add(a.sectionOrigin, a.sectionAxis, d));
}

function paintCanyonCut(ctx, a) {
  const [left, right] = canyonEnds(a).map(screen);
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(...left);
  ctx.lineTo(...right);
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#fffdf1e0';
  ctx.stroke();
  ctx.setLineDash([5, 3]);
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#144d49';
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 11px "Noto Sans", sans-serif';
  if (dist(left, right) > 38) {
    for (const [i, p] of [left, right].entries()) {
      // Keep each letter just beyond the surveyed endpoint, clear of a
      // cursor placed on the first or last station.
      const [x, y] = add(p, a.sectionAxis, i ? 13 : -13);
      ctx.beginPath();
      ctx.moveTo(...p);
      ctx.lineTo(x, y);
      ctx.strokeStyle = '#144d49';
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x, y, 9, 0, TAU);
      ctx.fillStyle = '#144d49';
      ctx.fill();
      ctx.strokeStyle = 'white';
      ctx.stroke();
      ctx.fillStyle = 'white';
      ctx.fillText(i ? 'B' : 'A', x, y);
    }
  }
  ctx.restore();
}

function drawCanyonSection(canvas, a, sample) {
  const { section, rock } = a;
  const [start, left] = section[0],
    [end, right] = section.at(-1);
  const heights = section.map(q => q[1]);
  const low = Math.min(...heights),
    high = Math.max(...heights);
  const x = d => 22 + (556 * (d - start)) / (end - start),
    y = h => 219 - (156 * (h - low)) / Math.max(1, high - low);
  if (canvas.width !== 1200 || canvas.height !== 600) {
    canvas.width = 1200;
    canvas.height = 600;
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(2, 0, 0, 2, 0, 0);
  ctx.lineCap = ctx.lineJoin = 'round';
  const sky = ctx.createLinearGradient(0, 0, 0, 230);
  sky.addColorStop(0, '#c7e7ef');
  sky.addColorStop(1, '#fff4df');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 600, 300);
  const stroke = (color, width) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  };
  const profile = () => {
    ctx.beginPath();
    ctx.moveTo(0, y(left));
    for (const [d, h] of section) ctx.lineTo(x(d), y(h));
    ctx.lineTo(600, y(right));
  };
  // Colour bands are keyed to height, so they pick up on the opposite wall.
  const [rim, base] =
    rock === 'sandstone'
      ? ['#df905f', '#783c32']
      : rock === 'limestone'
        ? ['#cbb998', '#64574c']
        : ['#af9788', '#564746'];
  const stone = ctx.createLinearGradient(0, 58, 0, 284);
  stone.addColorStop(0, rim);
  stone.addColorStop(1, base);
  ctx.save();
  profile();
  ctx.lineTo(600, 300);
  ctx.lineTo(0, 300);
  ctx.closePath();
  ctx.fillStyle = stone;
  ctx.fill();
  ctx.clip();
  for (let i = 0; i < 17; i++) {
    const z = 52 + i * 15;
    ctx.beginPath();
    ctx.moveTo(0, z);
    ctx.bezierCurveTo(180, z + 26, 380, z - 19, 600, z + 8);
    stroke(i % 3 ? '#491f1c40' : '#ffdda958', i % 3 ? 2 : 7);
  }
  ctx.restore();
  profile();
  stroke('#613d31', 4);
  const water = a.kind === 'gorge';
  const centre = y(canyonSectionAt(a, 0).height);
  ctx.beginPath();
  ctx.moveTo(x(-a.width / 2), centre);
  ctx.lineTo(x(a.width / 2), centre);
  stroke(water ? '#116b88' : '#e3b674', 9);
  if (water) stroke('#7ed9e7', 4);
  const label = h => Math.round(h).toLocaleString('en-GB') + ' m';
  ctx.font = '600 26px "Noto Sans", sans-serif';
  ctx.fillStyle = '#213e42';
  ctx.textAlign = 'left';
  ctx.fillText('A   ' + label(left), 19, 38);
  ctx.textAlign = 'right';
  ctx.fillText(label(right) + '   B', 581, 38);
  ctx.fillStyle = 'white';
  ctx.textAlign = 'center';
  ctx.fillText(measure(end - start) + ' across', 300, 277);
  const X = x(sample.d),
    Y = y(sample.height);
  ctx.beginPath();
  ctx.moveTo(X, 49);
  ctx.lineTo(X, Y);
  stroke('#ffffffcc', 5);
  ctx.setLineDash([5, 5]);
  stroke('#194e48', 3);
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.arc(X, Y, 9, 0, TAU);
  ctx.fillStyle = '#115349';
  ctx.fill();
  stroke('#fff', 4);
}

const canyonStopNames = {
  floor: 'Canyon floor',
  trail: 'Upper bend',
  lookout: 'Lookout',
  bank: 'Riverbank',
  terrace: 'Terrace'
};

function inspectCanyon(f, selection) {
  const a = f.canyon;
  const slot = a.kind === 'slot',
    first = a.section[0][0],
    last = a.section.at(-1)[0];
  $('picked').textContent = a.name;
  $('kind').textContent =
    (slot ? 'Slot canyon' : 'Grand river gorge') + ' · ' + measure(a.depth) + ' deep · ' + word(a.rock);
  const nav = $('station-stops'),
    canvas = $('elevation'),
    facts = $('architectural-facts');
  nav.hidden = false;
  nav.setAttribute('aria-label', 'Cross-section and viewpoints');
  canvas.setAttribute(
    'aria-label',
    a.name +
      ' from A to B. ' +
      measure(last - first) +
      ' across and ' +
      measure(a.depth) +
      ' deep. Move the slider to measure an elevation.'
  );
  facts.replaceChildren();
  function fact(label) {
    const item = el('div'),
      value = el('b');
    item.append(el('small', null, label), value);
    facts.append(item);
    return value;
  }
  const metric = n => n.toLocaleString('en-GB', { maximumFractionDigits: n < 100 ? 1 : 0 }) + ' m';
  fact(slot ? 'Floor width' : 'River width').textContent = metric(a.width);
  const distance = fact('From A'),
    level = fact('Elevation');
  const range = el('div', 'canyon-range'),
    slider = el('input');
  slider.type = 'range';
  slider.min = first;
  slider.max = last;
  slider.step = 'any';
  slider.setAttribute('aria-label', 'Distance across the canyon from A to B');
  range.append(el('b', null, 'A'), slider, el('b', null, 'B'));
  nav.append(range);
  const anchor = f.kind === 'point' ? f.p[0] : selection || a.sectionOrigin;
  const initial = canyonSectionAt(a, dot(sub(anchor, a.sectionOrigin), a.sectionAxis));
  const onSection = dist(anchor, initial.p) < Math.max(2, a.width / 2);
  slider.value = onSection ? initial.d : 0;
  const render = () => {
    const sample = canyonSectionAt(a, slider.valueAsNumber);
    distance.textContent = metric(sample.d - first);
    level.textContent = sample.height.toLocaleString('en-GB', { maximumFractionDigits: 1 }) + ' m';
    slider.setAttribute('aria-valuetext', distance.textContent + ' from A, elevation ' + level.textContent);
    drawCanyonSection(canvas, a, sample);
    return sample.p;
  };
  const start = render();
  canyonCursor = onSection ? start : anchor;
  slider.oninput = () => {
    canyonCursor = render();
    requestPaint();
  };
  slider.onchange = () => {
    $('profile-range').onchange();
    const [x, y] = screen(canyonCursor);
    if (
      x < 60 ||
      y < 15 ||
      x > map.clientWidth - (map.clientWidth <= 710 ? 15 : 350) ||
      y > map.clientHeight * (map.clientWidth <= 710 ? 0.48 : 0.93)
    )
      frameRiver(canyonEnds(a), 19, 16);
  };
  const fit = el('button');
  fit.append(el('span', null, 'Frame section A–B'), el('small', null, measure(last - first)));
  fit.onclick = () => {
    slider.oninput();
    $('profile-range').onchange();
    frameRiver(canyonEnds(a), 19, 16);
  };
  nav.append(fit);
  // A map hit may be a long way from either of the two tour examples.
  const site = canyonAt(lookupWorld, ...a.sectionOrigin);
  for (const g of site?.features || []) {
    if (g.kind !== 'point') continue;
    const button = el('button');
    button.append(
      el('span', null, canyonStopNames[g.canyon.part]),
      el('small', null, Math.round(g.tags.ele).toLocaleString('en-GB') + ' m')
    );
    if (g.id === f.id) button.setAttribute('aria-current', 'location');
    button.onclick = () => {
      if (visitRelatedPlace(g.id)) return;
      const p = g.p[0],
        z = slot ? 18 : 15;
      const lift = map.clientWidth <= 710 ? map.clientHeight * 0.24 * metersPerPixel(z) : 0;
      focusMap(p[0], p[1] + lift, z);
      inspectFeature(g, $('return-results').onclick, p);
    };
    nav.append(button);
  }
}
