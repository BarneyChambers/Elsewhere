// The chart and map cursor use the same sample in both travel directions.
function showHeightProfile(profile, point, mark) {
  const slider = $('profile-range');
  $('profile').hidden = !profile;
  slider.oninput = null;
  if (!profile) return;
  const { metres, fall, points, gradeSpan } = profile;
  const road = !!gradeSpan;
  const value = n => n.toLocaleString('en-GB', { maximumFractionDigits: 1, minimumFractionDigits: 1 }) + ' m';
  $('profile').setAttribute('aria-label', road ? 'Road terrain profile' : 'River profile');
  $('profile-title').textContent = road ? 'Ground elevation' : 'Water level';
  $('profile-distance').textContent = road ? 'Distance' : 'Downstream';
  $('profile-measure').textContent = road ? 'Ground slope' : 'Width';
  $('profile-measure').title = road
    ? 'Change over ' + Math.round(gradeSpan) + ' m of terrain along the road'
    : 'Channel width';
  slider.setAttribute('aria-label', road ? 'Distance along this road' : 'Distance downstream along this section');
  const high = road ? profile.max : points[0].elevation,
    range = road ? profile.max - profile.min : fall;
  const x = q => 8 + (268 * q.metres) / metres;
  const y = q => 39 + (52 * (high - q.elevation - range / 2)) / Math.max(0.1, range);
  let path = '',
    initial = points[points.length >> 1];
  for (const q of points) {
    if (point && dist2(point, q.p) < dist2(point, initial.p)) initial = q;
    path += (path ? 'L' : 'M') + x(q).toFixed(2) + ' ' + y(q).toFixed(2);
  }
  $('water-line').setAttribute('d', path);
  $('water-shape').setAttribute('d', path + 'V81H8Z');
  $('fall').textContent = road
    ? profile.min.toLocaleString('en-GB') + '–' + profile.max.toLocaleString('en-GB') + ' m'
    : fall < 0.05
      ? 'Level within 5 cm'
      : value(fall) + ' fall';
  slider.title = road ? 'Drag to trace terrain along this road' : 'Drag to follow this section downstream';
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
    $('river-distance').textContent = d;
    $('river-level').textContent = level;
    $('river-width').textContent = width;
    slider.setAttribute(
      'aria-valuetext',
      road
        ? d + ' along road, elevation ' + level + ', ground slope ' + width
        : d + ' downstream, elevation ' + level + ', width ' + width
    );
    mark(q.p);
  }
  slider.value = points.indexOf(initial);
  slider.oninput = () => select(points[slider.valueAsNumber]);
  select(initial);
}
