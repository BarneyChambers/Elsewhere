// A preview level shared by the illustration and the map overlay. Keep it
// when moving between stops to compare the same stage across the whole site.
let surveyStage = 0;
let surveyEbb = false;

function waterscapePlan(site, selected) {
  const inland = riverStage(selected.code);
  const outline = site.features.flatMap(f => f.p);
  const { canvas, ctx, at, path } = facilityPlan(
    outline,
    site.p,
    site.u,
    normal(site.u),
    inland ? '#e1e8ce' : '#a1d5db'
  );
  const scale = dist(at(site.p), at(add(site.p, site.u, 1)));
  const water = '#307fa2',
    flood = '#4fc3c2',
    exposed = '#c39d64';
  const ink = {
    bar: '#d5b88b',
    levee: '#a5b55e',
    backswamp: '#76976b',
    reeds: '#588c64',
    meadow: '#bad17d',
    spit: '#f7da93',
    tombolo: '#f7da93',
    tied_island: '#9d947f',
    saltmarsh: '#7ea679',
    marsh_edge: '#a2bc80',
    mudflat: exposed,
    estuary: '#64acbe',
    lagoon: '#76c4cb',
    bank: water
  };
  const river = naturalProfile(lookupWorld, inland ? site.channel : site.source);
  const stem = river && { p: river.points.map(a => a.p), widths: river.points.map(a => a.width) };
  const course = stem && riverEdge(stem, -1).concat(riverEdge(stem, 1).reverse());
  const coast = [];
  if (!inland) {
    // Sample the pre-deposition coast. This preserves the two attachment
    // points even where the mainland bends behind the hook of the spit.
    const q = (x, y) => add(add(site.p, site.u, x), site.v, y);
    for (let y = -3400; y <= 3400; y += 60) {
      let x = 1680;
      while (x > -4800 && basinField(lookupWorld, ...q(x, y)) < 0) x -= 60;
      coast.push(q(x, y));
    }
    coast.push(q(-5000, 3400), q(-5000, -3400));
  }
  const areas = site.features.filter(f => f.kind === 'area');
  const flooded = f => f.waterscape.inundation <= surveyStage;
  const center = selected.centre;
  return (caption, gauge, rate) => {
    ctx.fillStyle = inland ? '#e1e8ce' : '#a1d5db';
    ctx.fillRect(0, 0, 600, 300);
    if (coast.length) path(coast, '#dbe1bb', '#acb98c', 2);
    if (course) path(course, water, water, 1);
    for (const f of areas) {
      const { part } = f.waterscape;
      const colour = flooded(f) ? flood : ink[part] || water;
      path(f.p, colour, part === 'bank' ? water : '#213f4030', 1.3);
      if (f.waterscape.inundation !== undefined) {
        ctx.save();
        ctx.clip();
        ctx.beginPath();
        for (let x = -260; x < 610; x += 10) {
          ctx.moveTo(x, 260);
          ctx.lineTo(x + 260, 0);
        }
        ctx.strokeStyle = flooded(f) ? '#ffffff82' : '#58472846';
        ctx.lineWidth = 2.1;
        ctx.stroke();
        ctx.restore();
      }
    }
    for (const f of site.features) {
      if (f.kind === 'line' && f.tags.waterway)
        path(f.p, null, water, Math.max(2, scale * (f.width || 10) * 0.72));
    }
    if (gauge) {
      const [gx, gy] = at(gauge.p);
      const [dx, dy] = at(add(gauge.p, gauge.axis, 100));
      ctx.save();
      ctx.translate(gx, gy);
      ctx.rotate(Math.atan2(dy - gy, dx - gx) + (rate < 0 ? Math.PI : 0));
      ctx.beginPath();
      if (rate) {
        const reach = 16 + 16 * Math.abs(rate);
        ctx.moveTo(-reach, 0);
        ctx.lineTo(reach, 0);
        ctx.moveTo(reach - 10, -8);
        ctx.lineTo(reach, 0);
        ctx.lineTo(reach - 10, 8);
      } else ctx.arc(0, 0, 11, 0, TAU);
      ctx.lineJoin = ctx.lineCap = 'round';
      ctx.strokeStyle = '#fffdf5';
      ctx.lineWidth = 9;
      ctx.stroke();
      ctx.strokeStyle = '#214572';
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.restore();
    }
    const [x, y] = at(center);
    ctx.beginPath();
    ctx.arc(x, y, 8, 0, TAU);
    ctx.fillStyle = '#113d39';
    ctx.fill();
    ctx.strokeStyle = 'white';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = '#f9f6ebee';
    ctx.fillRect(0, 0, 600, 34);
    ctx.fillStyle = '#164843';
    ctx.font = '600 21px "Noto Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(caption, 300, 25, 554);
    ctx.fillStyle = '#faf6ed';
    ctx.fillRect(0, 254, 600, 46);
    ctx.textAlign = 'left';
    const key = [
      [water, 'Water'],
      [inland ? ink.meadow : exposed, inland ? 'Meadow' : 'Mudflat'],
      [flood, 'Flooded']
    ];
    for (const [i, [colour, label]] of key.entries()) {
      ctx.fillStyle = colour;
      ctx.fillRect(35 + i * 192, 267, 20, 20);
      ctx.fillStyle = '#1d3f40';
      ctx.fillText(label, 65 + i * 192, 285);
    }
    canvas.setAttribute(
      'aria-label',
      site.name + ' plan. ' + caption + '. Hatching marks land covered at high water.'
    );
  };
}

