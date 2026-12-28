/**
 * Admit the exact identifier accepted by the native atlas save format.
 * Length is in UTF-16 code units. A successful read returns the input itself,
 * including combining marks, internal whitespace or an isolated surrogate.
 * This boundary never sanitises an identifier or chooses a replacement seed.
 * Validation has no side effects. A caller can discard the result and retry
 * from the last save before publishing an admission or updating progress.
 */
export function admitSeed(seed) {
  if (typeof seed !== 'string' || seed.length < 1 || seed.length > 80 ||
      seed.trim() !== seed || /[\r\n]/.test(seed)) {
    const error = new TypeError('invalid_seed');
    error.code = 'invalid_seed';
    throw error;
  }
  return seed;
}
