// ew1 addresses preserve every native UTF-16 code unit, including a high or low
// surrogate on its own. URL encoders and Unicode-scalar iteration are lossy here.
function checkWorldDepthSeed(seed) {
  if (typeof seed !== 'string' || !seed.length || seed.length > 80 ||
      seed.trim() !== seed || /[\r\n]/.test(seed))
    throw new TypeError('Invalid world seed');
}

export function seedToken(seed) {
  checkWorldDepthSeed(seed);
  let token = 'u1-';
  for (let i = 0; i < seed.length; i++) {
    token += seed.charCodeAt(i).toString(16).padStart(4, '0');
  }
  return token;
}

export function fromSeedToken(token) {
  if (typeof token !== 'string' || token.length < 7 || token.length > 323 ||
      (token.length - 3) % 4 !== 0 || !token.startsWith('u1-') ||
      /[^0-9a-f]/.test(token.slice(3)))
    throw new TypeError('Invalid world seed token');
  let seed = '';
  for (let i = 3; i < token.length; i += 4) {
    seed += String.fromCharCode(Number.parseInt(token.slice(i, i + 4), 16));
  }
  checkWorldDepthSeed(seed);
  return seed;
}