// Follow the curved inlet instead of measuring across a fixed compass line.
// The submerged floor comes from the same depth samples as the 3D basin.
function drawInletSurvey(site, index) {
  const canvas = $('elevation');
  canvas.width = 1200;
  canvas.height = 600;
  const ctx = canvas.getContext('2d'),
    p = site.axis[index];
  ctx.scale(2, 2);
  const y = h => 201 - h * 0.205;
  const sky = ctx.createLinearGradient(0, 0, 0, 205);
  sky.addColorStop(0, '#a9d0db');
  sky.addColorStop(1, '#f8e9c6');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 600, 300);
  const sea = ctx.createLinearGradient(0, 201, 0, 272);
  sea.addColorStop(0, '#4ba7ba');
  sea.addColorStop(1, '#0e4665');
  ctx.fillStyle = sea;
  ctx.fillRect(0, 201, 600, 99);
  ctx.beginPath();
  ctx.moveTo(0, 300);
  let depth = 0;
  for (let x = 0; x <= 600; x++) {
    const a = fjordSample(site, ...add(p, site.v, 3.6 * (x - 300)));
    const h = a ? a.height - a.depth : 0;
    if (Math.abs(x - 300) < 72) depth = Math.max(depth, -h);
    ctx.lineTo(x, y(h));
  }
  ctx.lineTo(600, 300);
  ctx.closePath();
  const stone = ctx.createLinearGradient(0, 50, 0, 300);
  for (const [t, c] of [
    [0, '#eaece4'],
    [0.21, '#949fa0'],
    [0.52, '#625e59'],
    [1, '#263932']
  ])
    stone.addColorStop(t, c);
  ctx.fillStyle = stone;
  ctx.fill();
  ctx.strokeStyle = '#f2f4db';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.beginPath();
  ctx.setLineDash([5, 5]);
  ctx.moveTo(300, y(0));
  ctx.lineTo(300, y(-depth));
  ctx.stroke();
  const caption = 'Depth below sea level · ' + Math.round(depth) + ' m';
  ctx.fillStyle = '#164342';
  ctx.font = '600 23px "Noto Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(caption, 300, 34);
  ctx.fillStyle = '#faf6ed';
  ctx.font = '600 19px "Noto Sans", sans-serif';
  ctx.fillText('2.16 km across', 300, 288);
  canvas.setAttribute('aria-label', site.name + ' cross section. ' + caption);
  return caption;
}

