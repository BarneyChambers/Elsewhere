// Construct a link from the map selection alone. A local address can
// contain a username. A hosted viewer may have unrelated query parameters.
export function shareViewLink(source, view, traffic = false, tour) {
  const params = new URLSearchParams({
    seed: view.seed, x: view.x.toFixed(2), y: view.y.toFixed(2), z: view.z.toFixed(2)
  });
  if (traffic) params.set('traffic', '1');
  if (tour) {
    params.set('tour', tour.tour);
    params.set('feature', tour.feature);
    if (tour.gate) params.set('gate', tour.gate);
  }
  if (!source) return '#' + params.toString();
  let base = '';
  try {
    const url = new URL(source);
    if (url.protocol === 'https:' || url.protocol === 'http:') base = url.origin + url.pathname;
  } catch {}
  return base + '#' + params.toString();
}
