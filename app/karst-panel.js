// A real section through the valley, with the water table drawn from
// the river survey. Dry depressions get a transverse section of their own.
function inspectKarst(f) {
  const a = f.karst,
    site = karstAt(lookupWorld, ...f.p[0]);
  if (!site) return;
  const dry = a.kind.startsWith('doline');
  const alongWater = !dry && (!a.centre || dist(a.centre, site.shapes[0].p) < 1);
  const samples = [],
    facts = [],
    marks = [];
  let title, caption;
  if (alongWater) {
    let offset = 0;
    for (const g of site.channels) {
      const reach = lookupWorld.riverProfile(g.id);
      for (const q of reach.points) {
        if (samples.length && !q.metres) continue;
        samples.push({ x: offset + q.metres, h: lookupWorld.terrainAt(...q.p).elevation, water: q.elevation });
      }
      offset += reach.metres;
      if (g !== site.channels[2]) marks.push(samples.at(-1));
    }
    const cave = site.channels[1];
    const names = {
      swallow: 'Swallow hole',
      spring: 'Resurgence',
      source: 'Head spring',
      sink: 'Blind valley',
      conduit: 'Underground stream',
      stream: 'Losing stream'
    };
    title = names[a.kind] || 'Limestone tower';
    caption = 'Stream section · upstream to downstream';
    facts.push(
      ['Surface', measure(offset - length(cave.p))],
      ['Underground', measure(length(cave.p))],
      ['Total fall', measure(samples[0].water - samples.at(-1).water)]
    );
    const nav = $('station-stops');
    nav.hidden = false;
    nav.setAttribute('aria-label', 'Karst springs and sinks');
    for (const g of site.features.filter(g => g.karst.stream)) {
      const button = el('button');
      button.append(el('span', null, names[g.karst.kind]), el('small', null, g.tags.ele + ' m'));
      if (g.id === f.id) button.setAttribute('aria-current', 'location');
      button.onclick = () => {
        if (!visitRelatedPlace(g.id)) jumpTo(...g.p[0], 18);
      };
      nav.append(button);
    }
  } else {
    const span = a.radius * 2.8;
    for (let i = 0; i <= 112; i++) {
      const x = (i * span) / 112,
        p = add(a.centre, [1, 0], x - span / 2);
      samples.push({ x, h: lookupWorld.terrainAt(...p).elevation });
    }
    title = dry ? 'Dry doline' : 'Limestone tower';
    caption = title + ' · west to east';
    facts.push(
      [dry ? 'Depth' : 'Relief', Math.abs(a.rise) + ' m'],
      ['Elevation', samples[56].h + ' m'],
      ['Across', measure(span)]
    );
  }
  $('kind').textContent = title + ' · ' + (a.kind.startsWith('tower') ? Math.abs(a.rise) + ' m relief' : 'karst');
  $('picked').textContent = f.tags.name || site.name + ' ' + title;
  const table = $('architectural-facts');
  table.replaceChildren();
  for (const [k, v] of facts) {
    const item = el('div');
    item.append(el('small', null, k), el('b', null, v));
    table.append(item);
  }
  const canvas = $('elevation'),
    ctx = canvas.getContext('2d');
  canvas.width = 1200;
  canvas.height = 600;
  ctx.scale(2, 2);
  canvas.setAttribute('aria-label', caption + '. ' + facts.map(([k, v]) => k + ' ' + v).join(', '));
  const low = Math.min(...samples.map(q => q.water ?? q.h)),
    high = Math.max(...samples.map(q => q.h));
  const x = q => 24 + (552 * q.x) / samples.at(-1).x,
    y = h => 216 - ((h - low) * 164) / Math.max(1, high - low);
  const sky = ctx.createLinearGradient(0, 0, 0, 218);
  sky.addColorStop(0, '#c6e4e8');
  sky.addColorStop(1, '#fff9e5');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 600, 300);
  const path = key => {
    ctx.beginPath();
    for (const [i, q] of samples.entries()) i ? ctx.lineTo(x(q), y(q[key])) : ctx.moveTo(x(q), y(q[key]));
  };
  const stroke = (c, w) => {
    ctx.strokeStyle = c;
    ctx.lineWidth = w;
    ctx.stroke();
  };
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.save();
  path('h');
  ctx.lineTo(600, y(samples.at(-1).h));
  ctx.lineTo(600, 300);
  ctx.lineTo(0, 300);
  ctx.lineTo(0, y(samples[0].h));
  ctx.closePath();
  ctx.fillStyle = '#cbbba2';
  ctx.fill();
  ctx.clip();
  for (let i = 0; i < 20; i++) {
    const t = 12 + i * 16;
    ctx.beginPath();
    ctx.moveTo(-10, t);
    ctx.bezierCurveTo(210, t + 49, 400, t - 29, 640, t + 14);
    stroke(i % 3 ? '#ab987e' : '#e9dcc3', i % 3 ? 1.4 : 5.5);
  }
  ctx.restore();
  path('h');
  stroke('#5c7155', 6);
  if (alongWater) {
    path('water');
    stroke('#f9f7e5', 10);
    stroke('#076e93', 6);
    for (const q of marks) {
      ctx.fillStyle = '#0a5267';
      ctx.beginPath();
      ctx.arc(x(q), y(q.water), 7, 0, TAU);
      ctx.fill();
    }
  }
  ctx.textAlign = 'center';
  const label = (s, x, y) => {
    ctx.font = '600 19px "Noto Sans", sans-serif';
    ctx.fillStyle = '#223f47';
    ctx.fillText(s, x, y, 552);
  };
  label(caption, 300, 29);
  if (alongWater) {
    for (const [i, q] of marks.entries()) {
      const X = x(q),
        Y = y(q.water),
        ax = i ? 485 : 115;
      ctx.beginPath();
      ctx.moveTo(X, Y + 10);
      ctx.lineTo(X, 243);
      ctx.lineTo(ax, 243);
      ctx.lineTo(ax, 253);
      stroke('#30474d', 2);
      label(i ? 'Resurgence' : 'Swallow hole', ax, 278);
    }
  } else {
    label('W', 28, 270);
    label('E', 572, 270);
    label(samples[56].h + ' m above sea level', 300, 270);
  }
}