function inspectWaterscape(f) {
  const a = f.waterscape;
  const site = lookupWorld.waterscapesIn(centerBox(a.centre, 10)).find(s => s.id === a.id);
  const stop = site?.stops.find(s => s.feature.waterscape.code === a.code);
  if (!stop) return;
  const fjord = a.code === 'fjord',
    inland = riverStage(a.code);
  $('picked').textContent = f.tags.name || stop.name;
  $('kind').textContent = stop.description;
  const facts = $('architectural-facts'),
    nav = $('station-stops');
  facts.replaceChildren();
  const details = a.facts || stop.feature.waterscape.facts;
  const table = el('div');
  table.style.cssText = 'width:100%;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px';
  for (const [label, value] of details) {
    const item = el('div');
    item.append(el('small', null, label), el('b', null, String(value)));
    table.append(item);
  }
  facts.append(table);
  nav.hidden = false;
  nav.setAttribute('aria-label', fjord ? 'Inlet sections' : 'Water levels and nearby landforms');
  const range = el('div', 'canyon-range'),
    slider = el('input');
  slider.type = 'range';
  slider.min = 0;
  slider.step = 1;
  slider.max = fjord ? site.axis.length - 1 : 100;
  slider.value = fjord ? Math.floor(site.axis.length * 0.5) : Math.round(surveyStage * 100);
  slider.setAttribute('aria-label', fjord ? 'Section from mouth to head' : inland ? 'Flood stage' : 'Tide level');
  range.append(el('b', null, fjord ? 'Mouth' : 'Low'), slider, el('b', null, fjord ? 'Head' : 'High'));
  nav.append(range);
  const plan = fjord ? null : waterscapePlan(site, a);
  const gauge = fjord ? null : currentGauge(site);
  const gaugeValue = el('b');
  if (gauge) {
    const item = el('div');
    item.append(el('small', null, inland ? 'Main channel current' : 'Estuary current'), gaugeValue);
    table.append(item);
    if (!inland) {
      const label = el('label', 'canyon-range'), ebb = el('input');
      ebb.type = 'checkbox';
      ebb.checked = surveyEbb;
      ebb.style.cssText = 'flex:0 0 auto;width:17px;height:25px';
      label.append(ebb, el('span', null, 'Show outgoing tide'));
      nav.append(label);
      ebb.onchange = () => {
        surveyEbb = ebb.checked;
        render();
      };
    }
  }
  const bands = site.features.filter(g => Number.isFinite(g.waterscape.inundation));
  function render() {
    if (fjord) {
      slider.setAttribute('aria-valuetext', drawInletSurvey(site, +slider.value));
      return;
    }
    surveyStage = +slider.value / 100;
    const total = bands.reduce(
      (sum, g) => sum + (g.waterscape.inundation <= surveyStage ? Math.abs(area(g.p)) : 0),
      0
    );
    const caption =
      (inland ? 'Flood stage ' : 'Tide ') + slider.value + '% · ' + (total / 1e4).toFixed(1) + ' ha flooded';
    const rate = gauge && currentAtStage(gauge.kind, gauge.depth, surveyStage, surveyEbb);
    if (gauge) {
      const direction = inland ? 'downstream' : surveyEbb ? 'outgoing' : 'incoming';
      const speed = Math.abs(rate) * Math.hypot(...gauge.axis);
      gaugeValue.textContent = speed ? speed.toFixed(2) + ' m/s ' + direction : 'Slack water';
      gaugeValue.setAttribute('aria-live', 'polite');
    }
    slider.setAttribute('aria-valuetext', caption + (gauge ? ' · ' + gaugeValue.textContent : ''));
    plan(caption, gauge, rate);
  }
  slider.oninput = () => {
    render();
    if (!fjord) requestPaint();
  };
  render();
  for (const link of site.stops) {
    const button = el('button'),
      g = link.feature;
    button.append(el('span', null, link.name), el('small', null, word(waterNames[g.waterscape.code])));
    if (g.id === stop.feature.id) button.setAttribute('aria-current', 'location');
    button.onclick = () => {
      if (visitRelatedPlace(g.id)) return;
      const { p, z } = link;
      const lift = map.clientWidth <= 710 ? map.clientHeight * 0.24 * metersPerPixel(z) : 0;
      focusMap(p[0], p[1] + lift, z);
      inspectFeature(g, $('return-results').onclick, p);
    };
    nav.append(button);
  }
}
