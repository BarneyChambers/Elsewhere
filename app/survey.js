// Inspection is deliberately lazy. A feature hit should not need a
// catchment traversal, and hover never asks for a land survey.
function clearSurvey() {
  const ground = $('ground');
  ground.ontoggle = null;
  ground.open = false;
  ground.hidden = true;
  $('profile-range').onchange = null;
  $('inspect').classList.remove('whole-river', 'trace-close');
  for (const id of ['trace-river', 'trace-source', 'trace-fit', 'trace-outlet', 'trace-spill']) $(id).onclick = null;
}

function siteFacts(site) {
  const data = $('ground-data');
  const score = n => String(Math.round(100 * n));
  const sheet = el('dl');
  const row = (a, b) => sheet.append(el('dt', null, a), el('dd', null, b));
  const [x, y] = site.p;
  const works = site.water ? null : lookupWorld.earthworkAt(x, y);
  const height = site.water ? site.elevation : works?.height ?? lookupWorld.groundAt(x, y);
  const m = height.toLocaleString('en-GB', { maximumFractionDigits: 2 }) + ' m';
  data.replaceChildren(el('h3', null, word(site.landform) + ' · ' + m));
  row('Cover', site.water ? word(site.water) : word(site.cover));
  const bed = site.seafloor && sounding(lookupWorld, site.p);
  if (bed) {
    row('Water depth', bed.depth.toFixed(2) + ' m');
    row('Seafloor', bed.forms.map(k => word(k.replaceAll('-', ' '))).join(' · '));
    row('Bedrock', word(bed.rock));
    row('Bed cover', word(bed.sediment));
    if (bed.vent) row('Vent field', bed.vent);
    if (bed.edifice) row('Volcanic track', bed.edifice);
    data.insertAdjacentHTML('beforeend', soundingsChart(bed));
    data.append(el('small', null, 'Depth increases downwards. Gaps in the section lie outside the sea.'));
  }
  if (!site.water) {
    const hill = lookupWorld.hillsideAt(x, y);
    const gx = (lookupWorld.groundAt(x + 16, y) - lookupWorld.groundAt(x - 16, y)) / 32;
    const gy = (lookupWorld.groundAt(x, y + 16) - lookupWorld.groundAt(x, y - 16)) / 32;
    const slope = Math.hypot(gx, gy);
    const aspect = (Math.atan2(-gx, gy) * 180 / Math.PI + 360) % 360;
    const directions = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    row(
      'Ground slope',
      (slope * 100).toFixed(1) +
        '%' +
        (slope < 0.0005 ? '' : ' · ' + directions[Math.round(aspect / 45) % 8])
    );
    if (hill) {
      row('Hillside', word(hill.position));
      row(
        'Local relief',
        (hill.relative > 0 ? '+' : '') + hill.relative.toFixed(1) + ' m vs neighbours at ' + hill.radius + ' m'
      );
    }
    if(works){
      row('Road section',word(works.part));
      row('Natural ground',works.ground.toFixed(2)+' m');
      row(works.depth>=0?'Cut':'Fill',Math.abs(works.depth).toFixed(2)+' m');
      row('To centreline',works.distance.toFixed(1)+' m');
    }
    row('Soil', word(site.soil));
    row('Bedrock', word(site.rock));
    if (site.coast) row('To coast', measure(site.coast.metres));
    if (site.channel) row('To ' + site.channel.water, measure(Math.max(0, site.channel.bankDistance)));
  }
  const survey = site.channel?.drainage;
  if (survey) {
    const label = {
      overflow: 'Overflowing', lowland: 'Lowland pool', dry: 'Dry region',
      cold: 'Cold region', enclosed: 'No lower pass in range', 'survey-limit': 'Survey limit'
    };
    row('Lake survey', label[survey]);
    if (site.channel.sill) row('To the sill', measure(dist(site.p, site.channel.sill)));
  }
  if (site.basin) row('Drains to', site.basin.outlet === 'limit' ? 'Beyond survey' : word(site.basin.outlet));
  data.append(sheet, el('small', null, 'Relative scores from 0 to 100'));
  function bar(name, n) {
    const wrap = el('div', 'resource'),
      track = el('i'),
      fill = el('span');
    fill.style.width = score(n) + '%';
    track.append(fill);
    wrap.append(name, track, el('b', null, score(n)));
    data.append(wrap);
  }
  if (!site.water) {
    bar('Flood exposure', site.floodRisk);
    if (site.coast) bar('Sea exposure', site.coast.exposure);
    bar('Accessibility', site.access);
    if (site.isolation >= 0.005) bar('Mountain isolation', site.isolation);
    bar('Crop potential', site.resources.crops);
    bar('Pasture', site.resources.pasture);
    bar('Timber', site.resources.timber);
    bar('Stone', site.resources.stone);
    bar('Clay', site.resources.clay);
  }
  bar('Fresh water', site.resources.freshWater);
  if (site.resources.marine) bar('Marine access', site.resources.marine);

  const field = fieldSurvey(lookupWorld, site.p);
  const estimates = el('dl');
  for (const [label, value] of fieldRows(field)) estimates.append(el('dt', null, label), el('dd', null, value));
  data.append(
    el('h3', null, 'Fieldwork · 128 m square'),
    el('small', null, 'Outdoor yields where accessible. Choose one material per day in each square.'),
    estimates
  );
}

