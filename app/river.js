// The chart and map cursor use the same sample in both travel directions.
function showHeightProfile(profile, point, mark) {
  const slider = $('profile-range');
  $('profile').hidden = !profile;
  slider.oninput = null;
  const jump = $('trace-spill');
  jump.hidden = true;
  jump.onclick = null;
  $('water-spills').setAttribute('d', '');
  if (!profile) return;
  const { metres, fall, points, gradeSpan } = profile;
  const road = !!gradeSpan;
  const pass = profile.pass;
  const title = { tunnel: 'Tunnel', bridge: 'Bridge', road: 'Road' }[pass];
  $('pass-elevation').hidden = !pass;
  const value = n => n.toLocaleString('en-GB', { maximumFractionDigits: 1, minimumFractionDigits: 1 }) + ' m';
  $('profile').setAttribute(
    'aria-label',
    pass ? 'Road and terrain elevations' : road ? 'Road terrain profile' : 'River profile'
  );
  $('profile-title').textContent = pass ? title + ' elevation' : road ? 'Ground elevation' : 'Water level';
  $('profile-distance').textContent = road ? 'Distance' : 'Downstream';
  $('profile-measure').textContent = pass ? 'Road grade' : road ? 'Ground slope' : 'Width';
  $('profile-measure').title = road
    ? 'Change over ' + Math.round(gradeSpan) + (pass ? ' m along the pavement' : ' m of terrain along the road')
    : 'Channel width';
  slider.setAttribute('aria-label', road ? 'Distance along this road' : 'Distance downstream along this section');
  const high = pass
    ? Math.max(profile.max, ...points.map(q => q.ground))
    : road
      ? profile.max
      : points[0].elevation;
  const low = pass ? Math.min(profile.min, ...points.map(q => q.ground)) : profile.min;
  const range = road ? high - low : fall;
  const x = q => 8 + (268 * q.metres) / metres;
  const y = q => 39 + (52 * (high - q.elevation - range / 2)) / Math.max(0.1, range);
  let path = '',
    initial = points[points.length >> 1];
  for (const q of points) {
    if (point && dist2(point, q.p) < dist2(point, initial.p)) initial = q;
    path += (path ? 'L' : 'M') + x(q).toFixed(2) + ' ' + y(q).toFixed(2);
  }
  const terrain = pass ? points.map(q => x(q).toFixed(2) + ' ' + y({ elevation: q.ground }).toFixed(2)) : [];
  $('pass-ground').setAttribute('d', pass ? 'M' + terrain.join('L') : '');
  $('water-line').setAttribute('d', path);
  const outlets = [];
  let markers = '';
  if (!road) {
    for (let i = 0; i < points.length; i++) {
      const q = points[i];
      if (!q.spill) continue;
      outlets.push(i);
      markers += 'M' + x(q).toFixed(2) + ' ' + (y(q) - 2).toFixed(2) + 'l-4 -7h8Z';
    }
  }
  if (outlets.length) {
    $('water-spills').setAttribute('d', markers);
    jump.hidden = false;
    jump.onclick = () => {
      slider.value = outlets.find(i => i > slider.valueAsNumber) ?? outlets[0];
      slider.oninput();
      const [east, south] = points[slider.valueAsNumber].p;
      focusMap(east, south, Math.max(14, state.z));
      slider.onchange?.();
    };
  }
  $('water-shape').setAttribute('d', path + 'V81H8Z');
  $('fall').textContent = pass
    ? Math.round(profile.min).toLocaleString('en-GB') +
      '–' +
      Math.round(profile.max).toLocaleString('en-GB') +
      ' m'
    : road
      ? profile.min.toLocaleString('en-GB') + '–' + profile.max.toLocaleString('en-GB') + ' m'
      : fall < 0.05
        ? 'Level within 5 cm'
        : value(fall) + ' fall';
  slider.title = pass
    ? 'Drag to compare road and ground'
    : road
      ? 'Drag to trace terrain along this road'
      : 'Drag to follow this section downstream';
  slider.max = points.length - 1;
  function select(q) {
    const px = x(q),
      py = y(q);
    $('water-mark').setAttribute('cx', px);
    $('water-mark').setAttribute('cy', py);
    $('water-guide').setAttribute('d', 'M' + px + ' ' + py + 'V81');
    const d = measure(q.metres),
      level = value(q.elevation),
      width = road ? (q.grade > 0 ? '+' : '') + (q.grade * 100).toFixed(1) + '%' : value(q.width);
    if (outlets.length) {
      const next = outlets.find(i => i > slider.valueAsNumber) ?? outlets[0];
      jump.textContent = (outlets.length === 1 ? 'Lake outlet' : 'Next lake outlet') + ' · ' + measure(points[next].metres);
    }
    $('river-distance').textContent = d;
    $('river-level').textContent = level;
    $('river-width').textContent = width;
    if (pass) {
      const delta = q.elevation - q.ground;
      $('pass-terrain').textContent = 'Ground ' + value(q.ground);
      $('pass-offset').textContent =
        Math.abs(delta) < 0.5
          ? 'At grade'
          : value(Math.abs(delta)) + (delta > 0 ? ' above ground' : ' below ground');
    }
    slider.setAttribute(
      'aria-valuetext',
      pass
        ? d + ' along road, elevation ' + level + ', grade ' + width + ', ground ' + value(q.ground)
        : road
          ? d + ' along road, elevation ' + level + ', ground slope ' + width
          : d + ' downstream, elevation ' + level + ', width ' + width + (q.spill ? ', lake outlet' : '')
    );
    mark(q.p);
  }
  slider.value = points.indexOf(initial);
  slider.oninput = () => select(points[slider.valueAsNumber]);
  select(initial);
}
