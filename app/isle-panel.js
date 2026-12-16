// A continuous section through the selected view. A street or rail line
// follows its centreline. A viewpoint looks across the point of interest.
// Plot all the levels cut by the section, including a passage below water.
function inspectIsland(f) {
  const site = islandsIn(lookupWorld, f.box).find(s => s.id === f.isle.site);
  if (!site) return;
  const k = f.isle, route = k.route && site.features.find(g => g.id === k.route);
  const focus = route || f, track = focus.kind === 'line';
  const p = f.kind === 'area' ? centroid(f.p) : f.p[0];
  const reach = k.role === 'island' ? site.rx * 1.2 : Math.max(38, (f.box[2] - f.box[0]) * .88);
  const ps = track ? focus.p : k.focus
    ? [lerp(p, k.focus, -.16), lerp(p, k.focus, 1.37)] : [[p[0] - reach, p[1]], [p[0] + reach, p[1]]];
  const span = length(ps), members = site.features.filter(g => g.structure && g.kind !== 'point' &&
    hits(pad(bounds(ps), 12), g.box) && (g.tags.highway || g.tags.building || g.isle.role === 'deck' ||
    g.isle.role === 'service' || g.isle.role === 'stack'));
  const units = n => Number(n.toFixed(1)) + ' m';
  let low = Infinity, high = -Infinity;
  const draw = Array.from({ length: 321 }, (_, i) => {
    const q = along(ps, span * i / 320);
    const t = islandSample(lookupWorld, ...q) || { h: 0, water: 'sea' };
    const cuts = [];
    for (const g of members) {
      const r = g.isle.width / 2 || 1;
      if (g.kind === 'area' ? !inside(q, g.box) || !contains(q, g.p) :
        !g.p.some((v, j) => j > 0 && segDist2(q, g.p[j - 1], v) <= r * r)) continue;
      const y = structureAt(g.structure, q), h = g.isle.height || 0;
      low = Math.min(low, y);
      high = Math.max(high, y + h);
      cuts.push({ y, h, colour: g.isle.role === 'service' ? '#985410' :
        g.tags.building ? '#905b46' : g.isle.role === 'stack' ? '#6a6c69' : '#b7472f' });
    }
    low = Math.min(low, t.h);
    high = Math.max(high, t.h);
    return { q, t, cuts };
  });
  const canvas = $('elevation');
  canvas.width = 1200;
  canvas.height = 600;
  const c = canvas.getContext('2d');
  c.scale(2, 2);
  const ink = '#233c40', sea = '#4b99ac', sky = '#edf4f0';
  const base = low - Math.max(2, (high - low) * .12);
  const Y = y => 246 - 164 * (y - base) / Math.max(5, high - base);
  const text = (s, x, y, align = 'left', colour = ink, size = 19) => {
    c.textAlign = align;
    c.font = '600 ' + size + 'px "Noto Sans", sans-serif';
    c.fillStyle = colour;
    c.fillText(s, x, y);
  };
  c.fillStyle = sky;
  c.fillRect(0, 0, 600, 300);
  const desc = track ? (route ? route.tags.name : 'Route profile') : (k.focus ? 'View section' : 'West to east');
  text(desc, 21, 34, 'left', ink, 22);
  text(units(span), 579, 34, 'right', '#536d6a', 19);
  for (const h of new Set([low, high])) {
    c.fillStyle = '#c6d6cf';
    c.fillRect(77, Y(h), 504, 1.2);
    if (h === low || Y(low) - Y(high) > 21) text(units(h), 71, Y(h) + 5, 'right', ink, 17);
  }
  for (const [i, { t, cuts }] of draw.entries()) {
    const x = 78 + i * 1.563, y = Y(t.h);
    c.fillStyle = t.water ? '#93cbd0' : t.biome === 'desert' || t.biome === 'dunes' ? '#dfbe81' :
      t.biome === 'ice' ? '#c9dce1' : t.cover === 'grassland' ? '#a5bd90' : '#b2aca0';
    c.fillRect(x, y, 2.1, 249 - y);
    c.fillStyle = t.water ? sea : '#53604b';
    c.fillRect(x, y - 2, 2.1, 2.4);
    for (const u of cuts) {
      c.fillStyle = u.colour;
      c.fillRect(x, Y(u.y + u.h) - 2, 2.1, Math.max(4, Y(u.y) - Y(u.y + u.h) + 2));
    }
  }
  for (const stop of focus.isle.stops || []) {
    c.beginPath();
    c.arc(78 + 500 * stop.at / span, Y(stop.y), 5, 0, TAU);
    c.fillStyle = '#efb444';
    c.fill();
    c.strokeStyle = ink;
    c.lineWidth = 2;
    c.stroke();
  }
  const marker = k.focus ? 78 + 500 * .16 / 1.53 : null;
  if (marker) {
    c.fillStyle = ink;
    c.fillRect(marker, 60, 2, Y(draw[33].t.h) - 60);
    text('Start', marker, 55, 'center', ink, 17);
  }
  text('Ground', 82, 280, 'left', '#52633f');
  text('Water', 222, 280, 'left', '#247587');
  text('Structures and paths', 577, 280, 'right', '#a0462b');
  canvas.setAttribute('aria-label', desc + ' over ' + units(span) + ', from ' + units(low) + ' to ' + units(high));
  const t = islandSample(lookupWorld, ...p);
  const facts = [['Section length', units(span)], ['Elevation range', units(low) + ' – ' + units(high)]];
  if (t) facts.push(['Surface', word(t.water || t.cover)], ['Ground', units(t.h)]);
  if (f.structure) facts.push(['Level', units(f.structure.start)]);
  if (k.height) facts.push(['Height', units(k.height)]);
  if (k.width) facts.push(['Width', units(k.width)]);
  if (focus.isle.stops) facts.push(['Service', focus.tags.ref], ['Stops', focus.isle.stops.length]);
  $('picked').textContent = f.tags.name || word(k.role);
  $('kind').textContent = site.name + (k.number ? ' · ' + String(k.number).padStart(3, '0') : '') +
    (k.hint ? ' · ' + k.hint : '');
  const list = facilityLinks(f, 'isle', 'Explore ' + site.name, facts, 'isles');
  if (k.number === 58) {
    const range = el('div', 'canyon-range'), slider = el('input'), note = el('p');
    slider.type = 'range';
    slider.min = 0;
    slider.max = 100;
    slider.value = Math.round(surveyStage * 100);
    slider.setAttribute('aria-label', 'Tide level');
    range.append(el('b', null, 'Low'), slider, el('b', null, 'High'));
    const band = site.features.find(g => g.isle.role === 'tidal');
    const still = c.getImageData(0, 0, canvas.width, canvas.height);
    slider.oninput = () => {
      surveyStage = slider.value / 100;
      note.textContent = slider.value + '% · ' + (surveyStage >= band.isle.inundation
        ? 'Strand flooded. Take the inland diversion.' : 'The low crossing is open.');
      c.putImageData(still, 0, 0);
      c.fillStyle = '#237daade';
      for (const [i, { t }] of draw.entries()) {
        if (t.inundation != null && surveyStage >= t.inundation) {
          const d = 4 + 10 * (surveyStage - t.inundation);
          c.fillRect(78 + i * 1.563, Y(t.h) - d, 2.1, d + 2);
        }
      }
      slider.setAttribute('aria-valuetext', note.textContent);
      requestPaint();
    };
    slider.oninput();
    list.prepend(range, note);
  }
  if (k.number === 47) inspectCoast(list, site.features.filter(g => g.isle.loop));
  if (k.description) list.prepend(el('p', null, k.description));
}

