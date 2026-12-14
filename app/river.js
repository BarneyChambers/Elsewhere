// Sample the same detailed channel in the inspector at every drawing scale.
function showRiverProfile(river, point, mark) {
  const slider = $('profile-range');
  $('profile').hidden = !river;
  slider.oninput = null;
  if (!river) return;
  const { metres, fall, points } = river;
  const value = n => n.toLocaleString('en-GB', { maximumFractionDigits: 1, minimumFractionDigits: 1 }) + ' m';
  const x = q => 8 + (268 * q.metres) / metres;
  const y = q => 39 + (52 * (points[0].elevation - q.elevation - fall / 2)) / Math.max(0.1, fall);
  let path = '',
    initial = points[points.length >> 1];
  for (const q of points) {
    if (point && dist2(point, q.p) < dist2(point, initial.p)) initial = q;
    path += (path ? 'L' : 'M') + x(q).toFixed(2) + ' ' + y(q).toFixed(2);
  }
  $('water-line').setAttribute('d', path);
  $('water-shape').setAttribute('d', path + 'V81H8Z');
  $('fall').textContent = fall < 0.05 ? 'Level within 5 cm' : value(fall) + ' fall';
  slider.title = 'Drag to follow this section downstream';
  slider.max = points.length - 1;
  function select(q) {
    const px = x(q),
      py = y(q);
    $('water-mark').setAttribute('cx', px);
    $('water-mark').setAttribute('cy', py);
    $('water-guide').setAttribute('d', 'M' + px + ' ' + py + 'V81');
    const d = measure(q.metres),
      level = value(q.elevation),
      width = value(q.width);
    $('river-distance').textContent = d;
    $('river-level').textContent = level;
    $('river-width').textContent = width;
    slider.setAttribute('aria-valuetext', d + ' downstream, elevation ' + level + ', width ' + width);
    mark(q.p);
  }
  slider.value = points.indexOf(initial);
  slider.oninput = () => select(points[slider.valueAsNumber]);
  select(initial);
}
