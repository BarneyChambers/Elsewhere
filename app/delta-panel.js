// Plan view looking across the mouth, with downstream to the right.
// Never infer islands from the current crop. A branch may be selected
// when both its parent and the barrier chain lie outside the window.
function inspectDelta(f) {
  const site = sedimentCoast(lookupWorld);
  if (!site || f.delta.id !== site.id) return;
  const canvas = $('elevation'),
    ctx = canvas.getContext('2d');
  canvas.width = 1200;
  canvas.height = 600;
  ctx.scale(2, 2);
  const blue = '#1a687a',
    paper = '#eef8f3',
    river = '#348fa1';
  ctx.fillStyle = '#bee5e7';
  ctx.fillRect(0, 0, 600, 300);
  const at = p => {
    const q = sub(p, site.p);
    return [64 + (301 * dot(q, site.u)) / site.span, 150 + (127 * dot(q, site.v)) / site.span];
  };
  const stroke = (color, width) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  };
  const text = (s, x, y, c) => {
    ctx.textAlign = 'center';
    ctx.font = '600 18px "Noto Sans", sans-serif';
    ctx.fillStyle = c;
    ctx.fillText(s, x, y);
  };
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(-2, -2);
  ctx.lineTo(89, -2);
  ctx.quadraticCurveTo(11, 149, 89, 302);
  ctx.lineTo(-2, 302);
  ctx.closePath();
  ctx.fillStyle = '#abd19b';
  ctx.fill();
  stroke('#769a76', 2);
  const path = g => {
    ctx.beginPath();
    ctx.moveTo(...at(g.p[0]));
    for (let i = 1; i < g.p.length; i++) ctx.lineTo(...at(g.p[i]));
  };
  ctx.beginPath();
  ctx.moveTo(-8, 154);
  ctx.lineTo(64, 150);
  stroke(river, 15);
  for (const g of site.features) {
    if (g.kind !== 'area') continue;
    path(g);
    ctx.closePath();
    ctx.fillStyle = { barrier: '#fff0b6', marsh: '#76ae83', levee: '#aac875', dune: '#d7b26c' }[g.delta.kind];
    ctx.fill();
    stroke(g.id === f.id ? '#774700' : '#72875d', g.id === f.id ? 3.2 : 0.96);
  }
  for (const g of site.arms) {
    const current = f.id === g.id,
      c = current ? '#c3632a' : blue;
    path(g);
    stroke(current ? '#d16528' : river, 2 + g.delta.fraction * 12);
    const [x, y] = at(g.p[Math.floor(g.p.length * 0.91)]);
    ctx.beginPath();
    ctx.arc(x, y, 13, 0, Math.PI * 2);
    ctx.fillStyle = c;
    ctx.fill();
    stroke(paper, 1.7);
    text(g.delta.ref, x, y + 6, '#fff');
  }
  ctx.save();
  ctx.translate(427, 150);
  ctx.rotate(-Math.PI * 0.5);
  text('Lagoon', 0, 4, blue);
  ctx.restore();
  ctx.save();
  ctx.translate(552, 150);
  ctx.rotate(-Math.PI * 0.5);
  text('Open sea', 0, 4, blue);
  ctx.restore();
  const kind = f.delta.kind;
  const title = {
    branch: 'Tidal distributary',
    marsh: 'Salt marsh',
    barrier: 'Barrier island',
    dune: 'Dune ridge',
    levee: 'Natural levee',
    delta: 'River delta',
    lagoon: 'Tidal lagoon'
  }[kind];
  $('picked').textContent = f.tags.name || site.name + ' · ' + title;
  $('kind').textContent =
    title + ' · ' + (kind === 'branch' ? f.delta.percent + '% of flow' : site.name + ' river mouth');
  const table = $('architectural-facts');
  table.replaceChildren();
  const count = site.deposits.filter(d => d.barrier).length;
  const facts = [
    ['Branches', site.arms.length],
    ['Marsh islands', site.deposits.length - count],
    ['Sand islands', count]
  ];
  if (f.kind === 'area') facts[0] = ['Length', measure(f.delta.span)];
  if (kind === 'branch') facts.splice(0, 2, ['Channel', measure(length(f.p))], ['Width', f.width + ' m']);
  for (const [key, value] of facts) {
    const item = el('div');
    item.append(el('small', null, key), el('b', null, String(value)));
    table.append(item);
  }
  canvas.setAttribute(
    'aria-label',
    site.name +
      ' Delta. ' +
      site.arms.length +
      ' distributaries flow from left to right into a tidal lagoon behind ' +
      count +
      ' barrier islands.'
  );
  const list = $('station-stops');
  list.hidden = false;
  list.setAttribute('aria-label', 'Delta outlets and barrier islands');
  function link(g, p, z, name, hint) {
    const button = el('button');
    button.append(el('span', null, name), el('small', null, hint));
    if (g.id === f.id) button.setAttribute('aria-current', 'location');
    button.onclick = () => {
      if (visitRelatedPlace(g.id)) return;
      const back = $('return-results').onclick;
      const lift = map.clientWidth <= 710 ? map.clientHeight * 0.24 * metersPerPixel(z) : 0;
      jumpTo(p[0], p[1] + lift, z);
      inspectFeature(g, back, p);
    };
    list.append(button);
  }
  if (kind !== 'delta') link(site.apex, site.p, 12.6, 'Whole delta', site.name);
  for (const g of site.arms)
    link(
      g,
      g.p[Math.floor(g.p.length * 0.68)],
      14.1,
      'Branch ' + g.delta.ref,
      measure(length(g.p)) + ' · ' + g.delta.percent + '%'
    );
  link(site.lagoon, site.lagoon.p[0], 13.6, 'Lagoon', 'Tidal');
  for (const g of site.deposits.filter(d => !d.barrier).map(d => d.land))
    link(g, g.focus, 15, g.tags.name, measure(g.delta.span));
  for (const g of site.deposits.filter(d => d.barrier).map(d => d.land))
    link(g, g.focus, 15.7, g.tags.name, measure(g.delta.span));
}
