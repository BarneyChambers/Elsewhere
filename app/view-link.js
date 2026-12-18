// Only apply this to user input. An imported save already owns its exact
// identifier. Keep the existing 80 UTF-16 unit limit without splitting a
// supplementary character or folding case, accents or different scripts.
export function viewSeed(input) {
  const text = (input ?? '').replace(/[\r\n]/g, '').trim();
  const cut = text.charCodeAt(79);
  const limit = text.length > 80 && cut >= 0xd800 && cut < 0xdc00 ? 79 : 80;
  return text.slice(0, limit).trimEnd().replace(/[\uD800-\uDFFF]/gu, '\ufffd');
}

// Use the shortest decimal that parses back to the same coordinate. Fixed
// decimals belong to labels, never to editable coordinates or copied links.
export function viewNumber(value) {
  return Object.is(value, -0) ? '-0' : String(value);
}

export function viewParams({ seed, x, y, z }) {
  return new URLSearchParams({ seed, x: viewNumber(x), y: viewNumber(y), z: viewNumber(z) });
}

// Construct a link from the map selection alone. A local address can
// contain a username. A hosted viewer may have unrelated query parameters.
export function shareViewLink(source, view, traffic = false, tour) {
  const params = viewParams(view);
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
