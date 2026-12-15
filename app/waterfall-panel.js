// Both axes use the same scale. A short ledge must stay steeper than a
// long cascade of the same height, even on a narrow inspector.
function drawWaterfallSection(canvas, f) {
  const { steps, head, tail, rock } = f.fall;
  const run = steps.at(-1)[0],
    drop = head - tail,
    scale = Math.min(288 / run, 158 / drop);
  const x = d => 275 + (d - run / 2) * scale,
    y = h => 150 + (head - h - drop / 2) * scale;
  const lip = y(head),
    foot = y(tail);
  const level = h => Math.round(h).toLocaleString('en-GB') + ' m';
  canvas.width = 1200;
  canvas.height = 600;
  canvas.setAttribute(
    'aria-label',
    f.tags.name +
      ' in section. Lip at ' +
      level(head) +
      ' above sea level, foot at ' +
      level(tail) +
      ', ' +
      run.toFixed(1) +
      ' m downstream. Water flows from left to right.'
  );
  const ctx = canvas.getContext('2d');
  ctx.scale(2, 2);
  ctx.lineJoin = ctx.lineCap = 'round';
  const sky = ctx.createLinearGradient(0, 0, 0, 230);
  sky.addColorStop(0, '#d3eced');
  sky.addColorStop(1, '#f8f6e8');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 600, 300);
  const stroke = (colour, width) => {
    ctx.strokeStyle = colour;
    ctx.lineWidth = width;
    ctx.stroke();
  };
  const profile = () => {
    ctx.beginPath();
    ctx.moveTo(0, lip);
    for (const [d, h] of steps) ctx.lineTo(x(d), y(h));
    ctx.lineTo(600, foot);
  };
  // Clip the joint or bedding pattern to the measured face.
  ctx.save();
  profile();
  ctx.lineTo(600, 300);
  ctx.lineTo(0, 300);
  ctx.closePath();
  ctx.fillStyle = { granite: '#6e6870', sandstone: '#90583e', basalt: '#394f59' }[rock];
  ctx.fill();
  ctx.clip();
  for (let i = -8; i < 27; i++) {
    const a = i * 27;
    ctx.beginPath();
    if (rock === 'sandstone') {
      ctx.moveTo(0, a);
      ctx.bezierCurveTo(220, a + 36, 340, a - 30, 600, a + 22);
    } else {
      ctx.moveTo(a, 0);
      ctx.lineTo(a + (rock === 'basalt' ? 32 : 190), 300);
    }
    stroke(i % 3 ? '#ffffff25' : '#1a222b38', i % 3 ? 2 : 6);
  }
  ctx.restore();
  profile();
  stroke('#166586', 16);
  stroke('#86d5e6', 9);
  stroke('#f1ffff', 3);
  for (const [d, h] of [steps[0], steps.at(-1)]) {
    ctx.beginPath();
    ctx.arc(x(d), y(h), 8, 0, Math.PI * 2);
    ctx.fillStyle = '#124e69';
    ctx.fill();
    stroke('white', 3);
  }
  ctx.font = '600 27px "Noto Sans", sans-serif';
  ctx.fillStyle = '#1b4653';
  ctx.fillText('Lip  ' + level(head), 20, lip - 22);
  ctx.textAlign = 'center';
  ctx.beginPath();
  for (const [a, b] of [
    [lip + 2, 127],
    [foot - 16, 173]
  ]) {
    ctx.moveTo(516, a);
    ctx.lineTo(540, a);
    ctx.moveTo(528, a);
    ctx.lineTo(528, b);
  }
  stroke('#4b727a', 2);
  ctx.fillText(f.tags.height + ' m', 528, 157, 128);
  ctx.textAlign = 'right';
  ctx.fillStyle = 'white';
  ctx.fillText('Foot  ' + level(tail), 580, foot + 46);
}

function inspectWaterfall(f, river) {
  const a = f.fall;
  $('kind').textContent = 'Waterfall · ' + f.tags.height + ' m drop · ' + fallNames[a.type];
  drawWaterfallSection($('elevation'), f);
  const facts = $('architectural-facts');
  facts.replaceChildren();
  for (const [key, value] of [
    ['Lip width', a.width.toFixed(1) + ' m'],
    ['Bedrock', word(a.rock)],
    ['Pool radius', a.radius.toFixed(1) + ' m']
  ]) {
    const item = el('div');
    item.append(el('small', null, key), el('b', null, value));
    facts.append(item);
  }
  if (!river) return;
  // The two ends are retained river survey vertices. Selecting one also
  // moves the cursor on the chart, the pin and the landscape survey.
  const nav = $('station-stops');
  nav.setAttribute('aria-label', 'Waterfall survey points');
  for (const [name, p] of [
    ['Waterfall lip', f.p[0]],
    ['Plunge pool', a.foot]
  ]) {
    const i = river.points.findIndex(q => dist2(q.p, p) < 1e-6);
    if (i < 0) continue;
    const button = el('button');
    button.append(el('span', null, name), el('small', null, river.points[i].elevation.toFixed(1) + ' m'));
    button.onclick = () => {
      const slider = $('profile-range');
      slider.value = i;
      slider.oninput();
      slider.onchange();
      const lift = map.clientWidth <= 710 ? map.clientHeight * 0.24 * metersPerPixel(19) : 0;
      focusMap(p[0], p[1] + lift, 19);
    };
    nav.hidden = false;
    nav.append(button);
  }
}