// Leave the inspector and toolbar clear of the selected line. The narrow
// layout docks the inspector along the lower edge of the viewport.
function frameRiver(path, maxZoom = 15, padding = 0) {
  const [x0, y0, x1, y1] = bounds(path);
  const width = map.clientWidth,
    height = map.clientHeight;
  const small = width <= 710,
    box = $('inspect').getBoundingClientRect();
  const left = small ? 64 : 77,
    top = 22,
    right = small ? 12 : box.width + 37,
    bottom = small ? box.height + 33 : 48;
  const scale = Math.max(
    100000 / 2 ** maxZoom,
    (x1 - x0) / Math.max(70, width - left - right - 2 * padding),
    (y1 - y0) / Math.max(70, height - top - bottom - 2 * padding)
  );
  focusMap(
    (x0 + x1 + (right - left) * scale) / 2,
    (y0 + y1 + (bottom - top) * scale) / 2,
    Math.log2(100000 / scale)
  );
}

function showSurvey(profile, selection, f) {
  const water = profile && !profile.gradeSpan;
  const ground = $('ground');
  ground.hidden = false;
  $('ground-data').replaceChildren();
  function observe() {
    const target =
      canyonCursor ||
      riverPoint ||
      selection ||
      f.focus ||
      (f.kind === 'area' ? centroid(f.p) : f.kind === 'line' ? along(f.p, length(f.p) / 2) : f.p[0]);
    siteFacts(lookupWorld.contextAt(...target));
  }
  ground.ontoggle = () => {
    if (ground.open) observe();
  };
  const marker = p => {
    canyonCursor = null;
    riverPoint = p;
    // The profile can be scrubbed rapidly. Measure the ground on release.
    requestPaint();
  };
  $('profile-range').onchange = () => {
    if (riverLine && $('inspect').classList.contains('trace-close')) focusMap(...riverPoint, state.z);
    if (ground.open) observe();
  };
  showHeightProfile(profile, selection, marker);
  $('trace-controls').hidden = !water;
  if (!water) return;
  const toggle = $('trace-river'),
    about = $('trace-about'),
    nodes = $('trace-nodes');
  let previousKind;
  let itinerary = null,
    path = null,
    origin = null;
  const activeRange = on => {
    $('inspect').classList.toggle('whole-river', on);
    $('inspect').classList.remove('trace-close');
    toggle.setAttribute('aria-pressed', String(on));
    toggle.textContent = on ? 'Return to section' : 'Follow full river';
    about.hidden = nodes.hidden = !on;
    $('tag-group').hidden = on;
    $('profile-range').setAttribute(
      'aria-label',
      on ? 'Distance along the full river' : 'Distance downstream along this section'
    );
  };
  activeRange(false);
  const go = last => {
    const slider = $('profile-range');
    slider.value = last ? slider.max : slider.min;
    slider.oninput();
    if (ground.open) observe();
    $('inspect').classList.add('trace-close');
    $('inspect').scrollTop = 0;
    focusMap(...riverPoint, 13.75);
  };
  $('trace-source').onclick = () => go(false);
  $('trace-outlet').onclick = () => go(true);
  $('trace-fit').onclick = () => {
    $('inspect').classList.remove('trace-close');
    frameRiver(path);
  };
  toggle.onclick = () => {
    if (riverLine) {
      riverLine = null;
      showHeightProfile(profile, origin.point, marker);
      canyonCursor = origin.canyon;
      activeRange(false);
      $('kind').textContent = previousKind;
      focusMap(...origin.camera);
    } else {
      previousKind = $('kind').textContent;
      origin = { point: riverPoint, canyon: canyonCursor, camera: [state.x, state.y, state.z] };
      const trace = (itinerary ??= lookupWorld.traceRiver(profile.id, { spacing: 132 }));
      if (!trace) {
        notify('This section has no mapped continuation.');
        return;
      }
      // Keep exact local bends at all zooms. The chart uses fewer points.
      path ??= trace.sections.flatMap(s =>
        lookupWorld
          .riverProfile(s.id)
          .points.slice(s.startIndex || 0, s.endIndex == null ? undefined : s.endIndex + 1)
          .map(q => q.p)
      );
      riverLine = { kind: 'line', tags: {}, p: path };
      const count = trace.sections.reduce((n, s) => n + s.tributaries.length + (s.laterals?.length || 0), 0);
      const target = trace.receiver === 'ocean' ? 'Coast' : trace.receiver ? word(trace.receiver) : 'Trace limit';
      $('kind').textContent =
        (trace.headwater ? 'Source' : 'Start') + ' to ' + target.toLowerCase() + ' · ' + measure(trace.metres);
      $('trace-length').textContent =
        trace.sections.length === 1 ? '1 section' : trace.sections.length + ' sections';
      $('trace-end').textContent = count === 1 ? '1 tributary' : count + ' tributaries';
      $('trace-outlet').textContent = trace.outlet === 'limit' ? 'End' : 'Outlet';
      $('trace-source').textContent = trace.headwater ? 'Source' : 'Start';
      showHeightProfile(trace, riverPoint, marker);
      activeRange(true);
      $('inspect').scrollTop = 0;
      frameRiver(path);
    }
    if (ground.open) observe();
  };
}

function surveyAt(p) {
  if (routeMode) setRoute(false);
  closePanel();
  panel('inspect');
  const site = lookupWorld.contextAt(...p);
  picked = point('survey', p, {});
  // A survey replaces the previously inspected feature, including its tags.
  $('tags').replaceChildren();
  $('inspect').scrollTop = 0;
  $('inspect').classList.remove('has-facts');
  $('picked').textContent = site.water ? word(site.water) : site.name;
  $('kind').textContent =
    'X ' + Math.round(p[0]).toLocaleString('en-GB') + '  Y ' + Math.round(p[1]).toLocaleString('en-GB') + ' m';
  for (const id of ['tag-group', 'venue-hours', 'return-results', 'illustration', 'profile']) $(id).hidden = true;
  siteFacts(site);
  $('ground').hidden = false;
  $('ground').open = true;
  $('centre').textContent = 'Centre on survey point';
  $('centre').onclick = () => jumpTo(...p, state.z);
  requestPaint();
}
