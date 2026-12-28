import { seedToken, fromSeedToken } from '../src/world-depth/seed.js';
import { GENERATOR_ID } from '../src/revision.js';

// Empty means no valid manual selection. A complete native seed is never
// shortened, trimmed, normalized or interpreted as a printed escape sequence.
export function viewSeed(input) {
  try {
    seedToken(input);
    return input;
  } catch {
    return '';
  }
}

export function viewWorldKey(seed, generator = GENERATOR_ID) {
  seedToken(seed);
  if (generator !== GENERATOR_ID) throw new TypeError('World generator mismatch');
  return JSON.stringify([generator, seed, 'world', 1]);
}

// Existing clients read the plain seed parameter. URLSearchParams would turn
// an isolated surrogate into U+FFFD, so leave that optional display field empty
// when the scalar-only transport cannot represent the original spelling.
function legacyViewField(seed) {
  return /[\uD800-\uDFFF]/u.test(seed) ? '' : seed;
}

export function readViewSeed(params, expectedPlanKey) {
  // A URL parser silently replaces invalid UTF-8 and isolated surrogate units.
  // Check the source first whenever the caller has the original link text.
  if (typeof params === 'string') {
    if (/[\uD800-\uDFFF]/u.test(params)) throw new TypeError('Invalid world link');
    const rawQuery = params.startsWith('?') ? params.slice(1) : params;
    for (const field of rawQuery.split('&')) {
      const index = field.indexOf('=');
      const name = index < 0 ? field : field.slice(0, index);
      try {
        if (/^(?:seed$|ew(?:[0-9]|world))/i.test(decodeURIComponent(name)))
          decodeURIComponent(field.slice(index + 1));
      } catch {
        throw new TypeError('Invalid world link');
      }
    }
    params = new URLSearchParams(params);
  }
  const display = params.getAll('seed');
  const tokens = params.getAll('ew1');
  const worlds = params.getAll('ewWorld');
  if (display.length !== 1 || tokens.length > 1 || worlds.length !== tokens.length ||
      Array.from(params.keys()).some(name =>
        /^(?:seed$|ew(?:[0-9]|world))/i.test(name) && !['seed','ew1','ewWorld'].includes(name)))
    throw new TypeError('Invalid world link');
  // No namespace marker means the original literal field. In particular,
  // #seed=u1-0061 denotes the seven printable characters, never the letter a.
  const seed = tokens.length ? fromSeedToken(tokens[0]) : display[0];
  const key = viewWorldKey(seed);
  if ((tokens.length && (display[0] !== legacyViewField(seed) || worlds[0] !== key)) ||
      (expectedPlanKey !== undefined && expectedPlanKey !== key))
    throw new TypeError('World identity mismatch');
  return seed;
}

// Use the shortest decimal that parses back to the same coordinate. Fixed
// decimals belong to labels, never to editable coordinates or copied links.
export function viewNumber(value) {
  return Object.is(value, -0) ? '-0' : String(value);
}

export function viewParams({ seed, x, y, z }) {
  const token = seedToken(seed);
  const params = new URLSearchParams({
    seed: legacyViewField(seed), ew1: token, ewWorld: viewWorldKey(seed),
    x: viewNumber(x), y: viewNumber(y), z: viewNumber(z)
  });
  readViewSeed(params, viewWorldKey(seed));
  return params;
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