// Follow the same signed chainage as the road clock in 3D. A point
// below a street stays on the lower route when the two overlap in plan.
function inspectCoast(list, roads) {
  const end = roads[0].isle.loop.metres;
  const div = el('div', 'isle-loop'), track = el('canvas'), slider = el('input');
  const range = el('div', 'canyon-range'), note = el('output'), readout = el('b');
  const c = track.getContext('2d'), [x0, z0, x1, z1] = bounds(roads.flatMap(f => f.p));
  const xy = ([x, z]) => [34 + 532 * (x - x0) / (x1 - x0), 26 + 532 * (z - z0) / (x1 - x0)];
  track.width = 1200;
  track.height = Math.ceil((xy([x1,z1])[1] + 26) * 2);
  c.scale(2, 2);
  c.lineWidth = 8;
  c.lineCap = c.lineJoin = 'round';
  for (const f of roads) {
    c.strokeStyle = f.tags.tunnel ? '#df703d' : '#79d7bd';
    c.setLineDash(f.tags.tunnel ? [8, 10] : []);
    c.beginPath();
    for (const p of f.p) c.lineTo(...xy(p));
    c.stroke();
  }
  c.fillStyle = '#fdf6dc';
  c.font = '600 24px "Noto Sans", sans-serif';
  c.textAlign = 'center';
  c.fillText('S1   ·   ' + (end / 1000).toFixed(2) + ' km', 300, track.height / 4 + 8);
  const base = c.getImageData(0, 0, track.width, track.height);
  slider.type = 'range';
  slider.min = 0;
  slider.max = Math.floor(end);
  slider.value = 0;
  slider.setAttribute('aria-label', 'S1 distance from west portal');
  slider.oninput = e => {
    const d = Number(slider.value);
    const f = roads.find(f => {
      const m = f.isle.loop.marks;
      return d >= Math.min(m[0], m.at(-1)) && d <= Math.max(m[0], m.at(-1));
    });
    const p = along(f.p, Math.abs(d - f.isle.loop.marks[0]));
    const h = structureAt(f.structure, p), t = islandSample(lookupWorld, ...p);
    const below = t.water ? 'over water' : t.h > h + .5 ? 'underground' : 'over land';
    readout.textContent = d + ' m';
    note.textContent = f.tags.name + ' · ' + h.toFixed(1) + ' m · ' + below;
    slider.setAttribute('aria-valuetext', d + ' m · ' + note.textContent);
    c.putImageData(base, 0, 0);
    c.beginPath();
    c.arc(...xy(p), 12, 0, TAU);
    c.fillStyle = '#ffc04d';
    c.fill();
    c.strokeStyle = '#142c32';
    c.lineWidth = 4;
    c.setLineDash([]);
    c.stroke();
    if (e) {
      islePoint = p;
      const lift = map.clientWidth <= 710 ? map.clientHeight * .24 * metersPerPixel(state.z) : 0;
      focusMap(p[0], p[1] + lift, state.z);
    }
  };
  slider.oninput();
  range.append(el('b', null, 'S1'), slider, readout);
  div.append(track, range, note);
  list.prepend(div);
}
